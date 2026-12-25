<script lang="ts">
	import JoinSteps from '#lib/components/JoinSteps.svelte';
	import PreviewNote from '#lib/components/PreviewNote.svelte';
	import Rich from '#lib/components/Rich.svelte';
	import { longMoment, plainDate } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import { pick } from '#lib/lang.ts';
	import Leaders from '#lib/stats/Leaders.svelte';
	import World from '#lib/pictures/World.svelte';

	let { data } = $props();
	const lang = $derived(data.lang);
	const { launch } = $derived(data);
	const title = $derived(pick(data.headline.title, lang));
	const size = $derived(data.sizes[data.headline.picture]);
</script>

<svelte:head>
	<title>o-net: {title}</title>
	<meta name="description" content={pick(data.headline.body, lang)} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={pick(data.headline.body, lang)} />
</svelte:head>

<PreviewNote />
<div class="world">
	{#if size}<img class="world__picture world__picture--photo" src="/pictures/{data.headline.picture}" alt={pick(data.headline.alt, lang)} width={size.width} height={size.height} fetchpriority="high" />{:else}<World />{/if}
</div>
<div class="container">
	<section class="world__words">
		<h1 class="hero">{title}</h1>
		<p class="lede">{pick(data.headline.body, lang)}</p>
		{#if launch.at !== null && !launch.stopped && !launch.open}<p><strong>{t(lang, 'home.opens', { when: longMoment(launch.at, lang, data.timeZone) })}</strong></p>{/if}
		{#if launch.open && launch.address}<p><strong>{t(lang, 'home.address', { address: launch.address })}</strong></p>{/if}
		<div class="row"><a class="btn btn--big" href="/apply">{t(lang, 'home.apply')}</a>{#if launch.discord}<a class="btn btn--quiet btn--big" href={launch.discord}>{t(lang, 'home.discord')}</a>{/if}</div>
	</section>

	{#if data.about}<section class="section half"><h2>{pick(data.about.title, lang)}</h2><Rich text={pick(data.about.body, lang)} /></section>{/if}
	{#if data.join}<section class="section half"><h2>{pick(data.join.title, lang)}</h2><JoinSteps steps={data.join.steps} discord={launch.discord} {lang} apply="/apply" /></section>{/if}
	{#if data.expect}
		<section class="section"><h2>{pick(data.expect.title, lang)}</h2>
			<div class="trio">{#each data.expect.items as item, i (i)}<div><h3>{pick(item.title, lang)}</h3><p>{pick(item.body, lang)}</p></div>{/each}</div></section>
	{/if}
	{#if data.pictures}
		<section class="section"><h2>{pick(data.pictures.title, lang)}</h2>
			<div class="photos">
				{#each data.pictures.items.filter((item) => data.sizes[item.picture]) as item (item.picture)}
					{const { width, height } = $derived(data.sizes[item.picture])}
					<img src="/pictures/{item.picture}" alt={pick(item.alt, lang)} {width} {height} loading="lazy" decoding="async" />
				{/each}
			</div></section>
	{/if}
	{#if data.events}
		<section class="section half"><h2>{pick(data.events.title, lang)}</h2>
			<ul class="entries">{#each data.events.items as item, i (i)}<li><div class="entries__text"><h3>{pick(item.title, lang)}</h3><p>{pick(item.body, lang)}</p></div>{#if item.day}<div class="entries__end note">{plainDate(item.day, lang)}</div>{/if}</li>{/each}</ul></section>
	{/if}
	{#if data.week}
		<section class="section"><div class="section__head"><h2>{pick(data.week.title, lang)}</h2><a href="/stats">{t(lang, 'home.stats')}</a></div><Leaders leaders={data.week.leaders} {lang} unit={data.unit} /></section>
	{/if}
	{#if data.team}
		<section class="section half" id="team"><h2>{pick(data.team.title, lang)}</h2>
			<ul class="trio people">{#each data.team.items as { player, role } (player.name)}<li><Head src={player.uuid && `/heads/${player.uuid}/48`} size={48} /><strong>{player.name}</strong><span class="note">{pick(role, lang)}</span></li>{/each}</ul></section>
	{/if}
	{#if data.questions}
		<section class="section half"><h2>{pick(data.questions.title, lang)}</h2>
			<div>{#each data.questions.items as item, i (i)}<details class="disclose"><summary>{pick(item.title, lang)}</summary><div class="disclose__body"><Rich text={pick(item.body, lang)} /></div></details>{/each}</div></section>
	{/if}
</div>
