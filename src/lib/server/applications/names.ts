/** Checks Minecraft names with Mojang. If Mojang is away, the application goes through and the name is checked later. */
import type { Core } from '../core/core.ts';
import { lookup } from '../core/minecraft.ts';
import type { Text } from '../../lang.ts';
import type { ApplicationRow, Tables } from './tables.ts';

export const UNCHECKED: Text = { en: 'Mojang didn’t answer, the Minecraft name isn’t checked yet', de: 'Mojang hat nicht geantwortet, der Minecraft-Name ist noch nicht geprüft' };
export const UNKNOWN: Text = { en: 'There is no Minecraft account with this name', de: 'Es gibt keinen Minecraft-Account mit diesem Namen' };
export const SHARED: Text = { en: 'Another Discord account applied with this Minecraft account', de: 'Ein anderer Discord-Account hat sich mit diesem Minecraft-Account beworben' };
export const CHECK_NAME = 'apply.mojang';

export class Names {
	private readonly core: Core;
	private readonly t: Tables;
	constructor(core: Core, t: Tables) {
		this.core = core;
		this.t = t;
		core.jobs.handle(CHECK_NAME, (job) => this.check(job.subject ?? ''));
	}

	private async check(application: string): Promise<void> {
		const { db, config } = this.core;
		const row = await db.get<ApplicationRow>(`SELECT * FROM ${this.t.applications} WHERE id = ?`, [application]);
		if (row === undefined || row.mc_name === null || row.mc_uuid !== null) return;
		const result = await lookup(config.mojang, row.mc_name);
		if (result.state === 'unreachable') throw new Error('Mojang is not reachable');
		const flags = (JSON.parse(row.flags) as Text[]).filter((f) => f.en !== UNCHECKED.en);
		if (result.state === 'unknown') flags.push(UNKNOWN);
		else if (await this.usedByOthers(result.uuid, row.user_id)) flags.push(SHARED);
		const [name, uuid] = result.state === 'found' ? [result.name, result.uuid] : [row.mc_name, null];
		await db.run(`UPDATE ${this.t.applications} SET mc_name = ?, mc_uuid = ?, flags = ? WHERE id = ?`, [name, uuid, JSON.stringify(flags), row.id]);
	}

	async usedByOthers(uuid: string, userId: string): Promise<boolean> {
		return await this.core.db.get(`SELECT id FROM ${this.t.applications} WHERE mc_uuid = ? AND user_id <> ? LIMIT 1`, [uuid, userId]) !== undefined;
	}
}
