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
| `src/lib/server/core/` | What every area uses: settings, database, people, logins, rights, jobs, heads |
| `src/lib/server/site.ts` | Puts the core and the areas together, and runs the work in the background |
| `src/lib/server/web.ts` | Helpers for pages: logged in, staff, refusals |
| `src/routes/` | The pages. They only read the request, call the logic and show the result |
| `src/styles/` | Styles only one area needs |
| `test/` | Logic tests; `test/e2e/` are browser tests on the built site |

## How the server is built

- **The core** (`core/`) knows people, logins, rights, jobs and the database, but no area.
- **An area** is a folder next to it. It uses the core, and another area only through that area's `index.ts`. Pages do the same. `test/structure.test.ts` fails otherwise.
- An area registers itself with an `Area` (in `core/core.ts`): what it keeps about someone, how to delete it, what to tidy up, whose heads it shows. So a person's download and deletion always cover everything.
- **Every area has its own tables**, `<prefix><area>_<table>`, and its own version number. A change raises `version` and adds a step.
- If an area can't start, it is off and the others keep working. If the database is away, the start page still works and the site tries again.
- Logic is plain TypeScript without SvelteKit, so `npm test` runs it directly.

## Development

| Command | What |
|---|---|
| `npm run dev` | The site with changes shown at once |
| `npm run check` | Types and components |
| `npm test` | Logic, colours, texts, the look |
| `npm run e2e` | Browser tests; needs `npm run build` and Chrome. `SHOTS=shots` keeps pictures |

`TEST_MARIADB=mysql://…` runs the database tests on MariaDB too, as CI does.

Settings are explained in [.env.example](.env.example).
