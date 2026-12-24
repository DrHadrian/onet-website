/** What a decision does outside the website: the message to the player and the Discord role. */
import type { Core } from '../core/core.ts';
import { longDay } from '../../format.ts';
import { t as say } from '../../i18n/index.ts';
import { pick } from '../../lang.ts';
import type { Forms } from './forms.ts';
import type { ApplicationRow, Tables } from './tables.ts';

export const MESSAGE = 'apply.dm';
export const ROLE = 'apply.role';

export class Results {
	private readonly core: Core;
	private readonly t: Tables;
	private readonly forms: Forms;
	constructor(core: Core, t: Tables, forms: Forms) {
		this.core = core;
		this.t = t;
		this.forms = forms;
		core.jobs.handle(MESSAGE, async (job) => {
			const row = await this.application(job.subject);
			if (row === undefined || (row.status !== 'accepted' && row.status !== 'rejected')) return;
			// Without a bot the player still sees the result in My account.
			if (core.discord.bot) await core.discord.message(row.user_id, await this.letter(row));
		});
		core.jobs.handle(ROLE, async (job) => {
			const row = await this.application(job.subject);
			if (row !== undefined && core.discord.bot) await core.discord.setRole(row.user_id, String(job.payload.role), job.payload.on === true);
		});
	}

	/** Undefined when it was deleted in the meantime. */
	private application(id: string | null): Promise<ApplicationRow | undefined> {
		return this.core.db.get<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE id = ?`, [id]);
	}

	private async letter(row: ApplicationRow): Promise<string> {
		const { lang } = row;
		const { origin, timeZone } = this.core.config;
		const form = await this.forms.at(row.form_id, Number(row.form_version));
		const title = pick(form.title, lang);
		const lines: string[] = [];
		if (row.status === 'accepted') lines.push(say(lang, 'letter.accepted', { title }), say(lang, 'mine.accepted.body'));
		else {
			lines.push(say(lang, 'letter.rejected', { title }));
			const reason = form.reasons.find((r) => r.id === row.reason);
			if (reason !== undefined) lines.push(`${say(lang, 'mine.reason')}: ${pick(reason.label, lang)}`);
		}
		if (row.message) lines.push(row.message);
		if (row.status === 'rejected' && Number(row.reapply_at ?? 0) > this.core.now()) lines.push(say(lang, 'mine.again', { date: longDay(Number(row.reapply_at), lang, timeZone) }));
		if (origin !== null) lines.push(`${origin}/me`);
		return lines.join('\n');
	}
}
