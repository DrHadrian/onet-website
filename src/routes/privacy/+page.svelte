<script lang="ts">
	import LegalPage from '#lib/components/content/LegalPage.svelte';
	let { data } = $props();
</script>

<LegalPage title="legal.privacy" body={data.body} lang={data.lang} />
