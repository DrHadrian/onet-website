<script lang="ts">
	const paths = {
		check: 'M5 12.5l4.5 4.5L19 7.5',
		cross: 'M6 6l12 12M18 6L6 18',
		later: 'M12 7v5l3 2M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17',
		flag: 'M6 21V4h11l-2.5 4L17 12H6',
		person: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6',
		display: 'M3.5 7.5h8M17.5 7.5h3M14.5 10.5a3 3 0 1 0 0-6a3 3 0 0 0 0 6M20.5 16.5h-8M6.5 16.5h-3M9.5 19.5a3 3 0 1 0 0-6a3 3 0 0 0 0 6',
		menu: 'M4 6.5h16M4 12h16M4 17.5h16'
	} as const;
	let { name }: { name: keyof typeof paths } = $props();
</script>

<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d={paths[name]} /></svg>
