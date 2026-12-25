<script lang="ts">
	import '@fontsource-variable/onest';
	import '@fontsource/jersey-10';
	import type { Snippet } from 'svelte';
	import colours from './colours.json' with { type: 'json' };
	import Head from './Head.svelte';
	import Icon from './Icon.svelte';
	import Logo from './Logo.svelte';
	import { kitText, type KitLang } from './text.ts';

	interface Link { href: string; label: string; current?: boolean }
	/** On the right: a person (log in), the player's head (`head`, null for a plain tile) or the words themselves. */
	interface Account extends Link { look: 'person' | 'head' | 'words'; head?: string | null }

	/**
	 * The frame of every page: skip link, top bar, display menu, main, footer. `wide` leaves main without margins.
	 * `display` adds choices to the display menu (inside its form, which posts to /prefs); `links` is the navigation,
	 * `more` the links in the footer; `footer` adds lines above the legal one.
	 */
	let { lang, mode, links, more = [], back, account = null, wide = false, display, footer, children }: {
		lang: KitLang; mode: 'light' | 'dark' | null; links: Link[]; more?: Link[]; back: string;
		account?: Account | null; wide?: boolean; display?: Snippet; footer?: Snippet; children: Snippet;
	} = $props();

	/** With scripting a changed setting saves at once; without, the Save button does it. */
	const save = (event: Event) => (event.currentTarget as HTMLFormElement).requestSubmit();
</script>

<svelte:head>
	{#if mode === null}
		<meta name="theme-color" media="(prefers-color-scheme: light)" content={colours.light.paper} />
		<meta name="theme-color" media="(prefers-color-scheme: dark)" content={colours.dark.paper} />
	{:else}
		<meta name="theme-color" content={colours[mode].paper} />
	{/if}
</svelte:head>

{#snippet nav()}
	{#each links as link (link.href)}<a href={link.href} aria-current={link.current ? 'page' : undefined}>{link.label}</a>{/each}
{/snippet}

<a class="skip" href="#main">{kitText(lang, 'skip')}</a>
<header class="bar">
	<div class="container bar__inner">
		<a class="brand" href="/" aria-label="o-net, {kitText(lang, 'home')}"><Logo /></a>
		<nav class="nav" aria-label={kitText(lang, 'main')}>{@render nav()}</nav>
		<!-- The shared name closes one menu when the other opens. -->
		<details class="pop menu" name="bar">
			<summary class="btn--icon" title={kitText(lang, 'menu')}><Icon name="menu" /><span class="visually-hidden">{kitText(lang, 'menu')}</span></summary>
			<nav class="pop__panel" aria-label={kitText(lang, 'main')}>{@render nav()}</nav>
		</details>
		<div class="bar__end">
			{#if account?.look === 'words'}<a class="btn btn--quiet" href={account.href}>{account.label}</a>
			{:else if account}
				<a class="btn btn--quiet btn--icon" href={account.href} title={account.label} aria-current={account.current ? 'page' : undefined}>
					{#if account.look === 'head'}<Head src={account.head ?? null} size={24} />{:else}<Icon name="person" />{/if}
					<span class="visually-hidden">{account.label}</span>
				</a>
			{/if}
			<details class="pop" name="bar">
				<summary class="btn--icon" title={kitText(lang, 'display')}><Icon name="display" /><span class="visually-hidden">{kitText(lang, 'display')}</span></summary>
				<div class="pop__panel">
					<form class="pop__form" method="POST" action="/prefs" onchange={save}>
						<input type="hidden" name="back" value={back} />
						<fieldset class="seg">
							<legend>{kitText(lang, 'language')}</legend>
							<div class="seg__opts">
								<input type="radio" id="p-en" name="lang" value="en" checked={lang === 'en'} /><label for="p-en" lang="en">English</label>
								<input type="radio" id="p-de" name="lang" value="de" checked={lang === 'de'} /><label for="p-de" lang="de">Deutsch</label>
							</div>
						</fieldset>
						{@render display?.()}
						<fieldset class="seg">
							<legend>{kitText(lang, 'mode')}</legend>
							<div class="seg__opts">
								<input type="radio" id="p-sys" name="mode" value="system" checked={mode === null} /><label for="p-sys">{kitText(lang, 'system')}</label>
								<input type="radio" id="p-light" name="mode" value="light" checked={mode === 'light'} /><label for="p-light">{kitText(lang, 'light')}</label>
								<input type="radio" id="p-dark" name="mode" value="dark" checked={mode === 'dark'} /><label for="p-dark">{kitText(lang, 'dark')}</label>
							</div>
						</fieldset>
						<noscript><button class="btn btn--quiet" type="submit">{kitText(lang, 'save')}</button></noscript>
					</form>
				</div>
			</details>
		</div>
	</div>
</header>

<main id="main" class={wide ? undefined : 'container'}>{@render children()}</main>

<footer class="footer">
	<div class="container footer__inner">
		{#if more.length > 0}<nav class="footer__links" aria-label={kitText(lang, 'more')}>{#each more as link (link.href)}<a href={link.href}>{link.label}</a>{/each}</nav>{/if}
		{@render footer?.()}
		<p class="footer__legal">{kitText(lang, 'notOfficial')}</p>
	</div>
</footer>
