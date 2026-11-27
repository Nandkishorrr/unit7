# Unit7 transformation plan, November 2026

What Unit7 was when this started, what changed, and what's left. Each line in the checklist is either done and tested, or says plainly that it isn't.

Related: [SECURITY_AUDIT.md](SECURITY_AUDIT.md) · [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) · [AI_ASSISTANT.md](AI_ASSISTANT.md)

## Where it started (`df61fd1`)

**What it is.** One Node 24 process running TypeScript directly, one SQLite file, a React web app, a CLI and an MCP server. All of them drive the same 539 tools through one gate (`src/tools/runtime.ts`, rules in `src/policy.ts`).

| | |
|---|---|
| Server code | about 57,000 lines in `src/` |
| Web app | about 33,000 lines in `web/src/`, about 37 routes |
| Tests | 169 files, about 39,000 lines |
| Tools | 539, of which 117 are people-only in some or all cases |

**Baseline checks, on this Mac (Node 24.20.0, Docker running):**

| Check | Result |
|---|---|
| Type check | Passed |
| Web build | Passed. One 2,270 kB file (663 kB gzip) |
| Lint | No lint script exists |
| Tests | 1,711 tests. 1,686 passed, 5 failed, 20 skipped |
| `npm audit` | 4 moderate (hono, @hono/node-server, and two that depend on them) |

The 5 failures were Unit7's own "keep 15% of the disk free" rule refusing test backups on a 1 TB disk that had 120 GB free. That was a real problem, not a test problem, and it's fixed (R-01 below). CI on Linux was green at this commit.

**What was already strong.** One gate for every caller. Approvals sealed and single-use. People-only actions. Secrets as references. A careful web layer (Host allow-list, cross-site checks, a session that needs a cookie and a page-held value). Plain-words UI with real attention to detail, native dialogs, reduced motion handled. Honest LIMITS, TRUST and ACCIDENTS pages.

**What was weak.**
- Security: see the audit. Five high or critical findings, all on the edges of the gate, not in it.
- Navigation: 7 pages in a top bar, 21 hidden in the account menu.
- Design: 23 hand-typed corner sizes, every surface a large rounded card.
- Assistant: all 539 tools sent on every step; results unfenced; no retry or timeout; "dry run" ran for real.
- Web app: no error boundary, a failed load showed a skeleton for ever, one large bundle.
- No lint, no dependency check in CI.

## What already existed (so it wasn't rebuilt)

Most "new feature" ideas were already in the product. They were checked, not duplicated.

| Idea | Already there as |
|---|---|
| Timeline of changes | Activity, Changes (`story.timeline`), per-server and per-project timelines |
| Change impact before acting | Approval cards ("It will… To undo…"), `part.impact`, dry runs |
| Dependency map | Map, in three views |
| AI incident investigation | Investigations, `story.replay`, Help now |
| Deploy health and rollback | Health gate, auto-rollback, deploy watch |
| Drift | Security baseline, fleet care, upkeep |
| Costs | Costs, cloud bills, spend brake |
| Backup confidence | Safety Net: Proven, Protected, Weak, Unprotected |
| Command palette | `⌘K` (improved in this pass) |
| Onboarding | Get started on Home, Start free |
| Notification quality | One alert per thing per 10 minutes, quiet hours, "probably noise", snooze |

Not there, and not built in this pass: one page each for all deployments, all databases and all domains; an incident list; an alert history.

## Phases and status

| Phase | Status |
|---|---|
| 0. Discovery and baseline | Done |
| 1. Security and reliability audit | Done for three of four slices. Command execution only partly (see the audit) |
| 2. Product and UX strategy | Done: the new navigation, written up in DESIGN_SYSTEM.md |
| 3. Design system | Done: tokens, corner scale, shared component fixes |
| 4. Application redesign | Shell and shared layer done. Individual pages follow the tokens; they were not each redesigned by hand |
| 5. Operations experience | Not started as its own phase |
| 6. AI assistant | Core loop reworked and tested with a stand-in model. Not run on a live model |
| 7. New features | Palette upgrades only. See "Not built" |
| 8. Integration and refactoring | Done for what changed |
| 9. Testing and security validation | 30 new tests. Full suite run before each push |
| 10. Performance and accessibility | First-load JavaScript down 31%. Shared-layer accessibility fixes |
| 11. Documentation | Done: this file and the three beside it, README and TRUST updated |
| 12. Final QA | Browser check of the shell in both themes, desktop and phone. Not every page |

## Checklist

### Security (details and tests in SECURITY_AUDIT.md)
- [x] S-01 web framework upgraded, `npm audit` clean
- [x] S-02 only the person who set Unit7 up can make an organization
- [x] S-03 "on this computer" can't be faked through a proxy; host actions are that person's alone
- [x] S-04 key and system folders can't be packed
- [x] S-05 a pasted key can't borrow the host's cloud sign-in
- [x] S-06 `account.connect` takes no settings from the caller
- [x] S-07 webhook alerts checked, redirects not followed
- [x] S-08 first account: no race, and a setup code on a reachable install
- [x] S-09 to S-22 (limits, Observe, approval redaction, MCP callers, routines, Warden look-only, dry runs, step cards, rate limits, CI, logo title, log)
- [x] S-10 the command reader refuses what it can't follow
- [ ] Command execution, SSH and Docker: full audit by a person
- [x] O-1 (approvals of people and keys that lost access), O-4, O-5 closed after the audit, with tests
- [x] O-1's replay part and O-6 closed, with tests
- [ ] O-2, O-3, O-7, and pinning the connection for O-5

