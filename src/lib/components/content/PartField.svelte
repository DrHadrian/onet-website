<script lang="ts">
	import type { Field, FieldProblem, Player } from '#lib/content.ts';
	import TextPair from '#lib/components/TextPair.svelte';
	import { t, type TextKey } from '#lib/i18n/index.ts';
	import type { Lang, Text } from '#lib/lang.ts';

	/** One field of a part, for whichever kind it is. */
	let { name, at, field, value = $bindable(), sizes = $bindable(), problem, lang }: {
		name: string; at: string; field: Field; value: unknown; sizes: Record<string, { width: number; height: number }>; problem: FieldProblem | undefined; lang: Lang;
	} = $props();

	const label = $derived(t(lang, `content.field.${name}` as TextKey));
	const id = $derived(`f-${at.replaceAll('.', '-')}`);
	const bad = $derived(problem ? `${id}-bad` : undefined);
	const both = $derived(['line', 'text', 'rich'].includes(field.kind));
	const TYPES: Partial<Record<Field['kind'], string>> = { day: 'date', moment: 'datetime-local', link: 'url' };

	const ROWS: Partial<Record<Field['kind'], number>> = { text: 4, rich: 14 };

	let uploading = $state(false);
	let failed = $state(false);
	async function upload(file: File | undefined) {
		if (file === undefined) return;
		uploading = true;
		failed = false;
		try {
			const answer = await fetch('/api/content/pictures', { method: 'POST', body: file });
			if (!answer.ok) throw new Error(String(answer.status));
			const picture = await answer.json() as { id: string; width: number; height: number };
			sizes = { ...sizes, [picture.id]: picture };
			value = picture.id;
		} catch { failed = true; } finally { uploading = false; }
	}
</script>

<div class="edit__field">
	{#if both}
		<TextPair {label} bind:value={() => value as Text, (v) => (value = v)} {lang} rows={ROWS[field.kind]} {bad} />
		{#if field.kind === 'rich'}<p class="note">{t(lang, 'content.rich')}</p>{/if}
	{:else if field.kind === 'picture'}
		{const size = $derived(sizes[value as string])}
		<div class="field">
			<span class="note">{label}</span>
			{#if size}<img class="edit__picture" src="/pictures/{value}" alt="" width={size.width} height={size.height} loading="lazy" />{/if}
			<div class="upload">
				<div class="row">
					<label class="btn btn--quiet" for={id}>{t(lang, uploading ? 'content.uploading' : 'content.choose')}</label>
					<input {id} type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} aria-describedby={bad} onchange={(e) => { void upload(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
					{#if value}<button class="btn btn--link" type="button" onclick={() => (value = '')}>{t(lang, 'content.remove')}</button>{/if}
					<span class="note">{t(lang, 'content.choose.hint')}</span>
				</div>
			</div>
			{#if failed}<p class="q__bad" role="alert">{t(lang, 'bad.content.picture')}</p>{/if}
		</div>
	{:else if field.kind === 'player'}
		{const player = $derived(value as Player)}
		<div class="field field--narrow"><label for={id}>{label}</label><input class="input" {id} type="text" maxlength="16" autocomplete="off" spellcheck="false" bind:value={player.name} aria-invalid={problem ? 'true' : undefined} aria-describedby={bad} /></div>
	{:else}
		<div class="field field--narrow"><label for={id}>{label}</label><input class="input" {id} type={TYPES[field.kind] ?? 'text'} bind:value={() => value as string, (v) => (value = v)} aria-invalid={problem ? 'true' : undefined} aria-describedby={bad} /></div>
	{/if}
	{#if problem}<p class="q__bad" id={bad}>{t(lang, `bad.content.${problem === 'needed' && !both ? 'missing' : problem}`)}</p>{/if}
</div>
