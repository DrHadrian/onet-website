<script lang="ts">
	/** A public profile: the player card, every stat by category, milestones and the full lists. */
	import { date, dateTime, integer } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Profile } from '#lib/server/stats/index.ts';
	import Causes from './Causes.svelte';
	import FullLists from './FullLists.svelte';
	import { boardUrl } from './links.ts';
	import Periods from './Periods.svelte';
	import Progress from './Progress.svelte';
	import type { Names, Unit } from './types.ts';
	import { duration, idName, statValue } from './values.ts';

	let { profile, lang, unit, timeZone }: { profile: Profile; lang: Lang; unit: 'km' | 'blocks'; timeZone: string } = $props();
	const player = $derived(profile.player);
	const milestone = (m: { names: Names; unit: Unit; value: number }) => `${pick(m.names, lang)}: ${statValue(m.unit, m.value, lang, unit)}`;
</script>

<section class="card" aria-labelledby="player-name">
	<div class="card__body"><img src="/skins/body/{player.uuid}" width="108" height="240" alt="" loading="lazy" decoding="async" /></div>
	<div class="card__main">
		<div class="card__name">
			<h1 id="player-name">{player.name}</h1>
			<a class="btn btn--quiet" href="/stats/compare?a={encodeURIComponent(player.name)}">{t(lang, 'stats.profile.compare')}</a>
		</div>
		<dl class="facts">
			<div><dt>{t(lang, 'stats.profile.joined')}</dt><dd>{date(player.firstSeen, lang, timeZone)}</dd></div>
			<div><dt>{t(lang, 'stats.profile.seen')}</dt><dd>{dateTime(player.lastSeen, lang, timeZone)}</dd></div>
			<div><dt>{t(lang, 'stats.profile.afk')}</dt><dd>{duration(player.afk, lang)}</dd></div>
		</dl>
		<dl class="figures">
			{#if profile.names.active}<div><dt>{pick(profile.names.active, lang)}</dt><dd><span class="figure">{duration(player.active, lang)}</span></dd></div>{/if}
			{#if profile.names.days}<div><dt>{pick(profile.names.days, lang)}</dt><dd><span class="figure">{integer(player.days, lang)}</span></dd></div>{/if}
			{#if profile.names.streak}<div><dt>{pick(profile.names.streak, lang)}</dt><dd><span class="figure">{integer(player.streak, lang)}</span><span class="sub">{t(lang, 'stats.profile.best', { n: integer(player.bestStreak, lang) })}</span></dd></div>{/if}
			<div><dt>{t(lang, 'stats.nav.milestones')}</dt><dd><span class="figure">{profile.milestones.count}/{profile.milestones.total}</span></dd></div>
		</dl>
	</div>
</section>

<div class="after-tabs"><Periods periods={profile.periods} current={profile.period} href={(id) => (id === 'all-time' ? '?' : `?period=${id}`)} {lang} /></div>
{#if profile.quiet}<p class="alert after-tabs" role="status">{t(lang, 'stats.profile.quiet', { name: player.name })}</p>{/if}

<div class="cols">
	{#each profile.categories as category (category.id)}
		<section class="section" aria-labelledby="cat-{category.id}">
			<h2 id="cat-{category.id}">{pick(category.names, lang)}</h2>
			{#if category.rows.length > 0}
				<div class="table-wrap">
					<table class="table">
						<thead><tr><th scope="col">{t(lang, 'stats.stat')}</th><th scope="col" class="num">{t(lang, 'stats.value')}</th><th scope="col" class="num">{t(lang, 'stats.rank')}</th></tr></thead>
						<tbody>
							{#each category.rows as row (row.key)}
								<tr>
									<td>{pick(row.names, lang)}</td>
									<td class="num">{statValue(row.unit, row.value, lang, unit)}</td>
									<td class="num">
										{#if row.rank !== null}<a href={boardUrl(row.key, profile.period)}>{t(lang, 'stats.profile.rankOf', { rank: row.rank })}</a>
										{:else if row.board}<span class="visually-hidden">{t(lang, 'stats.profile.notRanked')}</span>{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			{#if category.allTimeOnly.length > 0}<p class="note">{t(lang, 'stats.profile.allTimeOnly', { names: category.allTimeOnly.map((n) => pick(n, lang)).join(', ') })}</p>{/if}

			{#if category.id === 'combat' && profile.period === 'all-time'}
				<h3>{t(lang, 'stats.profile.deathsBy', { name: player.name })}</h3>
				{#if profile.causes.length > 0}<Causes causes={profile.causes} {lang} />{:else}<p class="note">{t(lang, 'stats.profile.noDeaths', { name: player.name })}</p>{/if}
			{/if}
			{#if category.id === 'exploring' && profile.period === 'all-time'}
				{#if profile.visited.dimensions}
					<h3>{t(lang, 'stats.dimensions')}</h3>
					<ul class="places">
						{#each profile.visited.dimensions as { id, seen } (id)}
							<li class={{ missing: !seen }}>{t(lang, `stats.dimension.${id}`)}<span class="visually-hidden">: {t(lang, seen ? 'stats.profile.visited' : 'stats.profile.notVisited')}</span></li>
						{/each}
					</ul>
				{/if}
				{#if profile.visited.biomes && profile.visited.biomes.length > 0}
					<h3>{t(lang, 'stats.profile.biomes')}</h3>
					<ul class="places">{#each profile.visited.biomes as biome (biome)}<li>{idName(biome)}</li>{/each}</ul>
				{/if}
			{/if}
		</section>
	{/each}

	{#if profile.shopsHidden}
		<section class="section" aria-labelledby="cat-shops">
			<h2 id="cat-shops">{pick(profile.shopsHidden, lang)}</h2>
			<p class="note">{t(lang, 'stats.profile.shopsHidden', { name: player.name })}</p>
		</section>
	{/if}

	<section class="section" aria-labelledby="milestones">
		<div class="section__head"><h2 id="milestones">{t(lang, 'stats.nav.milestones')}</h2><a href="/stats/milestones">{t(lang, 'stats.profile.allMilestones')}</a></div>
		<h3>{t(lang, 'stats.profile.reached')}</h3>
		{#if profile.milestones.count > 0}
			<ul class="milestones">
				{#each profile.milestones.reached as m (m.id)}<Progress label={milestone(m)} note={m.at === 0 ? t(lang, 'stats.reachedEarlier') : t(lang, 'stats.reachedOn', { date: date(m.at, lang, timeZone) })} />{/each}
			</ul>
			{#if profile.milestones.count > profile.milestones.reached.length}<p class="note">{t(lang, 'stats.profile.latest', { shown: profile.milestones.reached.length, n: profile.milestones.count })}</p>{/if}
		{:else}<p class="note">{t(lang, 'stats.profile.noneReached')}</p>{/if}
		<h3>{t(lang, 'stats.profile.next')}</h3>
		{#if profile.milestones.next.length > 0}
			<ul class="milestones">
				{#each profile.milestones.next as m (m.id)}
					<Progress label={milestone(m)} note={t(lang, 'stats.progress', { value: statValue(m.unit, m.current, lang, unit), total: statValue(m.unit, m.value, lang, unit) })} ratio={m.current / m.value} />
				{/each}
			</ul>
		{:else}<p class="note">{t(lang, 'stats.profile.allReached')}</p>{/if}
	</section>
</div>

{#if profile.list}<FullLists list={profile.list} lists={profile.lists} period={profile.period} {lang} />{/if}
