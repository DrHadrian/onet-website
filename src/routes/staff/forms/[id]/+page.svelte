<script lang="ts">
	import { enhance } from '$app/forms';
	import { beforeNavigate } from '$app/navigation';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import ConditionEdit from '#lib/components/applications/ConditionEdit.svelte';
	import Question from '#lib/components/applications/Question.svelte';
	import TextPair from '#lib/components/TextPair.svelte';
	import { FIELD_TYPES, visibleFields, type Answers, type Fault, type Field, type FieldType, type FormDefinition } from '#lib/applications/form.ts';
	import { refusedText, t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';

	let { data, form } = $props();
	const lang = $derived(data.lang);
	let def = $state<FormDefinition>(untrack(() => structuredClone(data.form.definition)));
	let slug = $state(untrack(() => data.form.slug));
	let savedAs = $state(untrack(() => JSON.stringify(data.form.definition) + data.form.slug));
	const json = $derived(JSON.stringify(def));
	const dirty = $derived(json + slug !== savedAs);
	const faults = $derived(form && 'detail' in form && Array.isArray(form.detail) ? form.detail as Fault[] : []);
	const faultText = ({ at, key, n = 0, m = 0, min = 0, max = 0 }: Fault) => `${t(lang, `fault.at.${at}`, { n, m })}: ${t(lang, `fault.${key}`, { min, max })}`;
	let ready = $state(false);
	$effect(() => { ready = true; });

	let previewLang = $state<Lang>(untrack(() => data.lang));
	let answers = $state<Answers>({});
	const facts = { discordDays: 400, attempt: 1 };
	const asked = $derived(visibleFields(def, answers, facts));

	const id = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
	const empty = () => ({ en: '', de: '' });
	const before = (fieldId: string): Field[] => { const all = def.pages.flatMap((p) => p.fields); return all.slice(0, all.findIndex((f) => f.id === fieldId)); };
	const everything = $derived(def.pages.flatMap((p) => p.fields));

	/** New questions start unfolded, and stay as the person leaves them. */
	const fresh = new SvelteSet<string>();
	function addQuestion(page: number) {
		const key = id('q');
		fresh.add(key);
		def.pages[page].fields.push({ id: key, type: 'short', label: empty(), help: empty(), required: true, min: null, max: null, multiple: false, options: [], showIf: null });
	}
	function setType(field: Field, type: FieldType) {
		field.type = type;
		field.min = null;
		field.max = null;
		field.multiple = false;
		field.options = type === 'choice' ? (field.options.length >= 2 ? field.options : [{ id: id('c'), label: empty() }, { id: id('c'), label: empty() }]) : [];
	}
	/** Moves a question up or down, also across pages. */
	function move(page: number, at: number, by: -1 | 1) {
		const from = def.pages[page].fields;
		const [field] = from.splice(at, 1);
		const target = at + by;
		if (target >= 0 && target <= from.length) from.splice(target, 0, field);
		else if (by === -1) def.pages[page - 1].fields.push(field);
		else def.pages[page + 1].fields.unshift(field);
	}
	function duplicate(page: number, at: number) {
		const copy = $state.snapshot(def.pages[page].fields[at]) as Field;
		def.pages[page].fields.splice(at + 1, 0, { ...copy, id: id('q') });
	}
	const swap = <T,>(list: T[], a: number, b: number) => { [list[a], list[b]] = [list[b], list[a]]; };
	const number = (raw: string): number | null => { const n = Number(raw.replace(',', '.')); return raw.trim() === '' || !Number.isFinite(n) ? null : n; };
	const limited = (type: FieldType, multiple: boolean) => ['short', 'long', 'number', 'images'].includes(type) || (type === 'choice' && multiple);

	beforeNavigate((navigation) => { if (dirty && !navigation.willUnload && !confirm(t(lang, 'edit.unsaved'))) navigation.cancel(); });
</script>

<svelte:window onbeforeunload={(e) => { if (dirty) e.preventDefault(); }} />
<svelte:head><title>{pick(def.title, lang)}: {t(lang, 'forms.edit')}, o-net</title><meta name="robots" content="noindex" /></svelte:head>
<noscript><p class="alert alert--error">{t(lang, 'edit.script')}</p></noscript>

{#if ready}
<div class="editor">
	<div class="editor__form">
		<p><a href="/staff/forms">{t(lang, 'forms.title')}</a></p>
		<h1>{pick(def.title, lang) || t(lang, 'forms.new')}</h1>

		<section class="block">
			<TextPair label={t(lang, 'edit.formTitle')} bind:value={def.title} {lang} />
			<TextPair label={t(lang, 'edit.intro')} bind:value={def.intro} {lang} rows={2} />
			<div class="field field--narrow"><label for="slug">{t(lang, 'forms.address')}</label><input class="input" id="slug" type="text" maxlength="40" autocomplete="off" aria-describedby="slug-help" bind:value={slug} /><p class="note" id="slug-help">{data.origin}/apply/{slug}</p></div>
		</section>

		{#each def.pages as page, p (page.id)}
			<section class="block">
				<div class="split"><h2>{t(lang, 'edit.page', { n: p + 1 })}</h2>
					<div class="row">
						{#if p > 0}<button class="btn btn--link" type="button" onclick={() => swap(def.pages, p, p - 1)}>{t(lang, 'edit.up')}</button>{/if}
						{#if p < def.pages.length - 1}<button class="btn btn--link" type="button" onclick={() => swap(def.pages, p, p + 1)}>{t(lang, 'edit.down')}</button>{/if}
						{#if def.pages.length > 1}<button class="btn btn--link" type="button" onclick={() => def.pages.splice(p, 1)}>{t(lang, 'edit.removePage')}</button>{/if}
					</div></div>
				<TextPair label={t(lang, 'edit.pageTitle')} bind:value={page.title} {lang} />
				{#each page.fields as field, f (field.id)}
					{const earlier = $derived(before(field.id))}
					<details class="q-edit" open={fresh.has(field.id)}>
						<summary><strong>{pick(field.label, lang) || t(lang, 'edit.question')}</strong><span>{t(lang, `type.${field.type}`)}</span></summary>
						<div class="q-edit__body">
							<TextPair label={t(lang, 'edit.question')} bind:value={field.label} {lang} />
							<TextPair label={t(lang, 'edit.help')} bind:value={field.help} {lang} />
							<div class="grid3">
								<div class="field"><label for="type-{field.id}">{t(lang, 'edit.type')}</label>
									<select class="input" id="type-{field.id}" value={field.type} onchange={(e) => setType(field, e.currentTarget.value as FieldType)}>{#each FIELD_TYPES as type (type)}<option value={type}>{t(lang, `type.${type}`)}</option>{/each}</select></div>
								{#if limited(field.type, field.multiple)}
									<div class="field"><label for="min-{field.id}">{t(lang, 'edit.min')}</label><input class="input" id="min-{field.id}" type="text" inputmode="decimal" value={field.min ?? ''} onchange={(e) => (field.min = number(e.currentTarget.value))} /></div>
									<div class="field"><label for="max-{field.id}">{t(lang, 'edit.max')}</label><input class="input" id="max-{field.id}" type="text" inputmode="decimal" value={field.max ?? ''} onchange={(e) => (field.max = number(e.currentTarget.value))} /></div>
								{/if}
							</div>
							{#if field.type === 'choice'}
								<div class="field"><strong>{t(lang, 'edit.choices')}</strong>
									{#each field.options as option, o (option.id)}
										<div><TextPair label={String(o + 1)} bind:value={option.label} {lang} />
											{#if field.options.length > 2}<button class="btn btn--link" type="button" onclick={() => field.options.splice(o, 1)}>{t(lang, 'edit.remove')}</button>{/if}</div>
									{/each}
									<div><button class="btn btn--quiet" type="button" onclick={() => field.options.push({ id: id('c'), label: empty() })}>{t(lang, 'edit.addChoice')}</button></div></div>
							{/if}
							<div class="row editor__ticks">
								<label class="tick"><input type="checkbox" bind:checked={field.required} />{t(lang, 'edit.required')}</label>
								{#if field.type === 'choice'}<label class="tick"><input type="checkbox" bind:checked={field.multiple} />{t(lang, 'edit.multiple')}</label>{/if}
								{#if earlier.length > 0}<label class="tick"><input type="checkbox" checked={field.showIf !== null} onchange={(e) => (field.showIf = e.currentTarget.checked ? { field: earlier[earlier.length - 1].id, op: 'answered', value: '' } : null)} />{t(lang, 'edit.showIf')}</label>{/if}
							</div>
							{#if field.showIf !== null}<ConditionEdit bind:value={() => field.showIf!, (v) => (field.showIf = v)} fields={earlier} {lang} facts={false} />{/if}
							<div class="row">
								{#if f > 0 || p > 0}<button class="btn btn--link" type="button" onclick={() => move(p, f, -1)}>{t(lang, 'edit.up')}</button>{/if}
								{#if f < page.fields.length - 1 || p < def.pages.length - 1}<button class="btn btn--link" type="button" onclick={() => move(p, f, 1)}>{t(lang, 'edit.down')}</button>{/if}
								<button class="btn btn--link" type="button" onclick={() => duplicate(p, f)}>{t(lang, 'edit.duplicate')}</button>
								<button class="btn btn--link" type="button" onclick={() => page.fields.splice(f, 1)}>{t(lang, 'edit.remove')}</button>
							</div>
						</div>
					</details>
				{/each}
				<div><button class="btn btn--quiet" type="button" onclick={() => addQuestion(p)}>{t(lang, 'edit.addQuestion')}</button></div>
			</section>
		{/each}
		<p class="editor__add"><button class="btn btn--quiet" type="button" onclick={() => def.pages.push({ id: id('p'), title: empty(), fields: [] })}>{t(lang, 'edit.addPage')}</button></p>

		<section class="block">
			<h2>{t(lang, 'edit.rules')}</h2><p class="note">{t(lang, 'edit.rules.help')}</p>
			{#each def.rules as rule, r (rule.id)}
				<div class="q-edit"><div class="q-edit__body q-edit__body--plain">
					<ConditionEdit bind:value={rule.when} fields={everything} {lang} />
					<div class="field"><label for="act-{rule.id}">{t(lang, 'edit.rule.then')}</label><select class="input" id="act-{rule.id}" bind:value={rule.action}><option value="flag">{t(lang, 'edit.rule.flag')}</option><option value="stop">{t(lang, 'edit.rule.stop')}</option></select></div>
					<TextPair label={t(lang, 'edit.rule.text')} bind:value={rule.text} {lang} />
					<div><button class="btn btn--link" type="button" onclick={() => def.rules.splice(r, 1)}>{t(lang, 'edit.remove')}</button></div>
				</div></div>
			{/each}
			<div><button class="btn btn--quiet" type="button" onclick={() => def.rules.push({ id: id('r'), when: { field: '@discord-days', op: 'below', value: '30' }, action: 'flag', text: empty() })}>{t(lang, 'edit.addRule')}</button></div>
		</section>

		<section class="block">
			<h2>{t(lang, 'edit.reasons')}</h2>
			{#each def.reasons as reason, r (reason.id)}
				<div class="q-edit"><div class="q-edit__body q-edit__body--plain">
					<TextPair label={t(lang, 'edit.reason')} bind:value={reason.label} {lang} />
					<TextPair label={t(lang, 'edit.reason.message')} bind:value={reason.message} {lang} rows={2} />
					<div><button class="btn btn--link" type="button" onclick={() => def.reasons.splice(r, 1)}>{t(lang, 'edit.remove')}</button></div>
				</div></div>
			{/each}
			<div><button class="btn btn--quiet" type="button" onclick={() => def.reasons.push({ id: id('x'), label: empty(), message: empty() })}>{t(lang, 'edit.addReason')}</button></div>
		</section>

		<section class="block">
			<h2>{t(lang, 'edit.decision')}</h2>
			<div class="grid3">
				<div class="field"><label for="va">{t(lang, 'edit.votesAccept')}</label><input class="input" id="va" type="number" min="1" max="20" bind:value={def.votes.accept} /></div>
				<div class="field"><label for="vr">{t(lang, 'edit.votesReject')}</label><input class="input" id="vr" type="number" min="1" max="20" bind:value={def.votes.reject} /></div>
			</div>
			<div class="field editor__short"><label for="rd">{t(lang, 'edit.reapply')}</label><input class="input" id="rd" type="number" min="0" max="3650" bind:value={def.reapplyDays} /></div>
			<div class="field editor__short"><label for="kr">{t(lang, 'edit.keepRejected')}</label><input class="input" id="kr" type="number" min="1" max="3650" bind:value={def.keepDays.rejected} aria-describedby="kr-h" /><p class="note" id="kr-h">{t(lang, 'edit.keepRejected.help')}</p></div>
			<div class="field editor__short"><label for="ka">{t(lang, 'edit.keepAccepted')}</label><input class="input" id="ka" type="number" min="0" max="3650" bind:value={def.keepDays.accepted} aria-describedby="ka-h" /><p class="note" id="ka-h">{t(lang, 'edit.keepAccepted.help')}</p></div>
			<div class="field editor__short"><label for="role">{t(lang, 'edit.role')}</label>
				<select class="input" id="role" bind:value={def.roleId}><option value="">{t(lang, 'edit.role.none')}</option>
					{#each data.roles as role (role.id)}<option value={role.id}>{role.name}</option>{/each}
					{#if def.roleId && !data.roles.some((r) => r.id === def.roleId)}<option value={def.roleId}>{t(lang, 'edit.role.unknown', { id: def.roleId })}</option>{/if}</select></div>
			<label class="tick"><input type="checkbox" bind:checked={def.whitelist} />{t(lang, 'edit.whitelist')}</label>
		</section>

		<section class="block"><details class="disclose"><summary>{t(lang, 'forms.delete')}</summary><div class="disclose__body"><p>{t(lang, 'forms.delete.warn')}</p><form method="POST" action="?/delete" {@attach enhance(() => { savedAs = json + slug; return ({ update }) => update(); })}><button class="btn btn--danger" type="submit">{t(lang, 'forms.delete')}</button></form></div></details></section>

		<form class="editor__save" method="POST" action="?/save"
			{@attach enhance(() => async ({ result, update }) => { const sent = json + slug; await update({ reset: false }); if (result.type === 'success') savedAs = sent; })}>
			<input type="hidden" name="version" value={data.form.version} /><input type="hidden" name="slug" value={slug} /><input type="hidden" name="definition" value={json} />
			<button class="btn" type="submit" disabled={!dirty}>{t(lang, 'edit.save')}</button>
			<span aria-live="polite" class="note">{#if dirty}{t(lang, 'edit.unsaved')}{:else if form && 'saved' in form}{t(lang, 'edit.saved')}{/if}</span>
			{#if faults.length > 0}<div class="alert alert--error editor__faults" role="alert"><strong>{t(lang, 'edit.errors')}</strong><ul>{#each faults as fault, i (i)}<li>{faultText(fault)}</li>{/each}</ul></div>
			{:else if form && 'refused' in form}<p class="alert alert--error" role="alert">{form.refused === 'conflict' ? t(lang, 'edit.conflict') : refusedText(lang, String(form.refused))}</p>{/if}
		</form>
	</div>

	<aside class="editor__preview" aria-label={t(lang, 'edit.preview')}>
		<div class="split"><h2>{t(lang, 'edit.preview')}</h2>
			<label class="row"><span class="visually-hidden">{t(lang, 'edit.preview.lang')}</span><select class="input input--auto" bind:value={previewLang}><option value="en">English</option><option value="de">Deutsch</option></select></label></div>
		{#each def.pages as page (page.id)}
			<h3>{pick(page.title, previewLang)}</h3>
			{#each page.fields.filter((f) => asked.some((x) => x.id === f.id)) as field (field.id)}
				<Question {field} lang={previewLang} {slug} preview bind:value={() => answers[field.id], (v) => { if (v !== undefined) answers[field.id] = v; }} />
			{/each}
		{/each}
	</aside>
</div>
{/if}
