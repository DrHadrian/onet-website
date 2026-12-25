<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import World from '#lib/pictures/World.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head>
	<title>o-net: {t(lang, 'home.title')}</title>
	<meta name="description" content={t(lang, 'home.lede')} />
</svelte:head>

<div class="world"><World /></div>
<div class="container">
	<section class="world__words">
		<h1 class="hero">{t(lang, 'home.title')}</h1>
		<p class="lede">{t(lang, 'home.lede')}</p>
	</section>
</div>
