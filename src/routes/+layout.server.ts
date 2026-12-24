import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, url }) => ({ lang: locals.lang, mode: locals.mode, origin: locals.config.origin ?? url.origin });
