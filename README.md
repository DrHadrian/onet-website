# o-net website

The website of o-net at `o-net.live`: start page, applications, stats, rules and the staff area, in English and German. It replaces the oStats website and onet-apply.

**Being built**, one pull request at a time. What works so far is in the [changelog](CHANGELOG.md).

## Trying it out

You need Node 22.18 or newer. No Docker, no accounts, also on Windows:

```sh
npm install
npm run build
npm run demo
```

Then open http://localhost:3000. Every shared part in today's colours is at http://localhost:3000/kit (only in the demo).

## Changing the colours

Everything follows five colours: light and dark, buttons, links, charts, the favicon, the browser's bar and link previews.

1. Change them in `BASE` at the top of `src/lib/kit/colours.ts`.
2. `npm run colours` writes all the files made from them.
3. `npm run build` and `npm run demo`, then look at `/kit` and the pages, light and dark.
4. `npm test`. It stops you when main colour, success and error look too much alike, also for colour-blind people. Text is moved by itself until it can be read.
5. `node src/lib/kit/check.ts --stamp <next version>` gives the kit its new version.

The logo keeps its own colours. It is in `src/lib/kit/logo.ts`, taken unchanged from the master file.

## Where things are

| Folder | What |
|---|---|
| `src/lib/kit/` | The look: colours, sizes, shared parts, the frame around every page. [Its README](src/lib/kit/README.md) has the rules |
| `src/lib/i18n/` | Every text, English and German side by side, one file per area |
| `src/lib/pictures/` | Pictures drawn by code |
| `src/lib/server/core/` | What every area uses: settings, requests, link preview |
| `src/routes/` | The pages. They only read the request, call the logic and show the result |
| `src/styles/` | Styles only one area needs |
| `test/` | Logic tests; `test/e2e/` are browser tests on the built site |

## Development

| Command | What |
|---|---|
| `npm run dev` | The site with changes shown at once |
| `npm run check` | Types and components |
| `npm test` | Logic, colours, texts, the look |
| `npm run e2e` | Browser tests; needs `npm run build` and Chrome. `SHOTS=shots` keeps pictures |

Settings are explained in [.env.example](.env.example).
