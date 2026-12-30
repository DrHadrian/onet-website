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

Then open http://localhost:3000. Every shared part in today's colours is at http://localhost:3000/kit (only in the demo). The stats show 152 made-up players, sent by a pretend game server that signs its requests like the oStats plugin and also applies changed settings. The made-up players have a plain tile instead of a head. Other Minecraft names you type, for example in the team, are looked up at the real Mojang and get their real head; without internet any name works.

**On a phone:** `npm run demo -- phone` also lets devices in your home network in and prints the address to type there. If Windows asks, allow private networks. If it picks the wrong address of your computer, set `DEMO_ADDRESS`.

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
| `src/lib/server/applications/` | Applications. Players: `forms`, `sending`, `pictures`, `names` (checks with Mojang). Staff: `review`, `results` (message and role), `blocks`, `whitelist` (with second accounts), `phones` and `pushes` (the app). `keeping`: retention, download, deletion |
| `src/lib/staff.ts` | The pages of the staff area and who sees them |
| `src/lib/server/content/` | The texts and pictures staff edit. `menu`: which build the modpack's main menu shows, and its JPEGs |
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
- If an area can't start, it is off and the others keep working; its pages answer 503, and accounts can't be downloaded or deleted until it is back, because its part would be missing (My account says so). If the database is away, the start page still works and the site tries again.
- An area reads its own settings in its `config.ts`, with `Env` from `core/config.ts`.
- An area adds its lines to "Connections" on the settings page with `health()`, and their words as `health.<name>` in the texts.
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

A new installation has one closed form, "Join M4U". Check it in the staff area under Forms, then open it there.

**Staff** see waiting applications oldest first and accept, reject (reason, message and note are optional), move to later, or comment. A decision can be undone for 10 seconds; only then the player gets the message, the role and the whitelist. With several votes needed, the others' votes show after your own. Nobody decides about themselves. An application keeps the questions it was sent with.

**Second accounts:** an accepted player can ask for up to three more Minecraft accounts, and staff allow or refuse them. They count only while the player is accepted.

**The staff app** (`onet-apply-android`) and **oNetwork's whitelist** use the interfaces in [docs/api.md](docs/api.md).

### Setting it up

1. **Discord Developer Portal:** OAuth2: add the redirect `<ORIGIN>/auth/callback`, copy client id and secret. Bot: copy the token, turn on **Server Members Intent**, invite it with the permission **Manage Roles**. On the server, drag its role above the role accepted players get.
2. Fill in `.env` ([.env.example](.env.example)). `OWNER_IDS` are Discord user ids.
3. Log in as an owner. **Settings** in the staff area shows which connections work and which Discord role may do what.

### Rights

| Right | Allows |
|---|---|
| See and comment | Read applications, comment, move to later, use the app |
| Decide | Also accept, reject, undo, open again, block, second accounts |
| Edit forms | Also create, change, open and close forms |
| Edit content | Texts of the website; no applications |
| Change settings | Also role rights (except handing out this one), linked phones, the change log |

Rights follow the Discord roles within five minutes. If Discord is down, the last answer counts for 30 minutes. Only owners can hand out "Change settings".

### How long data is kept

| Data | Kept |
|---|---|
| Rejected | The form's setting (90 days at first), at least as long as the waiting time |
| Accepted: answers, pictures, votes, comments | The form's setting (0 = until deleted); name, account and result stay for the whitelist |
| Second accounts | Until the player gives them up or has no application any more; refused ones 30 days |
| Blocked players | Discord id and name until unblocked, also after deleting the account |
| Deleting the account | Everything goes, except: an accepted application on a whitelist form keeps the Minecraft account, the form, the result and the dates, and allowed second accounts stay, under a made-up id instead of the Discord id, so the player stays on the whitelist until staff take them off (opening the application again and rejecting it deletes it like any rejected one) |
| Taken back | 7 days |
| Unfinished forms and their pictures | 30 days after the last change |

Pictures are decoded and written again, so location data and hidden content are gone. They are in `DATA_DIR/applications`; back that folder up together with the database.

### Trying it out with the app

The demo also works with the debug version of the app, on a phone connected by USB (USB debugging on) or an emulator. While the demo runs:

```sh
adb reverse tcp:3000 tcp:3000   # the website
adb reverse tcp:3001 tcp:3001   # the pretend Discord
```

In the app, tap "Change address", enter `http://localhost:3000`, link, and log in as "Adrian". After unplugging the phone, run both lines again. `PORT=…` moves the demo to another port (the pretend Discord takes the next one).

