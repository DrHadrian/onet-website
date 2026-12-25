/** People applying in a test world. */
import sharp from 'sharp';
import type { Answers, FormDefinition } from '../src/lib/applications/form.ts';
import type { Applications, Form } from '../src/lib/server/applications/index.ts';
import { OWNER, world, type World } from './helpers.ts';

export interface ApplyWorld extends World {
	apply: Applications;
	/** Notifications that went out, and phones that are gone. */
	pushes: { token: string; data: Record<string, string> }[]; gone: Set<string>;
	/** Does the jobs that are due. */
	work(): Promise<number>;
	/** The starter form, open, after `change`. */
	form(change?: (f: FormDefinition) => void): Promise<Form>;
	send(id: string, name: string, more?: Answers): Promise<string>;
}

export const ANSWERS: Answers = { age: 17, plans: 'Build a harbour town with two friends and run a boat line.', before: 'no', banned: 'no', agree: true };

export async function applyWorld(url: (folder: string) => string, env: Record<string, string> = {}): Promise<ApplyWorld> {
	const pushes: ApplyWorld['pushes'] = [];
	const gone = new Set<string>();
	const push = { send: async (token: string, data: Record<string, string>) => { if (gone.has(token)) return 'gone' as const; pushes.push({ token, data }); return 'sent' as const; } };
	const w = await world(url, env, { push });
	const apply = w.site.applications;
	if (apply === null) throw new Error(`the area didn't start: ${w.site.broken.applications}`);
	return {
		...w, apply, pushes, gone, work: () => w.site.core.jobs.work(),
		form: async (change) => {
			const owner = await w.as(OWNER);
			let form = (await apply.forms.all())[0];
			if (change) {
				const definition = structuredClone(form.definition);
				change(definition);
				form = await apply.forms.save(owner, form.id, form.version, form.slug, definition);
			}
			if (!form.open) await apply.forms.open(owner, form.id, true);
			return apply.forms.get('id', form.id);
		},
		send: async (id, name, more = {}) => {
			const form = (await apply.forms.all())[0];
			await apply.sending.saveDraft(id, form, { minecraft: name, ...ANSWERS, ...more });
			return apply.sending.send(await w.as(id), form);
		}
	};
}

export const picture = (): Promise<Buffer> => sharp({ create: { width: 320, height: 200, channels: 3, background: 'teal' } }).withExif({ IFD0: { Copyright: 'secret-place' } }).jpeg().toBuffer();
