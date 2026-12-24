<script lang="ts">
	import { enhance } from '$app/forms';
	import { day } from '#lib/format.ts';
	import { refusedText, t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { OwnApplication } from '#lib/server/applications/index.ts';
	import Answers from './Answers.svelte';

	/** "My applications" in My account. `sent`: one was sent just now. */
	let { applications, launch, sent, refused, lang, timeZone }: { applications: OwnApplication[]; launch: { open: boolean; address: string }; sent: boolean; refused: string | null; lang: Lang; timeZone: string } = $props();
</script>

<section class="section mine" id="applications">
	<h2>{t(lang, 'mine.title')}</h2>
	{#if refused !== null}<p class="alert alert--error" role="alert">{refusedText(lang, refused)}</p>
	{:else if sent}<p class="alert alert--good" role="status">{t(lang, 'mine.sentNow')}</p>{/if}
	{#if applications.length === 0}
		<p>{t(lang, 'mine.none')}</p>
		<div><a class="btn" href="/apply">{t(lang, 'apply.nav')}</a></div>
	{:else}
		<div>
			{#each applications as application (application.id)}
				<article class="record">
					<div class="split">
						<div><h3 class="mine__title">{pick(application.title, lang)}</h3><p class="note">{t(lang, 'mine.sent', { date: day(application.created, lang, timeZone) })}</p></div>
						<span class="verdict verdict--{application.status}">{t(lang, `status.${application.status}`)}</span>
					</div>
					<p>{application.status === 'accepted' && launch.open ? t(lang, launch.address ? 'mine.accepted.address' : 'mine.accepted.open', { address: launch.address }) : t(lang, `mine.${application.status}.body`)}</p>
					{#if application.reason || application.message}
						<dl class="answers">
							{#if application.reason}<div><dt>{t(lang, 'mine.reason')}</dt><dd>{pick(application.reason, lang)}</dd></div>{/if}
							{#if application.message}<div><dt>{t(lang, 'mine.message')}</dt><dd class="wrap">{application.message}</dd></div>{/if}
						</dl>
					{/if}
					{#if application.reapplyAt}<p>{t(lang, 'mine.again', { date: day(application.reapplyAt, lang, timeZone) })}</p>{/if}
					{#if application.answers.length > 0}
						<details class="disclose"><summary>{t(lang, 'mine.answers')}</summary><div class="disclose__body"><Answers answers={application.answers} {lang} /></div></details>
					{/if}
					{#if application.status === 'waiting'}
						<form method="POST" action="/me?/withdraw" {@attach enhance()}><input type="hidden" name="id" value={application.id} /><button class="btn btn--quiet" type="submit">{t(lang, 'mine.withdraw')}</button></form>
					{/if}
				</article>
			{/each}
		</div>
	{/if}
</section>
