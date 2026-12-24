<script lang="ts">
	import { integer } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import Leaders from '#lib/stats/Leaders.svelte';
	import Search from '#lib/stats/Search.svelte';
	import Totals from '#lib/stats/Totals.svelte';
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
	<Leaders leaders={data.leaders} {lang} unit={data.unit} />
</section>

<section class="section" aria-labelledby="totals">
	<h2 id="totals">{t(lang, 'stats.totals')}</h2>
	<Totals totals={data.totals} {lang} unit={data.unit} more={{ label: t(lang, 'stats.start.profiles'), value: integer(data.profiles, lang) }} />
	<p class="note">{t(lang, 'stats.totals.note')} <a href="/stats/server">{t(lang, 'stats.server.title')}</a></p>
</section>
