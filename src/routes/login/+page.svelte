<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { t } from '#lib/i18n/index.ts';
	let { data } = $props();
	const lang = $derived(data.lang);

	/** From a link of the game, `/login#t=…`. Browsers send what is behind the # to nobody; it leaves the address bar at once. */
	let token = $state('');
	let form = $state<HTMLFormElement>();
	onMount(async () => {
		if (!location.hash.startsWith('#t=')) return;
		token = location.hash.slice(3);
		history.replaceState(history.state, '', location.pathname);
		await tick();
		form?.submit();
	});
</script>

<svelte:head><title>{t(lang, 'login.title')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>
<section class="state">
	{#if token !== ''}
		<h1>{t(lang, 'connect.title')}</h1>
		<form bind:this={form} method="POST" action="/me/connect?/bring"><input type="hidden" name="token" value={token} /><button class="btn" type="submit">{t(lang, 'connect.button')}</button></form>
	{:else if data.known}
		<h1>{t(lang, 'login.title')}</h1>
		<p class="lede">{t(lang, 'login.already')}</p>
		<a class="btn" href="/me">{t(lang, 'connect.back')}</a>
	{:else}
		<h1>{t(lang, 'login.title')}</h1>
		{#if !data.possible}<p class="alert alert--error" role="alert">{t(lang, 'login.down')}</p>
		{:else}
			{#if data.error}<p class="alert alert--error" role="alert">{t(lang, `login.${data.error}`)}</p>{/if}
			{#if data.connecting}<p class="alert">{t(lang, 'connect.login')}</p>{/if}
			<p class="lede">{t(lang, 'login.body')}</p>
			<a class="btn" href="/auth/discord?next={encodeURIComponent(data.next)}" data-sveltekit-reload data-sveltekit-preload-data="off">{t(lang, 'login.button')}</a>
		{/if}
	{/if}
</section>
