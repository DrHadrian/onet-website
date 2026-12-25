<script lang="ts">
	import colours from '#lib/kit/colours.json' with { type: 'json' };
	import Head from '#lib/kit/Head.svelte';
	import Icon from '#lib/kit/Icon.svelte';
	let { data } = $props();
	const names = Object.keys(colours.light);
	const icons = ['check', 'cross', 'later', 'flag', 'person', 'display', 'menu'] as const;
	const board = [['Lunevik', '1,204'], ['mossbeard', '980'], ['a_very_long_name', '12']];
</script>

<svelte:head><title>The o-net kit</title><meta name="robots" content="noindex" /></svelte:head>

<section class="page-head">
	<h1>The o-net kit</h1>
	<p class="lede">Every shared part in the colours of today. <a href="/kit">A link</a>, <strong>strong words</strong> and <span class="muted">quiet ones</span>.</p>
</section>

<section class="section">
	<h2>Colours ({data.mode ?? 'like the device'})</h2>
	<ul class="swatches">{#each names as name (name)}<li><span class="swatches__tile" style:background="var(--color-{name})"></span><span class="note">{name}</span></li>{/each}</ul>
</section>

<section class="section">
	<div class="section__head"><h2>Actions</h2><a href="/kit">More</a></div>
	<div class="row"><a class="btn btn--big" href="/kit">Big</a><button class="btn" type="button">Main</button><button class="btn btn--quiet" type="button">Quiet</button><button class="btn btn--link" type="button">Link</button><button class="btn btn--danger" type="button">Reject</button><button class="btn" type="button" disabled>Off</button></div>
	<div class="row">{#each icons as icon (icon)}<button class="btn btn--quiet btn--icon" type="button" title={icon}><Icon name={icon} /><span class="visually-hidden">{icon}</span></button>{/each}</div>
	<nav class="tabs" aria-label="Views"><a href="/kit" aria-current="page">Week</a><a href="/kit#month">Month</a><span aria-disabled="true">All time</span></nav>
</section>

<section class="section">
	<h2>Messages</h2>
	<p class="alert">Something to know.</p><p class="alert alert--good">Saved.</p><p class="alert alert--warn">The server is offline.</p><p class="alert alert--error">That didn’t work. Try it again.</p>
	<div class="toast"><span>Lunevik is accepted</span><button class="btn" type="button">Undo</button></div>
	<p class="flag">A warning in a line</p>
	<div class="row"><span class="state-pill state-pill--on">On</span><span class="state-pill">Off</span></div>
</section>

<section class="section half">
	<h2>Steps</h2>
	<ol class="numbered">
		<li><div><h3>First step</h3><p>What happens in it.</p></div><a class="btn btn--quiet" href="/kit">Do it</a></li>
		<li><div><h3>Second step</h3><p>What happens then.</p></div></li>
	</ol>
</section>
<section class="section half">
	<h2>Rules</h2>
	<ol class="numbered numbered--quiet"><li><div><h3>A rule</h3><p>What it means.</p></div></li><li><div><h3>Another rule</h3><p>What it means.</p></div></li></ol>
</section>
<section class="section"><h2>Three in a row</h2><div class="trio">{#each ['One', 'Two', 'Three'] as title (title)}<div><h3>{title}</h3><p>A short text.</p></div>{/each}</div></section>

<section class="section">
	<h2>Numbers and tables</h2>
	<dl class="figures">{#each [['Hours', '1,204'], ['Blocks', '88,120'], ['Deaths', '12']] as [name, value] (name)}<div><dt>{name}</dt><dd><span class="figure">{value}</span></dd></div>{/each}</dl>
	<div class="table-wrap"><table class="table"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th class="num" scope="col">Hours</th></tr></thead>
		<tbody>{#each board as [name, value], i (name)}<tr><td class="rank">{#if i === 0}<span class="first">1</span>{:else}{i + 1}{/if}</td><td class="player"><span class="who"><Head src={null} size={32} /><span class="who__name">{name}</span></span></td><td class="num">{value}</td></tr>{/each}</tbody></table></div>
	<div class="meter" role="progressbar" aria-label="Progress" aria-valuenow="60" aria-valuemin="0" aria-valuemax="100"><span style="width: 60%"></span></div>
</section>

<section class="section">
	<h2>Lists and details</h2>
	<ul class="entries entries--narrow"><li><div class="entries__text"><h2>An entry</h2><p>What it is about.</p></div><div class="entries__end"><button class="btn btn--quiet" type="button">Change</button></div></li></ul>
	<details class="disclose"><summary>More about this</summary><div class="disclose__body"><p>The details.</p></div></details>
	<article class="panel"><header class="panel__head"><Head src={null} size={64} /><h2>One thing worked on</h2></header><dl class="answers"><div><dt>Question</dt><dd>Answer</dd></div></dl></article>
</section>

<section class="section">
	<h2>Questions</h2>
	<form class="questions" style="max-width: 40rem">
		<div class="q"><label class="q__label" for="k-1">A short question <span class="optional">(optional)</span></label><p class="q__help">Help for it.</p><input class="input" id="k-1" type="text" placeholder="Like this" /></div>
		<div class="q"><label class="q__label" for="k-2">A wrong answer</label><input class="input" id="k-2" type="text" aria-invalid="true" /><p class="q__bad">Write at least three characters.</p></div>
		<fieldset class="q"><legend class="q__label">A choice</legend><div class="options"><label class="option"><input type="radio" name="k" checked />Yes</label><label class="option"><input type="radio" name="k" />No</label></div></fieldset>
		<label class="tick"><input type="checkbox" checked />I agree</label>
	</form>
</section>
