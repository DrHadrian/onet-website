/** The staff area: review, second accounts, forms, settings, the phone app and the whitelist, on the built site. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { Fake, snowflake } from '../../scripts/fake.ts';
import type { Site as Logic } from '../../src/lib/server/site.ts';
import { everyLook, lookOver, shot, Site } from './site.ts';

const DAY = 86_400_000;
const [OWNER, PLAYER, OTHER, MOD, OLD] = [2000, 400, 9, 900, 700].map((days, i) => snowflake(Date.now() - days * DAY, i + 1));
const NETWORK = 'network-token-for-tests-0123456789abcdef';
/** A role with rights that was deleted on Discord. */
const GONE = '900000000000000009';
const PHONE = { viewport: { width: 390, height: 844 } };
const folder = mkdtempSync(join(tmpdir(), 'onet-e2e-'));
const fake = new Fake();
let site: Site;

/** Two applications wait, and an accepted player asks for a second account. */
async function fill(logic: Logic): Promise<void> {
	const { core } = logic;
	const { forms, sending, review } = logic.applications!;
	const as = async (id: string, lang: 'en' | 'de' = 'en') => (await core.accounts.session(await core.accounts.signIn(fake.users.get(id)!, lang), 'web'))!;
	const owner = await as(OWNER);
	await core.accounts.setRoleRights(owner, { [GONE]: ['settings'] });
	const { id } = (await forms.all())[0];
	await forms.open(owner, id, true);
	const form = await forms.get('id', id);
	const send = async (who: string, lang: 'en' | 'de', answers: Parameters<typeof sending.saveDraft>[2]) => {
		await sending.saveDraft(who, form, { age: 17, plans: 'Build a harbour town with two friends. We want shops at the docks.', before: 'no', banned: 'no', agree: true, ...answers });
		return sending.send(await as(who, lang), form);
	};
	const old = await send(OLD, 'en', { minecraft: 'mossbeard' });
	await review.vote(owner, old, 'accept');
	await core.db.run(`UPDATE ${logic.applications!.t.applications} SET effective_at = ? WHERE id = ?`, [Date.now() - 1, old]);
	await logic.applications!.whitelist.request(await as(OLD), 'Opaline');
	await core.db.run(`DELETE FROM ${core.t.jobs}`);
	const picture = await sharp({ create: { width: 800, height: 500, channels: 3, background: 'seagreen' } }).jpeg().toBuffer();
	await send(PLAYER, 'en', { minecraft: 'Lunevik', before: 'yes', servers: 'Old Harbour SMP', builds: [await sending.addPicture(PLAYER, form, 'builds', picture)] });
	await send(OTHER, 'de', { minecraft: 'kitebox', banned: 'yes', why: 'Ein Missverständnis, hat sich geklärt.' });
}

before(async () => {
	const services = await fake.start();
	for (const [id, name, roles] of [[OWNER, 'Adrian', []], [PLAYER, 'Lune', []], [OTHER, 'Kite', []], [MOD, 'Mika', ['900000000000000001']], [OLD, 'Moss', []]] as [string, string, string[]][]) fake.users.set(id, { id, name, roles });
	site = new Site(3243, {
		...fake.settings(services), DATABASE_URL: process.env.E2E_DATABASE ?? `sqlite:${join(folder, 'e2e.db')}`, DATABASE_PREFIX: `e${Date.now().toString(36)}s_`, DATA_DIR: folder, OWNER_IDS: OWNER, NETWORK_TOKEN: NETWORK
	});
	await site.prepare(fill);
	await site.start();
});
after(async () => {
	const stopped = await site.stop();
	fake.stop();
	rmSync(folder, { recursive: true, force: true });
	assert.ok(stopped, 'the server stops when asked');
	assert.deepEqual(site.problems, []);
});

