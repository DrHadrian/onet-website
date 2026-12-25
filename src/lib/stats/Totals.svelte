<script lang="ts">
	/** Numbers of the whole server, in the pixel face. */
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Names, Unit } from './types.ts';
	import { statValue } from './values.ts';

	interface Total { key: string; names: Names; unit: Unit; total: number }
	let { totals, lang, unit, more }: { totals: Total[]; lang: Lang; unit: 'km' | 'blocks'; more?: { label: string; value: string } } = $props();
	const text = (t: Total) => {
		const value = statValue(t.unit, t.total, lang, unit);
		// A long distance may break before its unit: on a phone it is wider than its column.
		return t.unit === 'centimetres' ? value.replaceAll('\u00a0', ' ') : value;
	};
</script>

<dl class="figures">
	{#each totals as total (total.key)}<div><dt>{pick(total.names, lang)}</dt><dd><span class="figure">{text(total)}</span></dd></div>{/each}
	{#if more}<div><dt>{more.label}</dt><dd><span class="figure">{more.value}</span></dd></div>{/if}
</dl>
