<script lang="ts">
	/** A milestone or goal in a `.milestones` list: its name, how far it is, and a bar unless `ratio` is left out. */
	let { label, note, ratio = null, done = false }: { label: string; note: string; ratio?: number | null; done?: boolean } = $props();
</script>

<li>
	<span>{label}</span>
	<span class="when">{note}</span>
	{#if ratio !== null}
		<div class={['meter', done && 'meter--done']} role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(ratio * 100)}><span style:width="{ratio * 100}%"></span></div>
	{/if}
</li>
