# Changelog

## 0.1.0 (not released yet)

- The base: SvelteKit app, header with icons, footer, language and colours, error pages, link preview picture.
- The o-net kit 2.0.1: every colour comes from five base colours in one file, with tests for contrast and colour blindness. New shared parts: big headline, big buttons, icon buttons, numbered steps and rules, two- and three-column sections, the o-net logo.
- The core: SQLite or MariaDB, logging in with Discord, staff rights from Discord roles, connected Minecraft accounts, jobs with retries, player heads from our own address, `/api/health`.
- Applying at `/apply`: how to get in, forms with conditions, rules and pictures, answers saved while typing, sending only for people on our Discord, the result and taking back in My account.
- The staff area at `/staff`: review with votes, undo, comments and blocking, second Minecraft accounts, the form editor, rights and connections; the interfaces of the staff app and of oNetwork's whitelist.
- My account: connecting Minecraft accounts with a link from the game, their game settings, asking for a second account, log out, download and delete one's data.
- Stats: the oStats website under `/stats` (search, profiles, leaderboards, milestones, the server in numbers, comparing two players). The plugin works unchanged: `website.url` becomes this site's address, `OSTATS_SECRET` its secret. There is no login of its own any more: links from `/profile link` connect a Minecraft account with the person who is logged in here.
- Ready to run: a container, `robots.txt` and `sitemap.xml` (five pages may be found, nothing else), `npm run demo -- phone` for looking at it on a phone, and a test that asks for every address and fails when anything private comes back.
- Start page, rules, imprint and privacy notice, all edited in `/staff/content`: both languages side by side, pictures, preview, earlier versions to bring back, every front page section with a switch, a planned launch that can be stopped.
- Players' builds in the modpack's main menu: a list for staff, `/menu/picture.json` and `/menu/pictures/<id>.jpg`, a new picture every hour, and "Delete for good", which also cleans earlier versions. The same file uploaded twice is now one picture. The front page only tells visitors about the pictures that are on it; before, it listed the ids of all uploaded ones.
