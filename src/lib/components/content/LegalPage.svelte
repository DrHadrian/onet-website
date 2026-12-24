<script lang="ts">
	import PreviewNote from '#lib/components/PreviewNote.svelte';
	import Rich from '#lib/components/Rich.svelte';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang, type Text } from '#lib/lang.ts';
	let { title, body, lang }: { title: 'legal.imprint' | 'legal.privacy'; body: Text; lang: Lang } = $props();
	const text = $derived(pick(body, lang));
</script>

<svelte:head><title>{t(lang, title)}: o-net</title></svelte:head>
<PreviewNote />
<section class="page-head"><h1>{t(lang, title)}</h1></section>
{#if text}<Rich {text} />{:else}<p class="alert">{t(lang, 'legal.none')}</p>{/if}
