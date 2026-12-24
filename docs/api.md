# APIs

What other programs use. Both interfaces have their own tokens and ignore the website's login cookies. Apps already installed count on them: fields may be added, never renamed or removed. `503` means the applications are off at the moment.

Tests: `test/e2e/staff.test.ts` makes the requests as the app's `Api.kt` does.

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

## Network whitelist: `GET /api/network/accepted`

`Authorization: Bearer <NETWORK_TOKEN>`. Answer: `{"version": 1, "players": [{"uuid": "…", "name": "…"}]}`: everyone accepted through a form with the whitelist switched on, and their second accounts that staff allowed, each account once. Decisions appear once they can't be undone (10 seconds). Players whose Minecraft account couldn't be checked yet are left out.
