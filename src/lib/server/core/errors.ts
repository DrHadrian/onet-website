export type Code = 'forbidden' | 'not-found' | 'closed' | 'blocked' | 'active' | 'wait' | 'invalid' | 'stopped' | 'own' | 'decided' | 'too-late' | 'newer' | 'too-many' | 'picture' | 'slug' | 'conflict' | 'not-member' | 'unreachable' | 'incomplete';

/** A refusal the caller can explain to the person. */
export class Refused extends Error {
	readonly code: Code;
	readonly detail: unknown;
	constructor(code: Code, detail: unknown = null) {
		super(code);
		this.code = code;
		this.detail = detail;
	}
}
