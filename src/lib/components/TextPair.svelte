<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	import type { Lang, Text } from '#lib/lang.ts';
	/** A text staff write, English and German side by side. `rows`: a field for longer texts. `bad`: the id of what is wrong with it. */
	let { label, value = $bindable(), lang, rows, bad }: { label: string; value: Text; lang: Lang; rows?: number; bad?: string } = $props();
	const uid = $props.id();
	const languages = ['en', 'de'] as const;
</script>

<div class="both">
	{#each languages as l (l)}
		<div class="field">
			<label for="{uid}-{l}">{label} ({t(lang, l === 'en' ? 'edit.english' : 'edit.german')})</label>
			{#if rows}<textarea class={['input', rows < 4 && 'input--low']} id="{uid}-{l}" lang={l} {rows} bind:value={value[l]} aria-invalid={bad ? 'true' : undefined} aria-describedby={bad}></textarea>
			{:else}<input class="input" id="{uid}-{l}" lang={l} type="text" autocomplete="off" bind:value={value[l]} aria-invalid={bad ? 'true' : undefined} aria-describedby={bad} />{/if}
		</div>
	{/each}
</div>
