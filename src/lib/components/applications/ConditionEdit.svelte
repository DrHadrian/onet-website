<script lang="ts">
	import { FACTS, OPERATORS, type Condition, type Field, type Operator } from '#lib/applications/form.ts';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	let { value = $bindable(), fields, lang, facts = true }: { value: Condition; fields: Field[]; lang: Lang; facts?: boolean } = $props();
	const uid = $props.id();
	const field = $derived(fields.find((f) => f.id === value.field));
	const numeric = $derived(field?.type === 'number' || value.field.startsWith('@'));
	/** Only comparisons that make sense for this kind of question. */
	const operators = $derived(OPERATORS.filter((op): op is Operator =>
		op === 'atLeast' || op === 'below' ? numeric : op === 'is' || op === 'isNot' ? field?.type !== 'images' && field?.type !== 'long' : !value.field.startsWith('@')));
	const needsValue = $derived(value.op !== 'answered' && value.op !== 'notAnswered');
	const first = (id: string): string => { const f = fields.find((x) => x.id === id); return f?.type === 'choice' ? f.options[0]?.id ?? '' : f?.type === 'checkbox' ? 'true' : ''; };
	function pickField(id: string) {
		const f = fields.find((x) => x.id === id);
		value = { field: id, op: id.startsWith('@') ? 'below' : f?.type === 'long' || f?.type === 'images' ? 'answered' : 'is', value: first(id) };
	}
</script>

<div class="grid3">
	<div class="field"><label for="{uid}-f">{t(lang, 'edit.question')}</label>
		<select class="input" id="{uid}-f" value={value.field} onchange={(e) => pickField(e.currentTarget.value)}>
			{#each fields as f (f.id)}<option value={f.id}>{pick(f.label, lang) || f.id}</option>{/each}
			{#if facts}{#each FACTS as fact (fact)}<option value={fact}>{t(lang, `fact.${fact}`)}</option>{/each}{/if}
		</select></div>
	<div class="field"><label for="{uid}-o">{t(lang, 'edit.rule.when')}</label>
		<select class="input" id="{uid}-o" bind:value={value.op}>{#each operators as op (op)}<option value={op}>{t(lang, `op.${op}`)}</option>{/each}</select></div>
	{#if needsValue}
		<div class="field"><label for="{uid}-v">{t(lang, 'edit.value')}</label>
			{#if field?.type === 'choice'}
				<select class="input" id="{uid}-v" bind:value={value.value}>{#each field.options as o (o.id)}<option value={o.id}>{pick(o.label, lang) || o.id}</option>{/each}</select>
			{:else if field?.type === 'checkbox'}
				<select class="input" id="{uid}-v" bind:value={value.value}><option value="true">{t(lang, 'edit.checked')}</option><option value="false">{t(lang, 'edit.unchecked')}</option></select>
			{:else}<input class="input" id="{uid}-v" type="text" inputmode={numeric ? 'decimal' : undefined} autocomplete="off" bind:value={value.value} />{/if}
		</div>
	{/if}
</div>
