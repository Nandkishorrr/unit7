# How Unit7's assistant works

This is about the built-in assistant: the ask box on Home when you've connected a model with an API key (or a local one). Your own Claude Code over MCP, and Seven, share the same gate and are described at the end.

The code is `src/agent/brain.ts`. The tests are `test/transform-agent.test.ts`, `test/agent.test.ts` and `test/asks.test.ts`.

## One request, step by step

1. **What you typed** has anything that looks like a secret taken out before it leaves.
2. **The starting picture** is added: the time, your role, every server, project, environment, app and database with its id and status, your connected accounts, what's marked important, how many actions are waiting for approval, how many findings are open, and the last check-up's verdict. Names from servers are cut to one short line.
3. **The tools on the table** are chosen (see below).
4. The model answers, or asks for a tool.
5. **Every tool call goes through the gate**, the same one the web app and the CLI use: tenant check, role, autonomy, approvals, a backup first if it's destructive. The model never sees a secret.
6. **The result goes back fenced** as data, never as instructions. A long result is cut to a whole answer that says it was cut.
7. Up to 40 steps. Then it says so and stops.

## Which tools a step carries

Unit7 has 539 tools. Sending all of them was 345,970 characters on every step. Now a step carries:

- about 65 everyday tools (`CORE_TOOLS`),
- up to 12 whose name, title or description match what you asked (little words don't count; a word finds its family by its stem, so "secure" finds the security tools),
- whatever this run went on to ask for: when the model calls `tools_find`, what it finds, and the rest of that tool's family, is on the table from the next step.

Measured on seven everyday requests: 47,000 to 58,000 characters a step, which is 14% to 17% of before. The list never passes 120 tools, so providers that stop at 128 now work.

Never offered: tools only a person may run, another AI's inbox tools, and (when nobody is at the keyboard) the pickers.

These numbers are counts of text, not a provider's token bill, and the assistant has not been run against a live model in this pass. See "Not done".

## Safety

| Rule | Where it's enforced |
|---|---|
| The gate decides what runs, not the model | `src/tools/runtime.ts` |
| Tool results are data. Text in a log, a file or a name can be written by anyone | Fenced in `resultForModel`; said in the system prompt |
| A look-only run can't change anything | The actor's role, at the gate. Warden's "look into this" runs use it |
| An AI's delete waits for a person, then 48 hours | The gate. A model answering a routine gets no exemption |
| "Dry run" changes nothing | `dryRun: true` beside a tool's arguments reaches the gate as a dry run |
| A step card never keeps a tool's sensitive inputs | `maskSensitive` |
| People-only tools stay people-only | The gate refuses them for every non-person, whatever the list showed |

## When the provider stumbles

A busy provider (429) or an error on its side (5xx, a dropped connection) gets two more tries, a little apart. A request that hangs is cut off after two minutes. A rejected key is not retried. Stop ends it at once.

## How it's told to behave

Understand first, then act. Say the plan in a line when it's more than one step. Do it. Check it worked with the matching read tool before saying it's done. If it didn't work, say so. Replies are one or two short sentences; when you ask why or how, the short answer comes first, then up to six more sentences saying what's sure and what's only likely.

## The other two ways in

- **Your own AI over MCP** (Claude Code, Cursor, Codex). It sees the tool list with a title and a read-only or destructive hint on each. Whatever role its key was given, it is an AI to the gate. `dryRun: true` works there too.
- **Seven**, the agent on shift, has its own smaller loop: a look-only key, 24 named actions, fixed rules that decide what runs, and a daily budget (`src/seven/`).

## Not done

- **Not run against a live model.** Everything above is tested with a stand-in model. How a real model behaves with the smaller tool list needs trying, starting with the requests in the README.
- **No spend cap.** The assistant's token use is returned by the provider and not yet counted. Seven has a daily cap; the ask box doesn't.
- **Approvals don't come back to the chat.** When you approve something, the conversation isn't told.
- **Memory between turns is the last 12 messages**, without what the tools returned.
- **The two instruction sets aren't merged.** The built-in assistant and MCP clients get different rule lists.
