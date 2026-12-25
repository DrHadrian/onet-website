<script lang="ts">
	import { enhance } from '$app/forms';
	import { refusedText, t } from '#lib/i18n/index.ts';
	let { data, form } = $props();
	const lang = $derived(data.lang);
	const link = $derived(form && 'link' in form ? form.link : null);
</script>

<svelte:head><title>{t(lang, 'app.title')}</title><meta name="robots" content="noindex" /></svelte:head>
<section class="state">
	{#if link}
		<h1>{t(lang, 'app.done')}</h1>
		<a class="btn" href={link}>{t(lang, 'app.back')}</a>
	{:else}
		<h1>{t(lang, 'app.title')}</h1>
		{#if !data.allowed}<p class="alert alert--error">{t(lang, 'app.staffOnly')}</p>
		{:else if !data.valid || form?.refused}<p class="alert alert--error" role="alert">{refusedText(lang, 'invalid')}</p>
		{:else}
			<p class="lede">{t(lang, 'app.body', { device: data.device, name: data.name })}</p>
			<form method="POST" {@attach enhance(() => async ({ result, update }) => {
				await update();
				if (result.type === 'success' && typeof result.data?.link === 'string') window.location.href = result.data.link;
			})}><button class="btn" type="submit">{t(lang, 'app.connect')}</button></form>
		{/if}
	{/if}
</section>
