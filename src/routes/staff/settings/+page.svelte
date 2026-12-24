<script lang="ts">
	import { enhance } from '$app/forms';
	import { moment } from '#lib/format.ts';
	import { refusedText, t, type TextKey } from '#lib/i18n/index.ts';
	let { data, form } = $props();
	const lang = $derived(data.lang);
	const full = $derived(data.full);
</script>

<svelte:head><title>{t(lang, 'staff.settings')}: o-net</title><meta name="robots" content="noindex" /></svelte:head>
<section class="page-head">
	<h1>{t(lang, 'staff.settings')}</h1>
	{#if form && 'refused' in form}<p class="alert alert--error" role="alert">{refusedText(lang, String(form.refused))}</p>
	{:else if data.saved}<p class="alert alert--good" role="status">{t(lang, 'settings.saved')}</p>{/if}
	{#each data.broken as name (name)}<p class="alert alert--error">{t(lang, 'settings.broken', { name })}</p>{/each}
</section>

{#if full}
	<section class="section section--first">
		<h2>{t(lang, 'settings.roles')}</h2><p>{t(lang, 'settings.roles.body')}</p>
		{#if full.roles === null}<p class="alert">{t(lang, 'settings.roles.none')}</p>
		{:else}
			<form method="POST" action="?/roles" {@attach enhance(() => ({ update }) => update({ reset: false }))} class="rights">
				<div class="table-wrap rights__table"><table class="table">
					<thead><tr><th scope="col">{t(lang, 'settings.role')}</th>{#each data.all as r (r)}<th scope="col">{t(lang, `right.${r}`)}</th>{/each}</tr></thead>
					<tbody>
						{#each full.roles as role (role.id)}
							<tr><th scope="row"><input type="hidden" name="role" value={role.id} />{role.name}</th>
								{#each data.all as r (r)}
									{const on = $derived((full.rights[role.id] ?? []).includes(r))}
									{const locked = $derived(r === 'settings' && !full.owner)}
									<td><label class="tick"><input type="checkbox" name="{role.id}.{r}" checked={on} disabled={locked} /><span class="visually-hidden">{role.name}: {t(lang, `right.${r}`)}</span></label>{#if locked && on}<input type="hidden" name="{role.id}.{r}" value="on" />{/if}</td>
								{/each}</tr>
						{/each}
					</tbody>
				</table></div>
				{#each full.gone as [id, rights] (id)}<input type="hidden" name="role" value={id} />{#each rights as r (r)}<input type="hidden" name="{id}.{r}" value="on" />{/each}{/each}
				<button class="btn" type="submit">{t(lang, 'settings.roles.save')}</button>
			</form>
		{/if}
	</section>
	<section class="section">
		<h2>{t(lang, 'settings.app')}</h2><p>{t(lang, 'settings.app.body')}</p>
		{#if data.appUrl}<div><a class="btn btn--quiet" href={data.appUrl}>{t(lang, 'settings.app.get')}</a></div>{:else}<p class="note">{t(lang, 'settings.app.none')}</p>{/if}
		<h3>{t(lang, 'settings.phones')}</h3>
		{#if full.phones.length === 0}<p class="note">{t(lang, 'settings.phones.none')}</p>
		{:else}<ul class="entries">{#each full.phones as phone (phone.key)}<li><div class="entries__text"><strong>{phone.name}</strong><p>{phone.device}, {t(lang, 'settings.phones.seen', { date: moment(phone.seen, lang, data.timeZone) })}</p></div><form method="POST" action="?/phone" {@attach enhance()}><input type="hidden" name="key" value={phone.key} /><button class="btn btn--quiet" type="submit">{t(lang, 'settings.phones.end')}</button></form></li>{/each}</ul>{/if}
	</section>
{/if}

{#if data.blocks !== null}
<section class={['section', full === null && 'section--first']}>
	<h2>{t(lang, 'settings.blocks')}</h2>
	{#if data.blocks.length === 0}<p class="note">{t(lang, 'settings.blocks.none')}</p>
	{:else}<ul class="entries">{#each data.blocks as b (b.id)}<li><div class="entries__text"><strong>{b.name}</strong><p>{moment(b.created, lang, data.timeZone)}</p></div><form method="POST" action="?/unblock" {@attach enhance()}><input type="hidden" name="id" value={b.id} /><button class="btn btn--quiet" type="submit">{t(lang, 'settings.unblock')}</button></form></li>{/each}</ul>{/if}
</section>
{/if}

{#if full}
	<section class="section">
		<h2>{t(lang, 'settings.health')}</h2>
		<div class="table-wrap"><table class="table health"><tbody>{#each full.health as { name, state } (name)}<tr><th scope="row">{t(lang, `health.${name}` as TextKey)}</th><td class={state !== 'ok' ? 'flag' : undefined}>{t(lang, `settings.${state}`)}</td></tr>{/each}</tbody></table></div>
	</section>
	<section class="section">
		<h2>{t(lang, 'settings.audit')}</h2>
		<div class="table-wrap"><table class="table log"><thead><tr><th scope="col">{t(lang, 'settings.audit.when')}</th><th scope="col">{t(lang, 'settings.audit.who')}</th><th scope="col">{t(lang, 'settings.audit.what')}</th></tr></thead>
			<tbody>{#each full.history as h, i (i)}<tr><td>{moment(h.at, lang, data.timeZone)}</td><td>{h.name}</td><td>{h.action} {h.target} {h.detail}</td></tr>{/each}</tbody></table></div>
	</section>
{/if}
