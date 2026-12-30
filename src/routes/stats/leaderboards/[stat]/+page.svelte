<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	import Periods from '#lib/stats/Periods.svelte';
	import { statValue } from '#lib/stats/values.ts';
	import Who from '#lib/stats/Who.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
	const title = $derived(pick(data.stat.names, lang));
</script>

<svelte:head>
	<title>{title}: o-net</title>
	<meta name="description" content="{title}. {t(lang, 'stats.board.top')}" />
</svelte:head>

<section class="page-head">
	<nav aria-label={t(lang, 'stats.board.path')}><a href="/stats/leaderboards">{t(lang, 'stats.nav.leaderboards')}</a>{#if data.category}<span class="muted">{' / '}{pick(data.category, lang)}</span>{/if}</nav>
	<h1>{title}</h1>
	{#if data.stat.better === 'less'}<p class="lede">{t(lang, 'stats.board.fewest')}</p>{/if}
</section>

<Periods periods={data.periods} current={data.period} href={(id) => (id === 'week' ? '?' : `?period=${id}`)} {lang} only={!data.stat.history} />
{#if !data.stat.history}<p class="note tabs-note">{t(lang, 'stats.board.allTimeOnly')}</p>{/if}

<div class="after-tabs">
	{#if data.places.length > 0}
		<div class="table-wrap">
			<table class="table">
				<caption>{t(lang, 'stats.board.top')}</caption>
				<thead><tr><th scope="col" class="rank">{t(lang, 'stats.rank')}</th><th scope="col">{t(lang, 'stats.player')}</th><th scope="col" class="num">{t(lang, 'stats.value')}</th></tr></thead>
				<tbody>
					{#each data.places as place (place.uuid)}
						<tr>
							<td class={['rank', place.rank <= 3 && 'rank--top']}>{#if place.rank === 1}<span class="first">1</span>{:else}{place.rank}{/if}</td>
							<td class="player"><Who player={place} {lang} size={32} /></td>
							<td class="num">{statValue(data.stat.unit, place.value, lang, data.unit)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}<p class="note">{t(lang, 'stats.board.empty')}</p>{/if}
</div>
