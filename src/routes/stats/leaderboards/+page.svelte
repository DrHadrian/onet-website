<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	import { boardUrl } from '#lib/stats/links.ts';
	import Periods from '#lib/stats/Periods.svelte';
	import { statValue } from '#lib/stats/values.ts';
	import Who from '#lib/stats/Who.svelte';
	let { data } = $props();
	const lang = $derived(data.lang);
	const allTime = $derived(data.periods.find((p) => p.id === 'all-time')?.names);
</script>

<svelte:head>
	<title>{t(lang, 'stats.nav.leaderboards')}: o-net</title>
	<meta name="description" content={t(lang, 'stats.boards.lede')} />
</svelte:head>

<section class="page-head">
	<h1>{t(lang, 'stats.nav.leaderboards')}</h1>
	<p class="lede">{t(lang, 'stats.boards.lede')}</p>
</section>

<Periods periods={data.periods} current={data.period} href={(id) => (id === 'week' ? '?' : `?period=${id}`)} {lang} />

<div class="board-index after-tabs">
	{#each data.groups as group (group.id)}
		<section class="section" aria-labelledby="g-{group.id}">
			<h2 id="g-{group.id}">{pick(group.names, lang)}</h2>
			<div class="table-wrap">
				<table class="table">
					<thead><tr><th scope="col">{t(lang, 'stats.stat')}</th><th scope="col">{t(lang, 'stats.boards.leader')}</th><th scope="col" class="num hide-s">{t(lang, 'stats.value')}</th></tr></thead>
					<tbody>
						{#each group.stats as stat (stat.key)}
							<tr>
								<td class="stat-link">
									<a href={boardUrl(stat.key, stat.period)}>{pick(stat.names, lang)}</a>
									{#if stat.period !== data.period && allTime}<span class="tag">{pick(allTime, lang)}</span>{/if}
								</td>
								<td class="player">{#if stat.first}<Who player={stat.first} {lang} />{:else}<span class="muted">{t(lang, 'stats.boards.empty')}</span>{/if}</td>
								<td class="num hide-s">{stat.first ? statValue(stat.unit, stat.first.value, lang, data.unit) : ''}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/each}
</div>