test('the staff area is closed for everyone else', async () => {
	for (const path of ['/staff', '/staff/forms', '/staff/settings', '/app/link']) {
		const response = await fetch(site.base + path, { redirect: 'manual' });
		assert.equal(response.status, 303, path);
		assert.match(response.headers.get('location')!, /^\/login\?next=/);
	}
	const player = await site.person(fake, PLAYER);
	assert.equal(await player.getByRole('link', { name: 'Staff area' }).count(), 0);
	// The same answer whether the application exists or not.
	for (const path of ['/staff', `/staff?id=${crypto.randomUUID()}`, '/staff/forms', '/staff/settings']) assert.equal((await player.goto(site.base + path))!.status(), 403, path);
	await player.getByRole('heading', { name: 'You don’t have access to this page' }).waitFor();
	const accept = await player.request.post(`${site.base}/staff?/accept`, { headers: { origin: site.base }, form: { id: 'x' } });
	assert.match(JSON.stringify(await accept.json().catch(() => accept.status())), /403|forbidden/);
	await player.context().close();
});

test('settings: rights for roles, connections, the log', async () => {
	const page = await site.person(fake, OWNER);
	await page.getByRole('link', { name: 'Staff area' }).click();
	const nav = page.getByRole('navigation', { name: 'Main' });
	await nav.getByRole('link', { name: 'Settings' }).click();
	await page.getByRole('heading', { name: 'Who can do what' }).waitFor();
	assert.deepEqual(await nav.getByRole('link').allTextContents(), ['Applications', 'Forms', 'Content', 'Settings']);
	assert.equal(await page.getByRole('link', { name: 'To website' }).getAttribute('href'), '/');
	await page.getByLabel('Moderator: Decide').check();
	await page.getByLabel('Supporter: Edit content').check();
	await page.getByRole('button', { name: 'Save rights' }).click();
	await page.getByText('Saved.').waitFor();
	assert.ok(await page.getByLabel('Moderator: Decide').isChecked());
	assert.ok(await page.getByLabel('Supporter: Edit content').isChecked());
	assert.equal(await page.locator(`input[name="${GONE}.settings"]`).count(), 1, 'kept, or nobody but owners could save');
	await page.getByRole('row', { name: 'Network whitelist (oNetwork) OK' }).waitFor();
	await page.getByRole('row', { name: 'Phone notifications (Firebase) Not set up' }).waitFor();
	await everyLook(page, 'staff-settings');
	await page.context().close();
});

test('a form is closed and opened again', async () => {
	const page = await site.person(fake, OWNER);
	await page.goto(`${site.base}/staff/forms`);
	await everyLook(page, 'staff-forms');
	await page.getByRole('button', { name: 'Close', exact: true }).click();
	await page.getByRole('button', { name: 'Open for players' }).waitFor();
	assert.match(await (await fetch(`${site.base}/apply`)).text(), /No applications are open/);
	await page.getByRole('button', { name: 'Open for players' }).click();
	await page.getByRole('button', { name: 'Close', exact: true }).waitFor();
	await page.context().close();
});

