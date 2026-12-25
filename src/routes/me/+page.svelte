<script lang="ts">
	import { t } from '#lib/i18n/index.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head><title>{t(lang, 'me.title')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>

<section class="page-head">
	<h1>{t(lang, 'me.title')}</h1>
	<div class="split"><p class="lede">{t(lang, 'me.who', { name: data.name })}</p>
		<form method="POST" action="/logout"><button class="btn btn--quiet" type="submit">{t(lang, 'me.logout')}</button></form></div>
</section>

<section class="section">
	<h2>{t(lang, 'me.data')}</h2>
	<p>{t(lang, 'me.data.body')}</p>
	<div><a class="btn btn--quiet" href="/me/data" download>{t(lang, 'me.data.get')}</a></div>
	<details class="disclose">
		<summary>{t(lang, 'me.delete')}</summary>
		<form class="disclose__body" method="POST" action="?/delete">
			<p>{t(lang, 'me.delete.body')}</p>
			<label class="tick"><input type="checkbox" name="sure" value="yes" required />{t(lang, 'me.delete.sure')}</label>
			<button class="btn btn--danger" type="submit">{t(lang, 'me.delete')}</button>
		</form>
	</details>
</section>
