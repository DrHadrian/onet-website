<script lang="ts">
	import Steps from '#lib/components/applications/Steps.svelte';
	import { t } from '#lib/i18n/index.ts';
	import { pick } from '#lib/lang.ts';
	let { data } = $props();
	const lang = $derived(data.lang);
	const steps = $derived((['apply.step1', 'apply.step2', 'apply.step3'] as const).map((key) => ({ title: t(lang, key), text: t(lang, `${key}.body`) })));
</script>

<svelte:head><title>{t(lang, 'apply.title')}</title><meta name="description" content={t(lang, 'apply.lede')} /></svelte:head>
<section class="page-head"><h1>{t(lang, 'apply.title')}</h1><p class="lede">{t(lang, 'apply.lede')}</p></section>

<section class="half">
	<h2>{t(lang, 'apply.how')}</h2>
	<Steps {steps} invite={data.invite} {lang} />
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
