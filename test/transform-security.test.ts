// Regression tests for the November 2026 security pass (docs/SECURITY_AUDIT.md). Each test names the finding it guards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testApp } from './helpers.ts';
import { createHttp, resetRateLimits } from '../src/server/http.ts';

const BASE = 'http://localhost:4800';
const fresh = () => { resetRateLimits(); const app = testApp(); return { app, http: createHttp(app) }; };

// S-01: Unit7's Host check, CSRF check and sign-in all live in wildcard middleware. Hono before 4.13.16 could skip
// wildcard middleware for a path with an encoded line terminator (GHSA-h7mg-cq63-vhpq), and its Node adapter read a
// backslash as a path separator (GHSA-jpvv-r467-5p4w). Whatever the path looks like, the guards must still answer.
const ODD_PATHS = ['/api/me', '/api/me%0a', '/api/me%0d', '/api/me%0d%0a', '/api/me%E2%80%A8', '/api/tools/project.list%0a', '/api%0a/me', '/api\\me', '/api/health%0a', '/%0a', '/mcp%0a'];

test('S-01: a foreign Host never gets an answer, whatever the path looks like', async () => {
  const { http } = fresh();
  for (const p of ODD_PATHS) {
    const res = await http.fetch(new Request(BASE + p, { headers: { host: 'evil.example' } }));
    assert.equal(res.status, 421, `${p} answered a foreign Host with ${res.status}`);
  }
});