test('a moderator reviews: accept, undo, comment, reject with a reason', async () => {
	const page = await site.person(fake, MOD);
	await page.goto(`${site.base}/staff`);
	assert.deepEqual(await page.getByRole('navigation', { name: 'Main' }).getByRole('link').allTextContents(), ['Applications', 'Settings'], 'only what this right opens');
	await page.getByRole('heading', { name: 'Lunevik' }).waitFor();
	await page.getByText('Old Harbour SMP').waitFor();
	assert.equal(await page.getByRole('img', { name: 'Picture 1' }).evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth)), 800);
	await everyLook(page, 'staff');
	await page.getByRole('link', { name: 'Lunevik' }).click();
	await page.waitForURL(/id=/);
	await everyLook(page, 'staff-one');
	await page.goto(`${site.base}/staff`);
	await page.getByRole('button', { name: 'Accept' }).click();
	await page.getByText('Lunevik is accepted.').waitFor();
	await page.getByRole('heading', { name: 'kitebox' }).waitFor();
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'staff-next');
	await page.getByRole('button', { name: 'Undo' }).click();
	await page.getByRole('heading', { name: 'Lunevik' }).waitFor();
	await page.getByRole('button', { name: 'Accept' }).waitFor();
	await page.getByLabel('Write a comment').fill('Plays with <b>Fernweh_</b>');
	await page.getByRole('button', { name: 'Add comment' }).click();
	await page.getByText('Plays with <b>Fernweh_</b>').waitFor();
	await page.getByRole('button', { name: 'Accept' }).click();
	await page.getByText('Lunevik is accepted.').waitFor();
	await page.getByText('Was banned on another server').waitFor();
	assert.equal(await page.getByLabel('Write a comment').inputValue(), '', 'a comment never slips over to the next player');
	await page.getByRole('link', { name: 'Reject', exact: true }).click();
	await page.getByLabel('Too little information').check();
	assert.match(await page.getByLabel('Message to the player').inputValue(), /Tell us a bit more/);
	await page.getByLabel('Note for staff only').fill('internal remark');
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'staff-reject');
	await page.locator('#reject').getByRole('button', { name: 'Reject' }).click();
	await page.getByText('kitebox is rejected.').waitFor();
	await page.getByText('Nothing is waiting').waitFor();
	await page.getByRole('button', { name: 'Undo' }).waitFor({ state: 'detached', timeout: 14_000 }); // the button leaves when undo ends
	for (let i = 0; fake.messages.length < 2 && i < 60; i++) await new Promise((r) => setTimeout(r, 100));
	assert.deepEqual(fake.messages.map((m) => m.to).sort(), [PLAYER, OTHER].sort());
	assert.match(fake.messages.find((m) => m.to === PLAYER)!.content, /was accepted\.\nWelcome\. We’ll tell you on Discord when the server opens\./);
	const german = fake.messages.find((m) => m.to === OTHER)!.content;
	assert.match(german, /leider abgelehnt[\s\S]*Grund: Zu wenig Angaben/);
	assert.ok(!german.includes('internal remark'));
	await page.goto(`${site.base}/staff?status=rejected`);
	await page.getByText('internal remark').waitFor();
	await everyLook(page, 'staff-rejected');
	await page.context().close();
});

test('staff allows a second account and can take it back', async () => {
	const page = await site.person(fake, MOD);
	await page.goto(`${site.base}/staff`);
	await page.getByRole('heading', { name: 'Second accounts' }).waitFor();
	await page.getByText(/^mossbeard asked on/).waitFor();
	const players = async () => ((await (await fetch(`${site.base}/api/network/accepted`, { headers: { authorization: `Bearer ${NETWORK}` } })).json()) as { players: { name: string }[] }).players.map((p) => p.name).sort();
	assert.deepEqual(await players(), ['Lunevik', 'mossbeard']);
	await page.getByRole('button', { name: 'Allow: Opaline' }).click();
	await page.getByText('Allowed second accounts (1)').click();
	assert.deepEqual(await players(), ['Lunevik', 'Opaline', 'mossbeard']);
	assert.equal(await page.getByRole('heading', { name: 'Second accounts' }).count(), 0);
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'staff-second-allowed');
	await page.getByRole('button', { name: 'Take back: Opaline' }).click();
	await page.getByText('Allowed second accounts (1)').waitFor({ state: 'detached' });
	assert.deepEqual(await players(), ['Lunevik', 'mossbeard']);
	await page.context().close();
});