## Minecraft accounts

One person can have several. The only proof is the link of `/profile link`: the plugin signs it, it works once and for five minutes. A name never joins anything.

- The link is `/login#t=…`. Browsers send the part behind the `#` to nobody; the login page takes it out of the address and posts it to `/me/connect`, where it waits in a cookie while the person logs in with Discord. It is used only when they say that the account is theirs.
- If the account was connected with someone else, it leaves them, and they see so under My account until they confirm it, for a month at most.
- `/profile unlink` in the game disconnects that one account and nothing else. Deleting everything here tells the game server to unlink too.
- A second account needs two steps: ask for it by name (the team decides, then it is on the whitelist), and connect it from the game to change its settings here.

## Texts and pictures of the site

People with the right "content" change them under **Staff, Content**. What can be edited is one list, `src/lib/content.ts`: a new field is one line there and its label in `src/lib/i18n/content.ts`; the editor, the checks and the preview follow by themselves. The texts the site comes with are in `src/lib/server/content/defaults.ts` and apply until someone saves. Long texts know headings (`## `), lists (`- `) and links (`[words](https://…)`); HTML is never interpreted.

**The launch:** with a time set under "Launch and links", the headline changes by itself when it comes. "Stop the launch" holds everything back until someone lets it go on.

### Players' builds in the modpack's main menu

Under **Staff, Content, Modpack menu** staff keep a list of up to 60 builds: the picture, the builder's name (empty for builders under 16) and the day the builder agreed. The main menu of the M4U modpack asks `/menu/picture.json` which one to show, a new one every hour ([docs/api.md](docs/api.md)). Which one is calculated from the hour and the list, so nothing is saved.

- **Removing** an entry takes it off both addresses at once. Picture and name stay in the earlier versions for up to a year, as with every other part.
- **Delete for good** is for a builder who changes their mind. The picture, its name and its day go from the list and from every earlier version, and the file is deleted. Only if another part shows the picture now does the file stay, and the page says where. A picture that is only left in earlier versions of other parts goes too; bringing such a version back leaves it out.
- If deleting stops halfway (a crash, a disk error), the picture already counts as deleted everywhere on the site, and the hourly tidying removes the file.
- **After a restore from a backup, deleted entries are back: delete them again.**
- The same file always gets the same id, so the site notices when it is uploaded twice. A picture that was cut differently is another one.
- The JPEGs are only in memory. 60 made-up pictures took 28 MB (64 MB with pure noise); the process grew by up to 290 MB while making them, most of it working memory of the picture library that is used again, for uploads as well.

## Running it for real

```sh
docker build -t onet-website .
docker run -d --name onet-website --restart unless-stopped --env-file .env -v onet-data:/data -p 127.0.0.1:3000:3000 onet-website
```

- Copy `.env.example` to `.env` first. In the container, leave out `HOST`, `PORT` and `DATA_DIR`. Without `DATABASE_URL` it uses SQLite in `/data`; for the real site, MariaDB (tested with 10.11 and 12.3).
- `ORIGIN` is the exact public address, `https://o-net.live`. Behind the Cloudflare Tunnel, also set `ADDRESS_HEADER=CF-Connecting-IP`.
- **Back up the database and `/data` together.** Pictures are in `/data`.
- **Cloudflare must not challenge the modpack.** Its menu asks from Java and says it is an old Chrome. On the Free plan, Bot Fight Mode can't be skipped for single addresses, so it stays **off** for this site; no other challenge may apply to `/menu/`. These addresses have no rate limit of their own; if one is ever needed, set it at Cloudflare.
- `/api/health` says whether the database answers and which area is off. Reasons are only in the log.
- An update is a new image. Tables change by themselves at the start; going back to an older version afterwards isn't possible, so back up first.
- Item icons on profiles are made before `docker build`: `npm run icons -- <client jar>` puts them into `static/icons/`.

**Search engines** may show Home, Apply, Rules, Imprint and Privacy. The list is `src/lib/server/search.ts`; every other answer says "don't show", so players can't be found by name.

**Private things stay private:** `test/e2e/privacy.test.ts` fills every application, comment, draft and setting with words that are nowhere else, asks for every address there is (it reads the folders, so new pages are included) and fails when a stranger, another player or staff without the right gets one of them. It also sends every action and every changing interface there is, and uses the app's interface without a login; nothing may come back or change.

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
