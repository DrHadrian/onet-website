/** Answers with the questions as the player saw them, for the player and for staff. */
import type { Text } from '../../lang.ts';
import { allFields, answered, type Answers, type Field, type FormDefinition } from '../../applications/form.ts';

export interface ShownAnswer { id: string; type: Field['type']; label: Text; text: string | null; choices: Text[] | null; images: string[] | null }

export function shownAnswers(form: FormDefinition, answers: Answers): ShownAnswer[] {
	return allFields(form).filter((f) => answered(answers[f.id])).map((f) => {
		const value = answers[f.id];
		const list = Array.isArray(value) ? value : [String(value)];
		return {
			id: f.id, type: f.type, label: f.label,
			text: f.type === 'choice' || f.type === 'images' || f.type === 'checkbox' ? null : String(value),
			choices: f.type === 'choice' ? list.map((id) => f.options.find((o) => o.id === id)?.label ?? { en: id, de: id }) : null,
			images: f.type === 'images' ? list : null
		};
	});
}
