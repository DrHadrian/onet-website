<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import { headUrl } from '#lib/stats/links.ts';
	import Profile from '#lib/stats/Profile.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head><title>{data.player.name}: o-net</title></svelte:head>

{#if data.state === 'public'}<Profile profile={data} {lang} unit={data.unit} timeZone={data.stats.timeZone} />
{:else}
	<section class="state">
		<Head src={headUrl(data.player.uuid, 64)} size={64} />
		<h1>{t(lang, 'stats.profile.privateTitle')}</h1>
		<p>{t(lang, 'stats.profile.privateBody', { name: data.player.name })}</p>
		<a class="btn btn--quiet" href="/stats/leaderboards">{t(lang, 'stats.nav.leaderboards')}</a>
	</section>
{/if}
