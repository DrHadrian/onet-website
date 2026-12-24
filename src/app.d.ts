import type { Lang } from '#lib/lang.ts';
import type { Config } from '#lib/server/core/config.ts';
import type { Mode } from '#lib/server/core/requests.ts';

declare global {
	namespace App {
		interface Locals {
			config: Config;
			lang: Lang;
			mode: Mode;
		}
	}
}

export {};
