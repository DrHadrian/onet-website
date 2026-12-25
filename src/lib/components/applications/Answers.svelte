<script lang="ts">
	import { plainDate } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import Icon from '#lib/kit/Icon.svelte';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { ShownAnswer } from '#lib/server/applications/index.ts';

	let { answers, lang }: { answers: ShownAnswer[]; lang: Lang } = $props();
</script>

<dl class="answers">
	{#each answers as answer (answer.id)}
		<div>
			<dt>{pick(answer.label, lang)}</dt>
			{#if answer.images !== null}
				<dd class="pictures">
					{#each answer.images as id, i (id)}<a href="/images/{id}" target="_blank" rel="noopener"><img src="/images/{id}" alt={t(lang, 'picture.alt', { n: i + 1 })} loading="lazy" /></a>{/each}
				</dd>
			{:else if answer.choices !== null}
				<dd>{answer.choices.map((c) => pick(c, lang)).join(', ')}</dd>
			{:else if answer.type === 'checkbox'}
				<dd><Icon name="check" /></dd>
			{:else}
				<dd class="wrap">{answer.type === 'date' && answer.text !== null ? plainDate(answer.text, lang) : answer.text}</dd>
			{/if}
		</div>
	{/each}
</dl>
