<script lang="ts">
	/** A player in a list: head and name, a link when the profile is public. In tables on a phone the name needs the room of the note. */
	import { t } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import type { Lang } from '#lib/lang.ts';
	import { headUrl, profileUrl } from './links.ts';
	import type { PlayerRef } from './types.ts';

	let { player, lang, size = 24 }: { player: PlayerRef; lang: Lang; size?: number } = $props();
</script>

{#if player.public}
	<a class="who" href={profileUrl(player.name)}><Head src={headUrl(player.uuid, size)} {size} /><span class="who__name">{player.name}</span></a>
{:else}
	<span class="who"><Head src={headUrl(player.uuid, size)} {size} /><span class="who__name">{player.name}</span><span class="tag hide-s">{t(lang, 'stats.private')}</span></span>
{/if}