test('the players see their results, and the network gets the whitelist', async () => {
	const player = await site.person(fake, PLAYER);
	await player.getByText('Accepted', { exact: true }).waitFor();
	await player.getByText('We’ll tell you on Discord when the server opens.').waitFor();
	await everyLook(player, 'me-accepted');
	const other = await site.person(fake, OTHER);
	await other.getByText('Rejected', { exact: true }).waitFor();
	assert.ok(!(await other.content()).includes('internal remark'));
	await everyLook(other, 'me-rejected');
	await other.goto(`${site.base}/apply/smp`);
	await other.getByRole('heading', { name: /You can apply again on/ }).waitFor();
	await everyLook(other, 'form-wait');
	const list = (headers: Record<string, string>) => fetch(`${site.base}/api/network/accepted`, { headers });
	for (const headers of [{}, { authorization: 'Bearer wrong' }, { authorization: NETWORK }] as Record<string, string>[]) {
		const answer = await list(headers);
		assert.equal(answer.status, 401);
		assert.deepEqual(await answer.json(), { error: 'unauthorized' });
	}
	const body = await (await list({ authorization: `Bearer ${NETWORK}` })).json() as { version: number; players: { uuid: string; name: string }[] };
	assert.deepEqual(Object.keys(body), ['version', 'players']);
	assert.equal(body.version, 1);
	assert.deepEqual(Object.keys(body.players[0]), ['uuid', 'name']);
	assert.match(body.players[0].uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-/);
	await player.context().close(); await other.context().close();
});

test('the form editor: change, condition, rule, preview, faults, save', async () => {
	const page = await site.person(fake, OWNER);
	await page.goto(`${site.base}/staff/forms`);
	await page.getByLabel('Address').fill('builder');
	await page.getByRole('button', { name: 'Create form' }).click();
	await page.getByRole('heading', { name: 'New form', level: 1 }).waitFor();
	await page.getByLabel('Title (English)', { exact: true }).fill('Builder team');
	await page.getByRole('button', { name: 'Add question' }).click();
	const q = page.locator('details.q-edit').nth(1);
	await q.getByLabel('Question (English)').fill('Favourite style');
	await q.getByLabel('Type').selectOption('choice');
	await page.getByRole('button', { name: 'Save form' }).click();
	await page.getByText('The form can’t be saved yet').waitFor();
	await page.getByText('Question 2, choice 1: the text is missing').waitFor();
	assert.deepEqual(await lookOver(page), []);
	await shot(page, 'editor-faults');
	await q.getByLabel('1 (English)').fill('Medieval');
	await q.getByLabel('2 (English)').fill('Modern');
	await page.getByRole('button', { name: 'Add question' }).click();
	const third = page.locator('details.q-edit').nth(2);
	await third.getByLabel('Question (English)').fill('Which castle?');
	await third.getByLabel('Ask only if').check();
	await third.getByLabel('If', { exact: true }).selectOption('is');
	await third.getByLabel('Value').selectOption({ label: 'Medieval' });
	const preview = page.getByRole('complementary', { name: 'Preview' });
	assert.equal(await preview.getByLabel('Which castle?').count(), 0);
	await preview.getByLabel('Medieval').check();
	await preview.getByLabel('Which castle?').waitFor();
	await page.getByRole('button', { name: 'Add rule' }).click();
	await page.getByLabel('Text shown (English)').fill('New Discord account');
	await shot(page, 'editor-open');
	await page.getByRole('button', { name: 'Save form' }).click();
	await page.getByText('Saved. Applications already sent keep the old questions.').waitFor();
	await page.reload();
	await page.getByRole('heading', { name: 'Builder team', level: 1 }).waitFor();
	await page.locator('details.q-edit').nth(2).locator('summary').click();
	assert.ok(await page.locator('details.q-edit').nth(2).getByLabel('Ask only if').isChecked());
	await everyLook(page, 'editor');
	await page.getByText('Delete form').first().click();
	await page.getByRole('button', { name: 'Delete form' }).click();
	await page.waitForURL(`${site.base}/staff/forms`);
	assert.equal(await page.getByText('Builder team').count(), 0);
	await page.context().close();
});

