<script lang="ts">
	import { enhance } from '$app/forms';
	import { day } from '#lib/format.ts';
	import { t, type TextKey } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import type { Lang } from '#lib/lang.ts';
	import type { Moved } from '#lib/server/core/players.ts';
	import { headUrl } from '#lib/stats/links.ts';
	import type { MinecraftAccount } from '../../../routes/me/+page.server.ts';

	/** "My Minecraft accounts". `connected`: the one that was connected just now. `loose`: whether they can be disconnected now. */
	let { accounts, mayAsk, moved, connected, loose, refused, lang, timeZone }: {
		accounts: MinecraftAccount[]; mayAsk: boolean; moved: Moved[]; connected: string | null; loose: boolean; refused: string | null; lang: Lang; timeZone: string;
	} = $props();
	const fresh = $derived(accounts.find((p) => p.uuid === connected && p.connected !== null));
	const REFUSED: Record<string, TextKey> = { invalid: 'bad.bad-name', active: 'minecraft.active', 'too-many': 'minecraft.many', blocked: 'minecraft.blocked', forbidden: 'minecraft.blocked', unreachable: 'refused.unreachable' };
	/** What the page says about an account: whether it may play, or how far a request for it is. */
	const about = ({ plays, request }: MinecraftAccount): string | null => (plays ? t(lang, 'minecraft.plays')
		: request !== null && request.status !== 'allowed' ? t(lang, `minecraft.${request.status}`, { date: day(request.decided ?? request.created, lang, timeZone) }) : null);
</script>

{#snippet button(action: string, field: string, value: string, label: string, name: string)}
	<form method="POST" action="/me?/{action}" {@attach enhance()}><input type="hidden" name={field} {value} /><button class="btn btn--quiet" type="submit" aria-label="{label}: {name}">{label}</button></form>
{/snippet}

<section class="section" id="minecraft">
	<h2>{t(lang, 'minecraft.title')}</h2>
	{#if refused !== null}<p class="alert alert--error" role="alert">{t(lang, REFUSED[refused] ?? 'refused.conflict')}</p>
	{:else if fresh}<p class="alert alert--good" role="status">{t(lang, 'minecraft.now', { name: fresh.name })}</p>{/if}
	{#each moved as { uuid, name, at } (uuid)}
		<div class="alert alert--warn"><p>{t(lang, 'minecraft.moved', { name, date: day(at, lang, timeZone) })}</p>{@render button('seen', 'uuid', uuid, t(lang, 'minecraft.seen'), name)}</div>
	{/each}
	{#if accounts.length === 0}<p>{t(lang, 'minecraft.none')}</p>
	{:else}
		<ul class="entries entries--narrow">
			{#each accounts as account (account.uuid)}
				{const { uuid, name, request } = $derived(account)}
				{const note = $derived(about(account))}
				<li>
					<div class="entries__text">
						<span class="who"><Head src={headUrl(uuid, 40)} size={40} /><strong class="who__name">{name}</strong></span>
						{#if note}<p>{note}</p>{/if}
						<p class="note">{account.connected === null ? t(lang, 'minecraft.loose') : t(lang, 'minecraft.connected', { date: day(account.connected, lang, timeZone) })}</p>
					</div>
					<div class="entries__end">
						{#if account.connected !== null && loose}{@render button('disconnect', 'uuid', uuid, t(lang, 'minecraft.disconnect'), name)}{/if}
						{#if request?.status === 'waiting'}{@render button('giveUp', 'id', request.id, t(lang, 'minecraft.takeBack'), name)}
						{:else if request?.status === 'allowed'}{@render button('giveUp', 'id', request.id, t(lang, 'minecraft.giveUp'), name)}{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="note">{t(lang, 'minecraft.how')}</p>
	{#if mayAsk}
		<details class="disclose" open={refused !== null}>
			<summary>{t(lang, 'minecraft.ask')}</summary>
			<form class="disclose__body" method="POST" action="/me?/ask" {@attach enhance()}>
				<p>{t(lang, 'minecraft.ask.body')}</p>
				<div class="q"><label class="q__label" for="second">{t(lang, 'minecraft.ask.name')}</label><input class="input" id="second" name="name" required minlength="3" maxlength="16" pattern="[A-Za-z0-9_]+" autocomplete="off" autocapitalize="off" spellcheck="false" /></div>
				<button class="btn" type="submit">{t(lang, 'minecraft.ask.send')}</button>
			</form>
		</details>
	{/if}
</section>
