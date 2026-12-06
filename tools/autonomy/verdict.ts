// Locks David's verdict on a decision card (spec §3). Runs inside GitHub
// Actions with plain Node 26, so: erasable TypeScript only, node: built-ins only.
//
// CLI: reads ISSUE_BODY and COMMENT_BODY from the environment and appends
// result/letter/title/note/hash/reason to $GITHUB_OUTPUT.
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DAVID_ID = 3288637;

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
	if (!isDavid(process.env['COMMENT_USER_ID'] ?? '')) {
		output({ result: 'ignored' });
		return;
	}
	const card = process.env['ISSUE_BODY'] ?? '';
	const comment = process.env['COMMENT_BODY'] ?? '';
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
