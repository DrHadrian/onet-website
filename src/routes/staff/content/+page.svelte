<script lang="ts">
	import { enhance } from '$app/forms';
	import MenuPictures from '#lib/components/content/MenuPictures.svelte';
	import PartEditor from '#lib/components/content/PartEditor.svelte';
	import Rich from '#lib/components/Rich.svelte';
	import { shapeOf, type PartProblems } from '#lib/content.ts';
	import { longMoment, moment } from '#lib/format.ts';
	import { keys, t, type TextKey } from '#lib/i18n/index.ts';

	let { data, form } = $props();
	const lang = $derived(data.lang);
	const refused = $derived(form && 'refused' in form ? String(form.refused) : null);
	const problems = $derived((refused === 'invalid' ? form?.detail : {}) as PartProblems);
	const help = $derived(`content.help.${data.id}` as TextKey);
	const one = $derived(data.list.length === 1);
	const launch = $derived.by(() => {
		const { at, stopped, open } = data.launch;
		if (at === null) return t(lang, 'launch.none');
		return stopped ? t(lang, 'launch.stopped') : t(lang, open ? 'launch.open' : 'launch.planned', { when: longMoment(at, lang, data.timeZone) });
	});
	const refusedText = (code: string) => { const key = `bad.content.${code}` as TextKey; return t(lang, keys.includes(key) ? key : 'bad.content.failed'); };
	// The editor holds what is typed; it only starts anew for another part or another saved version.
	const fields = $derived(Object.keys(shapeOf(data.id)).length > 0);
</script>

<svelte:head><title>{t(lang, 'content.title')}: o-net</title></svelte:head>

<section class="page-head"><h1>{t(lang, 'content.title')}</h1><p class="lede">{t(lang, 'content.lede')}</p></section>
<nav class="tabs" aria-label={t(lang, 'content.title')}>{#each data.pages as page (page.name)}<a href="/staff/content?part={page.first}" aria-current={page.name === data.page ? 'page' : undefined}>{t(lang, `content.page.${page.name}`)}</a>{/each}</nav>
<noscript><p class="alert alert--error">{t(lang, 'content.script')}</p></noscript>

<div class={['edit', one && 'edit--one']}>
	{#if !one}
		<ul class="entries edit__list">
			{#each data.list as part (part.id)}
				<li aria-current={part.id === data.id ? 'true' : undefined}>
					<div class="edit__name"><h2>{t(lang, `content.part.${part.id}`)}</h2>{#if part.empty}<p class="note">{t(lang, 'content.empty')}</p>{/if}</div>
					<div class="entries__end">
						{#if part.switched}
							<span class={['state-pill', part.shown && 'state-pill--on']}>{t(lang, part.shown ? 'content.on' : 'content.off')}</span>
							<form method="POST" action="?/show&part={data.id}" {@attach enhance()}><input type="hidden" name="id" value={part.id} /><input type="hidden" name="on" value={part.shown ? 'no' : 'yes'} /><button class="btn btn--quiet" type="submit" aria-label="{t(lang, part.shown ? 'content.switchOff' : 'content.switchOn')}: {t(lang, `content.part.${part.id}`)}">{t(lang, part.shown ? 'content.switchOff' : 'content.switchOn')}</button></form>
						{/if}
						<a class="btn btn--link" href="/staff/content?part={part.id}#fields" aria-label="{t(lang, 'content.edit')}: {t(lang, `content.part.${part.id}`)}">{t(lang, 'content.edit')}</a>
					</div>
				</li>
			{/each}
		</ul>
	{/if}

	<article class="panel edit__fields" id="fields">
		<h2>{t(lang, `content.part.${data.id}`)}</h2>
		{#if keys.includes(help)}<p class="note">{t(lang, help)}</p>{/if}
		{#if data.id === 'menu'}<Rich text={t(lang, 'menu.help')} />{/if}
		{#if refused}<p class="alert alert--error" role="alert">{refusedText(refused)}</p>
		{:else if data.saved}<p class="alert alert--good" role="status">{t(lang, 'content.saved')}</p>
		{:else if data.deleted?.length}<p class="alert alert--warn" role="status">{t(lang, 'menu.gone.still', { parts: data.deleted.map((p) => t(lang, `content.part.${p}`)).join(', ') })}</p>
		{:else if data.deleted}<p class="alert alert--good" role="status">{t(lang, 'menu.gone.done')}</p>{/if}
		{#if data.id === 'launch'}
			<div class="split"><p>{launch}</p>
				{#if data.launch.at !== null}<form method="POST" action="?/show&part=launch" {@attach enhance()}><input type="hidden" name="id" value="launch" /><input type="hidden" name="on" value={data.launch.stopped ? 'yes' : 'no'} /><button class={['btn', data.launch.stopped ? 'btn--quiet' : 'btn--danger']} type="submit">{t(lang, data.launch.stopped ? 'launch.go' : 'launch.stop')}</button></form>{/if}</div>
		{/if}
		{#if fields}{#key `${data.id} ${data.open.version} ${data.draft !== null}`}<PartEditor id={data.id} version={data.open.version} stored={data.open.value} draft={data.draft} sizes={data.sizes} {problems} {lang} />{/key}{/if}
		{#if data.open.by !== null && data.open.version > 0}<p class="note">{t(lang, 'content.changed', { name: data.open.by, date: moment(data.open.changed ?? 0, lang, data.timeZone) })}</p>{/if}
		{#if data.history.length > 1}
			<details class="disclose"><summary>{t(lang, 'content.history')}</summary>
				<ul class="entries">
					{#each data.history as entry, i (entry.id)}
						<li><div class="entries__text"><p>{moment(entry.at, lang, data.timeZone)}, {entry.by}</p></div>
							<div class="entries__end">{#if i === 0}<span class="note">{t(lang, 'content.now')}</span>{:else}<form method="POST" action="?/back&part={data.id}" {@attach enhance()}><input type="hidden" name="entry" value={entry.id} /><button class="btn btn--quiet" type="submit">{t(lang, 'content.back')}</button></form>{/if}</div></li>
					{/each}
				</ul></details>
		{/if}
		{#if data.pictures.length > 0}<MenuPictures pictures={data.pictures} {lang} />{/if}
	</article>
</div>
