<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	let { data, form } = $props();
	const lang = $derived(data.lang);
	const link = $derived(data.link?.ok ? data.link : null);
	const reason = $derived(form?.reason ?? (data.link && !data.link.ok ? data.link.reason : null));
</script>

<svelte:head><title>{t(lang, 'connect.title')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>
<section class="state">
	<h1>{t(lang, 'connect.title')}</h1>
	{#if reason !== null}<p class="alert alert--error" role="alert">{t(lang, `connect.${reason}`)}</p>
	{:else if link === null}<p class="lede">{t(lang, 'connect.none')}</p>
	{:else if link.owner === 'you'}<p class="lede">{t(lang, 'connect.yours', { name: link.name })}</p>
	{:else}
		<h2 class="wrap">{t(lang, 'connect.ask', { name: link.name })}</h2>
		<p class="lede">{t(lang, 'connect.body')}</p>
		{#if link.owner === 'someone'}<p class="alert alert--warn">{t(lang, 'connect.other')}</p>{/if}
		<div class="row">
			<form method="POST" action="?/connect"><button class="btn" type="submit">{t(lang, 'connect.button')}</button></form>
			<form method="POST" action="?/not"><button class="btn btn--quiet" type="submit">{t(lang, 'connect.not')}</button></form>
		</div>
	{/if}
	{#if reason !== null || link === null || link.owner === 'you'}<a class="btn btn--quiet" href="/me">{t(lang, 'connect.back')}</a>{/if}
</section>
