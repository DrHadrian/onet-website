<script lang="ts">
	import { date, integer } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	import Progress from '#lib/stats/Progress.svelte';
	import type { Names, Unit } from '#lib/stats/types.ts';
	import { statValue } from '#lib/stats/values.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
	const label = (m: { names: Names; unit: Unit; value: number }) => `${pick(m.names, lang)}: ${statValue(m.unit, m.value, lang, data.unit)}`;
	function state(goal: (typeof data.goals)[number]): string {
		if (goal.reached !== null) return goal.reached === 0 ? t(lang, 'stats.reachedEarlier') : t(lang, 'stats.reachedOn', { date: date(goal.reached, lang, data.stats.timeZone) });
		if (goal.total === null) return t(lang, 'stats.milestones.pending');
		return t(lang, 'stats.progress', { value: statValue(goal.unit, goal.total, lang, data.unit), total: statValue(goal.unit, goal.value, lang, data.unit) });
	}
</script>

<svelte:head>
	<title>{t(lang, 'stats.nav.milestones')}: o-net</title>
	<meta name="description" content={t(lang, 'stats.milestones.lede')} />
</svelte:head>

<section class="page-head">
	<h1>{t(lang, 'stats.nav.milestones')}</h1>
	<p class="lede">{t(lang, 'stats.milestones.lede')}</p>
</section>

{#if data.goals.length > 0}
	<section class="section" id="goals" aria-labelledby="goals-head">
		<div class="section__head"><h2 id="goals-head">{t(lang, 'stats.milestones.goals')}</h2><p class="note">{t(lang, 'stats.milestones.goalsLede')}</p></div>
		<ul class="milestones">
			{#each data.goals as goal (goal.id)}<Progress label={label(goal)} note={state(goal)} ratio={goal.reached !== null ? 1 : Math.min(1, (goal.total ?? 0) / goal.value)} done={goal.reached !== null} />{/each}
		</ul>
	</section>
{/if}

<div class="cols">
	{#each data.groups as group (group.type)}
		<section class="section" aria-labelledby="type-{group.type}">
			<h2 id="type-{group.type}">{t(lang, `stats.milestones.${group.type}`)}</h2>
			<div class="table-wrap">
				<table class="table">
					<caption>{t(lang, 'stats.acrossProfiles', { n: integer(data.profiles, lang) })}</caption>
					<thead><tr><th scope="col">{t(lang, 'stats.milestones.milestone')}</th><th scope="col" class="num">{t(lang, 'stats.milestones.players')}</th></tr></thead>
					<tbody>
						{#each group.milestones as m (m.id)}
							<tr><td>{label(m)}{#if m.everyone}{' '}<span class="tag">{t(lang, 'stats.milestones.everyone')}</span>{/if}</td><td class="num">{integer(m.players, lang)}</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/each}
</div>
