<script lang="ts">
	/** One table of the comparison, from the first player's side. */
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { Better, Names, Unit } from './types.ts';
	import { statValue } from './values.ts';

	interface Row { key: string; names: Names; unit: Unit; better: Better; a: number; b: number }
	let { id, title, rows, players, lang, unit }: { id: string; title: string; rows: Row[]; players: { name: string }[]; lang: Lang; unit: 'km' | 'blocks' } = $props();

	/** As in the game: fewer deaths are ahead, and where neither is better (AFK time, jumps) it only says more or less. */
	function result({ a, b, better }: Row) {
		if (a === b) return { symbol: '=', look: '', word: t(lang, 'stats.compare.equal') };
		if (better === 'neutral') return a > b ? { symbol: '▲', look: '', word: t(lang, 'stats.compare.more') } : { symbol: '▼', look: '', word: t(lang, 'stats.compare.less') };
		return a > b === (better === 'more') ? { symbol: '▲', look: 'up', word: t(lang, 'stats.compare.ahead') } : { symbol: '▼', look: 'down', word: t(lang, 'stats.compare.behind') };
	}
</script>

<section class="section" aria-labelledby="c-{id}">
	<h2 id="c-{id}">{title}</h2>
	<div class="table-wrap">
		<table class="table">
			<thead>
				<tr>
					<th scope="col">{t(lang, 'stats.stat')}</th>
					<th scope="col" class="num"><span class="wrap">{players[0].name}</span></th>
					<th scope="col" class="num"><span class="visually-hidden">{t(lang, 'stats.compare.result')}</span></th>
					<th scope="col" class="num"><span class="wrap">{players[1].name}</span></th>
				</tr>
			</thead>
			<tbody>
				{#each rows.map((row) => ({ ...row, is: result(row) })) as row (row.key)}
					<tr>
						<td>{pick(row.names, lang)}</td>
						<td class="num">{statValue(row.unit, row.a, lang, unit)}</td>
						<td class="num"><span class="vs-arrow {row.is.look}"><span aria-hidden="true">{row.is.symbol}</span><span class="visually-hidden">{row.is.word}</span></span></td>
						<td class="num">{statValue(row.unit, row.b, lang, unit)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</section>
