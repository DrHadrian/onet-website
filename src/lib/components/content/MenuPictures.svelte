<script lang="ts">
	import { enhance } from '$app/forms';
	import { plainDate } from '#lib/format.ts';
	import { t } from '#lib/i18n/index.ts';
	import type { Lang } from '#lib/lang.ts';
	import type { MenuPicture } from '#lib/server/content/index.ts';

	/** Every picture of the menu, also those that are only left in earlier versions, to delete one for good. */
	let { pictures, lang }: { pictures: MenuPicture[]; lang: Lang } = $props();
</script>

<details class="disclose"><summary>{t(lang, 'menu.gone')}</summary>
	<div class="disclose__body"><p>{t(lang, 'menu.gone.help')}</p></div>
	<ul class="entries">
		{#each pictures as { picture, names, agreed, now, also } (picture)}
			<li>
				<img class="edit__small" src="/pictures/{picture}" alt="" width="1920" height="1080" loading="lazy" />
				<div class="entries__text">
					<h3>{names.filter(Boolean).join(', ') || t(lang, 'menu.noName')}</h3>
					<p>{t(lang, now ? 'menu.now' : 'menu.earlier')}, {t(lang, 'menu.agreed', { date: plainDate(agreed, lang) })}</p>
					{#if also.length > 0}<p>{t(lang, 'menu.also', { parts: also.map((part) => t(lang, `content.part.${part}`)).join(', ') })}</p>{/if}
					<details class="disclose"><summary>{t(lang, 'menu.gone')}</summary>
						<form class="disclose__body" method="POST" action="?/gone&part=menu" {@attach enhance()}>
							<input type="hidden" name="picture" value={picture} />
							<label class="tick"><input type="checkbox" name="sure" value="yes" required />{t(lang, 'menu.gone.sure')}</label>
							<button class="btn btn--danger" type="submit">{t(lang, 'menu.gone')}</button>
						</form></details>
				</div>
			</li>
		{/each}
	</ul></details>
