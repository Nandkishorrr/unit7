# Security audit, November 2026

What was looked at, what was found, what was fixed, and what is still open. Read the last section first if you only read one: it says what this audit did **not** cover.

This is not a claim that Unit7 is secure. It holds root keys to your servers. Read the code, pin a version, and keep it off the open internet unless you need it there.

## How it was done

- The code at `df61fd1` was read in four slices: the web and sign-in layer, the gate and the AI layer, the web app, and command execution (SSH, Docker, shell).
- Every finding below was checked against the code again before it was fixed, and each fix has a test that fails without it. The tests are in `test/transform-security.test.ts` and `test/transform-agent.test.ts`, named by finding.
- Nothing was tried against a real server or a real account. "Confirmed" means traced through the code and proven by a test on a test database.
- `npm audit` went from 4 moderate advisories to 0.

## Findings that were fixed

| ID | Severity | What was wrong | Where | The fix | Test |
|---|---|---|---|---|---|
| S-10 | Critical | The reader that decides whether a server command "only reads" could be fooled. A read needs no approval, even for a look-only key, so a command it misread ran as root. Two ways were found: a shell function named like a harmless program, and an option before a sub-command whose value looked like a harmless sub-command. | `src/discovery/actions.ts` | The reader now refuses what it doesn't model. A function definition or a stray `{ }` block is "can't be read safely". An option it doesn't know, in front of a sub-command, means the command can't be called a read or a small change. Both wait for a person. | S-10 |
| S-02 | High | Anyone signed in, even invited to look only, could make a new organization and become its owner. | `src/server/http.ts` `POST /api/orgs` | Only the person who set Unit7 up can make one (or anyone, with `UNIT7_OPEN_SIGNUP=1`). | S-02 |
| S-03 | High | "On this computer" was judged by the connection alone. Behind a proxy or tunnel on the same machine every visitor looked local, so any admin of any organization could pack a folder from the host, take the host's GitHub and cloud CLI sign-ins, write into the host's AI app settings, or open Terminal. | `http.ts` `local()`, `/api/live/folder`, `/api/local/*`, `/api/connect/*/cli`, `/api/agents/*`, `/api/agent/brain`, `/api/agent/setup` | Local now also needs a loopback Host name, no forwarding headers, and no published `UNIT7_URL`. These routes are for the person who set Unit7 up, whatever role someone else holds. | S-03 (two tests) |
| S-05 | High | A pasted "key" that only said "use this computer's cloud sign-in" was honoured, so a pasted key could borrow the host's gcloud, AWS or Azure sign-in. | `src/connectors/aws.ts`, `google.ts`, `azure.ts`, `src/tools/core.ts` | Such a marker counts only when the one-click sign-in stored it. Pasted, it's refused as a bad key, and one stored earlier is no longer honoured. | S-05 |
| S-06 | High | `account.connect` stored any extra fields the caller sent, including where the secret lives and who approves from a phone. A developer could name themselves a phone approver, or point an account at another secret. | `src/tools/core.ts` | Extra fields are an allow-list per provider (only Coolify has any), each checked. The secret's address is always Unit7's own. | S-06 |
| S-01 | Medium | The web framework (hono 4.13.13) had published advisories about wildcard middleware being skipped for odd paths. Unit7's Host check, cross-site check and sign-in are wildcard middleware. | `package.json` | hono 4.13.23, @hono/node-server 2.1.11. The guard tests pass on the old version too, so this was not shown to be exploitable here; it's fixed by version and now guarded. | S-01 (three tests) |
| S-04 | Medium | The folder check for "pick a folder on this computer" allowed `~/.ssh`, `~/.aws`, `/etc`, folders inside Unit7's own data, and links to any of them. | `src/connectors/folder.ts` | The real path is checked. Hidden folders under home, the Mac's Library, system folders and anything inside Unit7's data are refused. | S-04 |
| S-07 | Medium | A webhook alert link was never checked, so Unit7 would POST to a cloud metadata address on connect and on every alert, and follow redirects. | `src/tools/alerts.ts`, `src/sentinel/notify.ts`, `src/netguard.ts` | One `safeFetch`: http or https only, the name resolved and checked, no redirect followed. Used for webhook checks and every alert sent. | S-07 |
| S-08 | Medium | Two sign-ups racing on a new install could both become owners. A new Unit7 reachable from a network belonged to whoever found it first. | `src/auth.ts`, `http.ts` | The "first account" check is inside the same transaction. A Unit7 that listens beyond loopback, or is published at `UNIT7_URL`, asks for a setup code it prints at start (or `UNIT7_SETUP_CODE`). On your own computer there is no code. | S-08 (two tests) |
| S-11 | Medium | Over MCP, a key given a person's role acted as a person: autonomy, approvals, the pause and "ask a person" didn't apply. | `src/mcp/server.ts` | Whatever speaks MCP is an AI to the gate. The audit trail names it as one. | S-11 |
| S-14 | Medium | A routine written as a question is answered by a model, and that model's deletes skipped the 48-hour hold that every other AI's delete waits. | `src/tools/routines.ts`, `src/ops/index.ts` | The model answering a routine has its own label and gets no exemption. A person's saved step keeps it. | S-14 |
| S-15 | Medium | Warden's "look only" investigations were look-only in words: the brain ran with every tool. What tools return (logs, file contents) went to the built-in model unfenced. | `src/agent/escalate.ts`, `src/sentinel/watcher.ts`, `src/agent/brain.ts` | Those investigations run with a look-only role, at the gate. Every tool result is fenced as data, the way Seven already did it. | transform-agent: fencing, look-only (three tests) |
| S-09 | Low | `limit=-1` returned a whole table; `limit=abc` was a crash. | `http.ts` `/api/audit`, `/api/events` | 1 to 500, 100 by default. | S-09 |
| S-12 | Low | At Observe, an AI could still write bookkeeping (projects, environments, memories). | `src/policy.ts` | Observe is checked first. | S-12 |
| S-13 | Low | A waiting approval showed its input raw to every key, and the reason went to a phone with the literal command. A password typed into a command went along. | `src/tools/runtime.ts` | What is shown and sent has secrets taken out. The stored copy, which is what runs, is untouched. | S-13 |
| S-16 | Low | While a Claude Code holds one of Seven's shifts its key can only look, but only over MCP: the same key had full tools on the REST route. | `src/mcp/server.ts`, `http.ts` | The limit is applied on both. | covered by the existing shift tests |
| S-17 | Low | Models are told to "dry run first", but nothing they could send made a dry run: the word was dropped and the tool ran for real. | `src/agent/brain.ts`, `src/mcp/server.ts` | `dryRun: true` beside a tool's arguments is passed to the gate, for the built-in assistant and over MCP. | transform-agent: dry run; MCP test |
| S-18 | Low | A chat step card kept a tool's sensitive inputs in plain text, and what a person typed went to the model as typed. | `src/agent/brain.ts` | Sensitive fields show as `[sensitive]` on the card. Anything that looks like a secret is taken out of the message before it's sent. | transform-agent: step card |
| S-19 | Low | Behind a trusted proxy the rate limit keyed on the address the client typed. At 50,000 keys every limit was reset at once. | `http.ts` | The proxy's own entry is used. The oldest keys are dropped, never all. | read, no test |
| S-20 | Low | CI actions were pinned to tags, which can be moved. Nothing checked the packages for known holes. | `.github/workflows/` | Actions are pinned to commits. A weekly `audit` workflow runs `npm audit`. CI also builds the web app. | n/a |
| S-21 | Low | A provider's name went into a logo's `<title>` as markup. | `web/src/brand/BrandLogo.tsx` | It's escaped. | read, no test |
| S-22 | Low | A route's crash was written to the log file unredacted. | `http.ts` | It passes the same secret scrubber as everything else. | read, no test |

