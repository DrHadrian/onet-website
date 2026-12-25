<script lang="ts">
	import '../styles/app.css';
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.ts';
	import Shell from '#lib/kit/Shell.svelte';

	let { data, children } = $props();
	const lang = $derived(data.lang);
	const path = $derived(page.url.pathname);
	const links = $derived([{ href: '/', label: t(lang, 'nav.home'), current: path === '/' }]);
</script>

<svelte:head>
	<meta property="og:site_name" content="o-net" />
	<meta property="og:image" content="{data.origin}/preview.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<Shell {lang} mode={data.mode} {links} back={path + page.url.search} wide={path === '/' && page.status === 200}>
	{@render children()}
</Shell>