test('the phone app: linking, and every request exactly as Api.kt makes it', async () => {
	const page = await site.person(fake, MOD, PHONE);
	const verifier = 'a'.repeat(50);
	const challenge = createHash('sha256').update(verifier).digest('base64url');
	const state = 's'.repeat(22);
	await page.goto(`${site.base}/app/link?challenge=${challenge}&state=${state}&device=Pixel%2010`);
	await page.getByText('“Pixel 10”').waitFor();
	await everyLook(page, 'app-link');
	await page.setViewportSize(PHONE.viewport);
	await page.getByRole('button', { name: 'Connect this phone' }).click();
	const link = new URL((await page.getByRole('link', { name: 'Back to the app' }).getAttribute('href'))!);
	assert.equal(link.protocol + link.host, 'onetapply:linked');
	assert.equal(link.searchParams.get('state'), state);
	await shot(page, 'app-linked');

	// Like OkHttp: Accept always, a content type only with a body, no Origin.
	const raw = (method: string, path: string, token: string | null, body?: object) => fetch(`${site.base}/api/app/v1/${path}`, {
		method, headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json; charset=utf-8' } : {}) }, body: body && JSON.stringify(body)
	});
	const api = async (method: string, path: string, token: string | null, body?: object) => {
		const response = await raw(method, path, token, body);
		return { status: response.status, body: (response.status === 204 ? null : await response.json()) as any };
	};
	assert.deepEqual(await api('GET', 'me', null), { status: 401, body: { error: 'login' } });
	const code = link.searchParams.get('code');
	const { body: { token } } = await api('POST', 'token', null, { code, verifier, device: 'Pixel 10' });
	assert.equal((await api('POST', 'token', null, { code, verifier, device: 'Pixel 10' })).status, 401);

	const me = (await api('GET', 'me', token)).body;
	assert.deepEqual(Object.keys(me), ['user', 'forms', 'prefs', 'registered', 'push', 'website', 'download', 'latestVersion']);
	assert.deepEqual([me.user, me.push, me.website, me.latestVersion, me.registered], [{ id: MOD, name: 'Mika', rights: ['view', 'decide'] }, null, site.base, 0, false]);
	assert.deepEqual([me.forms[0].title.en, me.forms[0].open, me.forms[0].waiting], ['Join M4U', true, 0]);
	assert.deepEqual((await api('GET', 'stack', token)).body, { total: 0, items: [] });
	const rejected = (await api('GET', 'applications?status=rejected', token)).body;
	assert.deepEqual(Object.keys(rejected), ['items', 'next']);
	assert.deepEqual(Object.keys(rejected.items[0]), ['id', 'formId', 'form', 'name', 'uuid', 'discord', 'status', 'created', 'votes', 'votesNeeded', 'flagged']);
	const { id, name, uuid } = rejected.items[0];
	assert.equal(name, 'kitebox');
	assert.equal((await api('GET', 'applications?status=accepted&q=lune', token)).body.items[0].name, 'Lunevik');
	assert.equal((await api('GET', 'applications?status=nonsense', token)).status, 400);
	assert.deepEqual(await api('POST', `applications/${id}/undo`, token, {}), { status: 409, body: { error: 'too-late' } });
	const again = (await api('POST', `applications/${id}/reopen`, token, {})).body;
	assert.deepEqual(Object.keys(again), ['id', 'formId', 'form', 'status', 'name', 'uuid', 'discord', 'created', 'attempt', 'flags', 'answers', 'votes', 'comments', 'decision', 'later', 'own', 'can', 'undoUntil', 'reasons', 'reapplyDays', 'failed', 'earlier']);
	assert.equal(again.status, 'waiting');
	assert.equal((await api('GET', `stack?form=${again.formId}`, token)).body.items[0].id, id);
	assert.equal((await api('POST', `applications/${id}/vote`, token, { vote: 'maybe' })).status, 400);
	assert.equal((await api('POST', `applications/${id}/later`, token, { on: true })).body.later, true);
	assert.equal((await api('GET', 'applications?status=later', token)).body.items[0].id, id);
	assert.equal((await api('POST', `applications/${id}/later`, token, { on: false })).body.later, false);
	const vote = (await api('POST', `applications/${id}/vote`, token, { vote: 'reject', reason: 'little', message: '', note: '' })).body;
	assert.equal(vote.status, 'rejected');
	assert.ok(vote.undoUntil > Date.now());
	assert.equal((await api('POST', `applications/${id}/undo`, token, {})).body.status, 'waiting');
	const accepted = (await api('POST', `applications/${id}/vote`, token, { vote: 'accept', reason: null, message: '', note: '' })).body;
	assert.equal(accepted.status, 'accepted');
	assert.equal((await api('POST', `applications/${id}/undo`, token, {})).body.status, 'waiting');
	const [comment] = (await api('POST', `applications/${id}/comments`, token, { text: 'From the app' })).body.comments;
	assert.equal(comment.mine, true);
	assert.equal((await api('DELETE', `applications/${id}/comments/${comment.id}`, token)).body.comments.length, 0);
	assert.deepEqual((await api('PUT', 'device', token, { prefs: { new: 'off', comments: true, daily: '18:00', forms: null } })).body.prefs, { new: 'off', comments: true, daily: '18:00', forms: null });
	assert.equal((await api('PUT', 'device', token, { token: 'p'.repeat(100) })).body.prefs.daily, '18:00', 'a new address keeps the settings');
	assert.equal((await api('GET', 'me', token)).body.registered, true);

	const other = (await api('GET', 'applications?status=accepted', token)).body.items.find((x: { name: string }) => x.name === 'Lunevik').id;
	const picture = (await api('GET', `applications/${other}`, token)).body.answers.find((a: { id: string }) => a.id === 'builds').images[0];
	assert.equal((await raw('GET', `images/${picture}`, token)).headers.get('content-type'), 'image/webp');
	assert.equal((await raw('GET', `images/${picture}`, null)).status, 401);
	assert.equal((await raw('GET', `images/${crypto.randomUUID()}`, token)).status, 404);
	assert.equal((await raw('GET', `heads/${uuid}`, token)).headers.get('content-type'), 'image/png');
	assert.equal((await api('GET', 'nothing/here', token)).status, 404);
	const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
	assert.equal((await fetch(`${site.base}/api/app/v1/me`, { headers: { cookie } })).status, 401, 'a website login does not open the app API');

	const owner = await site.person(fake, OWNER);
	await owner.goto(`${site.base}/staff/settings`);
	await owner.getByText(/^Pixel 10, last used/).waitFor();
	await owner.context().close();
	assert.equal((await api('DELETE', 'session', token)).status, 204);
	assert.equal((await api('GET', 'me', token)).status, 401);
	await page.context().close();
});

