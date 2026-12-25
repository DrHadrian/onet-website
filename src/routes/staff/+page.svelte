<script lang="ts">
	import { enhance } from '$app/forms';
	import Answers from '#lib/components/applications/Answers.svelte';
	import SecondAccounts from '#lib/components/applications/SecondAccounts.svelte';
	import { moment, shortTime } from '#lib/format.ts';
	import { refusedText, t, type TextKey } from '#lib/i18n/index.ts';
	import Head from '#lib/kit/Head.svelte';
	import Icon from '#lib/kit/Icon.svelte';
	import { pick } from '#lib/lang.ts';

	let { data, form } = $props();
	const lang = $derived(data.lang);
	const open = $derived(data.open);
	const tabs = ['waiting', 'accepted', 'rejected', 'later'] as const;

	function address(change: Record<string, string>): string {
		const query = new URLSearchParams();
		const all: Record<string, string> = { status: data.status === 'waiting' ? '' : data.status, form: data.formId, q: data.search, before: data.before, ...change };
		for (const [name, value] of Object.entries(all)) if (value) query.set(name, value);
		return `/staff${query.size > 0 ? `?${query}` : ''}`;
	}
	/** Actions go to the same list, so it stays as it is afterwards. */
	const act = (name: string) => { const to = address({}); return `${to}${to.includes('?') ? '&' : '?'}/${name}`; };

	// The undo bar is there exactly as long as undo works.
	let undoable = $state(false);
	$effect(() => {
		const until = data.done?.undoUntil ?? null;
		undoable = data.done?.can.undo ?? false;
		if (until === null) return;
		const timer = setTimeout(() => (undoable = false), Math.max(0, until - data.now));
		return () => clearTimeout(timer);
	});

	let reason = $state('');
	let message = $state('');
	$effect(() => { void open?.id; reason = ''; message = ''; });
	function choose(id: string) {
		// A suggested message is filled in, but never over something staff wrote.
		const before = open?.reasons.find((r) => r.id === reason);
		if (message === '' || (before && message === pick(before.message, lang))) {
			const next = open?.reasons.find((r) => r.id === id);
			message = next ? pick(next.message, lang) : '';
		}
		reason = id;
	}
	const failure = (f: { kind: string; error: string }) => (f.kind === 'dm' && f.error === 'blocked' ? t(lang, 'review.failed.dm.blocked') : t(lang, `review.failed.${f.kind}` as TextKey, { error: f.error }));
</script>

