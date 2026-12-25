<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	let { data, children } = $props();
	const lang = $derived(data.lang);
	const tabs = $derived([
		{ href: '/stats', label: t(lang, 'stats.nav.players'), current: ['', 'players', 'search'].includes(data.part) },
		{ href: '/stats/leaderboards', label: t(lang, 'stats.nav.leaderboards'), current: data.part === 'leaderboards' },
		{ href: '/stats/milestones', label: t(lang, 'stats.nav.milestones'), current: data.part === 'milestones' },
		{ href: '/stats/server', label: t(lang, 'stats.nav.server'), current: data.part === 'server' },
		{ href: '/stats/compare', label: t(lang, 'stats.nav.compare'), current: data.part === 'compare' }
	]);

	let nav: HTMLElement;
	// On a phone the row is wider than the window: the current one must not be out of sight.
	$effect(() => { void data.part; nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
	{#if data.stats.published === null}<title>{t(lang, 'stats.nothing.title')}: o-net</title>{/if}
</svelte:head>

<nav bind:this={nav} class="tabs" aria-label={t(lang, 'stats.nav')}>
	{#each tabs as tab (tab.href)}<a href={tab.href} aria-current={tab.current ? 'page' : undefined}>{tab.label}</a>{/each}
</nav>

<div class="after-tabs">
	{#if data.stats.published === null}
		<section class="state">
			<h1>{t(lang, 'stats.nothing.title')}</h1>
			<p class="lede">{t(lang, data.launch.open ? 'stats.nothing.body' : 'stats.before.body')}</p>
		</section>
		{#if !data.launch.open}
			<section class="section"><h2>{t(lang, 'stats.before.what')}</h2><p>{t(lang, 'stats.before.list')}</p></section>
			<section class="section"><h2>{t(lang, 'stats.before.you')}</h2><p>{t(lang, 'stats.before.you.body')}</p></section>
		{/if}
	{:else}
		{#if !data.launch.open}<p class="alert">{t(lang, 'stats.before.note')}</p>{/if}
		{@render children()}
	{/if}
</div>
