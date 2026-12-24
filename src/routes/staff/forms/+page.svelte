<script lang="ts">
	import { enhance } from '$app/forms';
	import { refusedText, t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	let { data, form } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head><title>{t(lang, 'forms.title')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>
<section class="page-head">
	<h1>{t(lang, 'forms.title')}</h1>
	{#if form && 'refused' in form}<p class="alert alert--error" role="alert">{refusedText(lang, String(form.refused))}</p>{/if}
</section>
<ul class="entries">
	{#each data.forms as f (f.id)}
		<li>
			<div class="entries__text"><h2>{pick(f.title, lang)}</h2><p><a href="/apply/{f.slug}">{data.origin.replace(/^https?:\/\//, '')}/apply/{f.slug}</a></p><p>{t(lang, f.open ? 'forms.open' : 'forms.closed')}{#if f.waiting > 0}, {t(lang, 'forms.waiting', { n: f.waiting })}{/if}</p></div>
			<div class="entries__end">
				<form method="POST" action="?/open" {@attach enhance()}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="open" value={f.open ? 'no' : 'yes'} /><button class="btn btn--quiet" type="submit">{t(lang, f.open ? 'forms.closeIt' : 'forms.openIt')}</button></form>
				<a class="btn btn--quiet" href="/staff/forms/{f.id}">{t(lang, 'forms.edit')}</a>
			</div>
		</li>
	{/each}
</ul>
<section class="section">
	<h2>{t(lang, 'forms.new')}</h2>
	<form class="field new-form" method="POST" action="?/create" {@attach enhance()}>
		<label for="slug">{t(lang, 'forms.address')}</label>
		<div class="new-form__line"><input class="input" id="slug" name="slug" type="text" required pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" maxlength="40" autocomplete="off" aria-describedby="slug-help" /><button class="btn" type="submit">{t(lang, 'forms.create')}</button></div>
		<p class="note" id="slug-help">{t(lang, 'forms.address.help', { url: `${data.origin}/apply/…` })}</p>
	</form>
</section>
