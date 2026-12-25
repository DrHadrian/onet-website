<script lang="ts">
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.ts';
	const lang = $derived(page.data.lang ?? 'en');
	const title = $derived(t(lang, page.status === 404 ? 'error.notFound' : page.status === 403 ? 'error.forbidden' : 'error.title'));
</script>

<svelte:head><title>{title}: o-net</title><meta name="robots" content="noindex" /></svelte:head>
<section class="state">
	<h1>{title}</h1>
	{#if page.status >= 500}<p>{t(lang, 'error.body')}</p>{/if}
	<a class="btn btn--quiet" href="/">{t(lang, 'error.home')}</a>
</section>
