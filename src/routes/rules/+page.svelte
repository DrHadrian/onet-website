<script lang="ts">
	import PreviewNote from '#lib/components/PreviewNote.svelte';
	import { day } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
	const intro = $derived(pick(data.rules.intro, lang));
</script>

<svelte:head><title>{t(lang, 'nav.rules')}: o-net</title><meta name="description" content={intro || t(lang, 'rules.lede')} /></svelte:head>

<PreviewNote />
<section class="page-head">
	<h1>{t(lang, 'nav.rules')}</h1>
	<p class="lede">{intro || t(lang, 'rules.lede')}</p>
	{#if data.changed !== null}<p class="note">{t(lang, 'rules.changed', { date: day(data.changed, lang, data.timeZone) })}</p>{/if}
</section>
{#if data.rules.items.length === 0}<p class="alert">{t(lang, 'rules.none')}</p>
{:else}<ol class="numbered numbered--quiet">{#each data.rules.items as rule, i (i)}<li id="rule-{i + 1}"><div><h2>{pick(rule.title, lang)}</h2><p class="wrap">{pick(rule.body, lang)}</p></div></li>{/each}</ol>{/if}
