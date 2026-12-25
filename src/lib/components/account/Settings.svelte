<script lang="ts">
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { t } from '#lib/i18n/index.ts';
	import { pick, type Lang } from '#lib/lang.ts';
	import type { AccountState } from '#lib/server/stats/index.ts';

	/** "What others see of me": the game settings of every connected account. The game server decides which there are. */
	let { accounts, refused, lang }: { accounts: (AccountState & { uuid: string })[]; refused: string | null; lang: Lang } = $props();
	const online = $derived(accounts.every((a) => a.online));

	// While something is on its way to or from the server, the page looks again by itself.
	const waiting = $derived(accounts.some((a) => !a.arrived || Object.keys(a.waiting).length > 0));
	$effect(() => {
		if (!waiting) return;
		const timer = setInterval(() => refreshAll(), online ? 4_000 : 30_000);
		return () => clearInterval(timer);
	});
</script>

{#snippet choice(uuid: string, setting: string, value: string, label: string, of: string)}
	<form method="POST" action="/me?/setting" {@attach enhance()}>
		<input type="hidden" name="uuid" value={uuid} /><input type="hidden" name="setting" value={setting} /><input type="hidden" name="value" {value} />
		<button class="btn btn--quiet" type="submit" aria-label="{label}: {of}">{label}</button>
	</form>
{/snippet}

<section class="section" id="settings">
	<h2>{t(lang, 'profile.title')}</h2>
	{#if refused !== null}<p class="alert alert--error" role="alert">{t(lang, refused === 'too-many' ? 'profile.many' : 'profile.invalid')}</p>
	{:else if accounts.some((a) => a.refused !== null)}<p class="alert alert--error">{t(lang, 'profile.refused')}</p>{/if}
	{#if !online}<p class="alert alert--warn">{t(lang, 'profile.offline')}</p>{/if}
	{#each accounts as account (account.uuid)}
		{#if accounts.length > 1}<h3>{account.name}</h3>{/if}
		{#if !account.arrived}<p>{t(lang, 'profile.arriving')}</p>
		{:else}
			<ul class="entries entries--narrow">
				{#each account.definitions as setting (setting.key)}
					{const now = $derived(account.waiting[setting.key] ?? account.current[setting.key] ?? setting.default)}
					{const name = $derived(pick(setting.names, lang))}
					{const called = (value: string) => pick(setting.choiceNames?.[value] ?? { en: value, de: value }, lang)}
					<li>
						<div class="entries__text"><strong>{name}</strong>{#if setting.descriptions}<p>{pick(setting.descriptions, lang)}</p>{/if}</div>
						<div class="entries__end">
							{#if setting.type === 'switch'}<span class={['state-pill', now === 'true' && 'state-pill--on']}>{t(lang, now === 'true' ? 'profile.on' : 'profile.off')}</span>
							{:else}<span class="state-pill state-pill--on">{called(now)}</span>{/if}
							{#if setting.locked}<span class="note">{t(lang, 'profile.locked')}</span>
							{:else if setting.key in account.waiting}<span class="note">{t(lang, 'profile.waiting')}</span>
							{:else if setting.type === 'switch'}{@render choice(account.uuid, setting.key, now === 'true' ? 'false' : 'true', t(lang, now === 'true' ? 'profile.switchOff' : 'profile.switchOn'), name)}
							{:else}{#each setting.choices.filter((c) => c !== now) as other (other)}{@render choice(account.uuid, setting.key, other, t(lang, 'profile.choose', { choice: called(other) }), name)}{/each}{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	{/each}
</section>