test('a player deletes the account and stays on the whitelist', async () => {
	const page = await site.person(fake, PLAYER);
	await page.locator('summary', { hasText: 'Delete my account' }).click();
	await page.getByText('you stay on the whitelist').waitFor();
	await page.getByLabel('Yes, delete everything').check();
	await page.getByRole('button', { name: 'Delete my account' }).click();
	await page.waitForURL(`${site.base}/`);
	const body = await (await fetch(`${site.base}/api/network/accepted`, { headers: { authorization: `Bearer ${NETWORK}` } })).json() as { players: { name: string }[] };
	assert.deepEqual(body.players.map((p) => p.name).sort(), ['Lunevik', 'mossbeard']);
	await page.context().close();
});

test('the area is off: its pages and interfaces say "later", the rest works, the settings open', async () => {
	const off = new Site(3244, { ...site['env'], NETWORK_TOKEN: 'short' });
	await off.start();
	for (const path of ['/apply', '/apply/smp', '/images/x', '/api/network/accepted', '/api/app/v1/me']) assert.equal((await fetch(off.base + path)).status, 503, path);
	assert.equal((await fetch(off.base)).status, 200);
	const page = await off.person(fake, OWNER);
	assert.equal(await page.getByRole('heading', { name: 'My applications' }).count(), 0);
	await page.goto(`${off.base}/staff/settings`);
	await page.getByText('A part of the website is off: applications.').waitFor();
	assert.deepEqual((await (await fetch(`${off.base}/api/health`)).json() as { broken: string[] }).broken, ['applications']);
	assert.ok(await off.stop());
	assert.ok(off.problems.every((p) => p.includes('could not start')) && off.problems.length === 1, off.problems.join('\n'));
});
