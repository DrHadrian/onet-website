<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head><title>{t(lang, 'login.title')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>
<section class="state">
	<h1>{t(lang, 'login.title')}</h1>
	{#if !data.possible}<p class="alert alert--error" role="alert">{t(lang, 'login.down')}</p>
	{:else}
		{#if data.error}<p class="alert alert--error" role="alert">{t(lang, `login.${data.error}`)}</p>{/if}
		<p class="lede">{t(lang, 'login.body')}</p>
		<a class="btn" href="/auth/discord?next={encodeURIComponent(data.next)}" data-sveltekit-reload data-sveltekit-preload-data="off">{t(lang, 'login.button')}</a>
	{/if}
</section>
