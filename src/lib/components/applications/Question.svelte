<script lang="ts">
	import { LIMITS, type Answer, type Field, type Problem } from '#lib/applications/form.ts';
	import { t } from '#lib/i18n/index.ts';
	import Icon from '#lib/kit/Icon.svelte';
	import { pick, type Lang } from '#lib/lang.ts';

	let { field, lang, slug, value = $bindable(), problem, preview = false, onchange }: {
		field: Field; lang: Lang; slug: string; value: Answer | undefined; problem?: Problem; preview?: boolean; onchange?: () => void;
	} = $props();

	/** The server's limit too (core/images.ts). */
	const MAX_FILE = 8 * 1024 * 1024;
	const uid = $props.id();
	const name = $derived(preview ? undefined : `a.${field.id}`);
	const helpId = $derived(pick(field.help, lang) || field.type === 'long' || field.type === 'images' ? `${uid}-help` : undefined);
	const described = $derived([helpId, problem ? `${uid}-bad` : undefined].filter(Boolean).join(' ') || undefined);
	const invalid = $derived(problem ? 'true' as const : undefined);
	const list = $derived(Array.isArray(value) ? value : []);
	const longest = $derived(Math.min(field.max ?? LIMITS.long, LIMITS.long));
	const pictures = $derived(Math.min(field.max ?? 4, LIMITS.images));

	let busy = $state(false);
	let failed = $state<string[]>([]);
	let tooMany = $state(false);
	let over = $state(false);
	let zone = $state<HTMLElement>();
	let ready = $state(false);
	$effect(() => { ready = true; });

	function set(next: Answer) { value = next; onchange?.(); }
	function toggle(id: string, on: boolean) { set(on ? [...list, id] : list.filter((x) => x !== id)); }

	async function upload(chosen: File[]) {
		if (busy || preview) return;
		const files = chosen.slice(0, pictures - list.length);
		tooMany = files.length < chosen.length;
		busy = true;
		failed = [];
		for (const file of files) {
			const response = file.size > MAX_FILE ? null
				: await fetch(`/api/apply/images?form=${encodeURIComponent(slug)}&field=${encodeURIComponent(field.id)}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file }).catch(() => null);
			if (response?.ok) set([...list, ((await response.json()) as { id: string }).id]);
			else failed = [...failed, file.name];
		}
		busy = false;
	}
	async function picked(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		await upload([...(input.files ?? [])]);
		input.value = '';
	}

	/** Files dragged over the page. Next to the box they do nothing: the browser would open them and leave the form. */
	function drag(event: DragEvent) {
		if (field.type !== 'images' || !event.dataTransfer?.types.includes('Files')) return;
		// With several picture questions, one of them may already have taken it.
		const inside = zone?.contains(event.target as Node) === true && !busy && !preview;
		if (event.type === 'dragover') {
			if (inside) event.dataTransfer.dropEffect = 'copy';
			else if (!event.defaultPrevented) event.dataTransfer.dropEffect = 'none';
		}
		event.preventDefault();
		over = inside && event.type === 'dragover';
		if (inside && event.type === 'drop') void upload([...event.dataTransfer.files]);
	}
	function remove(id: string) {
		tooMany = false;
		set(list.filter((x) => x !== id));
		void fetch(`/api/apply/images/${id}`, { method: 'DELETE' }).catch(() => undefined); // left-over files are cleaned up by the server
	}
</script>

<svelte:window ondragover={drag} ondrop={drag} ondragleave={(e) => { if (e.relatedTarget === null) over = false; }} />

{#snippet label()}{pick(field.label, lang)}{#if !field.required}&nbsp;<span class="optional">{t(lang, 'form.optional')}</span>{/if}{/snippet}
{#snippet notes()}
	{#if helpId}
		<p class="q__help" id="{uid}-help">
			{pick(field.help, lang)}
			{#if field.type === 'long'}{t(lang, 'form.count', { n: [...String(value ?? '').trim()].length, max: longest })}{/if}
			{#if field.type === 'images'}{t(lang, 'picture.limits', { max: pictures })}{/if}
		</p>
	{/if}
	{#if problem}<p class="q__bad" id="{uid}-bad">{t(lang, `bad.${problem.key}`, { n: problem.n ?? '' })}</p>{/if}
{/snippet}

{#if field.type === 'choice'}
	<fieldset class="q" aria-describedby={described}>
		<legend class="q__label">{@render label()}</legend>
		<div class="options">
			{#each field.options as option (option.id)}
				<label class="option">
					{#if field.multiple}
						<input type="checkbox" {name} value={option.id} checked={list.includes(option.id)} onchange={(e) => toggle(option.id, e.currentTarget.checked)} />
					{:else}
						<input type="radio" name={name ?? uid} value={option.id} checked={value === option.id} onchange={() => set(option.id)} />
					{/if}
					<span>{pick(option.label, lang)}</span>
				</label>
			{/each}
		</div>
		{@render notes()}
	</fieldset>
{:else if field.type === 'checkbox'}
	<div class="q">
		<label class="option">
			<input type="checkbox" {name} checked={value === true} aria-describedby={described} aria-invalid={invalid} onchange={(e) => set(e.currentTarget.checked)} />
			<span>{@render label()}</span>
		</label>
		{@render notes()}
	</div>
{:else if field.type === 'images'}
	<fieldset class="q" aria-describedby={described}>
		<legend class="q__label">{@render label()}</legend>
		<div class={['upload', over && 'upload--over']} bind:this={zone}>
			{#if list.length > 0}
				<div class="pictures">
					{#each list as id, i (id)}
						<figure>
							<img src="/images/{id}" alt={t(lang, 'picture.alt', { n: i + 1 })} />
							<input type="hidden" {name} value={id} />
							{#if ready}<button class="btn btn--quiet" type="button" aria-label={t(lang, 'picture.remove', { n: i + 1 })} onclick={() => remove(id)}><Icon name="cross" /></button>{/if}
						</figure>
					{/each}
				</div>
			{/if}
			{#if ready && list.length < pictures}
				<label class="row">
					<input type="file" accept="image/png,image/jpeg,image/webp" multiple={pictures > 1} disabled={busy || preview} onchange={picked} />
					<span class="btn btn--quiet" aria-disabled={busy}>{t(lang, busy ? 'picture.busy' : 'picture.pick')}</span>
					{#if !busy}<span class="upload__hint">{t(lang, 'picture.drop')}</span>{/if}
				</label>
			{/if}
			<noscript>{t(lang, 'picture.script')}</noscript>
			<div aria-live="polite">{#each failed as file (file)}<p class="q__bad">{t(lang, 'picture.failed', { name: file })}</p>{/each}{#if tooMany}<p class="q__bad">{t(lang, 'picture.many', { max: pictures })}</p>{/if}</div>
		</div>
		{@render notes()}
	</fieldset>
{:else}
	<div class="q">
		<label class="q__label" for="{uid}-in">{@render label()}</label>
		{#if field.type === 'long'}
			<textarea class="input" id="{uid}-in" {name} rows="5" aria-describedby={described} aria-invalid={invalid} value={String(value ?? '')} oninput={(e) => set(e.currentTarget.value)}></textarea>
		{:else if field.type === 'number'}
			<input class="input" id="{uid}-in" {name} type="text" inputmode="decimal" autocomplete="off" aria-describedby={described} aria-invalid={invalid} value={String(value ?? '')}
				oninput={(e) => { const raw = e.currentTarget.value.trim(); const n = Number(raw.replace(',', '.')); set(raw === '' || !Number.isFinite(n) ? raw : n); }} />
		{:else if field.type === 'date'}
			<input class="input" id="{uid}-in" {name} type="date" aria-describedby={described} aria-invalid={invalid} value={String(value ?? '')} oninput={(e) => set(e.currentTarget.value)} />
		{:else}
			<input class="input" id="{uid}-in" {name} type="text" autocomplete="off" spellcheck={field.type === 'minecraft' ? 'false' : undefined} maxlength={field.type === 'minecraft' ? 16 : undefined}
				aria-describedby={described} aria-invalid={invalid} value={String(value ?? '')} oninput={(e) => set(e.currentTarget.value)} />
		{/if}
		{@render notes()}
	</div>
{/if}
