<script lang="ts">
	/** A player's head. `src` is an address of this site; it answers with an empty picture when there is none, so the plain tile shows. */
	let { src, size }: { src: string | null; size: number } = $props();
</script>

{#if src !== null}
	<img class="head" {src} width={size} height={size} alt="" loading="lazy" decoding="async" />
{:else}
	<span class="head" style="width: {size}px; height: {size}px"></span>
{/if}