<svelte:head><title>{t(lang, 'review.title')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>

{#if data.done}
	<div class="toast" role="status">
		<span>{t(lang, `review.done.${data.done.status === 'accepted' || data.done.status === 'rejected' ? data.done.status : 'waiting'}`, { name: data.done.name })}</span>
		{#if undoable}<form method="POST" action={act('undo')} {@attach enhance()}><input type="hidden" name="id" value={data.done.id} /><button class="btn" type="submit">{t(lang, 'review.undo')}</button></form>{/if}
	</div>
{/if}
{#if form && 'refused' in form}<p class="alert alert--error review__refused" role="alert">{refusedText(lang, String(form.refused))}</p>{/if}

<div class={['review', data.chosen && 'review--one']}>
	<section class="review__list">
		<div class="toolbar">
			<h1>{t(lang, 'review.title')}</h1>
			<form class="row" method="GET" action="/staff" role="search">
				{#if data.status !== 'waiting'}<input type="hidden" name="status" value={data.status} />{/if}
				{#if data.forms.length > 1}
					<label class="visually-hidden" for="s-form">{t(lang, 'review.form')}</label>
					<select class="input input--auto" id="s-form" name="form" value={data.formId} onchange={(e) => e.currentTarget.form?.requestSubmit()}>
						<option value="">{t(lang, 'review.allForms')}</option>
						{#each data.forms as f (f.id)}<option value={f.id}>{pick(f.title, lang)}</option>{/each}
					</select>
				{/if}
				<label class="visually-hidden" for="s-q">{t(lang, 'review.search')}</label>
				<input class="input review__search" id="s-q" type="search" name="q" value={data.search} placeholder={t(lang, 'review.search')} />
				<button class="btn btn--quiet" type="submit">{t(lang, 'review.go')}</button>
			</form>
		</div>
		{#if data.second.waiting.length > 0}
			<div class="review__second"><h2>{t(lang, 'second.title')}</h2><SecondAccounts requests={data.second.waiting} {act} {address} {lang} timeZone={data.timeZone} /></div>
		{/if}
		<nav class="tabs" aria-label={t(lang, 'review.status')}>
			{#each tabs as tab (tab)}
				<a href={address({ status: tab === 'waiting' ? '' : tab, before: '' })} aria-current={data.status === tab ? 'page' : undefined}>{t(lang, `status.${tab}`)}{tab === 'waiting' && data.waiting > 0 ? ` (${data.waiting})` : ''}</a>
			{/each}
		</nav>
		{#if data.list.items.length === 0}
			<p class="lede review__empty">{t(lang, data.status === 'waiting' && !data.search ? 'review.empty.waiting' : 'review.empty')}</p>
		{:else}
			<table class="queue">
				<thead><tr>
					<th scope="col">{t(lang, 'review.player')}</th>
					{#if data.forms.length > 1 && !data.formId}<th class="hide-s" scope="col">{t(lang, 'review.form')}</th>{/if}
					<th scope="col">{t(lang, 'review.sent')}</th><th class="hide-s" scope="col">{t(lang, 'review.votes')}</th><th class="hide-s" scope="col">{t(lang, 'review.status')}</th>
				</tr></thead>
				<tbody>
					{#each data.list.items as item (item.id)}
						<tr aria-current={open?.id === item.id ? 'true' : undefined}>
							<td><a href={address({ id: item.id })} data-sveltekit-noscroll><Head src={item.uuid && `/heads/${item.uuid}/32`} size={32} /><span>{item.name}</span></a></td>
							{#if data.forms.length > 1 && !data.formId}<td class="hide-s">{pick(item.form, lang)}</td>{/if}
							<td><span class="figure">{shortTime(item.created, data.now, lang, data.timeZone)}</span></td>
							<td class="hide-s"><span class="figure">{t(lang, 'review.votesOf', { n: item.votes, max: item.votesNeeded })}</span></td>
							<td class="hide-s">{#if item.flagged && item.status === 'waiting'}<strong class="flag">{t(lang, 'status.flagged')}</strong>{:else}{t(lang, `status.${item.status}`)}{/if}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if data.list.next}<p><a class="btn btn--quiet" href={address({ before: data.list.next })}>{t(lang, data.status === 'waiting' || data.status === 'later' ? 'review.moreNew' : 'review.more')}</a></p>{/if}
		{/if}
		{#if data.second.allowed.length > 0}
			<details class="disclose"><summary>{t(lang, 'second.allowed', { n: data.second.allowed.length })}</summary><SecondAccounts requests={data.second.allowed} {act} {address} {lang} timeZone={data.timeZone} /></details>
		{/if}
	</section>

	{#if open}
		<article class="panel" aria-label={open.name}>
			{#if data.chosen}<p class="only-small"><a href={address({})}>{t(lang, 'review.back')}</a></p>{/if}
			<header class="panel__head">
				<Head src={open.uuid && `/heads/${open.uuid}/64`} size={64} />
				<div>
					<h2>{open.name}</h2>
					<p class="note">{open.attempt === 1 ? t(lang, 'review.attempt.first') : t(lang, 'review.attempt', { n: open.attempt })}, {pick(open.form, lang)}</p>
					<p class="note">{t(lang, 'review.discord', { name: open.discord.name, days: open.discord.days })}</p>
				</div>
			</header>
			{#if open.flags.length > 0}<ul class="flags">{#each open.flags as flag (flag.en)}<li><Icon name="flag" />{pick(flag, lang)}</li>{/each}</ul>{/if}
			{#if open.decision}
				<div class="alert">
					<p>{t(lang, open.decision.by ? 'review.decidedBy' : 'review.decided', { status: t(lang, `status.${open.status}`), name: open.decision.by ?? '', date: moment(open.decision.at, lang, data.timeZone) })}</p>
					{#if open.decision.reason}<p>{t(lang, 'mine.reason')}: {pick(open.decision.reason, lang)}</p>{/if}
					{#if open.decision.message}<p class="wrap">{open.decision.message}</p>{/if}
				</div>
			{/if}
			{#each open.failed as f (f.kind)}<p class="alert alert--error">{failure(f)}</p>{/each}
			<Answers answers={open.answers} {lang} />

			{#if open.earlier.length > 0}
				<div><h3>{t(lang, 'review.earlier')}</h3><ul class="lines">{#each open.earlier as e (e.id)}<li><a href={address({ id: e.id })}>{t(lang, `status.${e.status}`)}, {moment(e.created, lang, data.timeZone)}</a></li>{/each}</ul></div>
			{/if}

			<section class="reject">
				<h3>{t(lang, 'review.votes')}</h3>
				{#if open.votes.list === null}
					<p class="note">{t(lang, open.votes.given === 0 ? 'review.votesNone' : open.votes.given === 1 ? 'review.votesHidden.one' : 'review.votesHidden', { n: open.votes.given })} {t(lang, 'review.needs', { accept: open.votes.accept, reject: open.votes.reject })}</p>
				{:else}
					<ul class="lines">{#each open.votes.list as v (v.name + v.created)}<li><strong>{t(lang, `review.voted.${v.vote}`, { name: v.name })}</strong>{#if v.reason}<span>{pick(v.reason, lang)}</span>{/if}{#if v.note}<span class="wrap">{v.note}</span>{/if}</li>{/each}</ul>
				{/if}
			</section>

			<section class="reject">
				<h3>{t(lang, 'review.comments')}</h3>
				{#if open.comments.length > 0}
					<ul class="lines">
						{#each open.comments as c (c.id)}
							<li><span class="split"><span><strong>{c.name}</strong> <span class="muted">{moment(c.created, lang, data.timeZone)}</span></span>
								{#if c.mine}<form method="POST" action={act('uncomment')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><input type="hidden" name="comment" value={c.id} /><button class="btn btn--link" type="submit">{t(lang, 'review.delete')}</button></form>{/if}</span>
								<span class="wrap">{c.text}</span></li>
						{/each}
					</ul>
				{/if}
				{#key `${open.id} ${open.comments.length}`}
				<form class="field" method="POST" action={act('comment')} {@attach enhance()}>
					<input type="hidden" name="id" value={open.id} />
					<label for="comment">{t(lang, 'review.comment')}</label>
					<textarea class="input input--low" id="comment" name="text" rows="2" maxlength="2000" required></textarea>
					<div><button class="btn btn--quiet" type="submit">{t(lang, 'review.addComment')}</button></div>
				</form>
				{/key}
			</section>

			{#if open.own}<p class="note">{t(lang, 'review.own')}</p>{/if}
			{#if open.can.vote}
				{#key open.id}
					<div class="decide">
						<form method="POST" action={act('accept')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><button class="btn" type="submit"><Icon name="check" />{t(lang, 'review.accept')}</button></form>
						<a class="btn btn--danger" href="#reject"><Icon name="cross" />{t(lang, 'review.reject')}</a>
						<form method="POST" action={act(open.later ? 'notLater' : 'later')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><button class="btn btn--quiet" type="submit"><Icon name="later" />{t(lang, open.later ? 'review.notLater' : 'review.later')}</button></form>
					</div>
					<form class="reject reject--form" id="reject" tabindex="-1" method="POST" action={act('reject')} {@attach enhance()}>
						<input type="hidden" name="id" value={open.id} />
						<div><h3>{t(lang, 'review.rejectTitle', { name: open.name })}</h3><p class="note">{t(lang, 'review.rejectBody', { days: open.reapplyDays })}</p></div>
						{#if open.reasons.length > 0}
							<fieldset class="q"><legend class="visually-hidden">{t(lang, 'mine.reason')}</legend>
								<div class="options options--list">
									<label class="option"><input type="radio" name="reason" value="" checked={reason === ''} onchange={() => choose('')} />{t(lang, 'review.noReason')}</label>
									{#each open.reasons as r (r.id)}<label class="option"><input type="radio" name="reason" value={r.id} checked={reason === r.id} onchange={() => choose(r.id)} />{pick(r.label, lang)}</label>{/each}
								</div>
							</fieldset>
						{/if}
						<div class="field"><label for="message">{t(lang, 'review.message')}</label><textarea class="input input--low" id="message" name="message" rows="2" maxlength="2000" bind:value={message}></textarea></div>
						<div class="field"><label for="note">{t(lang, 'review.note')}</label><input class="input" id="note" name="note" type="text" maxlength="2000" autocomplete="off" /></div>
						<div><button class="btn btn--danger" type="submit"><Icon name="cross" />{t(lang, 'review.reject')}</button></div>
					</form>
				{/key}
			{/if}
			{#if data.decides && !open.own}
				{#if open.can.undo && open.votes.mine}<form method="POST" action={act('undo')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><button class="btn btn--quiet" type="submit">{t(lang, 'review.undoVote')}</button></form>{/if}
				<details class="disclose"><summary>{t(lang, 'review.more.actions')}</summary>
					<div class="disclose__body">
						{#if open.can.reopen}
							<p class="note">{t(lang, 'review.reopen.warn')}</p>
							<form method="POST" action={act('reopen')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><button class="btn btn--danger" type="submit">{t(lang, 'review.reopen')}</button></form>
						{/if}
						{#if open.status === 'rejected'}<form method="POST" action={act('allow')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><button class="btn btn--quiet" type="submit">{t(lang, 'review.allow')}</button></form>{/if}
						<p class="note">{t(lang, 'review.block.warn')}</p>
						<form method="POST" action={act('block')} {@attach enhance()}><input type="hidden" name="id" value={open.id} /><button class="btn btn--danger" type="submit">{t(lang, 'review.block')}</button></form>
					</div>
				</details>
			{/if}
		</article>
	{/if}
</div>
