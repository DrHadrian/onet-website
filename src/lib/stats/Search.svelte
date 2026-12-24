<script lang="ts">
	/** The search for a player: suggestions while typing, and a plain form without scripts. */
	import { goto } from '$app/navigation';
	import Head from '#lib/kit/Head.svelte';
	import { t } from '#lib/i18n/index.ts';
	import type { Lang } from '#lib/lang.ts';
	import { headUrl, profileUrl } from './links.ts';
	import type { PlayerRef } from './types.ts';

	let { lang, value = '' }: { lang: Lang; value?: string } = $props();

	// Starts from the page's query and follows it; typing overrides it.
	let q = $derived(value);
	let results = $state<PlayerRef[]>([]);
	let status = $state<'idle' | 'loading' | 'done' | 'error'>('idle');
	let open = $state(false);
	let active = $state(-1);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let spinner: ReturnType<typeof setTimeout> | undefined;
	let request = 0;

	function input() {
		clearTimeout(timer);
		clearTimeout(spinner);
		request += 1; // an answer still on its way is for something else now
		active = -1;
		const query = q.trim();
		if (!query) {
			results = [];
			status = 'idle';
			open = false;
			return;
		}
		timer = setTimeout(() => find(query), 150);
	}

	async function find(query: string) {
		const id = ++request;
		// The "Looking…" line only appears when the answer takes longer than 250ms.
		spinner = setTimeout(() => id === request && (status = 'loading'), 250);
		try {
			const res = await fetch(`/api/stats/search?q=${encodeURIComponent(query)}`);
			if (!res.ok) throw new Error(String(res.status));
			const found = (await res.json()) as PlayerRef[];
			if (id !== request) return;
			results = found;
			status = 'done';
			open = true;
		} catch {
			if (id !== request) return;
			results = [];
			status = 'error';
			open = false;
		} finally {
			clearTimeout(spinner);
		}
	}

	function choose(ref: PlayerRef) {
		open = false;
		goto(profileUrl(ref.name));
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' && results.length) {
			event.preventDefault();
			open = true;
			active = (active + 1) % results.length;
		} else if (event.key === 'ArrowUp' && results.length) {
			event.preventDefault();
			open = true;
			active = active <= 0 ? results.length - 1 : active - 1;
		} else if (event.key === 'Enter' && open && active >= 0) {
			event.preventDefault();
			choose(results[active]);
		} else if (event.key === 'Escape') {
			open = false;
			active = -1;
		}
	}

	const help = $derived(
		status === 'loading' ? t(lang, 'stats.search.loading')
			: status === 'error' ? t(lang, 'stats.search.error')
				: status === 'done' && results.length === 0 ? t(lang, 'stats.search.none', { q: q.trim() })
					: ''
	);
</script>

<form class="search" method="GET" action="/stats/search" role="search">
	<label class="visually-hidden" for="player-search">{t(lang, 'stats.search.label')}</label>
	<div class="search__row">
		<input
			id="player-search"
			class="input"
			type="search"
			name="q"
			value={q}
			oninput={(e) => {
				q = e.currentTarget.value;
				input();
			}}
			onkeydown={keydown}
			onblur={() => setTimeout(() => (open = false), 120)}
			onfocus={() => results.length && (open = true)}
			placeholder={t(lang, 'stats.search.label')}
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			maxlength="32"
			role="combobox"
			aria-expanded={open && results.length > 0}
			aria-controls="player-suggest"
			aria-autocomplete="list"
			aria-activedescendant={active >= 0 ? `opt-${active}` : undefined}
			aria-describedby="search-help"
		/>
		<button class="btn" type="submit" aria-busy={status === 'loading'}>{t(lang, 'stats.search.button')}</button>
	</div>
	<ul class="suggest" id="player-suggest" role="listbox" aria-label={t(lang, 'stats.search.label')} hidden={!open || results.length === 0}>
		{#each results as ref, i (ref.uuid)}
			<li
				id="opt-{i}"
				role="option"
				aria-selected={i === active}
				onmousedown={(e) => e.preventDefault()}
				onclick={() => choose(ref)}
				onkeydown={() => {}}
			>
				<span class="who"><Head src={headUrl(ref.uuid, 24)} size={24} /><span class="who__name">{ref.name}</span></span>
				{#if !ref.public}<span class="tag">{t(lang, 'stats.private')}</span>{/if}
			</li>
		{/each}
	</ul>
	<p class="search__help" id="search-help" aria-live="polite">{help}</p>
</form>
