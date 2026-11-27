import { Component, Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { Command } from 'cmdk';
import {
  Bot, CalendarClock, ClipboardCheck, Fingerprint, ListChecks, Microscope, Radar, Satellite, ScanSearch, Sparkles, FolderKanban, Server, Plug, Activity, ShieldCheck, Settings, Search, Sun, Moon, Monitor, LogOut, Plus, Check, LifeBuoy, House, Gauge, Network, ChevronDown, ChevronRight, SunMoon, ArrowRight, ShieldHalf, Stethoscope,
  Wallet, Coffee, Globe2, Repeat, Briefcase, Layers, History, PackagePlus, FolderOpen, PiggyBank, Rocket, Mail, PanelLeftClose, PanelLeftOpen, Menu, Clock, Database, Box, RotateCw, TriangleAlert,
} from 'lucide-react';
import { api, onLive, startLive, stopLive, useApi, useConnected, useLoadFailures } from './lib/api';
import { match, navigate, usePath } from './lib/router';
import { A, Button, Dialog, Kbd, Modal, Prompts, Skeleton, Toaster, cx, menuKeys, menuOpened, promptDialog } from './ui';
import { askWords, verbAsks } from './lib/words';
import { askOnHome } from './pages/ask';
import { isDb } from './pages/kit';
import { Logo, Mark } from './brand/Logo';
import { BrandLogo } from './brand/BrandLogo';
import { AuthScreen, InviteScreen } from './pages/Auth';
import { Home } from './pages/Home';
import { useNames } from './pages/who';
import { Approvals, ApprovalBell } from './pages/Approvals';
import { WardenMascot } from './mascot/WardenMascot';
import { DomainLaunchHost, openDomainLaunch } from './pages/flow/DomainLaunch';
import { CoolifyDomainHost } from './pages/servers/CoolifyDomain';
import { ChoicesHost } from './pages/choices';

// Every page but Home and Approvals loads when it's first opened, so the first screen doesn't carry
// all of them. Once the app is idle the rest are fetched quietly (warmPages), so moving around stays instant.
const pages: (() => Promise<unknown>)[] = [];
function page<M extends Record<string, unknown>, K extends keyof M & string>(load: () => Promise<M>, name: K) {
  pages.push(load);
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType<any> })));
}
const Projects = page(() => import('./pages/Projects'), 'Projects');
const ActivityPage = page(() => import('./pages/Activity'), 'ActivityPage');
const HelpPage = page(() => import('./pages/Help'), 'HelpPage');
const ProjectDetail = page(() => import('./pages/Projects'), 'ProjectDetail');
const Servers = page(() => import('./pages/Servers'), 'Servers');
const ServerDetail = page(() => import('./pages/Servers'), 'ServerDetail');
const ServiceDetail = page(() => import('./pages/ServiceDetail'), 'ServiceDetail');
const Connections = page(() => import('./pages/Connections'), 'Connections');
const SettingsPage = page(() => import('./pages/Settings'), 'SettingsPage');
const AutopilotPage = page(() => import('./pages/Autopilot'), 'AutopilotPage');
const MapPage = page(() => import('./pages/Map'), 'MapPage');
const CostsPage = page(() => import('./pages/care'), 'CostsPage');
const CheckupPage = page(() => import('./pages/checkup'), 'CheckupPage');
const SevenPage = page(() => import('./pages/seven'), 'SevenPage');
const ExpiryPage = page(() => import('./pages/protect/Expiry'), 'ExpiryPage');
const CallsPage = page(() => import('./pages/checkup/Calls'), 'CallsPage');
const AlwaysOnPage = page(() => import('./pages/protect/AlwaysOn'), 'AlwaysOnPage');
const HelpNowPage = page(() => import('./pages/protect/HelpNow'), 'HelpNowPage');
const FlightPage = page(() => import('./pages/protect/Flight'), 'FlightPage');
const InvestigationsPage = page(() => import('./pages/checkup/Investigations'), 'InvestigationsPage');
const DeepPage = page(() => import('./pages/protect/Deep'), 'DeepPage');
const ReportCardPage = page(() => import('./pages/protect/ReportCard'), 'ReportCardPage');
const JobsPage = page(() => import('./pages/checkup/Jobs'), 'JobsPage');
const ProtectPage = page(() => import('./pages/protect'), 'ProtectPage');
const ChangesPage = page(() => import('./pages/story'), 'ChangesPage');
const RoutinesPage = page(() => import('./pages/flow/Routines'), 'RoutinesPage');
const ClientsPage = page(() => import('./pages/organize'), 'ClientsPage');
const ProductsPage = page(() => import('./pages/organize'), 'ProductsPage');
const ServerAppsPage = page(() => import('./pages/serverapps/Page'), 'ServerAppsPage');
const AddPage = page(() => import('./pages/make/AddPage'), 'AddPage');
const GuidePage = page(() => import('./pages/guide/Guide'), 'GuidePage');
const FilesPage = page(() => import('./pages/files/Files'), 'FilesPage');
const LivePage = page(() => import('./pages/live/Live'), 'LivePage');
const EmailPage = page(() => import('./pages/email/Email'), 'EmailPage');
let warmed = false;
function warmPages() {
  if (warmed) return;
  warmed = true;
  const go = () => { for (const load of new Set(pages)) void load().catch(() => {}); };
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 }); else setTimeout(go, 1500);
}

export { Logo };
export interface Me { user: { id: string; name: string; email: string }; org: { id: string; name: string; slug: string }; role: string; canCreateOrg?: boolean; orgs: { id: string; name: string; role: string }[]; passkeys: any[] }

// where Unit7 lives, and how to support it
export const LINKS = { repo: 'https://github.com/Nandkishorrr/unit7', author: 'https://github.com/Nandkishorrr', support: 'https://buymeacoffee.com/nandkishorrr' };
export const SupportButton = ({ className }: { className?: string }) => (
  <a href={LINKS.support} target="_blank" rel="noopener noreferrer" title="Support Unit7 · Buy me a coffee"
    className={cx('h-10 shrink-0 items-center gap-2 rounded-full border border-black bg-[#FFDD00] px-4 text-[13.5px] font-medium text-black transition hover:brightness-95', className)}>
    <Coffee size={16} />Buy me a coffee
  </a>
);

