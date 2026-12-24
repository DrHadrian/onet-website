<script lang="ts">
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.ts';
	import Search from '#lib/stats/Search.svelte';
	const lang = $derived(page.data.lang ?? 'en');
	const about = $derived(page.status === 404 ? page.error?.message : undefined);
	const title = $derived(
		about === 'player' ? t(lang, 'stats.profile.unknown', { name: page.params.name ?? '' })
			: about === 'board' ? t(lang, 'stats.board.unknown', { stat: page.params.stat ?? '' })
				: t(lang, page.status === 404 ? 'error.notFound' : 'error.title')
	);
</script>

<svelte:head><title>{title}: o-net</title></svelte:head>

<section class="state">
	<h1>{title}</h1>
	{#if about === 'player'}
		<p>{t(lang, 'stats.profile.unknownBody')}</p>
		<Search {lang} />
	{:else if about === 'board'}
		<a class="btn btn--quiet" href="/stats/leaderboards">{t(lang, 'stats.nav.leaderboards')}</a>
	{:else}
		{#if page.status >= 500}<p>{t(lang, 'error.body')}</p>{/if}
		<a class="btn btn--quiet" href="/">{t(lang, 'error.home')}</a>
	{/if}
</section>
