# APIs

What other programs use. None of them looks at the website's login cookies: the app and the proxy send tokens, the game server signs. Programs already installed count on them: fields may be added, never renamed or removed. `503` means that this area is off at the moment (the modpack's menu gets `404` instead).

Tests: `test/e2e/staff.test.ts` makes the requests as the app's `Api.kt` does, `test/stats.test.ts` those of the oStats plugin.

## Staff app: `/api/app/v1`

**Linking (PKCE).** The app makes a random `verifier` (43 to 128 characters) and `state` (16 to 64), and opens `/app/link?challenge=<base64url(sha256(verifier))>&state=<state>&device=<name>` in the browser. The staff member logs in with Discord and confirms. The page opens `onetapply://linked?code=…&state=…`. The app checks `state` and calls `POST token` with `{code, verifier, device}` within two minutes. The code works once.

Every other request sends `Authorization: Bearer <token>`. `401` means the phone has to be linked again (unlinked, or the Discord role is gone). Errors are `{"error": "<code>"}`.

| Request | Body | Answer |
|---|---|---|
| `POST token` | `code`, `verifier`, `device` | `{token}` |
| `GET me` | | user, rights, forms with waiting counts, notification settings, Firebase values (or null), newest app version |
| `DELETE session` | | 204, the phone is unlinked |
| `PUT device` | `token` (Firebase, or null), `prefs` | `{prefs}` |
| `GET stack?form=` | | `{total, items}`: the next 5 applications you haven't voted on |
| `GET applications?status=&form=&q=&before=` | | `{items, next}`; status `waiting`, `accepted`, `rejected`, `later` |
| `GET applications/<id>` | | one application |
| `POST applications/<id>/vote` | `vote` (`accept`/`reject`), `reason`, `message`, `note` | `{status, undoUntil}` |
| `POST applications/<id>/undo`, `/reopen` | | the application |
| `POST applications/<id>/later` | `on` | the application |
| `POST applications/<id>/comments` | `text` | the application |
| `DELETE applications/<id>/comments/<comment>` | | the application |
| `GET images/<id>`, `GET heads/<uuid>` | | a picture |

`rights` in `me` are `view`, `decide`, `forms`, `content`, `settings`. `failed` in an application lists what couldn't be done after the decision: `kind` is `dm`, `role`, `mojang` or `push`.

`prefs`: `new` (`each`, `hourly`, `off`), `comments` (true/false), `daily` (`"18:00"` or null), `forms` (list of form ids, or null for all).

Push messages are data only, without names or answers: `event` (`new`, `summary`, `daily`, `comment`), `count`, `application`.

## Modpack menu: `GET /menu/picture.json` and `GET /menu/pictures/<id>.jpg`

For the main menu of the M4U modpack (FancyMenu). Public, without a login. **`/menu/picture.json` is in every installed modpack: the address and its fields never change.**

```json
{"version": 1, "builder": "Steve", "picture": "https://o-net.live/menu/pictures/<id>.jpg"}
```

- All three fields are always there, `builder` and `picture` are always text. `builder` is `""` when the build is shown without a name; `picture` is never empty and is a complete address made from `ORIGIN`.
- The answer changes on the hour, and at once when staff change the list.
- The picture is a JPEG with 1920x1080 pixels. Its address always shows the same picture and works as long as the entry is in the list. The `<id>` is made one way from the picture's own id, so nobody finds the uncropped original with it.
- **`404` with an empty body** when there is no picture: the list is empty, the content is off, the database is away and nothing was read before, the file is missing, or the `<id>` is unknown. Never an error page, never `200` with anything else, because FancyMenu may then ask again without a pause.
- `HEAD` and `GET` answer the same, directly and without a redirect. FancyMenu sends `HEAD` first, and its `GET` doesn't follow redirects.
- `Cache-Control: no-store` on every answer, so a removed picture is gone at once.

Tests: `test/menu.test.ts` and `test/e2e/menu.test.ts`.

## Network whitelist: `GET /api/network/accepted`

`Authorization: Bearer <NETWORK_TOKEN>`. Answer: `{"version": 1, "players": [{"uuid": "…", "name": "…"}]}`: everyone accepted through a form with the whitelist switched on, and their second accounts that staff allowed, each account once. Decisions appear once they can't be undone (10 seconds). Players whose Minecraft account couldn't be checked yet are left out.

## Game server: `POST /api/server/publish` and `/api/server/poll`

Protocol 1 of the oStats plugin. Its Java side is `de.drhadrian.oStats.web`; `scripts/plugin.ts` here does the same for tests and the demo.

**Signature** (HMAC-SHA256; the three keys are derived from `OSTATS_SECRET` with the labels `ostats-request-v1`, `ostats-response-v1` and `ostats-link-v1`):

| Header | Value |
|---|---|
| `X-OStats-Timestamp` | Milliseconds since 1970, at most five minutes off |
| `X-OStats-Nonce` | 32 hex characters, valid once |
| `X-OStats-Signature` | Of `ostats-v1\n<publish or poll>\n<timestamp>\n<nonce>\n<sha256 of the body>` |

Answers carry `X-OStats-Signature` of `<nonce>\n<status>\n<sha256 of the body>`; the plugin treats an unsigned answer as none. At most 1 MB per request.

**`publish`** sends documents: `{protocol, sync, phase, plugin, put: [{kind, id, doc}], keep: ["kind:id"], remove: ["kind:id"]}`. Kinds are `catalog`, `community`, `board`, `player` and `account` (private). A full sync (`full`, or `full-start`, `full-part`, `full-end`) drops whatever isn't in it; `update` changes single documents. `409 {error: "resync"}` asks for a full sync, with `forget: true` for one that keeps nothing.

**`poll`** sends `{protocol, ack: [{id, result: "applied" | "rejected"}]}` and gets `{changes: [{id, uuid, type: "setting", setting, value} | {id, uuid, type: "unlink"}]}`. A change comes again until it is confirmed.

**`/login#t=<token>`** is the link of `/profile link`: `<payload>.<signature>`, both base64url, payload `{u: uuid, n: name, i: issued, e: expires, k: nonce}`. It works once.

## `GET /api/health`

`{ok, database, broken: ["stats"]}`, for the container and the monitoring; `503` while the database is away. It never says why.
