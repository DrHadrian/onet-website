<script lang="ts">
	import { integer, percent } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import Causes from '#lib/stats/Causes.svelte';
	import Totals from '#lib/stats/Totals.svelte';
	import { idName } from '#lib/stats/values.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
	const across = $derived(t(lang, 'stats.acrossProfiles', { n: integer(data.profiles, lang) }));
</script>

<svelte:head>
	<title>{t(lang, 'stats.server.title')}: o-net</title>
	<meta name="description" content={t(lang, 'stats.server.lede')} />
</svelte:head>

<section class="page-head">
	<h1>{t(lang, 'stats.server.title')}</h1>
	<p class="lede">{t(lang, 'stats.server.lede')}</p>
</section>

{#if data.totals.length > 0}
	<section class="section" aria-labelledby="totals">
		<h2 id="totals">{t(lang, 'stats.totals')}</h2>
		<Totals totals={data.totals} {lang} unit={data.unit} />
		<p class="note">{t(lang, 'stats.totals.note')} <a href="/stats/milestones#goals">{t(lang, 'stats.milestones.goals')}</a></p>
	</section>
{/if}

<div class="cols">
	<section class="section" aria-labelledby="causes">
		<h2 id="causes">{t(lang, 'stats.server.causes')}</h2>
		{#if data.causes.length > 0}<Causes causes={data.causes} {lang} caption={across} />{:else}<p class="note">{t(lang, 'stats.boards.empty')}</p>{/if}
	</section>
	{#if data.dimensions || data.biomes.length > 0}
		<section class="section" aria-labelledby="where">
			<h2 id="where">{t(lang, 'stats.server.dimensions')}</h2>
			{#if data.dimensions}
				<table class="table">
					<thead><tr><th scope="col">{t(lang, 'stats.server.dimension')}</th><th scope="col" class="num">{t(lang, 'stats.server.players')}</th><th scope="col" class="num">{t(lang, 'stats.share')}</th></tr></thead>
					<tbody>
						{#each data.dimensions as { id, players } (id)}
							<tr><td>{t(lang, `stats.dimension.${id}`)}</td><td class="num">{integer(players, lang)}</td><td class="num muted">{percent(data.profiles === 0 ? 0 : players / data.profiles, lang)}</td></tr>
						{/each}
					</tbody>
				</table>
			{/if}
			{#if data.biomes.length > 0}
				<h3>{t(lang, 'stats.server.biomes')}</h3>
				<table class="table">
					<caption>{across}</caption>
					<thead><tr><th scope="col">{t(lang, 'stats.server.biome')}</th><th scope="col" class="num">{t(lang, 'stats.server.players')}</th></tr></thead>
					<tbody>{#each data.biomes as { id, players } (id)}<tr><td>{idName(id)}</td><td class="num">{integer(players, lang)}</td></tr>{/each}</tbody>
				</table>
			{/if}
		</section>
	{/if}
</div>
