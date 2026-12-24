<script lang="ts">
	import JoinSteps from '#lib/components/JoinSteps.svelte';
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
</script>

<svelte:head><title>{t(lang, 'apply.title')}</title><meta name="description" content={t(lang, 'apply.lede')} /></svelte:head>
<section class="page-head"><h1>{t(lang, 'apply.title')}</h1><p class="lede">{t(lang, 'apply.lede')}</p></section>

<section class="half">
	<h2>{t(lang, 'apply.how')}</h2>
	<JoinSteps steps={data.steps} discord={data.launch.discord} {lang} />
</section>

<section class="section">
	{#if data.forms.length === 0}
		<h2>{t(lang, 'apply.none')}</h2>
		<p>{t(lang, 'apply.none.body')}</p>
	{:else}
		<h2>{t(lang, 'apply.open')}</h2>
		<ul class="entries">
			{#each data.forms as form (form.slug)}
				<li>
					<div class="entries__text"><h3 class="form-name">{pick(form.title, lang)}</h3><p class="wrap">{pick(form.intro, lang)}</p></div>
					<!-- One filled button per page: with several forms none of them is the main one. -->
					<a class={['btn', data.forms.length > 1 && 'btn--quiet']} href="/apply/{form.slug}" aria-label="{t(lang, 'apply.nav')}: {pick(form.title, lang)}">{t(lang, 'apply.nav')}</a>
				</li>
			{/each}
		</ul>
	{/if}
</section>