// --- theme: one shared value, so every switch stays in step ---
type Theme = 'system' | 'light' | 'dark';
let theme: Theme = (() => { try { return (localStorage.getItem('unit7-theme') as Theme) || 'system'; } catch { return 'system'; } })();
const themeSubs = new Set<() => void>();
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const applyTheme = () => {
  const dark = theme === 'dark' || (theme === 'system' && systemDark.matches);
  document.documentElement.classList.toggle('dark', dark);
  // the browser's own bar (a phone's address bar, an installed app's title bar) takes the page's colour
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e0e11' : '#f6f6f8');
};
systemDark.addEventListener('change', applyTheme);
applyTheme();
function setTheme(t: Theme) {
  theme = t;
  try { localStorage.setItem('unit7-theme', t); } catch { /* private mode */ }
  applyTheme();
  themeSubs.forEach((s) => s());
}
export function useTheme() {
  const t = useSyncExternalStore((cb) => { themeSubs.add(cb); return () => themeSubs.delete(cb); }, () => theme);
  return [t, setTheme] as const;
}

// Where everything lives. One sidebar, grouped by what you're trying to do, in the order people reach for them.
// key: press "g" then that letter to jump there.
interface NavItem { href: string; label: string; short?: string; icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; key: string }
const GROUPS: { id: string; label: string; items: NavItem[] }[] = [
  { id: 'main', label: '', items: [
    { href: '/', label: 'Home', icon: House, key: 'h' },
    { href: '/live', label: 'Put this live', short: 'Go live', icon: Rocket, key: 'v' },
  ] },
  { id: 'workspace', label: 'Workspace', items: [
    { href: '/projects', label: 'Projects', icon: FolderKanban, key: 'p' },
    { href: '/servers', label: 'Servers', icon: Server, key: 's' },
    { href: '/map', label: 'Map', icon: Network, key: 'm' },
    { href: '/connections', label: 'Connections', short: 'Connect', icon: Plug, key: 'c' },
    { href: '/files', label: 'Files', icon: FolderOpen, key: 'i' },
    { href: '/add', label: 'Add to my server', icon: PackagePlus, key: 't' },
  ] },
  { id: 'health', label: 'Health', items: [
    { href: '/checkup', label: 'Check-up', icon: Stethoscope, key: 'k' },
    { href: '/protect', label: 'Safety Net', icon: ShieldHalf, key: 'f' },
    { href: '/always-on', label: 'Always on', icon: Satellite, key: 'j' },
    { href: '/calls', label: 'Call Inspector', icon: Radar, key: 'w' },
    { href: '/expiry', label: 'What runs out', icon: CalendarClock, key: 'x' },
    { href: '/jobs', label: 'Jobs', icon: ListChecks, key: 'z' },
  ] },
  { id: 'security', label: 'Security', items: [
    { href: '/approvals', label: 'Approvals', icon: ShieldCheck, key: 'r' },
    { href: '/deep', label: 'Deep security', icon: Fingerprint, key: 'e' },
    { href: '/ai-log', label: 'What did my AI do?', icon: ScanSearch, key: 'y' },
  ] },
  { id: 'automation', label: 'Automation', items: [
    { href: '/seven', label: 'Seven', icon: Bot, key: '7' },
    { href: '/autopilot', label: 'Autopilot', icon: Gauge, key: 'o' },
    { href: '/routines', label: 'Routines', icon: Repeat, key: 'u' },
    { href: '/investigations', label: 'Investigations', icon: Microscope, key: 'q' },
  ] },
  { id: 'history', label: 'History', items: [
    { href: '/activity', label: 'Activity', icon: Activity, key: 'a' },
    { href: '/changes', label: 'Changes', icon: History, key: 'n' },
    { href: '/report-card', label: 'Weekly report', icon: ClipboardCheck, key: 'g' },
  ] },
  { id: 'organize', label: 'Organize', items: [
    { href: '/clients', label: 'Clients', icon: Briefcase, key: 'l' },
    { href: '/products', label: 'Products', icon: Layers, key: 'd' },
    { href: '/costs', label: 'Costs', icon: Wallet, key: 'b' },
  ] },
];
const FOOT: NavItem[] = [
  { href: '/settings', label: 'Settings', icon: Settings, key: ',' },
  { href: '/help', label: 'Help', icon: LifeBuoy, key: '?' },
];
const ALL_NAV: NavItem[] = [...GROUPS.flatMap((g) => g.items), ...FOOT];
// the phone's tab bar: four places and "More", which opens the whole list
const TABS = ['/', '/projects', '/servers', '/activity'].map((h) => ALL_NAV.find((n) => n.href === h)!);
// exact, or a page under it ("/servers/srv_1" is Servers; "/help-now" is not Help)
const isActive = (href: string, path: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`) || (href === '/connections' && path === '/vault'));
const activeItem = (path: string) => ALL_NAV.find((n) => isActive(n.href, path));
const groupOf = (href?: string) => GROUPS.find((g) => g.items.some((n) => n.href === href));

// --- small things the browser remembers: is the sidebar folded, which groups are closed, where you've been ---
function useStored<T>(key: string, start: T) {
  const [v, setV] = useState<T>(() => { try { const raw = localStorage.getItem(key); return raw === null ? start : JSON.parse(raw) as T; } catch { return start; } });
  const set = (next: T | ((was: T) => T)) => setV((was) => {
    const val = typeof next === 'function' ? (next as (w: T) => T)(was) : next;
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* private mode: it lasts for this visit */ }
    return val;
  });
  return [v, set] as const;
}
interface Recent { href: string; label: string; kind: 'project' | 'server' | 'app' }

export function App() {
  const path = usePath();
  const me = useApi<Me>('/api/me', { live: false, quiet: true }); // signed out is an answer here, not a failed load
  const setup = useApi<{ needsSetup: boolean; needsCode?: boolean }>(me.error ? '/api/setup' : null, { live: false });

  useEffect(() => {
    if (me.data) startLive();
    return () => stopLive();
  }, [me.data]);

  const invite = match('/invite/:token', path);
  if (invite) return <><InviteScreen token={invite.token} signedIn={!!me.data} onDone={() => { me.reload(); navigate('/'); }} /><Toaster /></>;
  const splash = <div className="grid h-full place-items-center"><Mark size={44} animate title="Unit7 is loading" /></div>;
  if (me.loading && !me.data) return splash;
  if (!me.data) {
    if (!setup.data) return splash;
    return <><AuthScreen firstRun={setup.data.needsSetup} needsCode={setup.data.needsCode} onDone={() => { signedInNow = true; me.reload(); }} /><Toaster /></>;
  }
  return <Shell me={me.data} reloadMe={me.reload} path={path} />;
}

// the brand moment: right after you sign in, the 7 in the header assembles once
let signedInNow = false;

function Shell({ me, reloadMe, path }: { me: Me; reloadMe: () => void; path: string }) {
  const [palette, setPalette] = useState(false);
  const [keys, setKeys] = useState(false);
  const [more, setMore] = useState(false); // the phone's "More" sheet
  const [folded, setFolded] = useStored('unit7-sidebar-folded', false);
  const [hello] = useState(() => { const h = signedInNow; signedInNow = false; return h; });
  const approvals = useApi<any[]>('/api/approvals', { live: (e) => e.type.startsWith('approval.') });
  const pending = approvals.data?.filter((a) => a.status === 'pending').length ?? 0;
  const names = useNames();
  useTabTitle(path, pending);
  const recents = useRecents(path, names);
  const connected = useConnected();
  useEffect(() => { warmPages(); }, []);
  useEffect(() => { setMore(false); }, [path]);

  // keyboard: ⌘K palette, ⌘B fold the sidebar, "g" then a letter to jump, "/" to ask on Home
  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable=true]');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b' && !typing) { e.preventDefault(); setFolded((f) => !f); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?' && Date.now() - g >= 1200) { e.preventDefault(); setKeys((k) => !k); return; }
      if (e.key === 'g' && Date.now() - g >= 1200) { g = Date.now(); return; }
      if (Date.now() - g < 1200) {
        const n = ALL_NAV.find((x) => x.key === e.key);
        if (n) { e.preventDefault(); navigate(n.href); }
        g = 0;
      }
      if (e.key === '/' && path === '/') { e.preventDefault(); document.getElementById('unit7-command')?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [path]);

  const human = me.role !== 'agent' && me.role !== 'readonly' && me.role !== 'auditor';
  let page: ReactNode;
  let m: Record<string, string> | null;
  if (path === '/') page = <Home me={me} />;
  else if (path === '/projects') page = <Projects />;
  else if ((m = match('/projects/:id/services/:sid', path))) page = <ServiceDetail projectId={m.id!} id={m.sid!} />;
  else if ((m = match('/projects/:id', path))) page = <ProjectDetail id={m.id!} />;
  else if (path === '/servers') page = <Servers />;
  else if ((m = match('/servers/:id', path))) page = <ServerDetail id={m.id!} />;
  else if ((m = match('/servers/:id/apps', path))) page = <ServerAppsPage id={m.id!} human={human} />;
  else if (path === '/connections' || path === '/vault') page = <Connections me={me} />;
  else if (path === '/map' || match('/map/account/:id', path)) page = <MapPage me={me} />;
  else if (path === '/activity') page = <ActivityPage />;
  else if (path === '/approvals') page = <Approvals me={me} />;
  else if (path === '/settings') page = <SettingsPage me={me} reloadMe={reloadMe} />;
  else if (path === '/help') page = <HelpPage />;
  else if (path === '/autopilot') page = <AutopilotPage me={me} />;
  else if (path === '/costs') page = <CostsPage />;
  else if (path === '/seven') page = <SevenPage />;
  else if (path === '/checkup') page = <CheckupPage />;
  else if (path === '/protect') page = <ProtectPage />;
  else if (path === '/expiry') page = <ExpiryPage />;
  else if (path === '/calls') page = <CallsPage />;
  else if (path === '/always-on') page = <AlwaysOnPage />;
  else if (path === '/help-now') page = <HelpNowPage />;
  else if (path === '/ai-log') page = <FlightPage />;
  else if (path === '/investigations') page = <InvestigationsPage />;
  else if (path === '/deep') page = <DeepPage />;
  else if (path === '/report-card') page = <ReportCardPage />;
  else if (path === '/jobs') page = <JobsPage />;
  else if (path === '/files') page = <FilesPage me={me} />;
  else if (path === '/changes') page = <ChangesPage />;
  else if (path === '/routines') page = <RoutinesPage />;
  else if (path === '/clients') page = <ClientsPage />;
  else if (path === '/products') page = <ProductsPage />;
  else if (path === '/add') page = <AddPage />;
  else if (path === '/guide') page = <GuidePage />;
  else if (path === '/live') page = <LivePage />;
  else if (path === '/email') page = <EmailPage />;
  else if ((m = match('/email/:domain', path))) page = <EmailPage domain={m.domain!} human={human} />;
  else page = <div className="py-24 text-center text-muted">Nothing lives at {path}. <A href="/" className="font-medium text-blue-text hover:underline">Go home</A></div>;

  const round = 'relative grid size-9 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-raised hover:text-ink';
  const full = path === '/' || path === '/map' || path.startsWith('/map/'); // Home is a full-screen chat: the page itself never scrolls, only the thread does (the Map canvas too)
  return (
    <div className="flex min-h-dvh bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-[13px] focus:font-medium focus:text-bg">Skip to the page</a>
      <Sidebar path={path} folded={folded} setFolded={setFolded} pending={pending} hello={hello} />

      <div className={cx('flex min-w-0 flex-1 flex-col', full ? 'h-dvh' : 'min-h-dvh')}>
        <header className="flex h-14 shrink-0 items-center gap-2 px-4 md:px-6">
          <A href="/" aria-label="Unit7, home" className="shrink-0 rounded-control lg:hidden"><Logo size={26} animate={hello} /></A>
          <Crumbs path={path} names={names} />
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => setPalette(true)} aria-label="Search, jump or ask (⌘K)" title="Search · ⌘K"
              className="hidden h-9 w-[230px] items-center gap-2 rounded-full border border-line bg-surface px-3 text-left text-[13px] text-faint transition hover:border-line-strong hover:text-muted md:flex xl:w-[280px]">
              <Search size={15} /><span className="flex-1 truncate">Search, jump or ask…</span><Kbd>⌘K</Kbd>
            </button>
            <button type="button" onClick={() => setPalette(true)} aria-label="Search, jump or ask" title="Search" className={cx(round, 'md:hidden')}><Search size={17} /></button>
            <ApprovalBell me={me} list={approvals.data} reload={approvals.reload} className={round} />
            <ThemeButton className={cx(round, 'hidden sm:grid')} />
            <UserMenu me={me} connected={connected} />
          </div>
        </header>

        {/* bottom padding keeps the last content clear of the tab bar and Warden in the corner */}
        <main id="main" tabIndex={-1} className={cx('mx-auto w-full max-w-[1600px] flex-1 outline-none', full ? 'flex min-h-0 flex-col px-2.5 pb-[calc(70px+env(safe-area-inset-bottom))] sm:px-4 md:px-6 lg:pb-3' : 'px-4 pb-36 pt-3 md:px-6 lg:pb-24')}>
          <LoadFailures />
          <PageErrors key={path}><Suspense fallback={<PageLoading />}>{page}</Suspense></PageErrors>
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="mx-auto flex max-w-[560px] justify-around px-2">
          {TABS.map((n) => {
            const on = isActive(n.href, path);
            return (
              <A key={n.href} href={n.href} aria-label={n.label} aria-current={on ? 'page' : undefined} className={cx('flex min-w-0 flex-1 flex-col items-center gap-0.5 pb-2 pt-1.5 text-[11px]', on ? 'font-medium text-ink' : 'text-muted')}>
                <span className={cx('grid h-8 w-12 place-items-center rounded-full transition-colors duration-300', on ? 'bg-ink text-bg' : '')}><n.icon size={18} /></span>
                <span className="max-w-full truncate">{n.short ?? n.label}</span>
              </A>
            );
          })}
          <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} className={cx('relative flex min-w-0 flex-1 flex-col items-center gap-0.5 pb-2 pt-1.5 text-[11px]', !TABS.some((n) => isActive(n.href, path)) ? 'font-medium text-ink' : 'text-muted')}>
            <span className={cx('relative grid h-8 w-12 place-items-center rounded-full transition-colors duration-300', !TABS.some((n) => isActive(n.href, path)) && 'bg-ink text-bg')}>
              <Menu size={18} />
              {pending > 0 && <span aria-hidden className="absolute right-1.5 top-0.5 size-2 rounded-full bg-bad-solid ring-2 ring-surface" />}
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="Everything">
        <nav aria-label="All pages" className="-mx-2 space-y-4">
          {[...GROUPS, { id: 'foot', label: 'Unit7', items: FOOT }].map((g) => (
            <div key={g.id}>
              {g.label && <p className="px-3 pb-1 text-[11.5px] font-medium text-faint">{g.label}</p>}
              <ul className="grid grid-cols-2 gap-0.5">
                {g.items.map((n) => (
                  <li key={n.href}>
                    <A href={n.href} aria-current={isActive(n.href, path) ? 'page' : undefined} className={cx('flex h-10 items-center gap-2.5 rounded-control px-3 text-[13.5px]', isActive(n.href, path) ? 'bg-raised font-medium text-ink' : 'text-ink-2 hover:bg-raised')}>
                      <n.icon size={16} className="shrink-0 text-muted" /><span className="truncate">{n.label}</span>
                      {n.href === '/approvals' && pending > 0 && <span className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad-solid px-1 text-[10.5px] font-semibold text-white">{pending}</span>}
                    </A>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </Modal>
      <Palette open={palette} onClose={() => setPalette(false)} me={me} recents={recents} />
      <DomainLaunchHost />
      <CoolifyDomainHost />
      <Shortcuts open={keys} onClose={() => setKeys(false)} />
      <WardenMascot />
      <Toaster />
      <Prompts />
      <ChoicesHost />
    </div>
  );
}

// A load that failed with nothing to show: said once above the page, in the server's words, with Try again. Without
// this a page whose data never arrived would sit on its skeleton for ever (lib/api.ts reportLoad).
function LoadFailures() {
  const list = useLoadFailures();
  const [busy, setBusy] = useState(false);
  if (!list.length) return null;
  if (list.some((f) => f.signedOut)) {
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-tile border border-line-strong bg-surface px-4 py-3 text-[13.5px]">
        <TriangleAlert size={16} className="shrink-0 text-warn" /><span className="min-w-0 flex-1 text-ink-2">You’ve been signed out. Sign in again to carry on.</span>
        <Button size="sm" variant="primary" onClick={() => location.reload()}>Sign in</Button>
      </div>
    );
  }
  const words = [...new Set(list.map((f) => f.message))];
  const retry = async () => { setBusy(true); try { await Promise.allSettled(list.map((f) => f.retry())); } finally { setBusy(false); } };
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-tile border border-line-strong bg-surface px-4 py-3 text-[13.5px]">
      <TriangleAlert size={16} className="shrink-0 text-warn" />
      <span className="min-w-0 flex-1 text-ink-2"><span className="font-medium text-ink">{list.length > 1 ? 'Some of this page didn’t load.' : 'Part of this page didn’t load.'}</span> {words.slice(0, 2).join(' ')}{words.length > 2 ? ` And ${words.length - 2} more.` : ''}</span>
      <Button size="sm" variant="secondary" loading={busy} icon={<RotateCw size={13} />} onClick={retry}>Try again</Button>
    </div>
  );
}

// A page that throws while it draws must not blank the whole app: the sidebar, the search and the way out stay, and the
// page says what happened. It resets when you go somewhere else (the key on it is the path).
class PageErrors extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('page crashed', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-lg py-20 text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-raised text-warn"><TriangleAlert size={20} /></span>
        <h1 className="mt-4 text-[18px] font-semibold tracking-[-0.02em] text-ink">This page hit a problem</h1>
        <p className="mt-1.5 text-[13.5px] text-muted">Nothing on your servers changed because of it. Try the page again; if it keeps happening, the message below helps whoever looks into it.</p>
        <pre className="mt-4 max-h-32 overflow-auto rounded-tile bg-raised px-3.5 py-2.5 text-left font-mono text-[12px] text-ink-2">{String(this.state.error.message || this.state.error)}</pre>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="primary" icon={<RotateCw size={14} />} onClick={() => this.setState({ error: null })}>Try again</Button>
          <Button variant="secondary" onClick={() => navigate('/')}>Go home</Button>
        </div>
      </div>
    );
  }
}

// a page that's still on its way: the shape of a title and a few cards, so nothing jumps when it lands
function PageLoading() {
  return (
    <div role="status" aria-label="Loading the page" className="space-y-6 pt-1">
      <div className="space-y-2.5"><Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-80 max-w-full" /></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><Skeleton className="h-36" /><Skeleton className="h-36" /><Skeleton className="h-36 max-md:hidden" /></div>
    </div>
  );
}

// The sidebar (desktop): every page, grouped. It folds to a rail of icons (⌘B, or the button at its top); a group
// folds when its label is clicked. Both are remembered. The group holding the page you're on is always open.
function Sidebar({ path, folded, setFolded, pending, hello }: { path: string; folded: boolean; setFolded: (f: boolean | ((was: boolean) => boolean)) => void; pending: number; hello: boolean }) {
  const [closed, setClosed] = useStored<string[]>('unit7-nav-closed', ['organize']);
  const here = activeItem(path)?.href;
  const link = (n: NavItem) => {
    const on = n.href === here;
    const count = n.href === '/approvals' ? pending : 0;
    return (
      <li key={n.href}>
        <A href={n.href} aria-current={on ? 'page' : undefined} title={`${n.label} · press g then ${n.key}`}
          className={cx('group relative flex h-8 items-center gap-2.5 rounded-control text-[13.5px] transition-colors duration-150', folded ? 'justify-center px-0' : 'px-2.5',
            on ? 'bg-surface font-medium text-ink shadow-soft ring-1 ring-line' : 'text-ink-2 hover:bg-raised hover:text-ink')}>
          <n.icon size={16} strokeWidth={on ? 2.1 : 1.8} className={cx('shrink-0', on ? 'text-blue-text' : 'text-muted group-hover:text-ink-2')} />
          {!folded && <span className="min-w-0 flex-1 truncate">{n.label}</span>}
          {folded && <span className="sr-only">{n.label}</span>}
          {count > 0 && (folded
            ? <span aria-hidden className="absolute right-2 top-1.5 size-2 rounded-full bg-bad-solid ring-2 ring-canvas" />
            : <span aria-label={`${count} waiting for you`} className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad-solid px-1 text-[10.5px] font-semibold text-white">{count}</span>)}
        </A>
      </li>
    );
  };
  return (
    <aside aria-label="Sidebar" className={cx('sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r border-line bg-canvas transition-[width] duration-200 ease-out-soft lg:flex', folded ? 'w-(--sidebar-rail)' : 'w-(--sidebar-w)')}>
      <div className={cx('flex h-14 shrink-0 items-center', folded ? 'justify-center' : 'justify-between pl-4 pr-2')}>
        {!folded && <A href="/" aria-label="Unit7, home" className="rounded-control"><Logo size={26} animate={hello} /></A>}
        <button type="button" onClick={() => setFolded((f) => !f)} aria-label={folded ? 'Open the sidebar (⌘B)' : 'Fold the sidebar (⌘B)'} aria-expanded={!folded} title={folded ? 'Open the sidebar · ⌘B' : 'Fold the sidebar · ⌘B'}
          className="grid size-8 place-items-center rounded-control text-muted transition hover:bg-raised hover:text-ink">
          {folded ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
      <nav aria-label="Main" className={cx('min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3', folded ? 'px-2.5' : 'px-2.5')}>
        {GROUPS.map((g) => {
          const open = folded || !g.label || !closed.includes(g.id) || g.items.some((n) => n.href === here);
          return (
            <div key={g.id} className={cx(g.label && (folded ? 'mt-2 border-t border-line pt-2' : 'mt-3.5'))}>
              {g.label && !folded && (
                <button type="button" aria-expanded={open} onClick={() => setClosed((c) => (c.includes(g.id) ? c.filter((x) => x !== g.id) : [...c, g.id]))}
                  className="flex h-7 w-full items-center gap-1 rounded-control px-2.5 text-left text-[11.5px] font-medium text-faint transition hover:text-ink-2">
                  <span className="flex-1">{g.label}</span>
                  <ChevronRight size={12} className={cx('transition-transform duration-150', open && 'rotate-90')} />
                </button>
              )}
              {open && <ul className="space-y-0.5">{g.items.map(link)}</ul>}
            </div>
          );
        })}
      </nav>
      <div className={cx('shrink-0 border-t border-line py-2.5', folded ? 'px-2.5' : 'px-2.5')}>
        <ul className="space-y-0.5">{FOOT.map(link)}</ul>
        {!folded && (
          <div className="mt-2 flex items-center gap-1 px-1">
            <a href={LINKS.repo} target="_blank" rel="noopener noreferrer" aria-label="Unit7 on GitHub" title="Unit7 on GitHub" className="grid size-8 place-items-center rounded-control text-muted transition hover:bg-raised hover:text-ink"><BrandLogo id="github" size={16} title="GitHub" /></a>
            <a href={LINKS.support} target="_blank" rel="noopener noreferrer" aria-label="Support Unit7: buy me a coffee" title="Support Unit7 · Buy me a coffee" className="grid size-8 place-items-center rounded-control text-muted transition hover:bg-raised hover:text-ink"><Coffee size={16} /></a>
            <span className="ml-auto pr-1.5 text-[11px] text-faint">Free and open source</span>
          </div>
        )}
      </div>
    </aside>
  );
}

// Where you are, at the top of the page: its group, the page, and the thing you opened ("Workspace › Servers › vps-01")
function Crumbs({ path, names }: { path: string; names: ReturnType<typeof useNames> }) {
  const item = activeItem(path);
  let m: Record<string, string> | null;
  const leaf = (m = match('/projects/:id/services/:sid', path)) ? [{ label: names.name(m.id) ?? 'Project', href: `/projects/${m.id}` }, { label: names.name(m.sid) ?? 'App' }]
    : (m = match('/projects/:id', path)) ? [{ label: names.name(m.id) ?? 'Project' }]
    : (m = match('/servers/:id/apps', path)) ? [{ label: names.name(m.id) ?? 'Server', href: `/servers/${m.id}` }, { label: 'Apps' }]
    : (m = match('/servers/:id', path)) ? [{ label: names.name(m.id) ?? 'Server' }]
    : (m = match('/email/:domain', path)) ? [{ label: 'Email', href: '/email' }, { label: m.domain! }]
    : path === '/email' ? [{ label: 'Email' }] : path === '/guide' ? [{ label: 'Start free' }] : path === '/help-now' ? [{ label: 'Help, something’s wrong' }] : [];
  if (!item && !leaf.length) return <span className="hidden lg:block" />;
  const parts: { label: string; href?: string }[] = [
    ...(item && groupOf(item.href)?.label ? [{ label: groupOf(item.href)!.label }] : []),
    ...(item ? [{ label: item.label, href: leaf.length ? item.href : undefined }] : []),
    ...leaf,
  ];
  return (
    <nav aria-label="Where you are" className="hidden min-w-0 items-center gap-1.5 text-[13px] lg:flex">
      {parts.map((p, i) => (
        <span key={`${p.label}-${i}`} className="flex min-w-0 items-center gap-1.5">
          {i > 0 && <ChevronRight size={12} aria-hidden className="shrink-0 text-faint" />}
          {p.href ? <A href={p.href} className="truncate rounded text-muted transition hover:text-ink">{p.label}</A>
            : <span aria-current={i === parts.length - 1 ? 'page' : undefined} className={cx('truncate', i === parts.length - 1 ? 'font-medium text-ink' : 'text-faint')}>{p.label}</span>}
        </span>
      ))}
    </nav>
  );
}

// The last few projects, servers and apps you opened, for ⌘K. Kept in this browser only; a thing that's gone (its
// name no longer resolves) drops off the list.
function useRecents(path: string, names: ReturnType<typeof useNames>): Recent[] {
  const [list, setList] = useStored<Recent[]>('unit7-recent', []);
  useEffect(() => {
    let m: Record<string, string> | null;
    const hit: Recent | undefined = (m = match('/projects/:id/services/:sid', path)) ? (names.name(m.sid) ? { href: path, label: `${names.name(m.sid)} · ${names.name(m.id) ?? ''}`.replace(/ · $/, ''), kind: 'app' } : undefined)
      : (m = match('/projects/:id', path)) ? (names.name(m.id) ? { href: path, label: names.name(m.id)!, kind: 'project' } : undefined)
      : (m = match('/servers/:id', path)) ? (names.name(m.id) ? { href: path, label: names.name(m.id)!, kind: 'server' } : undefined)
      : undefined;
    if (hit) setList((was) => (was[0]?.href === hit.href && was[0]?.label === hit.label ? was : [hit, ...was.filter((r) => r.href !== hit.href)].slice(0, 6)));
  }, [path, names]);
  return list;
}

function ThemeButton({ className }: { className?: string }) {
  const [t, set] = useTheme();
  const next: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
  const Icon = t === 'light' ? Sun : t === 'dark' ? Moon : SunMoon;
  const say: Record<Theme, string> = { system: 'match my computer', light: 'light', dark: 'dark' };
  return <button aria-label={`Theme: ${say[t]}. Switch to ${say[next[t]]}`} title={`Theme: ${say[t]} · click for ${say[next[t]]}`} onClick={() => set(next[t])} className={className}><Icon size={17} /></button>;
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-lime font-semibold text-lime-ink" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>;
}

// avatar + name: who you are, the organization switcher, theme, sign out (every page is in the sidebar now)
function UserMenu({ me, connected }: { me: Me; connected: boolean }) {
  const [open, setOpen] = useState(false);
  const [t, set] = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const path = usePath();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const switchTo = async (orgId: string) => { if (orgId === me.org.id) return; await api('/api/auth/switch-org', { body: { orgId } }); location.assign('/'); };
  const newOrg = async () => {
    setOpen(false);
    const taken = new Set(me.orgs.map((o) => o.name.toLowerCase()));
    const name = await promptDialog({ title: 'New organization', label: 'Name', placeholder: 'Acme', hint: 'Its own projects, servers and team. You can switch between them from this menu.', confirm: 'Create it',
      warn: (v) => (taken.has(v.toLowerCase()) ? `You already have an organization called “${v}”. Two with the same name are easy to mix up.` : undefined) });
    if (name) { await api('/api/orgs', { body: { name } }); location.assign('/'); }
  };
  const logout = async () => { await api('/api/auth/logout', { body: {} }); location.assign('/'); };
  const row = 'flex h-10 w-full items-center gap-3 rounded-control px-3 text-left text-[13.5px] text-ink-2 transition hover:bg-raised hover:text-ink';
  return (
    <div ref={box} className="relative">
      <button ref={btn} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        aria-label={`Account menu for ${me.user.name}. ${connected ? 'Live updates on' : 'Reconnecting'}`}
        className="flex h-10 items-center gap-2 rounded-full p-1 transition hover:bg-raised xl:pr-2.5">
        <span className="relative">
          <Avatar name={me.user.name} size={32} />
          <span title={connected ? 'Live' : 'Reconnecting…'} className={cx('absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-bg', connected ? 'bg-ok' : 'bg-warn-solid animate-working')} />
        </span>
        <span className="hidden max-w-[140px] truncate text-[14px] font-medium xl:block">{me.user.name}</span>
        <ChevronDown size={15} className={cx('hidden text-muted transition-transform xl:block', open && 'rotate-180')} />
      </button>
      {open && (
        <div role="menu" ref={menuOpened} onKeyDown={menuKeys} className="animate-pop absolute right-0 top-full z-40 mt-2 max-h-[calc(100dvh-96px)] w-[290px] origin-top-right overflow-y-auto overscroll-contain rounded-card border border-line bg-surface p-2 shadow-float">
          <div className="flex items-center gap-3 px-3 pb-3 pt-2">
            <Avatar name={me.user.name} size={40} />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-medium">{me.user.name}</p>
              <p className="truncate text-[12.5px] text-muted">{me.user.email}</p>
            </div>
          </div>
          <p className="flex items-center gap-2 px-3 pb-2 text-[12px] text-muted"><span className={cx('size-1.5 rounded-full', connected ? 'bg-ok' : 'bg-warn-solid')} />{connected ? 'Live updates on' : 'Reconnecting…'}</p>
          <div className="border-t border-line py-1.5">
            <p className="px-3 pb-1 pt-1.5 text-[11.5px] font-medium text-faint">Organization</p>
            {me.orgs.map((o) => (
              <button key={o.id} role="menuitemradio" aria-checked={o.id === me.org.id} onClick={() => switchTo(o.id)} className={row}>
                <span className="grid size-6 place-items-center rounded-lg bg-raised text-[11px] font-semibold text-ink-2">{o.name.slice(0, 1).toUpperCase()}</span>
                <span className="flex-1 truncate">{o.name}</span>{o.id === me.org.id && <Check size={15} className="text-blue-text" />}
              </button>
            ))}
            {me.canCreateOrg && <button role="menuitem" onClick={newOrg} className={cx(row, 'text-muted')}><Plus size={16} /> New organization</button>}
          </div>
          <div className="border-t border-line py-1.5">
            {FOOT.map((n) => <A key={n.href} href={n.href} role="menuitem" className={row}><n.icon size={16} /> {n.label}</A>)}
          </div>
          <div className="border-t border-line px-1 py-2">
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-full bg-raised p-1">
              {([['system', Monitor], ['light', Sun], ['dark', Moon]] as const).map(([v, I]) => (
                <button key={v} role="radio" aria-checked={t === v} onClick={() => set(v)}
                  className={cx('flex h-8 items-center justify-center gap-1.5 rounded-full text-[12.5px] capitalize transition', t === v ? 'bg-surface font-medium text-ink shadow-soft' : 'text-muted hover:text-ink')}>
                  <I size={14} />{v}
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-line pt-1.5">
            <button role="menuitem" onClick={logout} className={row}><LogOut size={16} /> Sign out</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ⌘K: jump anywhere, or ask. Whatever you type can always be asked ("Ask Unit7: …"), said with where you are, and
// the six things people ask most (deploy, domain, backup, restart, logs, roll back) come as whole sentences.
function Palette({ open, onClose, me, recents }: { open: boolean; onClose: () => void; me: Me; recents: Recent[] }) {
  const projects = useApi<any[]>(open ? '/api/graph' : null, { live: false });
  const [, set] = useTheme();
  const [q, setQ] = useState('');
  const path = usePath();
  const go = (href: string) => { onClose(); navigate(href); };
  useEffect(() => { if (open) setQ(''); }, [open]);
  // a native dialog: focus stays inside, the page behind can't be reached, Esc closes it, and focus goes back to
  // whatever opened it
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = box.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); d.querySelector('input')?.focus(); } // straight into the search box, not onto the frame
    if (!open && d.open) d.close();
  }, [open]);
  if (!open) return <dialog ref={box} className="hidden" />;
  const graph = projects.data as any;
  const { where, subject } = pageContext(path, graph);
  const sentence = askWords(q, where);
  const about = pageItem(path, graph); // the page's server, app or project rides along as a chip
  const ask = (text: string, send = false) => {
    onClose();
    if (text || about) askOnHome(text, { send: send && !!text, context: about && [about] });
    else { navigate('/'); setTimeout(() => document.getElementById('unit7-command')?.focus(), 50); }
  };
  const verbs = verbAsks(q, subject);
  // every app and database in every project, so a name typed here lands on its page
  const apps: { id: string; name: string; project: string; env: string; db: boolean; href: string }[] = (graph?.projects ?? []).flatMap((p: any) =>
    (p.environments ?? []).flatMap((e: any) => (e.services ?? []).map((sv: any) => ({ id: sv.id, name: sv.name, project: p.name, env: e.name, db: isDb(sv.kind), href: `/projects/${p.id}/services/${sv.id}` }))));
  const item = 'flex h-11 cursor-pointer items-center gap-3 rounded-control px-3 text-[14px] text-ink-2 data-[selected=true]:bg-raised data-[selected=true]:text-ink';
  const group = 'text-[11.5px] font-medium text-faint [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3';
  return (
    <dialog ref={box} aria-label="Search, jump or ask" onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={onClose} onClick={(e) => { if (e.target === box.current) onClose(); }}
      className="palette m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 px-4 pt-[12vh] outline-none">
      <Command label="Search and jump" className="mx-auto w-full max-w-[600px] overflow-hidden rounded-panel border border-line bg-surface text-ink shadow-float" 
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ask(sentence, !!sentence); } }}>
        <div className="flex items-center gap-3 border-b border-line px-5">
          <Search size={18} className="text-muted" />
          <Command.Input autoFocus value={q} onValueChange={setQ} placeholder={where ? `Search, or ask about ${where.name}…` : 'Search, or type what you want to do…'} className="h-14 w-full bg-transparent focus-visible:outline-none text-[15px] text-ink outline-none placeholder:text-faint" />
          <Kbd>esc</Kbd>
        </div>
        <Command.List className="max-h-[380px] overflow-y-auto p-2">
          {/* never a dead end: this row is always there, and says what it will ask */}
          <Command.Group heading="Ask Unit7" className={group} forceMount>
            <Command.Item forceMount value={`ask unit7 ${q}`} className={cx(item, 'h-auto min-h-11 py-2')} onSelect={() => ask(sentence)}>
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-blue text-white"><Sparkles size={14} /></span>
              <span className="line-clamp-2 min-w-0 flex-1">{q.trim() ? <>Ask Unit7: <span className="font-medium text-ink">“{sentence}”</span></> : where ? `Ask Unit7 about ${where.name}` : 'Ask Unit7 to do something'}</span>
            </Command.Item>
            {verbs.map((v) => (
              <Command.Item key={v.id} forceMount value={`verb ${v.id} ${q}`} className={cx(item, 'h-auto min-h-11 py-2')} onSelect={() => ask(v.text)}>
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-blue-soft text-blue-text"><ArrowRight size={14} /></span>
                <span className="line-clamp-2 min-w-0 flex-1">{v.text}</span>
              </Command.Item>
            ))}
          </Command.Group>
          {recents.length > 0 && !q.trim() && (
            <Command.Group heading="Recent" className={group}>
              {recents.map((r) => <Command.Item key={r.href} value={`recent ${r.label}`} className={item} onSelect={() => go(r.href)}><Clock size={16} /> {r.label}<span className="ml-auto text-[12px] capitalize text-faint">{r.kind}</span></Command.Item>)}
            </Command.Group>
          )}
          <Command.Group heading="Go to" className={group}>
            {ALL_NAV.map((n) => <Command.Item key={n.href} className={item} onSelect={() => go(n.href)}><n.icon size={16} /> {n.label}<span className="ml-auto flex gap-1"><Kbd>g</Kbd><Kbd>{n.key}</Kbd></span></Command.Item>)}
          </Command.Group>
          {graph?.projects?.length > 0 && (
            <Command.Group heading="Projects" className={group}>
              {graph.projects.map((p: any) => <Command.Item key={p.id} value={`project ${p.name}`} className={item} onSelect={() => go(`/projects/${p.id}`)}><FolderKanban size={16} /> {p.name}</Command.Item>)}
            </Command.Group>
          )}
          {apps.length > 0 && (
            <Command.Group heading="Apps and databases" className={group}>
              {apps.map((a) => <Command.Item key={a.id} value={`app database ${a.name} ${a.project} ${a.env}`} className={item} onSelect={() => go(a.href)}>{a.db ? <Database size={16} /> : <Box size={16} />} {a.name} <span className="text-faint">{a.project} · {a.env}</span></Command.Item>)}
            </Command.Group>
          )}
          {graph?.servers?.length > 0 && (
            <Command.Group heading="Servers" className={group}>
              {graph.servers.map((s: any) => <Command.Item key={s.id} value={`server ${s.name} ${s.host}`} className={item} onSelect={() => go(`/servers/${s.id}`)}><Server size={16} /> {s.name} <span className="text-faint">{s.host}</span></Command.Item>)}
            </Command.Group>
          )}
          <Command.Group heading="Actions" className={group}>
            <Command.Item value="help something is wrong emergency panic down broken" className={item} onSelect={() => go('/help-now')}><LifeBuoy size={16} /> Help, something’s wrong</Command.Item>
            <Command.Item value="check my servers is everything ok check-up" className={item} onSelect={() => go('/checkup?run=1')}><Stethoscope size={16} /> Run a Check-up</Command.Item>
            <Command.Item value="protect everything now safety net copy backup" className={item} onSelect={() => go('/protect')}><ShieldHalf size={16} /> Protect everything now</Command.Item>
            <Command.Item className={item} onSelect={() => go('/projects?new=1')}><Plus size={16} /> New project</Command.Item>
            <Command.Item className={item} onSelect={() => go('/servers?new=1')}><Plus size={16} /> Connect a server</Command.Item>
            <Command.Item className={item} onSelect={() => go('/connections')}><Plug size={16} /> Connect Hostinger, GitHub, an AI model…</Command.Item>
            <Command.Item value="get a domain buy connect a domain" className={item} onSelect={() => { onClose(); openDomainLaunch(); }}><Globe2 size={16} /> Get a domain, or connect one you have</Command.Item>
            <Command.Item value="email inbox hello forward send spf dkim dmarc domain" className={item} onSelect={() => go('/email')}><Mail size={16} /> Email for a domain: sending and forwards</Command.Item>
            <Command.Item value="routines schedule every week" className={item} onSelect={() => go('/routines')}><Repeat size={16} /> Routines: things Unit7 does on a schedule</Command.Item>
            <Command.Item value="start free plans free tier cheapest vercel supabase firebase domain email database" className={item} onSelect={() => go('/guide')}><PiggyBank size={16} /> Start free: what each service gives you for $0</Command.Item>
            <Command.Item className={item} onSelect={() => { set('light'); onClose(); }}><Sun size={16} /> Light theme</Command.Item>
            <Command.Item className={item} onSelect={() => { set('dark'); onClose(); }}><Moon size={16} /> Dark theme</Command.Item>
            <Command.Item className={item} onSelect={() => { set('system'); onClose(); }}><Monitor size={16} /> System theme</Command.Item>
            <Command.Item className={item} onSelect={async () => { await api('/api/auth/logout', { body: {} }); location.assign('/'); }}><LogOut size={16} /> Sign out ({me.user.email})</Command.Item>
          </Command.Group>
        </Command.List>
        <div className="hidden items-center gap-4 border-t border-line px-5 py-2.5 text-[12px] text-muted sm:flex">
          <span className="inline-flex items-center gap-1.5"><Kbd>↵</Kbd>open</span>
          <span className="inline-flex items-center gap-1.5"><Kbd>⌘</Kbd><Kbd>↵</Kbd>ask now</span>
          <span className="ml-auto inline-flex items-center gap-1.5"><Kbd>?</Kbd>all shortcuts</span>
        </div>
      </Command>
    </dialog>
  );
}

// where you are, for the palette: "On srv-1", "For shop, Staging", "For web in shop"
function pageContext(path: string, graph: any): { where?: { prefix: string; name: string }; subject?: string } {
  if (!graph) return {};
  let m: Record<string, string> | null;
  const project = (id?: string) => graph.projects?.find((p: any) => p.id === id);
  if ((m = match('/servers/:id', path))) { const s = graph.servers?.find((x: any) => x.id === m!.id); return s ? { where: { prefix: `On ${s.name}`, name: s.name }, subject: s.name } : {}; }
  if ((m = match('/projects/:id/services/:sid', path))) {
    const p = project(m.id), svc = p?.environments?.flatMap((e: any) => e.services ?? []).find((x: any) => x.id === m!.sid);
    return svc ? { where: { prefix: `For ${svc.name} in ${p.name}`, name: svc.name }, subject: `${svc.name} in ${p.name}` } : {};
  }
  if ((m = match('/projects/:id', path))) {
    const p = project(m.id);
    if (!p) return {};
    const envs = p.environments ?? [];
    const env = envs.find((e: any) => e.id === new URLSearchParams(location.search).get('env')) ?? envs.find((e: any) => e.kind === 'production');
    return { where: { prefix: `For ${p.name}${env ? `, ${env.name}` : ''}`, name: p.name }, subject: env ? `${p.name} in ${env.name}` : p.name };
  }
  return {};
}

// what the page is about, as a context chip for the ask: its server, app (or database) or project
function pageItem(path: string, graph: any): { kind: 'server' | 'project' | 'app' | 'database'; id: string; name: string } | undefined {
  if (!graph) return undefined;
  let m: Record<string, string> | null;
  if ((m = match('/servers/:id', path))) { const s = graph.servers?.find((x: any) => x.id === m!.id); return s && { kind: 'server', id: s.id, name: s.name }; }
  if ((m = match('/projects/:id/services/:sid', path))) {
    const svc = graph.projects?.flatMap((p: any) => p.environments ?? []).flatMap((e: any) => e.services ?? []).find((x: any) => x.id === m!.sid);
    return svc && { kind: isDb(svc.kind) ? 'database' : 'app', id: svc.id, name: svc.name };
  }
  if ((m = match('/projects/:id', path))) { const p = graph.projects?.find((x: any) => x.id === m!.id); return p && { kind: 'project', id: p.id, name: p.name }; }
  return undefined;
}

// "?" shows every shortcut
function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  const row = (keys: ReactNode, what: string) => <li key={what} className="flex items-center justify-between gap-4 py-2 text-[13.5px]"><span className="text-ink-2">{what}</span><span className="flex shrink-0 gap-1">{keys}</span></li>;
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts">
      <ul className="divide-y divide-line">
        {row(<><Kbd>⌘</Kbd><Kbd>K</Kbd></>, 'Search, jump, or ask anything')}
        {row(<><Kbd>⌘</Kbd><Kbd>↵</Kbd></>, 'Ask straight away (in ⌘K)')}
        {row(<><Kbd>⌘</Kbd><Kbd>B</Kbd></>, 'Fold or open the sidebar')}
        {row(<Kbd>/</Kbd>, 'Ask Unit7 (on Home)')}
        {row(<Kbd>esc</Kbd>, 'Close, or stop Unit7 on Home')}
        {row(<Kbd>?</Kbd>, 'This list')}
      </ul>
      <p className="mb-1 mt-4 text-[12px] font-medium text-faint">Go to: press <Kbd>g</Kbd> then</p>
      <ul className="grid grid-cols-2 gap-x-6">
        {ALL_NAV.map((n) => <li key={n.href} className="flex items-center justify-between py-1.5 text-[13.5px] text-ink-2">{n.label}<Kbd>{n.key}</Kbd></li>)}
      </ul>
    </Dialog>
  );
}

// The tab says where you are, "(1)" while something waits for your OK, and its icon gets a red dot when something
// needs you (lime while your AI works on something), for when Unit7 sits in a background tab.
function useTabTitle(path: string, pending: number) {
  const names = useNames();
  const [working, setWorking] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = onLive((e) => {
      if (e.type === 'agent.done') { clearTimeout(t); setWorking(false); }
      else if (/^agent\.(message|claimed|queued)$/.test(e.type)) { setWorking(true); clearTimeout(t); t = setTimeout(() => setWorking(false), 120_000); }
    });
    return () => { off(); clearTimeout(t); };
  }, []);
  useEffect(() => {
    let m: Record<string, string> | null;
    const label = path === '/' ? 'Home'
      : (m = match('/projects/:id/services/:sid', path)) ? [names.name(m.sid), names.name(m.id)].filter(Boolean).join(' · ') || 'App'
      : (m = match('/projects/:id', path)) ? names.name(m.id) ?? 'Project'
      : (m = match('/servers/:id', path)) ? names.name(m.id) ?? 'Server'
      : (m = match('/servers/:id/apps', path)) ? `Apps on ${names.name(m.id) ?? 'a server'}`
      : path === '/guide' ? 'Start free'
      : path === '/vault' ? 'Connections'
      : path === '/help-now' ? 'Help now' : path.startsWith('/email') ? 'Email'
      : activeItem(path)?.label;
    document.title = `${pending ? `(${pending}) ` : ''}${label ? `${label} · ` : ''}Unit7`;
  }, [path, pending, names]);
  useEffect(() => {
    const want = pending ? '/favicon-alert.svg' : working ? '/favicon-busy.svg' : null;
    let link = document.getElementById('unit7-live-icon') as HTMLLinkElement | null;
    if (!want) { link?.remove(); return; }
    if (!link) { link = Object.assign(document.createElement('link'), { id: 'unit7-live-icon', rel: 'icon', type: 'image/svg+xml' }); document.head.append(link); }
    link.href = want;
  }, [pending, working]);
}
