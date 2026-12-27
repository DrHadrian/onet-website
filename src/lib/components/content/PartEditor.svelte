<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { emptyEntry, hasPreview, shapeOf, type List, type PartId, type PartProblems } from '#lib/content.ts';
	import { t } from '#lib/i18n/index.ts';
	import type { Lang } from '#lib/lang.ts';
	import PartField from './PartField.svelte';

	/** The fields of one part, with what was previewed but not saved. Made anew ({#key}) for another part or a newer version. */
	let { id, version, stored, draft, sizes: given, problems, lang }: { id: PartId; version: number; stored: unknown; draft: unknown; sizes: Record<string, { width: number; height: number }>; problems: PartProblems; lang: Lang } = $props();

	type Entry = Record<string, unknown>;
	const shape = $derived(shapeOf(id));
	let value = $state(untrack(() => structuredClone($state.snapshot(draft ?? stored)) as Record<string, unknown>));
	let sizes = $state(untrack(() => given));
	const before = untrack(() => JSON.stringify(stored));
	const json = $derived(JSON.stringify(value));
	let sending = false;
	const dirty = $derived(json !== before);

	const entries = (name: string) => value[name] as Entry[];
	const swap = (list: Entry[], a: number, b: number) => { [list[a], list[b]] = [list[b], list[a]]; };
	beforeNavigate((navigation) => { if (dirty && !sending && !navigation.willUnload && !confirm(t(lang, 'content.leave'))) navigation.cancel(); });
</script>

<svelte:window onbeforeunload={(e) => { if (dirty && !sending) e.preventDefault(); }} />

<form class="questions" method="POST" action="?/save&part={id}"
	{@attach enhance(() => { sending = true; return async ({ update }) => { await update({ reset: false }); sending = false; }; })}>
	<input type="hidden" name="version" value={version} />
	<input type="hidden" name="value" value={json} />
	{#each Object.entries(shape) as [name, field] (name)}
		{#if 'list' in field}
			{const list = $derived(entries(name))}
			<div>
				{#each list as entry, i (entry)}
					<fieldset class="record edit__entry">
						<legend class="visually-hidden">{t(lang, 'content.entry', { n: i + 1 })}</legend>
						{#each Object.entries((field as List).list) as [key, f] (key)}<PartField name={key} at="{name}.{i}.{key}" field={f} bind:value={entry[key]} bind:sizes problem={problems[`${name}.${i}.${key}`]} {lang} />{/each}
						<div class="row">
							{#if i > 0}<button class="btn btn--link" type="button" onclick={() => swap(list, i, i - 1)}>{t(lang, 'content.up')}</button>{/if}
							{#if i < list.length - 1}<button class="btn btn--link" type="button" onclick={() => swap(list, i, i + 1)}>{t(lang, 'content.down')}</button>{/if}
							<button class="btn btn--link" type="button" onclick={() => list.splice(i, 1)}>{t(lang, 'content.remove')}</button>
						</div>
					</fieldset>
				{/each}
				{#if list.length < field.most}<button class="btn btn--quiet edit__add" type="button" onclick={() => list.push(emptyEntry(field))}>{t(lang, 'content.add')}</button>{/if}
			</div>
		{:else}
			<PartField {name} at={name} {field} bind:value={value[name]} bind:sizes problem={problems[name]} {lang} />
		{/if}
	{/each}
	<div class="row">
		<button class="btn" type="submit" disabled={!dirty}>{t(lang, 'content.save')}</button>
		{#if hasPreview(id)}<button class="btn btn--quiet" type="submit" formaction="?/preview&part={id}">{t(lang, 'content.preview')}</button>{/if}
		{#if draft !== null}<button class="btn btn--link" type="submit" formaction="?/discard&part={id}">{t(lang, 'content.discard')}</button>{/if}
		<span class="note" aria-live="polite">{#if dirty}{t(lang, 'content.unsaved')}{/if}</span>
	</div>
</form>
