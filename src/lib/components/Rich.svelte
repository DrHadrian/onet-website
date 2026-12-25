<script lang="ts">
	import { rich, type Piece } from '#lib/rich.ts';
	let { text }: { text: string } = $props();
</script>

{#snippet words(pieces: Piece[])}{#each pieces as piece, i (i)}{#if typeof piece === 'string'}{piece}{:else}<a href={piece.href}>{piece.text}</a>{/if}{/each}{/snippet}

<div class="prose">
	{#each rich(text) as block, i (i)}
		{#if block.kind === 'h'}<h2>{@render words(block.pieces)}</h2>
		{:else if block.kind === 'ul'}<ul>{#each block.items as item, n (n)}<li>{@render words(item)}</li>{/each}</ul>
		{:else}<p>{@render words(block.pieces)}</p>{/if}
	{/each}
</div>
