/**
 * The few signs staff can use in longer texts: an empty line starts a paragraph, "## " a heading, "- " a list entry,
 * and [words](https://…) is a link. Everything else is just text; HTML is never interpreted.
 */
export type Piece = string | { text: string; href: string };
export type Block = { kind: 'p' | 'h'; pieces: Piece[] } | { kind: 'ul'; items: Piece[][] };

/** Only real web and mail addresses and pages of this site become links. */
export const linkable = (href: string): boolean => /^(https?:\/\/[^\s]+|mailto:[^\s]+@[^\s]+|\/(?!\/)[^\s\\]*)$/i.test(href);

function pieces(line: string): Piece[] {
	const out: Piece[] = [];
	let at = 0;
	for (const m of line.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)/g)) {
		if (!linkable(m[2])) continue;
		if (m.index > at) out.push(line.slice(at, m.index));
		out.push({ text: m[1], href: m[2] });
		at = m.index + m[0].length;
	}
	if (at < line.length) out.push(line.slice(at));
	return out;
}

export function rich(text: string): Block[] {
	const blocks: Block[] = [];
	for (const part of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
		let words: string[] = [];
		const flush = () => { if (words.length > 0) blocks.push({ kind: 'p', pieces: pieces(words.join('\n')) }); words = []; };
		for (const line of part.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '')) {
			const last = blocks[blocks.length - 1];
			if (line.startsWith('## ')) { flush(); blocks.push({ kind: 'h', pieces: pieces(line.slice(3).trim()) }); }
			else if (line.startsWith('- ')) {
				flush();
				const now = blocks[blocks.length - 1];
				if (now?.kind === 'ul' && now === last) now.items.push(pieces(line.slice(2).trim()));
				else blocks.push({ kind: 'ul', items: [pieces(line.slice(2).trim())] });
			} else words.push(line);
		}
		flush();
	}
	return blocks;
}
