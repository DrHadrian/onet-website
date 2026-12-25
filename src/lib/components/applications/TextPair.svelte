<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import type { Lang, Text } from '#lib/lang.ts';
	let { label, value = $bindable(), lang, long = false }: { label: string; value: Text; lang: Lang; long?: boolean } = $props();
	const uid = $props.id();
	const languages = ['en', 'de'] as const;
</script>

<div class="both">
	{#each languages as l (l)}
		<div class="field">
			<label for="{uid}-{l}">{label} ({t(lang, l === 'en' ? 'edit.english' : 'edit.german')})</label>
			{#if long}<textarea class="input input--low" id="{uid}-{l}" lang={l} rows="2" bind:value={value[l]}></textarea>
			{:else}<input class="input" id="{uid}-{l}" lang={l} type="text" autocomplete="off" bind:value={value[l]} />{/if}
		</div>
	{/each}
</div>
