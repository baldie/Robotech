// Reads the retired MD Kanban board (Robotech.kanban.md) and turns its cards
// into GitHub issue specs. Exists only to migrate the board once; see
// docs/superpowers/specs/2026-12-05-autonomy-loop-design.md §10.

export type Column = 'Needs David' | 'To Do' | 'In Progress' | 'Done';

export interface Card {
	id: string | null;
	title: string;
	body: string;
	column: Column;
}

export interface IssueSpec {
	key: string;
	title: string;
	body: string;
	labels: string[];
	closed: boolean;
}

/** GitHub rejects issue bodies over 65,536 characters; leave room. */
export const MAX_BODY = 65_000;

const COLUMNS: readonly Column[] = ['Needs David', 'To Do', 'In Progress', 'Done'];
const COLUMN_RE = /^## (.*)$/;
const CARD_RE = /^#### (.*)$/;
const ID_RE = /^<!--\s*id:\s*(\S+)\s*-->$/;

export function parseBoard(markdown: string): Card[] {
	const cards: Card[] = [];
	let column: Column | null = null;
	let current: { id: string | null; title: string; column: Column; lines: string[] } | null = null;

	const flush = (): void => {
		if (current) {
			cards.push({
				id: current.id,
				title: current.title,
				body: current.lines.join('\n').trim(),
				column: current.column
			});
		}
		current = null;
	};

	for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
		const col = COLUMN_RE.exec(raw);
		if (col) {
			flush();
			const name = col[1]!.trim();
			column = (COLUMNS as readonly string[]).includes(name) ? (name as Column) : null;
			continue;
		}
		const head = CARD_RE.exec(raw);
		if (head && column) {
			flush();
			current = { id: null, title: head[1]!.trim(), column, lines: [] };
			continue;
		}
		if (!current) continue;
		const id = ID_RE.exec(raw.trim());
		if (id && current.id === null && current.lines.length === 0) {
			current.id = id[1]!;
			continue;
		}
		current.lines.push(raw);
	}
	flush();
	return cards;
}

const keyOf = (card: Card): string => card.id ?? `title:${card.title}`;

/** Boards ordered most advanced first; the first occurrence of a card wins. */
export function mergeBoards(boards: readonly Card[][]): Card[] {
	const seen = new Set<string>();
	const merged: Card[] = [];
	for (const board of boards) {
		for (const card of board) {
			const key = keyOf(card);
			if (seen.has(key)) continue;
			seen.add(key);
			merged.push(card);
		}
	}
	return merged;
}

const LABELS_BY_COLUMN: Record<Column, string[]> = {
	'Needs David': ['decision'],
	'To Do': ['task'],
	'In Progress': ['task', 'in-progress'],
	Done: ['task']
};

const TRUNCATION_NOTE = '(truncated in migration; full text in git history of Robotech.kanban.md)';

export function toIssueSpec(card: Card): IssueSpec {
	const key = keyOf(card);
	const marker = `<!-- kanban-id: ${key} -->`;
	const origin = `Migrated from Robotech.kanban.md (column: ${card.column}).`;
	const tail = `\n\n---\n${origin}\n${marker}`;

	let text = repairMojibake(card.body);
	if (text.length + tail.length > MAX_BODY) {
		const room = MAX_BODY - tail.length - TRUNCATION_NOTE.length - 2;
		text = `${text.slice(0, room)}\n\n${TRUNCATION_NOTE}`;
	}

	return {
		key,
		title: repairMojibake(card.title),
		body: `${text}${tail}`.trimStart(),
		labels: [...LABELS_BY_COLUMN[card.column]],
		closed: card.column === 'Done'
	};
}

// Windows-1252 bytes 0x80-0x9F that are not Latin-1. The rest of 0x00-0xFF is
// identical to the code point.
const CP1252_HIGH: Record<number, number> = {
	0x20ac: 0x80,
	0x201a: 0x82,
	0x0192: 0x83,
	0x201e: 0x84,
	0x2026: 0x85,
	0x2020: 0x86,
	0x2021: 0x87,
	0x02c6: 0x88,
	0x2030: 0x89,
	0x0160: 0x8a,
	0x2039: 0x8b,
	0x0152: 0x8c,
	0x017d: 0x8e,
	0x2018: 0x91,
	0x2019: 0x92,
	0x201c: 0x93,
	0x201d: 0x94,
	0x2022: 0x95,
	0x2013: 0x96,
	0x2014: 0x97,
	0x02dc: 0x98,
	0x2122: 0x99,
	0x0161: 0x9a,
	0x203a: 0x9b,
	0x0153: 0x9c,
	0x017e: 0x9e,
	0x0178: 0x9f
};

const toCp1252Byte = (ch: string): number | null => {
	const cp = ch.codePointAt(0)!;
	if (cp <= 0xff) return cp;
	return CP1252_HIGH[cp] ?? null;
};

const CONTINUATION = `[\\u0080-\\u00BF${Object.keys(CP1252_HIGH)
	.map((cp) => `\\u${Number(cp).toString(16).padStart(4, '0')}`)
	.join('')}]`;
const MOJIBAKE_RE = new RegExp(`[\\u00C2-\\u00F4]${CONTINUATION}{1,3}`, 'g');
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true });

/** Repairs UTF-8 text that was once decoded as Windows-1252 (`â€”` for `—`). */
export function repairMojibake(text: string): string {
	return text.replace(MOJIBAKE_RE, (seq) => {
		const bytes = [...seq].map(toCp1252Byte);
		if (bytes.some((b) => b === null)) return seq;
		try {
			return STRICT_UTF8.decode(Uint8Array.from(bytes as number[]));
		} catch {
			return seq;
		}
	});
}
