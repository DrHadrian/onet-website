/** The tables of the applications. Times are milliseconds since 1970. */
import type { Lang } from '../../lang.ts';
import type { Row } from '../core/db.ts';
import { named, type Schema } from '../core/schema.ts';

const NAMES = ['forms', 'form_versions', 'drafts', 'applications', 'votes', 'later', 'comments', 'images', 'blocks', 'accounts', 'app_codes', 'devices'] as const;
type Name = (typeof NAMES)[number];
export type Tables = Record<Name, string>;
export const AREA = 'apply';
export const tables = (prefix: string): Tables => named(prefix, AREA, NAMES);

export const schema: Schema<Name> = {
	version: 1,
	tables: ({ id, big, user }) => ({
		forms: `id VARCHAR(36) NOT NULL PRIMARY KEY, slug VARCHAR(40) NOT NULL UNIQUE, open INTEGER NOT NULL, version INTEGER NOT NULL, definition ${big} NOT NULL, position INTEGER NOT NULL, updated BIGINT NOT NULL`,
		// Every version stays: an application keeps the questions it was sent with.
		form_versions: `form_id VARCHAR(36) NOT NULL, version INTEGER NOT NULL, definition ${big} NOT NULL, created BIGINT NOT NULL, PRIMARY KEY (form_id, version)`,
		drafts: `user_id ${user}, form_id VARCHAR(36) NOT NULL, answers ${big} NOT NULL, updated BIGINT NOT NULL, PRIMARY KEY (user_id, form_id)`,
		// `active` is 1 while someone can't apply again, else NULL: the unique key lets only one of those through.
		applications: `id VARCHAR(36) NOT NULL PRIMARY KEY, form_id VARCHAR(36) NOT NULL, form_version INTEGER NOT NULL, user_id ${user}, user_name VARCHAR(64) NOT NULL, lang VARCHAR(2) NOT NULL,
			mc_name VARCHAR(16) NULL, mc_uuid VARCHAR(36) NULL, search VARCHAR(100) NOT NULL, status VARCHAR(12) NOT NULL, answers ${big} NOT NULL, flags ${big} NOT NULL, discord_days INTEGER NOT NULL, attempt INTEGER NOT NULL,
			created BIGINT NOT NULL, decided_at BIGINT NULL, effective_at BIGINT NULL, decided_by VARCHAR(22) NULL, reason VARCHAR(40) NULL, message ${big} NULL, reapply_at BIGINT NULL, purge_at BIGINT NULL, active INTEGER NULL,
			UNIQUE (user_id, form_id, active)`,
		votes: `application_id VARCHAR(36) NOT NULL, user_id ${user}, user_name VARCHAR(64) NOT NULL, vote VARCHAR(8) NOT NULL, reason VARCHAR(40) NULL, message ${big} NULL, note ${big} NULL, created BIGINT NOT NULL, PRIMARY KEY (application_id, user_id)`,
		later: `application_id VARCHAR(36) NOT NULL, user_id ${user}, created BIGINT NOT NULL, PRIMARY KEY (application_id, user_id)`,
		comments: `id ${id}, application_id VARCHAR(36) NOT NULL, user_id ${user}, user_name VARCHAR(64) NOT NULL, text ${big} NOT NULL, created BIGINT NOT NULL`,
		images: `id VARCHAR(36) NOT NULL PRIMARY KEY, user_id ${user}, form_id VARCHAR(36) NOT NULL, application_id VARCHAR(36) NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, bytes INTEGER NOT NULL, created BIGINT NOT NULL`,
		blocks: `user_id VARCHAR(22) NOT NULL PRIMARY KEY, user_name VARCHAR(64) NOT NULL, created_by ${user}, created BIGINT NOT NULL`,
		// Second Minecraft accounts. `active` as above: the same person can ask for an account only once at a time.
		accounts: `id VARCHAR(36) NOT NULL PRIMARY KEY, user_id ${user}, user_name VARCHAR(64) NOT NULL, mc_name VARCHAR(16) NOT NULL, mc_uuid VARCHAR(36) NOT NULL, status VARCHAR(8) NOT NULL, created BIGINT NOT NULL, decided_at BIGINT NULL, active INTEGER NULL,
			UNIQUE (user_id, mc_uuid, active)`,
		app_codes: `code_hash CHAR(64) NOT NULL PRIMARY KEY, user_id ${user}, challenge VARCHAR(64) NOT NULL, expires BIGINT NOT NULL`,
		devices: `session_hash CHAR(64) NOT NULL PRIMARY KEY, user_id ${user}, token VARCHAR(512) NULL, prefs ${big} NOT NULL, last_push BIGINT NOT NULL, last_daily VARCHAR(10) NOT NULL, waiting INTEGER NOT NULL`
	}),
	indexes: [['applications', 'status, created'], ['applications', 'purge_at'], ['applications', 'mc_uuid'], ['comments', 'application_id'], ['accounts', 'mc_uuid'], ['images', 'application_id'], ['images', 'user_id']]
};

export type Status = 'waiting' | 'accepted' | 'rejected' | 'withdrawn';

export interface ApplicationRow extends Row {
	id: string; form_id: string; form_version: number; user_id: string; user_name: string; lang: Lang; mc_name: string | null; mc_uuid: string | null; search: string; status: Status;
	answers: string; flags: string; discord_days: number; attempt: number; created: number; decided_at: number | null; effective_at: number | null; decided_by: string | null;
	reason: string | null; message: string | null; reapply_at: number | null; purge_at: number | null; active: number | null;
}
