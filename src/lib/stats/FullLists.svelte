<script lang="ts">
	/** The full vanilla lists of a profile, one at a time. Filtering works while typing, and as a plain form without scripts. */
	import { integer } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Profile } from '#lib/server/stats/index.ts';
	import { idName } from './values.ts';

	let { list, lists, period, lang }: { list: NonNullable<Profile['list']>; lists: Profile['lists']; period: Profile['period']; lang: Lang } = $props();
	// Starts from the address and follows it; typing overrides it.
	let filter = $derived(list.filter);
	const wanted = $derived(filter.trim().toLowerCase());
	const shown = $derived(wanted === '' ? list.entries.slice(0, list.page) : list.entries.filter(({ id }) => id.includes(wanted) || idName(id).toLowerCase().includes(wanted)));
	const kept = $derived<[string, string][]>(period === 'all-time' ? [] : [['period', period]]);
	const href = (more: Record<string, string>) => `?${new URLSearchParams([...kept, ...Object.entries(more)])}#lists`;
</script>

<section class="section" id="lists" aria-labelledby="lists-head">
	<div class="section__head"><h2 id="lists-head">{t(lang, 'stats.profile.lists')}</h2><p class="note">{t(lang, 'stats.profile.listsLede')}</p></div>
	<nav class="tabs" aria-label={t(lang, 'stats.profile.lists')}>
		{#each lists as { id, names } (id)}<a href={href({ list: id })} aria-current={list.id === id ? 'page' : undefined} data-sveltekit-reset="false">{pick(names, lang)}</a>{/each}
	</nav>
	{#if list.entries.length > 0}
		<form class="field field--narrow" method="GET" action="#lists" data-sveltekit-reset="false">
			{#each [...kept, ['list', list.id]] as [name, value] (name)}<input type="hidden" {name} {value} />{/each}
			<label for="list-filter">{t(lang, 'stats.profile.filter')}</label>
			<input id="list-filter" class="input" type="search" name="filter" bind:value={filter} autocomplete="off" maxlength="64" />
		</form>
		{#if shown.length > 0}
			<div class="table-wrap">
				<table class="table">
					<thead><tr><th scope="col">{t(lang, list.of === 'entities' ? 'stats.profile.mob' : 'stats.profile.item')}</th><th scope="col" class="num">{t(lang, 'stats.profile.amount')}</th></tr></thead>
					<tbody>
						{#each shown as { id, count, icon } (id)}
							<tr>
								<td><span class="item">{#if icon}<img src="/icons/{id}.png" width="24" height="24" alt="" loading="lazy" />{/if}{idName(id)}</span></td>
								<td class="num">{integer(count, lang)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}<p class="note" role="status">{t(lang, 'stats.profile.filterNone', { q: filter.trim() })}</p>{/if}
		{#if wanted === '' && shown.length < list.entries.length}
			<p class="note">
				{t(lang, 'stats.profile.showing', { shown: shown.length, n: list.entries.length })}
				<a href={href({ list: list.id, all: '1' })} data-sveltekit-reset="false">{t(lang, 'stats.profile.showAll', { n: list.entries.length })}</a>
			</p>
		{/if}
	{:else}<p class="note">{t(lang, 'stats.profile.listEmpty')}</p>{/if}
</section>
