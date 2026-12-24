<script lang="ts">
	import '../styles/app.css';
	import { page } from '$app/state';
	import { moment } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import Shell from '#lib/kit/Shell.svelte';
	import { isStaffPath, staffPages } from '#lib/staff.ts';

	let { data, children } = $props();
	const lang = $derived(data.lang);
	const path = $derived(page.url.pathname);
	/** The staff area has a navigation of its own, and the way back instead of the account. */
	const staff = $derived(isStaffPath(path));
	const links = $derived(staff ? staffPages(data.me?.rights ?? []).map(({ href, label }) => ({ href, label: t(lang, label), current: href === '/staff' ? path === href : path.startsWith(href) })) : [
		{ href: '/', label: t(lang, 'nav.home'), current: path === '/' },
		{ href: '/apply', label: t(lang, 'apply.nav'), current: path === '/apply' || path.startsWith('/apply/') },
		{ href: '/stats', label: t(lang, 'stats.nav'), current: path === '/stats' || path.startsWith('/stats/') },
		{ href: '/rules', label: t(lang, 'nav.rules'), current: path === '/rules' }
	]);
	/** Only on the pages of the stats. */
	const stats = $derived(page.data.stats as { published: number | null; plugin: string; timeZone: string } | undefined);
	const more = $derived([...(data.launch.discord ? [{ href: data.launch.discord, label: t(lang, 'nav.discord') }] : []), { href: '/imprint', label: t(lang, 'nav.imprint') }, { href: '/privacy', label: t(lang, 'nav.privacy') }]);
	const account = $derived(staff ? { href: '/', label: t(lang, 'staff.leave'), look: 'words' as const } : data.me === null
		? { href: `/login?next=${encodeURIComponent(path === '/' || path === '/login' ? '/me' : path + page.url.search)}`, label: t(lang, 'login.title'), current: path === '/login', look: 'person' as const }
		: { href: '/me', label: t(lang, 'me.title'), current: path === '/me', look: 'head' as const, head: data.me.head });
</script>

<svelte:head>
	<meta property="og:site_name" content="o-net" />
	<meta property="og:image" content="{data.origin}/preview.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{#snippet distances()}
	<fieldset class="seg">
		<legend>{t(lang, 'stats.unit')}</legend>
		<div class="seg__opts">
			<input type="radio" id="p-km" name="unit" value="km" checked={page.data.unit === 'km'} /><label for="p-km">{t(lang, 'stats.unit.km')}</label>
			<input type="radio" id="p-blocks" name="unit" value="blocks" checked={page.data.unit === 'blocks'} /><label for="p-blocks">{t(lang, 'stats.unit.blocks')}</label>
		</div>
	</fieldset>
{/snippet}
{#snippet statsTime()}
	{#if stats && stats.published !== null}<p>{t(lang, 'stats.asOf', { date: moment(stats.published, lang, stats.timeZone) })}{#if stats.plugin}{' '}{t(lang, 'stats.plugin', { version: stats.plugin })}{/if}</p>{/if}
{/snippet}

<Shell {lang} mode={data.mode} {links} {more} {account} back={path + page.url.search} wide={path === '/' && page.status === 200} display={stats && distances} footer={stats && statsTime}>
	{@render children()}
</Shell>