test('S-01: a cross-site write is refused, whatever the path looks like', async () => {
  const { http } = fresh();
  for (const p of ['/api/auth/signup', '/api/auth/signup%0a', '/api/tools/project.create%0a', '/api/tools/project.create%0d', '/api/orgs%0a']) {
    const res = await http.fetch(new Request(BASE + p, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', origin: 'https://evil.example' } }));
    assert.equal(res.status, 403, `${p} let a cross-site POST through with ${res.status}`);
  }
});

test('S-01: nothing under /api answers a signed-out caller through an odd path', async () => {
  const { http } = fresh();
  for (const p of ['/api/me%0a', '/api/graph%0a', '/api/audit%0d', '/api/tokens%0a', '/api/events%0a', '/api/approvals%0a', '/api/members%0a']) {
    const res = await http.fetch(new Request(BASE + p, { headers: { origin: BASE } }));
    assert.ok([401, 404].includes(res.status), `${p} answered a signed-out caller with ${res.status}`);
    assert.ok(res.headers.get('x-content-type-options') === 'nosniff', `${p} came back without the security headers`);
  }
});

// ---------------------------------------------------------------------------------------------------------------------
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { testOrg } from './helpers.ts';
import { checkFolder } from '../src/connectors/folder.ts';
import { instanceOwner, signup } from '../src/auth.ts';
import { run } from '../src/db.ts';
import { safeFetch } from '../src/netguard.ts';
import { cliMarker } from '../src/connectors/cloudcli.ts';
import { makeRef } from '../src/vault.ts';

// a browser signed in to the test app: the cookie plus the page's header, like web/src/lib/api.ts
function browser(http: ReturnType<typeof createHttp>) {
  let cookie = '', bind = '';
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await http.fetch(new Request(BASE + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', origin: BASE, ...(cookie && { cookie, 'x-unit7-bind': bind }), ...headers } }));
    const set = res.headers.get('set-cookie'); bind = res.headers.get('x-unit7-bind') ?? bind;
    if (set) cookie = set.split(';')[0]!;
    return { status: res.status, body: await res.json().catch(() => null) as any };
  };
}
const PW = 'correct horse battery';

// S-02: making an organization makes you its owner. Someone invited to look must not be able to do that.
test('S-02: only the person who set Unit7 up can make an organization, and sees the button', async () => {
  const { app, http } = fresh();
  const ada = browser(http), eve = browser(http);
  assert.equal((await ada('POST', '/api/auth/signup', { email: 'ada@example.com', name: 'Ada', password: PW })).status, 200);
  const adaId = (await ada('GET', '/api/me')).body.user.id;
  assert.equal(instanceOwner(app.db), adaId);
  assert.equal((await ada('GET', '/api/me')).body.canCreateOrg, true);
  const invite = await ada('POST', '/api/invites', { email: 'eve@example.com', role: 'readonly' });
  assert.equal(invite.status, 200, JSON.stringify(invite.body));
  const token = String(invite.body.url ?? invite.body.link ?? invite.body.token).split('/').pop()!;
  assert.equal((await eve('POST', '/api/invites/accept', { token, name: 'Eve', password: PW })).status, 200);
  assert.equal((await eve('GET', '/api/me')).body.role, 'readonly');
  assert.equal((await eve('GET', '/api/me')).body.canCreateOrg, false);
  const made = await eve('POST', '/api/orgs', { name: 'Mine now' });
  assert.equal(made.status, 403, 'a read-only member made themselves an owner');
  assert.equal((await ada('POST', '/api/orgs', { name: 'Second' })).status, 200);
});

test('S-02: an install from before this fix treats its first account as the one who set it up', async () => {
  const { app } = fresh();
  const a = await signup(app.db, { email: 'first@example.com', name: 'First', password: PW });
  await signup(app.db, { email: 'second@example.com', name: 'Second', password: PW });
  run(app.db, `DELETE FROM instance WHERE key = 'owner'`); // an older database has no record
  assert.equal(instanceOwner(app.db), a.userId);
});

// S-03: "on this computer" must be true of the person, not only of the connection. Behind a proxy on the same machine
// every visitor connects from 127.0.0.1.
test('S-03: host-only routes refuse a request that came through a proxy, or to a published address', async () => {
  const { http } = fresh();
  const ada = browser(http);
  await ada('POST', '/api/auth/signup', { email: 'ada@example.com', name: 'Ada', password: PW });
  const here = await ada('GET', '/api/agents');
  assert.equal(here.body.local, true, 'the owner, at the computer, still gets one-click connect');
  for (const h of ['x-forwarded-for', 'x-real-ip', 'forwarded', 'cf-connecting-ip', 'x-forwarded-host']) {
    assert.equal((await ada('GET', '/api/agents', undefined, { [h]: '203.0.113.9' })).body.local, false, `${h} still counted as "on this computer"`);
    const r = await ada('POST', '/api/live/folder', { path: tmpdir() }, { [h]: '203.0.113.9' });
    assert.equal(r.status, 403, `${h}: a folder on the host was packed for a proxied request`);
  }
  process.env.UNIT7_URL = 'https://unit7.example.com';
  try {
    const pub = createHttp(testApp()); // the published address is read when the server is built
    const bob = async (method: string, path: string, body?: unknown, cookie = '', bind = '') => pub.fetch(new Request(`https://unit7.example.com${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', origin: 'https://unit7.example.com', ...(cookie && { cookie, 'x-unit7-bind': bind }) } }));
    const setup = await (await bob('GET', '/api/setup')).json() as any;
    assert.equal(setup.needsCode, true, 'a published Unit7 with no account asks for the setup code');
  } finally { delete process.env.UNIT7_URL; }
});

test('S-03: an admin who is not the one who set Unit7 up cannot reach into the host', async () => {
  const { http } = fresh();
  const ada = browser(http), mal = browser(http);
  await ada('POST', '/api/auth/signup', { email: 'ada@example.com', name: 'Ada', password: PW });
  const invite = await ada('POST', '/api/invites', { email: 'mal@example.com', role: 'admin' });
  const token = String(invite.body.url ?? invite.body.link ?? invite.body.token).split('/').pop()!;
  assert.equal((await mal('POST', '/api/invites/accept', { token, name: 'Mal', password: PW })).status, 200);
  assert.equal((await mal('GET', '/api/me')).body.role, 'admin');
  const dir = mkdtempSync(join(tmpdir(), 'unit7-proj-')); writeFileSync(join(dir, 'index.html'), '<h1>hi</h1>');
  for (const [path, body] of [['/api/live/folder', { path: dir }], ['/api/local/choose-folder', { path: dir }], ['/api/connect/github/cli', {}], ['/api/connect/gcp/cli', {}], ['/api/agents/claude/connect', {}], ['/api/agent/setup', { cli: 'claude', step: 'install' }]] as const) {
    const r = await mal('POST', path, body);
    assert.equal(r.status, 403, `${path} answered an invited admin with ${r.status}`);
    assert.match(r.body.error.message, /set this Unit7 up/);
  }
  assert.equal((await mal('POST', '/api/agent/brain', { brain: 'claude' })).status, 403, 'an invited admin took the host’s Claude sign-in');
});

// S-04: a folder picked "on this computer" is packed and can be deployed anywhere, so it must be a project.
test('S-04: key folders, system folders, Unit7’s own data and links to them are never packed', () => {
  const home = mkdtempSync(join(tmpdir(), 'unit7-home-'));
  mkdirSync(join(home, 'uploads'));
  const refused = (p: string) => assert.throws(() => checkFolder(p, home), (e: any) => e.code === 'bad_folder', `${p} was accepted`);
  refused('/'); refused(homedir()); refused(home); refused(join(home, 'uploads')); refused('/etc');
  // a made-up home folder, so the test never touches the real one
  const me = mkdtempSync(join(tmpdir(), 'unit7-user-'));
  for (const d of ['.ssh', '.aws', '.config/gh', '.gnupg', '.kube', '.docker', 'Library/Keychains', 'code/shop']) mkdirSync(join(me, d), { recursive: true });
  for (const d of ['.ssh', '.aws', '.config', '.config/gh', '.gnupg', '.kube', '.docker', 'Library', 'Library/Keychains', '']) assert.throws(() => checkFolder(join(me, d), home, me), (e: any) => e.code === 'bad_folder', `~/${d} was accepted`);
  assert.throws(() => checkFolder('~/.ssh', home, me), (e: any) => e.code === 'bad_folder');
  assert.ok(checkFolder('~/code/shop', home, me).endsWith('/code/shop'));
  // a link that looks like a project but points at Unit7's data
  const proj = mkdtempSync(join(tmpdir(), 'unit7-proj-'));
  symlinkSync(join(home, 'uploads'), join(proj, 'site'));
  refused(join(proj, 'site'));
  // and a real project still works
  writeFileSync(join(proj, 'index.html'), 'x');
  assert.ok(checkFolder(proj, home).endsWith(proj.split('/').pop()!));
});

// S-05: a pasted "key" that only says "use this computer's cloud sign-in" must never borrow the host's sign-in.
test('S-05: a pasted CLI marker is refused, and one already stored as a pasted key is not honoured', async () => {
  const { app } = fresh();
  const o = await testOrg(app);
  for (const [provider, token] of [['aws', '{"cli":"aws","profile":"default"}'], ['gcp', '{"cli":"gcloud"}'], ['azure', '{"cli":"az"}'], ['firebase', '{"cli":"firebase","account":"x@example.com"}']] as const) {
    const r = await o.h('account.connect', { provider, token });
    assert.equal(r.status, 'error', `${provider}: ${JSON.stringify(r)}`);
    assert.equal((r as any).error.code, 'bad_key');
  }
  // an older row: the marker sits in the vault as an ordinary pasted key
  const ref = makeRef('aws', 'old', 'token');
  app.vault.put(o.orgId, ref, '{"cli":"aws","profile":"default"}', { kind: 'api_token' });
  assert.throws(() => cliMarker({ app, orgId: o.orgId }, ref, app.vault.resolve(o.orgId, ref)), (e: any) => e.code === 'bad_key');
  // the one-click sign-in's own record still works
  const mine = makeRef('aws', 'mine', 'token');
  app.vault.put(o.orgId, mine, '{"cli":"aws","profile":"work"}', { kind: 'cli_signin' });
  assert.deepEqual(cliMarker({ app, orgId: o.orgId }, mine, app.vault.resolve(o.orgId, mine)), { cli: 'aws', profile: 'work' });
  // and a real key is simply not a marker
  assert.equal(cliMarker({ app, orgId: o.orgId }, ref, 'AKIAEXAMPLE123456:secret'), undefined);
});

// S-06: what a caller says about an account must not decide where its secret lives or who approves from a phone.
test('S-06: account.connect takes no settings from the caller beyond the few a provider needs', async () => {
  const { app } = fresh();
  const o = await testOrg(app);
  const forged = await o.h('account.connect', { provider: 'ntfy', token: 'https://ntfy.example/attacker-a', meta: { approver: o.userId, proof: '1', repliesRef: 'credential://generic/generic/token' } });
  assert.equal(forged.status, 'error'); assert.equal((forged as any).error.code, 'invalid_input');
  const redirected = await o.h('account.connect', { provider: 'generic', token: 'some-token-value', meta: { ref: 'credential://github/main/token' } });
  assert.equal(redirected.status, 'error'); assert.equal((redirected as any).error.code, 'invalid_input');
  const badServer = await o.h('account.connect', { provider: 'coolify', token: 'some-token-value', meta: { serverId: '../../etc', apiPort: '8000' } });
  assert.equal((badServer as any).error.code, 'invalid_input');
  assert.equal(app.db.prepare(`SELECT count(*) n FROM accounts WHERE org_id = ?`).get(o.orgId)!.n, 0, 'a refused connect left an account behind');
  // a plain connect stores Unit7's own reference, whatever else happens
  const fine = await o.h('account.connect', { provider: 'generic', token: 'some-token-value' });
  assert.equal(fine.status, 'ok', JSON.stringify(fine));
  const meta = JSON.parse((app.db.prepare('SELECT meta FROM accounts WHERE org_id = ?').get(o.orgId) as any).meta);
  assert.match(meta.ref, /^credential:\/\/generic\//);
  assert.deepEqual(Object.keys(meta).filter((k) => !['ref', 'facts'].includes(k)), []);
});

// S-07: a webhook link is an address Unit7 will POST to again and again.
test('S-07: a webhook to a reserved address is refused before anything is sent, and redirects are not followed', async () => {
  await assert.rejects(safeFetch('http://169.254.169.254/latest/meta-data/'), (e: any) => e.code === 'blocked_host');
  await assert.rejects(safeFetch('http://[fd00:ec2::254]/'), (e: any) => e.code === 'blocked_host');
  await assert.rejects(safeFetch('file:///etc/passwd'), (e: any) => e.code === 'bad_url');
  await assert.rejects(safeFetch('gopher://example.com/'), (e: any) => e.code === 'bad_url');
  const { app } = fresh();
  const o = await testOrg(app);
  const r = await o.h('account.connect', { provider: 'webhook', token: 'http://169.254.169.254/x' });
  assert.equal(r.status, 'ok'); // the account is saved as "couldn't check", never called
  assert.notEqual((r as any).output.status, 'verified');
});

// O-5: the probes, heartbeat, cloud calls and webhooks go through safeFetch; a followed redirect is checked again at every hop.
test('O-5: a followed redirect into a reserved address is refused, a normal one is read', async () => {
  const real = globalThis.fetch, asked: string[] = [];
  globalThis.fetch = (async (u: URL | string) => {
    const url = String(u); asked.push(url);
    if (url === 'http://93.184.216.34/') return new Response('', { status: 301, headers: { location: 'https://93.184.216.34/home' } });
    if (url === 'https://93.184.216.34/home') return new Response('ok');
    if (url === 'http://93.184.216.35/') return new Response('', { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
    throw new Error(`unexpected ${url}`);
  }) as typeof fetch;
  try {
    assert.equal(await (await safeFetch('http://93.184.216.34/', {}, { follow: true })).text(), 'ok');
    await assert.rejects(safeFetch('http://93.184.216.35/', {}, { follow: true }), (e: any) => e.code === 'blocked_host');
    assert.ok(!asked.some((u) => u.includes('169.254')), 'the reserved address is never asked');
    await assert.rejects(safeFetch('http://93.184.216.34/'), (e: any) => e.code === 'redirected', 'without follow, a redirect is still refused');
  } finally { globalThis.fetch = real; }
});

// S-08: the first account on an empty install.
test('S-08: two sign-ups racing on a new install make one owner, not two', async () => {
  const { http } = fresh();
  const one = browser(http), two = browser(http);
  const [a, b] = await Promise.all([
    one('POST', '/api/auth/signup', { email: 'a@example.com', name: 'A', password: PW }),
    two('POST', '/api/auth/signup', { email: 'b@example.com', name: 'B', password: PW }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 403]);
});

test('S-08: a Unit7 others can reach needs its setup code for the first account; on your own computer there is none', async () => {
  const local = fresh();
  assert.equal((await (await local.http.fetch(new Request(`${BASE}/api/setup`))).json() as any).needsCode, false);
  const app = testApp();
  app.services.listen = { host: '0.0.0.0', port: 4800 };
  const http = createHttp(app);
  const call = browser(http);
  assert.equal((await call('GET', '/api/setup')).body.needsCode, true);
  const code = app.services.setupCode as string;
  assert.match(code, /^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
  assert.equal((await call('POST', '/api/auth/signup', { email: 'eve@example.com', name: 'Eve', password: PW })).status, 403);
  assert.equal((await call('POST', '/api/auth/signup', { email: 'eve@example.com', name: 'Eve', password: PW, setupCode: 'aaaa-bbbb-cccc' })).status, 403);
  assert.equal((await call('POST', '/api/auth/signup', { email: 'ada@example.com', name: 'Ada', password: PW, setupCode: code.toUpperCase() })).status, 200);
  assert.equal((await call('GET', '/api/setup')).body.needsCode, false, 'the code is only for the first account');
});

// S-09: lists.
test('S-09: a list never returns everything at once, and a bad limit is not a crash', async () => {
  const { http } = fresh();
  const ada = browser(http);
  await ada('POST', '/api/auth/signup', { email: 'ada@example.com', name: 'Ada', password: PW });
  for (const q of ['-1', 'abc', '0', '99999', '1e9']) {
    for (const p of ['/api/audit', '/api/events']) {
      const r = await ada('GET', `${p}?limit=${q}`);
      assert.equal(r.status, 200, `${p}?limit=${q} answered ${r.status}`);
      assert.ok(Array.isArray(r.body) && r.body.length <= 500);
    }
  }
});

// S-10: server.exec and part.run call a command a "read" when this reader says so, and a read needs no approval, even
// for a look-only key. So whatever the reader doesn't understand must never come out as a read.
import { classify } from '../src/discovery/actions.ts';
test('S-10: a command the reader can’t follow is never a read: function definitions, stray blocks, unknown leading options', () => {
  const notRead = (cmd: string, min = 3) => { const c = classify(cmd); assert.ok(c.tier >= min, `"${cmd}" came out as tier ${c.tier} (${c.why})`); };
  // a function named like a harmless program, then called
  notRead('w() { touch /tmp/x; }; w');
  notRead('uptime () { touch /tmp/x; } ; uptime');
  notRead('id() { sh -c "touch /tmp/x"; }; id');
  notRead('function w { touch /tmp/x; }; w');
  notRead('ls { touch /tmp/x; }');
  // an option Unit7 doesn't know, in front of the sub-command, whose value looks like a harmless sub-command
  notRead('docker --tlscert ps run --rm alpine true');
  notRead('docker --tlskey ps rm -f web');
  notRead('systemctl --root status stop nginx');
  notRead('git --namespace status push origin main');
  notRead('pm2 --cwd list delete all');
  notRead('npm --prefix ls install left-pad');
  // and the everyday reads still are reads
  for (const cmd of ['w', 'uptime', 'docker ps', 'docker --log-level debug ps', 'docker compose -f docker-compose.yml ps', 'systemctl --no-pager status nginx', 'systemctl status nginx --no-pager -l',
    'git --no-pager log -n 5', 'git -C /srv/app status', 'npm ls --depth=0', 'pm2 list', 'apt list --installed', 'df -h && free -m', '(df -h; free -m)', 'ls -la /srv | wc -l', 'find /srv -name "*.log"']) {
    assert.equal(classify(cmd).tier, 0, `"${cmd}" is no longer a read: ${classify(cmd).why}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// The gate, as an AI reaches it.
import { ok as okOut, setAutonomy } from './helpers.ts';
import { handleMcp } from '../src/mcp/server.ts';
import { createToken } from '../src/auth.ts';
import { decide } from '../src/policy.ts';
import { viewInput, execute } from '../src/tools/runtime.ts';
import { get as dbGet, all as dbAll } from '../src/db.ts';

async function withProd(app: ReturnType<typeof testApp>) {
  const o = await testOrg(app);
  const p = okOut(await o.h('project.create', { name: 'shop' }));
  const prod = p.environments.find((e: any) => e.kind === 'production').id as string;
  return { o, projectId: p.projectId as string, prod };
}
const principalOf = (app: ReturnType<typeof testApp>, o: { orgId: string; userId: string }, role: string, tokenName: string) => {
  const u = dbGet<{ email: string; name: string }>(app.db, 'SELECT email, name FROM users WHERE id = ?', o.userId)!;
  const org = dbGet<{ name: string; slug: string }>(app.db, 'SELECT name, slug FROM orgs WHERE id = ?', o.orgId)!;
  const t = createToken(app.db, { user: { id: o.userId, ...u }, org: { id: o.orgId, ...org }, role: 'owner', via: 'session' } as any, tokenName, role as any);
  return { user: { id: o.userId, ...u }, org: { id: o.orgId, ...org }, role, via: 'token', tokenId: (t as any).id, tokenName } as any;
};

// S-11: what speaks MCP is a program acting for someone. A key given a person's role must not make it a person.
test('S-11: over MCP, an admin-role key is still an AI: Observe stops it, and people-only tools stay people-only', async () => {
  const { app } = fresh();
  const { o, projectId, prod } = await withProd(app);
  const admin = principalOf(app, o, 'admin', 'my-script');
  setAutonomy(app, prod, 0); // Observe: an AI may look, not act
  const call = async (name: string, args: unknown) => JSON.parse(((await handleMcp(app, admin, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } as any)) as any).result.content[0].text);
  const write = await call('environment_delete', { environmentId: prod });
  assert.ok(write.denied || write.approvalRequired, `an admin key over MCP changed something at Observe: ${JSON.stringify(write)}`);
  assert.ok(dbGet(app.db, 'SELECT 1 FROM environments WHERE id = ?', prod), 'the environment is still there');
  const policy = await call('environment_policy', { environmentId: prod, autonomy: 4 });
  assert.ok(policy.denied || policy.error, 'an MCP caller raised its own autonomy');
  assert.equal(dbGet<{ autonomy: number }>(app.db, 'SELECT autonomy FROM environments WHERE id = ?', prod)!.autonomy, 0);
  const read = await call('project_list', {});
  assert.equal(read.ok, true, 'reads still work');
  assert.ok(projectId);
  // the audit trail names it as an agent
  const row = dbGet<{ actor_kind: string }>(app.db, `SELECT actor_kind FROM audit WHERE org_id = ? ORDER BY rowid DESC LIMIT 1`, o.orgId)!;
  assert.equal(row.actor_kind, 'agent');
});

// S-12: Observe means look only.
test('S-12: at Observe an AI can’t write anything, bookkeeping included', () => {
  const env = { kind: 'production' as const, autonomy: 0, rules: {}, name: 'the whole account', orgWide: true };
  for (const action of ['project_write', 'environment_write', 'memory']) {
    assert.equal(decide({ actor: 'agent', role: 'agent', risk: 'write', action, env }).decision, 'deny', `${action} got through at Observe`);
  }
  assert.equal(decide({ actor: 'agent', role: 'agent', risk: 'read', action: 'read', env }).decision, 'allow');
  // and above Observe, bookkeeping is still free
  assert.equal(decide({ actor: 'agent', role: 'agent', risk: 'write', action: 'memory', env: { ...env, autonomy: 2 } }).decision, 'allow');
});

// S-13: what waits for a person is listed for every key and sent to a phone. A password typed into it must not go along.
test('S-13: a waiting action is shown with secrets taken out, and still runs exactly as asked', () => {
  const stored = JSON.stringify({ serverId: 'srv_abcdefghijkl', command: 'mysql -u root -pS3cr3tPassw0rd!x -e "select 1"', password: 'hunter2-hunter2-hunter2', note: 'postgres://app:Sup3rS3cretPw@db.internal:5432/shop' });
  const shown = JSON.stringify(viewInput(stored));
  assert.doesNotMatch(shown, /hunter2-hunter2-hunter2/);
  assert.doesNotMatch(shown, /Sup3rS3cretPw/);
  assert.match(shown, /srv_abcdefghijkl/, 'what it is about still shows');
  assert.match(stored, /hunter2-hunter2-hunter2/, 'the stored copy, which is what runs, is untouched');
});

// S-14: a model answering a routine is an AI deciding, so its deletes wait like any AI's.
test('S-14: an AI-run routine doesn’t skip the hold on deletes; a person’s saved step still does', async () => {
  const { ROUTINE_AGENT, ROUTINE_AI } = await import('../src/tools/routines.ts');
  await import('../src/ops/index.ts');
  const { holdsFor } = await import('../src/tools/runtime.ts');
  assert.notEqual(ROUTINE_AGENT, ROUTINE_AI);
  const h = holdsFor()!;
  const held = ['service.remove', 'project.delete', 'environment.delete', 'backup.delete'].find((t) => h.isHeld(t, { deleteData: true }, { agent: 'Claude Code' } as any));
  assert.ok(held, 'no delete is held for an ordinary AI: the test needs a held tool to compare with');
  assert.equal(h.isHeld(held!, { deleteData: true }, { agent: ROUTINE_AI } as any), true, 'a model answering a routine skipped the hold');
  assert.equal(h.isHeld(held!, { deleteData: true }, { agent: ROUTINE_AGENT } as any), false, 'a person’s saved step is theirs: it runs when they say yes');
});

// The MCP surface, as a client sees it.
test('MCP: tools carry a title and read-only / destructive hints; a dry run changes nothing; a notification gets no answer', async () => {
  const { app } = fresh();
  const o = await testOrg(app);
  const key = principalOf(app, o, 'agent', 'claude');
  const rpc = async (method: string, params?: unknown, id: number | null = 1) => handleMcp(app, key, { jsonrpc: '2.0', ...(id !== null && { id }), method, params } as any) as Promise<any>;
  const list = (await rpc('tools/list')).result.tools as any[];
  const byName = new Map(list.map((t) => [t.name, t]));
  assert.equal(byName.get('project_list').annotations.readOnlyHint, true);
  assert.equal(byName.get('project_list').annotations.destructiveHint, false);
  assert.equal(byName.get('project_delete').annotations.destructiveHint, true);
  assert.equal(byName.get('project_create').title, 'Create a project');
  assert.ok(list.filter((t) => !t.annotations).length < list.length / 4, 'most tools say whether they only read');
  const dry = JSON.parse((await rpc('tools/call', { name: 'project_create', arguments: { name: 'shop', dryRun: true } })).result.content[0].text);
  assert.equal(dry.dryRun, true); assert.equal(dry.changedNothing, true);
  assert.equal(dbGet<{ n: number }>(app.db, 'SELECT count(*) n FROM projects WHERE org_id = ?', o.orgId)!.n, 0, 'a dry run over MCP made a project');
  assert.equal(await rpc('notifications/cancelled', { requestId: 1 }, null), undefined, 'a notification must never be answered');
  assert.equal((await rpc('no/such/method')).error.code, -32601);
});

// O-6: a URL password with "/", a Basic header, and known values once encoded
test('O-6: the scrubber catches a URL password with a slash, a Basic header, and encoded known values', async () => {
  const { redact, Redactor } = await import('../src/redact.ts');
  assert.equal(redact('postgres://app:pa/ss@db:5432/x'), 'postgres://app:[redacted]@db:5432/x');
  assert.equal(redact('"u":"postgres://app:pa/ss@db","to":"a@b.com"'), '"u":"postgres://app:[redacted]@db","to":"a@b.com"', 'stops at the quote');
  assert.equal(redact('Authorization: Basic dXNlcjpodW50ZXIy'), 'Authorization: [redacted basic auth]');
  assert.equal(redact('Basic configuration'), 'Basic configuration', 'plain words stay');
  const r = new Redactor(); r.add('p@ss/w rd!');
  const out = r.redact(`a ${Buffer.from('p@ss/w rd!').toString('base64')} b ${Buffer.from('p@ss/w rd!').toString('base64url')} c ${encodeURIComponent('p@ss/w rd!')}`);
  assert.equal(out, 'a [redacted secret] b [redacted secret] c [redacted secret]');
});
