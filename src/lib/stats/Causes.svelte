<script lang="ts">
	/** Death causes as parts of a whole: the four most common ones, and the rest. */
	import { integer, percent } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Names } from './types.ts';

	let { causes, lang, caption }: { causes: { key: string; names: Names; value: number }[]; lang: Lang; caption?: string } = $props();
	const sum = (list: { value: number }[]) => list.reduce((s, c) => s + c.value, 0);
	const total = $derived(sum(causes));
	const bands = $derived([
		...causes.slice(0, 4).map((c, i) => ({ label: pick(c.names, lang), value: c.value, look: `c${i + 1}` })),
		...(causes.length > 4 ? [{ label: t(lang, 'stats.causesOther'), value: sum(causes.slice(4)), look: 'c5' }] : [])
	]);
</script>

<div class="stack" aria-hidden="true">{#each bands as band (band.look)}<span class={band.look} style:flex-grow={band.value}></span>{/each}</div>
<table class="table">
	<thead class="visually-hidden"><tr><th scope="col">{t(lang, 'stats.cause')}</th><th scope="col">{t(lang, 'stats.value')}</th><th scope="col">{t(lang, 'stats.share')}</th></tr></thead>
	<tbody>
		{#each bands as band (band.look)}
			<tr>
				<td><span class="swatch {band.look}" aria-hidden="true"></span>{band.label}</td>
				<td class="num">{integer(band.value, lang)}</td>
				<td class="num muted">{percent(band.value / total, lang)}</td>
			</tr>
		{/each}
	</tbody>
	{#if caption}<caption>{caption}</caption>{/if}
</table>
