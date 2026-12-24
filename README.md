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

Then open http://localhost:3000. Every shared part in today's colours is at http://localhost:3000/kit (only in the demo). The stats show 152 made-up players, sent by a pretend game server that signs its requests like the oStats plugin and also applies changed settings.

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
| `src/lib/applications/form.ts` | What an application form is and every check of its answers, the same in the browser and on the server |
| `src/lib/components/<area>/` | Parts of pages only one area needs |
| `src/lib/pictures/` | Pictures drawn by code |
| `src/lib/server/core/` | What every area uses: settings, database, people, logins, rights, jobs, heads |
| `src/lib/server/stats/`, `src/lib/stats/` | The stats: logic, and components, types and value formats for their pages |
| `src/lib/format.ts` | Numbers and dates in the reader's language |
| `src/lib/server/applications/` | Applications: `forms`, `sending`, `pictures`, `names` (checks with Mojang), `keeping` (retention, download, deletion) |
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
- If an area can't start, it is off and the others keep working; its pages answer 503, and accounts can't be downloaded or deleted until it is back, because its part would be missing. If the database is away, the start page still works and the site tries again.
- An area reads its own settings in its `config.ts`, with `Env` from `core/config.ts`.
- Logic is plain TypeScript without SvelteKit, so `npm test` runs it directly.

## Stats

The game server publishes, the website shows. The oStats plugin sends signed documents to `/api/server/publish` (profiles, boards, the catalog of stats, community goals, and the settings of connected accounts) and asks `/api/server/poll` every few seconds for settings changed here. Its requests carry no Origin: they are signed with `OSTATS_SECRET` (HMAC-SHA256), at most five minutes old and valid once, and the answers are signed too. The plugin filters before it sends, so players who hide from the website never reach it.

- **On the game server**, in `plugins/oStats/config.yml`, section `website`: `enabled: true`, `url` (this site), then copy its `secret` into `OSTATS_SECRET` here. `/profile status` shows whether it works.
- **Nothing here needs a backup**, except who has which Minecraft account (in the core's tables): the plugin sends everything again.
- **Item icons** in the lists on a profile are Mojang's and not in this repository. Take them from your own game, then build: `npm run icons -- ~/.minecraft/versions/<version>/<version>.jar`.
- **Tests** talk to the site through `scripts/plugin.ts`, which signs and splits requests like the plugin's Java code without using the website's.

| `/profile status` says | Reason |
|---|---|
| "refused the signature" | The secrets differ, or a clock is off by more than five minutes |
| "isn't signed by the oStats website" | Another site answers at `website.url`, or this one can't work: `OSTATS_SECRET` is not set, or the database is away |

## Applications

Someone applies at `/apply/<form>` after logging in with Discord. Answers are saved while they type. Sending needs them to be on our Discord server (the bot asks); if they aren't, or Discord doesn't answer, the answers stay saved. The Minecraft name is checked with Mojang; if Mojang is away, the check happens later. The result and "take back" are in My account.

A new installation has one closed form, "Join M4U".

| Data | Kept |
|---|---|
| Taken back | 7 days |
| Unfinished forms and their pictures | 30 days after the last change |

Pictures are decoded and written again, so location data and hidden content are gone. They are in `DATA_DIR/applications`; back that folder up together with the database.

## Development

| Command | What |
|---|---|
| `npm run dev` | The site with changes shown at once |
| `npm run check` | Types and components |
| `npm test` | Logic, colours, texts, the look |
| `npm run icons -- <client jar>` | Item icons for the lists on profiles |
| `npm run e2e` | Browser tests; needs `npm run build` and Chrome. `SHOTS=shots` keeps pictures |

`TEST_MARIADB=mysql://…` runs the database tests on MariaDB too, as CI does.

Settings are explained in [.env.example](.env.example).
