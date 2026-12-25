<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import { visibleFields, type Answers, type Problem } from '#lib/applications/form.ts';
	import Question from '#lib/components/applications/Question.svelte';
	import { day } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import Icon from '#lib/kit/Icon.svelte';
	import { pick } from '#lib/lang.ts';

	let { data, form } = $props();
	const lang = $derived(data.lang);
	const fill = $derived(data.fill);
	let answers = $state<Answers>(untrack(() => ({ ...data.fill?.answers })));
	let element = $state<HTMLFormElement>();
	let unsaved = $state(false);
	let sending = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const asked = $derived(fill === null ? [] : visibleFields(fill.form, answers, fill.facts));
	const current = $derived(fill?.form.pages[fill.number - 1]);
	const shown = $derived(asked.filter((f) => current?.fields.some((x) => x.id === f.id)));
	const nameField = $derived(fill?.form.pages.flatMap((p) => p.fields).find((f) => f.type === 'minecraft')?.id);
	const found = $derived<Record<string, Problem>>({
		...fill?.found, ...(page.url.searchParams.has('name') && nameField ? { [nameField]: { key: 'bad-name' } } : {}), ...form?.problems
	});
	const failed = $derived(form?.failed ?? (shown.some((f) => found[f.id]) ? 'problems' as const : null));

	/** Saved shortly after the last change, so a closed tab loses nothing. */
	function changed() {
		clearTimeout(timer);
		timer = setTimeout(save, 700);
	}
	async function save() {
		if (!element || fill === null) return;
		await tick();
		const response = await fetch(`/api/apply/draft/${data.about.slug}?page=${fill.number}`, { method: 'POST', body: new FormData(element) }).catch(() => null);
		unsaved = !(response?.ok ?? false);
	}
	/** To the first wrong answer, or else to the message: it is above the button that was just pressed. */
	async function focusProblem() {
		await tick();
		const wrong = element?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset:has(.q__bad) input') ?? element?.querySelector<HTMLElement>('[role="alert"]');
		wrong?.focus();
	}
</script>

<svelte:head><title>{pick(data.about.title, lang)}: o-net</title><meta name="description" content={pick(data.about.intro, lang)} /></svelte:head>

{#if data.standing.state === 'closed'}
	<section class="state"><h1>{t(lang, 'form.closed')}</h1><p>{t(lang, 'form.closed.body')}</p></section>
{:else if data.standing.state === 'active'}
	<section class="state"><h1>{t(lang, 'form.active')}</h1><p>{t(lang, 'form.active.body')}</p><a class="btn" href="/me">{t(lang, 'form.active.link')}</a></section>
{:else if data.standing.state === 'wait'}
	<section class="state"><h1>{t(lang, 'form.wait', { date: day(data.standing.until, lang, data.timeZone) })}</h1><p>{t(lang, 'form.wait.body')}</p><a class="btn btn--quiet" href="/me">{t(lang, 'mine.title')}</a></section>
{:else}
	<section class="page-head"><h1>{pick(data.about.title, lang)}</h1><p class="lede wrap">{pick(data.about.intro, lang)}</p></section>
	{#if fill === null}
		<a class="btn" href="/login?next=/apply/{data.about.slug}">{t(lang, 'form.login')}</a>
	{:else if current}
		{const last = $derived(fill.number === fill.form.pages.length)}
		<div class={['apply', fill.form.pages.length === 1 && 'apply--one']}>
			{#if fill.form.pages.length > 1}
				<ol class="steps" aria-label={t(lang, 'form.steps')}>
					{#each fill.form.pages as step, i (step.id)}
						<li aria-current={i + 1 === fill.number ? 'step' : undefined}><span>{#if i + 1 < fill.number}<Icon name="check" />{:else}{i + 1}{/if}</span><span>{pick(step.title, lang)}</span></li>
					{/each}
				</ol>
			{/if}
			{#key fill.number}
				<form class="questions" method="POST" action="/apply/{data.about.slug}?page={fill.number}" novalidate bind:this={element}
					{@attach enhance(() => {
						clearTimeout(timer);
						sending = true;
						return async ({ update }) => { await update({ reset: false, invalidateAll: true }); sending = false; void focusProblem(); };
					})}>
					<input type="hidden" name="page" value={fill.number} />
					<input type="hidden" name="version" value={data.about.version} />
					{#if fill.form.pages.length > 1}<h2>{pick(current.title, lang)}</h2>{/if}
					{#if failed}
						<div class="alert alert--error" role="alert" tabindex="-1">
							<p>{t(lang, `form.${failed}`)}</p>
							{#if form?.stop}<p>{pick(form.stop, lang)}</p>{/if}
							{#if failed === 'not-member' && data.launch.discord}<p><a href={data.launch.discord} target="_blank" rel="noopener">{t(lang, 'home.discord')}</a></p>{/if}
						</div>
					{/if}
					{#each shown as field (field.id)}
						<Question {field} {lang} slug={data.about.slug} problem={found[field.id]} onchange={changed} bind:value={() => answers[field.id], (v) => { if (v !== undefined) answers[field.id] = v; }} />
					{/each}
					{#if last}<p class="note">{t(lang, 'form.privacy', { days: data.about.keep })}</p>{/if}
					<div class="row">
						<button class="btn" type="submit" name="go" value={last ? 'send' : 'next'} disabled={sending}>{last ? t(lang, 'form.send') : t(lang, 'form.next', { page: pick(fill.form.pages[fill.number].title, lang) })}</button>
						{#if fill.number > 1}<button class="btn btn--quiet" type="submit" name="go" value="back" disabled={sending}>{t(lang, 'form.back')}</button>{/if}
						<span class="note" aria-live="polite">{t(lang, unsaved ? 'form.unsaved' : 'form.saved')}</span>
					</div>
				</form>
			{/key}
		</div>
	{/if}
{/if}
