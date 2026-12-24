<script lang="ts">
	import { enhance } from '$app/forms';
	import { day } from '#lib/format.ts';
	import { t, type TextKey } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import type { Lang } from '#lib/lang.ts';
	import type { StaffRequest } from '#lib/server/applications/index.ts';

	/** Requests for a second account that wait, or accounts that are allowed. `act` and `address` keep the list as it is. */
	let { requests, act, address, lang, timeZone }: {
		requests: StaffRequest[]; act: (name: string) => string; address: (change: Record<string, string>) => string; lang: Lang; timeZone: string;
	} = $props();
</script>

{#snippet button(action: string, id: string, label: TextKey, look: string, name: string)}
	<form method="POST" action={act(action)} {@attach enhance()}><input type="hidden" name="id" value={id} /><button class={['btn', look]} type="submit" aria-label="{t(lang, label)}: {name}">{t(lang, label)}</button></form>
{/snippet}

<ul class="entries">
	{#each requests as { id, name, uuid, status, by, main, application, created, decided, own } (id)}
		<li>
			<div class="entries__text">
				<span class="who"><Head src="/heads/{uuid}/32" size={32} /><strong class="who__name">{name}</strong></span>
				<p>{status === 'waiting' ? t(lang, 'second.asked', { name: main ?? by, date: day(created, lang, timeZone) }) : t(lang, 'second.since', { name: main ?? by, date: day(decided ?? created, lang, timeZone) })}</p>
				{#if application}<p><a href={address({ id: application })}>{t(lang, 'second.application')}</a></p>{/if}
				{#if own}<p class="note">{t(lang, 'second.own')}</p>{/if}
			</div>
			{#if !own}
				<div class="entries__end">
					{#if status === 'waiting'}
						{@render button('allowAccount', id, 'second.allow', 'btn--quiet', name)}
						{@render button('refuseAccount', id, 'second.refuse', 'btn--danger', name)}
					{:else}{@render button('takeAccount', id, 'second.takeBack', 'btn--danger', name)}{/if}
				</div>
			{/if}
		</li>
	{/each}
</ul>
