<script lang="ts">
	import Accounts from '#lib/components/account/Accounts.svelte';
	import Settings from '#lib/components/account/Settings.svelte';
	import Mine from '#lib/components/applications/Mine.svelte';
	import { t } from '#lib/i18n/index.ts';
	import { staffPages } from '#lib/staff.ts';
	let { data, form } = $props();
	const lang = $derived(data.lang);
	const staff = $derived(staffPages(data.me?.rights ?? [])[0]);
	const refused = $derived((part: string) => (form?.part === part ? form.refused : null));
</script>

<svelte:head><title>{t(lang, 'me.title')}: o-net</title></svelte:head>

<section class="page-head">
	<h1>{t(lang, 'me.title')}</h1>
	<div class="split"><p class="lede">{t(lang, 'me.who', { name: data.name })}</p>
		<form method="POST" action="/logout"><button class="btn btn--quiet" type="submit">{t(lang, 'me.logout')}</button></form></div>
	{#if staff}<p>{t(lang, 'staff.enter.body')} <a href={staff.href}>{t(lang, 'staff.enter')}</a></p>{/if}
</section>

{#if data.applications !== null}<Mine applications={data.applications} launch={data.launch} sent={data.sent} refused={refused('applications')} {lang} timeZone={data.timeZone} />{/if}
<Accounts {...data.minecraft} moved={data.moved} connected={data.connected} loose={data.settings !== null} refused={refused('minecraft')} {lang} timeZone={data.timeZone} />
{#if data.settings?.length}<Settings accounts={data.settings} refused={refused('settings')} {lang} />{/if}

<section class="section" id="data">
	<h2>{t(lang, 'me.data')}</h2>
	{#if data.complete}
		<p>{t(lang, 'me.data.body')}</p>
		<div><a class="btn btn--quiet" href="/me/data">{t(lang, 'me.data.get')}</a></div>
		<details class="disclose">
			<summary>{t(lang, 'me.delete')}</summary>
			<form class="disclose__body" method="POST" action="?/delete">
				<p>{t(lang, 'me.delete.body')}</p>
				{#if data.applications?.length}<p>{t(lang, 'mine.lose')}</p>{/if}
				<label class="tick"><input type="checkbox" name="sure" value="yes" required />{t(lang, 'me.delete.sure')}</label>
				<button class="btn btn--danger" type="submit">{t(lang, 'me.delete')}</button>
			</form>
		</details>
	{:else}<p class="alert alert--warn">{t(lang, 'me.data.off')}</p>{/if}
</section>
