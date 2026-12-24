<script lang="ts">
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.ts';
	const lang = $derived(page.data.lang);
	const part = $derived(page.url.searchParams.get('preview') ?? '');
</script>

{#if page.data.preview}
	<div class="container"><div class="toast" role="status"><span>{t(lang, 'preview.note')}</span><a class="btn" href="/staff/content?part={encodeURIComponent(part)}#fields">{t(lang, 'preview.back')}</a></div></div>
{/if}
