/** The area "applications": forms, applying, and what happens to an application. The only file others may use. */
import type { Env } from '../core/config.ts';
import type { Area, Core } from '../core/core.ts';
import { migrate } from '../core/schema.ts';
import { readApplyConfig, type ApplyConfig } from './config.ts';
import { Forms } from './forms.ts';
import { Keeping } from './keeping.ts';
import { Names } from './names.ts';
import { Pictures } from './pictures.ts';
import { Sending } from './sending.ts';
import { AREA, schema, tables, type Tables } from './tables.ts';

export type { ShownAnswer } from './answers.ts';
export type { Form } from './forms.ts';
export type { OwnApplication, Standing } from './sending.ts';
export type { Status } from './tables.ts';

export class Applications implements Area {
	readonly name = 'applications';
	readonly config: ApplyConfig;
	readonly t: Tables;
	readonly forms: Forms;
	readonly pictures: Pictures;
	readonly sending: Sending;
	private readonly keeping: Keeping;

	private constructor(core: Core, config: ApplyConfig) {
		const t = tables(core.config.database.prefix);
		this.config = config;
		this.t = t;
		this.forms = new Forms(core, t);
		this.pictures = new Pictures(core, t);
		this.sending = new Sending(core, t, this.pictures, new Names(core, t));
		this.keeping = new Keeping(core, t, this);
	}

	static async open(core: Core, env: Env): Promise<Applications> {
		const config = readApplyConfig(env);
		await migrate(core.db, core.config.database.prefix, AREA, schema, tables(core.config.database.prefix));
		const area = new Applications(core, config);
		await area.forms.start();
		return area;
	}

	exportOf(userId: string): Promise<object> { return this.keeping.exportOf(userId); }
	forget(userId: string): Promise<void> { return this.keeping.forget(userId); }
	needs(userId: string): Promise<boolean> { return this.keeping.needs(userId); }
	tidy(): Promise<void> { return this.keeping.tidy(); }
}
