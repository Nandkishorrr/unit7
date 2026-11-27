# Unit7's design system

How the web app is put together, so a new page looks and behaves like the rest. The code is the source of truth: tokens in `web/src/styles.css`, components in `web/src/ui.tsx`, the shell in `web/src/App.tsx`.

## The idea

A calm control room. Light grey page, white surfaces, ink for weight, royal blue for the thing to do, lime to celebrate. One sidebar that holds everything. Hairline borders instead of heavy shadows. Motion only where it says something changed.

## Tokens

Everything a component needs has a name. Pages use the name (`bg-surface`, `rounded-card`, `text-muted`), never a raw value, so one change in `styles.css` reaches every screen.

| Kind | Names | Notes |
|---|---|---|
| Surfaces | `canvas` (sidebar), `bg` (page), `surface` (cards), `raised`, `sunken` | Both themes define all five. |
| Text | `ink`, `ink-2`, `muted`, `faint` | Four steps, strongest first. |
| Lines | `line`, `line-strong` | `line-strong` is for controls. |
| Action | `blue`, `blue-text`, `blue-soft` | One accent. |
| Status | `ok`, `warn`, `bad`, `info`, plus `ok-solid`, `warn-solid`, `bad-solid`, `warn-ink` | The `-solid` ones are fills; the plain ones are text. |
| Brand | `lime`, `lime-ink`, `lime-soft` | For "it worked" moments. |
| Corners | `rounded-control` 10px, `rounded-tile` 12px, `rounded-card` 16px, `rounded-panel` 20px | Buttons, chips and tabs stay pills. Avatars and dots stay round. |
| Shadows | `shadow-soft`, `shadow-lift`, `shadow-float` | Resting, hover, floating. |
| Layers | `--z-nav` 30, `--z-menu` 40, `--z-overlay` 50, `--z-toast` 60 | Pop-ups and toasts use the browser's top layer and need no number. |
| Timing | `--t-fast` 120ms, `--t-base` 200ms, `--t-slow` 380ms, easing `ease-out-soft` | Reduced motion turns all animation off. |
| Type | Geist Variable (text), JetBrains Mono Variable (code and ids) | Body is 14px. |

Before this pass the app had 23 different hand-typed corner sizes in about 780 places and a hard-coded amber in 41. They are now the four corner tokens and `warn-solid`.

Still hand-typed, and worth a later pass: font sizes (about 2,500 `text-[Npx]` uses over 30 sizes) and a few literal colours inside the Home hero, the server header and the mascot.

## The shell

- **Sidebar** (desktop): every page, in six groups. Workspace, Health, Security, Automation, History, Organize. A group folds when its label is clicked; the group holding the page you're on is always open. The whole sidebar folds to a rail of icons with `⌘B` or its button. Both are remembered in the browser.
- **Top bar**: where you are (group, page, the thing you opened), search, the approvals bell, theme, your account.
- **Phone**: four tabs (Home, Projects, Servers, Activity) and More, which opens every page as a sheet.
- **`⌘K`**: search, jump or ask. It lists recent things, every page, every project, server, app and database, and the common actions. It's a real dialog: focus stays inside and goes back where it was.
- **Keys**: `g` then a letter jumps to a page (the letter is on each sidebar item's tooltip), `?` lists them, `/` asks on Home.
- A "Skip to the page" link is the first thing a keyboard reaches.

Before this pass seven pages were in a top bar and twenty-one more were inside the account menu.

## Components

Use these before writing a new one. All are in `web/src/ui.tsx` unless it says otherwise.

| Need | Use |
|---|---|
| A button | `Button` (primary, dark, soft, secondary, ghost, danger; sm, md, lg; `loading`, `icon`) |
| Something the AI does | `AiButton` |
| A dangerous action | `HoldButton` (press and hold; two clicks with reduced motion, a screen reader or a switch) or `confirmDialog` |
| Text input | `Input`, `Textarea`, `Select` (give it a `label`), `SearchInput`, wrapped in `Field` |
| On or off | `Switch`, `SwitchRow` |
| A surface | `Card`, `CardHeader`, `Rows` |
| A page's top | `PageHeader` |
| Nothing here yet | `Empty` |
| Waiting | `Skeleton` |
| Status | `StatusMark` (with a word), `Badge`, `Dot` |
| A pop-up | `Modal` (centred; a sheet on phones). `Dialog` is the small one behind `promptDialog` and `confirmDialog`. |
| Details on hover | `HoverCard` |
| Tabs | `Tabs` (arrow keys, Home and End work) |
| Tell the person what happened | `toast`, or `act(tool, input, { success })` to run a tool and say the result |
| A menu | `Menu` in `web/src/pages/kit.tsx` |
| A provider's logo | `BrandLogo` in `web/src/brand/` |

## States every data view has

1. **Loading**: a `Skeleton` in the shape of what's coming.
2. **Empty**: `Empty`, saying what would be here and the one thing to do next.
3. **Failed**: don't draw "nothing here" for a load that failed. `useApi` and `useTool` report a load that failed with nothing to show, and the shell says so above the page with **Try again**. A page that shows its own error can pass `quiet: true`.
4. **Crashed**: a page that throws while drawing shows "This page hit a problem" inside the shell. The sidebar and search stay.

## Rules

- A button that runs something shows it's busy and can't be pressed twice.
- Never say it worked before it did. `CopyButton` says "Copied" only once the browser took it.
- A status is never colour alone: pair a dot with a word, or use `StatusMark`.
- Icons are Lucide, 16px in rows and 18px in bars. No emoji as icons.
- New animation needs a reason. Anything that moves must hold still under reduced motion (the global rule in `styles.css` does this for CSS animation).
- Plain words. Say what it does, not what it's called inside.
