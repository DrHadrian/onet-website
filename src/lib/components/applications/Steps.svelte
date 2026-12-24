<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import type { Lang } from '#lib/lang.ts';
	/** How to get in. The first step is joining our Discord, so the invite is next to it. */
	let { steps, invite, lang }: { steps: { title: string; text: string }[]; invite: string | null; lang: Lang } = $props();
</script>

<ol class="numbered">
	{#each steps as step, i (i)}
		<li><div><h3>{step.title}</h3><p>{step.text}</p></div>{#if i === 0 && invite !== null}<a class="btn btn--quiet" href={invite} rel="noopener">{t(lang, 'apply.discord')}</a>{/if}</li>
	{/each}
</ol>
