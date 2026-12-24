<script lang="ts">
	import { LOGO, LOGO_BOX, LOGO_COLOURS } from './logo.ts';
	const letters = `${LOGO.dash}${LOGO.n}${LOGO.e}${LOGO.t}`;
</script>

<svg aria-hidden="true" viewBox={LOGO_BOX}>
	<path fill={LOGO_COLOURS.o} fill-rule="evenodd" d={LOGO.o} />
	<path fill={LOGO_COLOURS.leaf} fill-rule="evenodd" d={LOGO.leaf} />
	<path class="on-light" fill={LOGO_COLOURS.letters.light} fill-rule="evenodd" d={letters} />
	<path class="on-dark" fill={LOGO_COLOURS.letters.dark} fill-rule="evenodd" d={letters} />
</svg>
