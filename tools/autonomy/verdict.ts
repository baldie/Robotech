// Locks David's verdict on a decision card (spec §3). Runs inside GitHub
// Actions with plain Node 26, so: erasable TypeScript only, node: built-ins only.
//
// CLI: reads ISSUE_BODY, COMMENT_BODY, COMMENT_USER_ID and COMMENT_VIA_APP
// from the environment and appends result/letter/title/note/hash/reason to
// $GITHUB_OUTPUT.
//
// A comment under David's name is not always his (#1064): a claude.ai cloud
// session posts as `baldie` through the `claude` app. Such a comment, or one
// carrying an agent marker, is ignored without a reply; one longer than a
// verdict is turned down with a reply, so David sees why.
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { DAVID_ID, notDavidsOwn } from './agent-comment.ts';

export { DAVID_ID };

/** A verdict is a letter and a short note; anything longer is not one. */
export const MAX_VERDICT_LINES = 8;
export const MAX_VERDICT_CHARS = 1000;

/** Second gate behind the workflow's `if:`; the id arrives as a string. */
export function isDavid(userId: string): boolean {
	return userId === String(DAVID_ID);
}

export interface Option {
	letter: string;
	title: string;
}

export type Verdict =
	{ ok: true; letter: string; title: string; note: string } | { ok: false; reason: string };

const OPTIONS_RE = /<!--\s*options:\s*([\s\S]*?)-->/g;
const VERDICT_RE = /^\s*([A-Za-z])\s*[.:)\-–—]?\s*$/;
/** Letters that have a `decided:` label in labels.ts. */
const LETTERS = 'ABCDE';

export function parseOptions(cardBody: string): Option[] | null {
	// The last marker wins, so an example quoted earlier in the card cannot.
	const m = [...cardBody.matchAll(OPTIONS_RE)].pop();
	if (!m) return null;
	const options = m[1]!
		.split('|')
		.map((part) => /^\s*([A-Za-z])\s*=\s*(.+?)\s*$/.exec(part))
		.filter((x): x is RegExpExecArray => x !== null)
		.map((x) => ({ letter: x[1]!.toUpperCase(), title: x[2]! }))
		.filter((o) => LETTERS.includes(o.letter));
	return options.length > 0 ? options : null;
}

/**
 * The standard last option on every decision card (#1447): David wants
 * something no option offers. Tower marks the card `revising` and owes it a
 * revision (`npm run dispatch`, Tower owes).
 */
export const TALK_TO_TOWER = 'Something else: talk to Tower';

/**
 * The options marker for a card: the real options lettered from A, then
 * TALK_TO_TOWER with the next free letter. At most 4 real options, so that
 * letter still has a `decided:` label and locks.
 */
export function optionsMarker(titles: string[]): string {
	if (titles.length === 0) throw new Error('a card needs at least one real option');
	if (titles.length > LETTERS.length - 1) {
		throw new Error(
			`a card takes at most ${LETTERS.length - 1} real options, so "${TALK_TO_TOWER}" gets a letter that locks`
		);
	}
	for (const t of titles) {
		if (/[|\r\n]|-->/.test(t) || !t.trim()) throw new Error(`option title cannot be used: ${t}`);
	}
	const all = [...titles.map((t) => t.trim()), TALK_TO_TOWER];
	return `<!-- options: ${all.map((t, k) => `${LETTERS[k]}=${t}`).join(' | ')} -->`;
}

/** The letter of a card's talk-to-Tower option, or null when it has none. */
export function talkLetter(options: Option[]): string | null {
	return options.find((o) => /^something else\b.*\btalk to tower\b/i.test(o.title))?.letter ?? null;
}

export function parseVerdict(comment: string, options: Option[]): Verdict {
	const letters = options.map((o) => o.letter).join(', ');
	const help = `Reply with a lone letter (${letters}) on the first line; a note may follow on the next line.`;
	const lines = comment.replace(/\r\n/g, '\n').trimStart().split('\n');
	const m = VERDICT_RE.exec(lines[0] ?? '');
	if (!m) return { ok: false, reason: `That did not lock a verdict. ${help}` };
	const letter = m[1]!.toUpperCase();
	const option = options.find((o) => o.letter === letter);
	if (!option) return { ok: false, reason: `${letter} is not an option on this card. ${help}` };
	return { ok: true, letter, title: option.title, note: lines.slice(1).join('\n').trim() };
}

export type Screen =
	{ kind: 'verdict' } | { kind: 'ignored'; reason: string } | { kind: 'rejected'; reason: string };

/**
 * Whether David's comment may be read as a verdict at all: written by him,
 * not through an app, with no agent marker, and short.
 */
export function screenComment(comment: {
	userId: string;
	body: string;
	viaApp?: string | null;
}): Screen {
	const why = notDavidsOwn(comment);
	if (why) return { kind: 'ignored', reason: why };
	const text = comment.body.replace(/\r\n/g, '\n').trim();
	const lines = text.split('\n').filter((l) => l.trim() !== '').length;
	if (lines > MAX_VERDICT_LINES || text.length > MAX_VERDICT_CHARS) {
		return {
			kind: 'rejected',
			reason:
				`That did not lock a verdict: it is longer than a verdict (${MAX_VERDICT_LINES} lines or ${MAX_VERDICT_CHARS} characters at most). ` +
				'Reply with a lone letter on the first line and a short note under it.'
		};
	}
	return { kind: 'verdict' };
}

export function bodyHash(body: string): string {
	return createHash('sha256').update(body).digest('hex').slice(0, 12);
}

function output(fields: Record<string, string>): void {
	const file = process.env['GITHUB_OUTPUT'];
	// A fresh delimiter per run, so comment text cannot close a field early and
	// forge another output.
	const end = `END_${randomUUID()}`;
	const text = Object.entries(fields)
		.map(([k, v]) => `${k}<<${end}\n${v}\n${end}\n`)
		.join('');
	if (file) appendFileSync(file, text);
	else process.stdout.write(text);
}

function main(): void {
	const userId = process.env['COMMENT_USER_ID'] ?? '';
	if (!isDavid(userId)) {
		output({ result: 'ignored' });
		return;
	}
	const card = process.env['ISSUE_BODY'] ?? '';
	const comment = process.env['COMMENT_BODY'] ?? '';
	const screen = screenComment({
		userId,
		body: comment,
		viaApp: process.env['COMMENT_VIA_APP'] ?? ''
	});
	if (screen.kind === 'ignored') {
		output({ result: 'ignored', reason: screen.reason });
		return;
	}
	if (screen.kind === 'rejected') {
		output({ result: 'rejected', reason: screen.reason });
		return;
	}
	const options = parseOptions(card);
	if (!options) {
		output({
			result: 'rejected',
			reason:
				'This card has no `<!-- options: A=… | B=… -->` marker, so it is not in the decision format and nothing was locked. An agent will reformat it.'
		});
		return;
	}
	const v = parseVerdict(comment, options);
	if (!v.ok) {
		output({ result: 'rejected', reason: v.reason });
		return;
	}
	output({
		result: 'locked',
		letter: v.letter,
		title: v.title,
		note: v.note,
		hash: bodyHash(card)
	});
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	main();
}
