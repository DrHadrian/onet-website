<script lang="ts">
	import { WORLD, world } from './world.ts';
	const shapes = world();
</script>

<svg class="world__picture" viewBox="0 0 {WORLD.width} {WORLD.height}" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" aria-hidden="true">
	{#each shapes as shape, i (i)}<path class="world__{shape.fill}" d={shape.d} />{/each}
</svg>
