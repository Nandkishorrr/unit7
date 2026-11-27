// Where Unit7's control plane may connect. Cloud metadata endpoints are never allowed (they hand out
// cloud credentials). Private and loopback ranges are allowed by default — a self-hosted Unit7
// manages machines on its own network — and blocked when UNIT7_BLOCK_PRIVATE_HOSTS=1, which a
// shared multi-tenant Unit7 must set so one tenant can't make it reach into its own network.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { Unit7Error } from './errors.ts';

const HOSTNAME = /^(?=.{1,253}$)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
export const validHost = (h: string) => isIP(h) !== 0 || HOSTNAME.test(h);

// Compared as numbers, not text: one address has many spellings (::1, 0:0:0:0:0:0:0:1), and an IPv4 inside an IPv6 (::ffff:a9fe:a9fe) counts as that IPv4.
const ranges = (...list: [string, number][]) => { const b = new BlockList(); for (const [net, bits] of list) b.addSubnet(net, bits, isIP(net) === 4 ? 'ipv4' : 'ipv6'); return b; };
const METADATA = ranges(['169.254.0.0', 16], ['fe80::', 10], ['fd00:ec2::254', 128]); // link-local, incl. 169.254.169.254
const INVALID = ranges(['0.0.0.0', 8], ['224.0.0.0', 3], ['::', 128]);
const LOOPBACK = ranges(['127.0.0.0', 8], ['::1', 128]);
const PRIVATE = ranges(['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['fc00::', 7]);

export function classify(ip: string): 'public' | 'private' | 'loopback' | 'metadata' | 'invalid' {
  const family = isIP(ip);
  if (!family) return 'invalid';
  const is = (b: BlockList) => b.check(ip, family === 4 ? 'ipv4' : 'ipv6');
  return is(METADATA) ? 'metadata' : is(INVALID) ? 'invalid' : is(LOOPBACK) ? 'loopback' : is(PRIVATE) ? 'private' : 'public';
}

// Resolve and check every address a name points at (a name can't sneak past by resolving late).
export async function assertReachable(host: string): Promise<string[]> {
  if (!validHost(host)) throw new Unit7Error('bad_host', `"${host}" is not a valid hostname or IP address.`);
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => {
    throw new Unit7Error('bad_host', `"${host}" does not resolve.`);
  })).map((a) => a.address);
  for (const ip of addrs) {
    const c = classify(ip);
    if (c === 'metadata' || c === 'invalid') throw new Unit7Error('blocked_host', `Unit7 won't connect to ${host} (${ip}): that address is reserved.`, 403);
    if ((c === 'private' || c === 'loopback') && process.env.UNIT7_BLOCK_PRIVATE_HOSTS === '1') {
      throw new Unit7Error('blocked_host', `This Unit7 doesn't connect to private network addresses (${host} → ${ip}).`, 403);
    }
  }
  return addrs;
}

// A fetch to an address a person or a provider gave Unit7 (a webhook, a callback): http or https only, the name is
// resolved and checked first, and a redirect is never followed (it could point back inside after the check).
// ponytail: the name is resolved again by fetch itself, so a name that changes its answer between the two can still
// slip through; pinning the connection to the checked address needs a custom dispatcher.
// `follow` lets a page that moved (http → https, a bare name → www) be read: every hop is checked the same way, at most 5.
export async function safeFetch(url: string, init: RequestInit = {}, o: { follow?: boolean } = {}): Promise<Response> {
  let u: URL;
  try { u = new URL(url); } catch { throw new Unit7Error('bad_url', 'That isn’t a web address.'); }
  for (let hop = 0; ; hop++) {
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Unit7Error('bad_url', 'Only http and https addresses work here.');
    await assertReachable(u.hostname.replace(/^\[|\]$/g, ''));
    const res = await fetch(u, { ...init, redirect: 'manual' });
    if (res.status < 300 || res.status >= 400) return res;
    const to = res.headers.get('location');
    if (!o.follow || !to || hop >= 5) throw new Unit7Error('redirected', `That address answered with a redirect (HTTP ${res.status}). Use the final address.`);
    await res.body?.cancel();
    u = new URL(to, u);
    // 307 and 308 keep the method and body; the others become a plain GET, as browsers do
    if (res.status !== 307 && res.status !== 308) init = { ...init, method: 'GET', body: undefined };
  }
}