### Reliability
- [x] R-01 the disk reserve for automatic backups stops at 50 GB (was 15% of any disk)
- [x] A page that crashes no longer blanks the app
- [x] A load that fails says so, with Try again
- [x] The live stream skips a broken line instead of stopping
- [x] One thing's data is never shown under another's address
- [x] Buttons can't be pressed twice: a button whose click returns a promise stays busy until it settles (`ui.tsx`), and 73 handlers that threw their promise away with `void` now return it. Three fast clicks on Sync now sent 3 syncs before, 1 now.
- [x] Forms send once: every form is a shared `Form` (`ui.tsx`) that ignores a second submit while the first runs, and its submit buttons rest meanwhile. Three quick sends of New project made one project.
- [x] The shared lists (clients, archived, in use), Products and the client panels say when a load fails, with Try again (`readTool` in `lib/api.ts`, `useTool` in `care/data.ts`)
- [x] The same for Activity's extras, the fleet fan and snoozed items; a fix batch says it inside its dialog

### Design and navigation
- [x] Sidebar with six groups, foldable, remembered
- [x] Breadcrumbs, skip link, `⌘B`
- [x] Phone: four tabs and an "Everything" sheet
- [x] Corner and colour tokens; 791 hand-typed values replaced
- [x] `⌘K`: recent things, apps and databases, a real dialog
- [x] Duplicate shortcut key fixed (Seven and Deep security both had `e`)
- [ ] Font sizes as tokens
- [x] Grids fit the room beside the sidebar instead of the window (Projects, Autopilot, the "who answers" card), and the ask box no longer covers Add context or cuts the picker short
- [x] README screenshots of the new look (7 of 9; the two server shots stay old until a demo server answers), and 5 of the website's 6 (the Coolify one, same reason)
- [ ] Pages redesigned one by one (Connections, Home, the server page first)
- [x] Dead files removed (`pages/Warden.tsx`, `Wiring.tsx`, `servers/Frames.tsx`)

### Accessibility
- [x] Palette is a dialog; small dialogs have a name
- [x] Hold-to-confirm works with a screen reader or a switch
- [x] Tabs answer arrow keys
- [x] A failed action is announced at once
- [x] The browser's bar follows the theme
- [x] Menus answer arrow keys, Home and End, and open with focus on the first item (`menuKeys` in `ui.tsx`); every `Select` must have a label (the type requires it, 24 were missing)
- [ ] Control border contrast (O-7, a decision)

### Assistant, MCP and CLI
- [x] A step carries about 70 tools, not 539 (14% to 17% of the text)
- [x] Results fenced as data; long ones cut cleanly
- [x] Retries and a two-minute limit
- [x] Dry runs reachable, built-in and over MCP
- [x] A richer starting picture: time, role, ids, status, what's waiting
- [x] MCP: titles and read-only or destructive hints; notifications never answered
- [ ] Tried on a live model
- [ ] Spend cap for the ask box
- [ ] Approvals reported back into the chat
- [ ] One instruction set for both brains
- [ ] CLI: not changed in this pass

### Performance
- [x] Pages load when first opened, then quietly in the background
- [x] First-load JavaScript: 2,270 kB to 1,555 kB (663 to 490 kB gzip)
- [x] The first screen no longer carries the logo set, the Activity and Help pages or the Connections page: logos load when first drawn, small shared helpers moved to `pages/ask.tsx` and `pages/who.tsx`. First load 1,652 kB to 1,280 kB (481 to 346 kB gzip)
- [x] `/api/graph` fetched once per page: `useApi` shares a load that's already on its way (Home: 8 requests before, 1 now); an explicit reload always fetches fresh

### Engineering
- [x] CI: actions pinned to commits, web build, weekly `npm audit`
- [ ] A lint step
- [x] `.nvmrc` matches `package.json` (24.22.1)

## Not built, and why

- **Deployments, Databases and Domains pages; an incident list; an alert inbox.** Each is real work that needs the founder's eye on what the page is for. Building five half-pages in one pass would have added the bloat this plan is meant to remove.
- **New animation libraries, a chart library, a table library.** Nothing in the app needed one. The app has no heavy dependency today and that's worth keeping.

## Next, in order

1. A person reviews command execution, SSH and Docker.
2. Try the assistant on a real model with the README's example requests. Tune the everyday tool list from what it reaches for.
3. ~~Close O-1 to O-5.~~ O-1, O-4 and O-5 done; O-2 and O-3 need a decision first.
4. Redesign Connections, Home and the server page by hand against DESIGN_SYSTEM.md.
5. One page each for deployments, databases and domains.
6. ~~Double-press and busy states~~ done.
7. Lint in CI.