Two existing tests were changed on purpose, because the behaviour changed: `test/subscription.test.ts` (a teammate now gets "not from here" instead of "taken" when asking for the host's Claude sign-in) and `test/clouds-fakes.ts` (test accounts that stand in for a CLI sign-in are now stored the way the real one-click sign-in stores them).

## Open, with what limits the risk today

| ID | Severity | What | Why it's still open | What limits it |
|---|---|---|---|---|
| O-2 | Low | Uploads that are never used are never deleted, so a key that may upload can fill the disk. | Deleting by age could remove a source a redeploy needs. It needs a "is this referenced" check. | 100 MB each, 60 a minute per organization. |
| O-3 | Low | A tool that crashes returns its own error text to the caller. | Many tools use plain errors as the words a person reads. | The text passes the secret scrubber. |
| O-7 | Info | Control borders (inputs, the off switch) are fainter than the 3:1 contrast usually asked of them. | Raising it changes the look of every form, so it wasn't changed in this pass. | Focus rings and labels carry the meaning. |

## Closed after the audit (2026-11-27, second pass)

| ID | What was done | Test |
|---|---|---|
| O-1 | When a person approves, or a held delete's 48 hours end, Unit7 checks that whoever asked still has access: their membership in the organization, and the key they used (not revoked, not expired). If not, the approval is closed as expired, or the held delete is cancelled with a warning, and nothing runs. | `test/core.test.ts` "O-1" |
| O-4 | A GitHub install link that carries no state of Unit7's connects nothing and writes no audit row; it just opens Connections. | `test/oneclick.test.ts` |
| O-5 | The takeover check, the framework version probe (including the script it reads from the page, which had no check before), the outside heartbeat (now checked on every ping, not only when it was set), cloud API calls and event webhooks all go through `safeFetch`. It can follow a redirect when asked, checking every hop the same way, at most five. Still open: the name is resolved again by `fetch` itself, so a name that changes its answer between the check and the connection can slip through; pinning needs a custom dispatcher. | `test/transform-security.test.ts` "O-5" |
| O-1 (replay) | If the gate refuses an approved action after the yes (Autopilot paused since, a rule added), the approval is closed with the reason, not left "approved" to run later. The same goes for a held delete when its wait ends. | `test/core.test.ts` "O-1" |
| O-6 | The scrubber hides a URL password that contains `/` (up to the last `@` before a space or quote, so it can hide a little too much, never too little), a `Basic` Authorization header, and every known value also as base64, URL-safe base64 and URL-encoded. | `test/transform-security.test.ts` "O-6" |
| — | O-2 and O-3 stay open on purpose: deleting unused uploads by age could remove a source a redeploy needs, and hiding every tool's crash text would blank the plain messages many tools give people. Both need a design decision first. | |


## What this audit did not cover

- **Command execution, SSH and Docker were only partly audited.** That review was cut short by the AI model's own safety filter after it reported the two problems fixed as S-10. Not reviewed: the rest of the command reader's rules, SSH host key handling, the flags Unit7 starts containers with, the file tools' path handling, and how repository addresses reach `git`. This is the most security-critical part of Unit7 and it needs an independent review by a person. Until then, treat a look-only key as able to run reads Unit7 hasn't proven are only reads, and keep AI keys at agent role.
- The per-tool masking of what an AI may read from a database (`src/tools/datamask.ts`, `data.ts`, `supabase.ts`).
- Each tool's own risk, tier and dry-run plan, beyond samples.
- How the web app draws text an assistant wrote.
- Anything on a real server or a real provider account.
