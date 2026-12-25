<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Distances } from '#lib/server/core/requests.ts';
	import type { pages } from '#lib/server/stats/index.ts';
	import { boardUrl } from './links.ts';
	import { statValue } from './values.ts';
	import Who from './Who.svelte';

	/** The first three of this week on a few boards. */
	let { leaders, lang, unit }: { leaders: ReturnType<typeof pages.start>['leaders']; lang: Lang; unit: Distances } = $props();
</script>

<div class="leaders">
	{#each leaders as board (board.key)}
		<div class="leader">
			<h3><a href={boardUrl(board.key)}>{pick(board.names, lang)}</a></h3>
			{#if board.places.length > 0}
				<ol>
					{#each board.places as place (place.uuid)}
						<li>
							<span class="place">{#if place.rank === 1}<span class="first">1</span>{:else}{place.rank}{/if}</span>
							<Who player={place} {lang} />
							<span class="val">{statValue(board.unit, place.value, lang, unit)}</span>
						</li>
					{/each}
				</ol>
			{:else}<p class="note">{t(lang, 'stats.start.weekEmpty')}</p>{/if}
		</div>
	{/each}
</div>
