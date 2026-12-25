import type { Lang } from '#lib/lang.ts';
import type { User } from '#lib/server/core/accounts.ts';
import type { Config } from '#lib/server/core/config.ts';
import type { Mode } from '#lib/server/core/requests.ts';
import type { Site } from '#lib/server/site.ts';

declare global {
	namespace App {
		interface Locals {
			config: Config;
			lang: Lang;
			mode: Mode;
			/** Null while the database can't be reached. */
			site: Site | null;
			user: User | null;
		}
	}
}

export {};
