<script lang="ts">
	import { integer } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	import { boardUrl } from '#lib/stats/links.ts';
	import Search from '#lib/stats/Search.svelte';
	import Totals from '#lib/stats/Totals.svelte';
	import { statValue } from '#lib/stats/values.ts';
	import Who from '#lib/stats/Who.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head>
	<title>{t(lang, 'stats.nav')}: o-net</title>
	<meta name="description" content={t(lang, 'stats.start.lede')} />
</svelte:head>

<section class="finder">
	<h1>{t(lang, 'stats.start.title')}</h1>
	<p class="lede">{t(lang, 'stats.start.lede')}</p>
	<Search {lang} />
</section>

<section class="section" aria-labelledby="week">
	<div class="section__head"><h2 id="week">{t(lang, 'stats.start.week')}</h2><a href="/stats/leaderboards">{t(lang, 'stats.nav.leaderboards')}</a></div>
	<div class="leaders">
		{#each data.leaders as board (board.key)}
			<div class="leader">
				<h3><a href={boardUrl(board.key)}>{pick(board.names, lang)}</a></h3>
				{#if board.places.length > 0}
					<ol>
						{#each board.places as place (place.uuid)}
							<li>
								<span class="place">{#if place.rank === 1}<span class="first">1</span>{:else}{place.rank}{/if}</span>
								<Who player={place} {lang} />
								<span class="val">{statValue(board.unit, place.value, lang, data.unit)}</span>
							</li>
						{/each}
					</ol>
				{:else}<p class="note">{t(lang, 'stats.start.weekEmpty')}</p>{/if}
			</div>
		{/each}
	</div>
</section>

<section class="section" aria-labelledby="totals">
	<h2 id="totals">{t(lang, 'stats.totals')}</h2>
	<Totals totals={data.totals} {lang} unit={data.unit} more={{ label: t(lang, 'stats.start.profiles'), value: integer(data.profiles, lang) }} />
	<p class="note">{t(lang, 'stats.totals.note')} <a href="/stats/server">{t(lang, 'stats.server.title')}</a></p>
</section>
