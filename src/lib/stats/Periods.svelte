<script lang="ts">
	/** All time, week, month: the names come from the game server. */
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Names, PeriodId } from './types.ts';

	/** `only`: this stat is only counted all time, the others can't be chosen. */
	let { periods, current, href, lang, only = false }: { periods: { id: PeriodId; names: Names }[]; current: PeriodId; href: (id: PeriodId) => string; lang: Lang; only?: boolean } = $props();
</script>

<nav class="tabs" aria-label={t(lang, 'stats.period')}>
	{#each periods as period (period.id)}
		{#if only && period.id !== 'all-time'}<span aria-disabled="true">{pick(period.names, lang)}</span>
		{:else}<a href={href(period.id)} aria-current={current === period.id ? 'page' : undefined} data-sveltekit-reset="false">{pick(period.names, lang)}</a>{/if}
	{/each}
</nav>
