<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import Search from '#lib/stats/Search.svelte';
	import Who from '#lib/stats/Who.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head><title>{t(lang, 'stats.search.title')}: o-net</title></svelte:head>

<section class="page-head"><h1>{data.q === '' ? t(lang, 'stats.search.title') : t(lang, 'stats.search.results', { q: data.q })}</h1></section>
<Search {lang} value={data.q} />

{#if data.q === ''}<p class="note">{t(lang, 'stats.search.empty')}</p>
{:else if data.results.length === 0}<p class="note wrap">{t(lang, 'stats.search.none', { q: data.q })}</p>
{:else}
	<div class="table-wrap">
		<table class="table">
			<thead><tr><th scope="col">{t(lang, 'stats.player')}</th></tr></thead>
			<tbody>{#each data.results as player (player.uuid)}<tr><td class="player"><Who {player} {lang} /></td></tr>{/each}</tbody>
		</table>
	</div>
{/if}
