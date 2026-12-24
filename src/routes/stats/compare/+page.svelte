<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import { pick } from '#lib/lang.ts';
	import { headUrl, profileUrl } from '#lib/stats/links.ts';
	import Periods from '#lib/stats/Periods.svelte';
	import Versus from '#lib/stats/Versus.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
	const periodHref = (id: string) => `?${new URLSearchParams({ a: data.a, b: data.b, ...(id === 'all-time' ? {} : { period: id }) })}`;
</script>

<svelte:head>
	<title>{data.state === 'compare' ? `${data.players[0].name} / ${data.players[1].name}` : t(lang, 'stats.compare.title')}: o-net</title>
	<meta name="description" content={t(lang, 'stats.compare.title')} />
</svelte:head>

<section class="page-head">
	<h1>{t(lang, 'stats.compare.title')}</h1>
	<p class="lede">{t(lang, 'stats.compare.lede')}</p>
</section>

<form class="pickers" method="GET" action="/stats/compare">
	{#each ['a', 'b'] as const as key (key)}
		<div class="field">
			<label for="cmp-{key}">{t(lang, key === 'a' ? 'stats.compare.first' : 'stats.compare.second')}</label>
			<input id="cmp-{key}" class="input" name={key} value={data[key]} list="cmp-names" autocomplete="off" spellcheck="false" maxlength="32" required />
		</div>
	{/each}
	{#if data.period !== 'all-time'}<input type="hidden" name="period" value={data.period} />{/if}
	<button class="btn" type="submit">{t(lang, 'stats.compare.button')}</button>
	<datalist id="cmp-names">{#each data.names as name (name)}<option value={name}></option>{/each}</datalist>
</form>

<div class="after-tabs">
	{#if data.state === 'pick'}<p class="note">{t(lang, 'stats.compare.pick')}</p>
	{:else if data.state === 'same'}<p class="alert" role="status">{t(lang, 'stats.compare.same')}</p>
	{:else if data.state === 'unavailable'}<p class="alert wrap" role="status">{t(lang, 'stats.compare.unavailable', { name: data.missing })}</p>
	{:else}
		<div class="versus">
			<a class="who" href={profileUrl(data.players[0].name)}><Head src={headUrl(data.players[0].uuid, 40)} size={40} /><span class="who__name">{data.players[0].name}</span></a>
			<Periods periods={data.periods} current={data.period} href={periodHref} {lang} />
			<a class="who" href={profileUrl(data.players[1].name)}><span class="who__name">{data.players[1].name}</span><Head src={headUrl(data.players[1].uuid, 40)} size={40} /></a>
		</div>
		<div class="cols">
			{#each data.categories as category (category.id)}<Versus id={category.id} title={pick(category.names, lang)} rows={category.rows} players={data.players} {lang} unit={data.unit} />{/each}
			{#if data.causes.length > 0}<Versus id="causes" title={t(lang, 'stats.compare.causes')} rows={data.causes} players={data.players} {lang} unit={data.unit} />{/if}
		</div>
	{/if}
</div>
