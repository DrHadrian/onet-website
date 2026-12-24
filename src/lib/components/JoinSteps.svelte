<script lang="ts">
	import type { Part } from '#lib/content.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';

	/** The way in, step by step. The first step leads to Discord (when the invite is known), the second to the form. */
	let { steps, discord, lang, apply = null }: { steps: Part<'join'>['steps']; discord: string; lang: Lang; apply?: string | null } = $props();
</script>

<ol class="numbered">
	{#each steps as step, i (i)}
		<li>
			<div><h3>{pick(step.title, lang)}</h3><p>{pick(step.body, lang)}</p></div>
			{#if i === 0 && discord}<a class="btn btn--quiet" href={discord}>{t(lang, 'home.discord')}</a>
			{:else if i === 1 && apply}<a class="btn btn--quiet" href={apply}>{t(lang, 'home.apply')}</a>{/if}
		</li>
	{/each}
</ol>
