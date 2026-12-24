# The o-net kit

Everything more than one area of the website uses: colours, sizes, the ground, all common parts, the page frame, icons, the logo and player heads. Rules for using it: the skill `onet-web-guidelines` in the o-net project.

`npm test` fails when a file here was changed without a new version, when a colour is written anywhere but in `colours.ts`, or when the site brings its own fonts, sizes or shadows or restyles a shared part.

| File | What |
|---|---|
| `colours.ts` | **The five base colours**, and how all others are calculated from them |
| `colours.css`, `colours.json`, `static/favicon.svg` | Written by `npm run colours`. Never edit them by hand. The JSON is for scripts and the Android app |
| `tokens.css` | Sizes, spaces, fonts, corners, durations |
| `base.css` | The ground: type, focus, reduced motion |
| `kit.css` | All shared parts. `/kit` in the demo shows them |
| `Shell.svelte`, `text.ts` | The frame: skip link, header, menu, display settings, footer |
| `logo.ts`, `Logo.svelte` | The logo, unchanged from the master file |
| `Head.svelte`, `Icon.svelte` | Player heads with a plain tile behind them; line icons |
| `check.ts`, `kit.json` | The check, the version and the fingerprint |

## Using it

- Use what is here before making something new. A part that a second area needs moves here.
- `src/styles/app.css` imports the kit first, then the areas' own styles.
- No new part, size or colour without Adrian's OK.

## Changing it

1. Change the files and look at `/kit` and the pages, light and dark, wide and at 390px.
2. `node src/lib/kit/check.ts --stamp <new version>`: a fix raises the last number, a new part the middle one, a change that needs work elsewhere the first one.
3. Note version and fingerprint in the project (`skills/onet-web-guidelines/SKILL.md`, section 2). When the colours change, the Android app needs the new `colours.json`.

## The look

- **Colours:** quiet paper and ink, one main colour for the main action and the selected thing. Gold marks first places, the flag colour marks warnings, success and error mark results. A colour never says something alone: a word or an icon says it too. Text has at least 4.5:1 contrast.
- **One filled button per page or panel.** Everything else is quiet (outline) or a link. Dangerous actions are always an outline, and deleting asks once more.
- **Icons** without words only in the header, each with its word as a tooltip and for screen readers.
- **Type:** Onest for everything. Jersey 10, the pixel face (`.figure`, `.numbered`), only for figures and one-word results. Sentence case everywhere: no capitals-only labels, no small label above a heading, no single coloured word in a headline.
- **Layout:** thin lines and space separate things, not cards. At most one `.panel` per page. No shadows, no gradients. No numbers, icons or statistics nobody asked for.
- **Motion** only answers something the person did. Nothing fades in by itself; "reduce motion" is respected.
- **Words:** a button names its action, and the message afterwards uses the same word. Errors say what is wrong and what to do; no "Oops", no exclamation marks, no apologies. German uses "du" and is written, not translated word by word. No "Welcome to", no emoji as icons, no arrows after links.
- **Everyone:** works at 360px, with the keyboard alone, with a screen reader, with larger text, light and dark. Public pages also work without JavaScript.
