// The attachment audit (#1762), modelled on the shadow audit (#1650): every
// "goes with its building" rule reads the one record (src/core/city/attachments.ts),
// or says why not. It scans the source for a private fall rule (a `fell(id)`
// handler, an `onBuilding(` test, a `fallen(` / `fallenIds(` read) and sorts
// each file holding one:
//
// - on the record: the file reads `core/city/attachments` and is not listed
//   as still to move;
// - still to move: listed in `UNMOVED`, the next slices' checklist;
// - opted out: listed in `ATTACHMENT_OPT_OUTS` under a reason (the building
//   itself);
// - unlisted: a new private rule. Warning only for now; `--strict` fails on
//   it, and on anything still to move, once every kind is on the record.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { ATTACHMENT_OPT_OUTS, UNMOVED } from '../../src/core/city/attachments.ts';

/** One line that holds a private fall rule. */
export interface RuleHit {
	readonly file: string;
	readonly line: number;
	readonly text: string;
}

export interface AttachmentAudit {
	/** Files reading the record, with the hits that now pass through it. */
	readonly onRecord: readonly string[];
	/** The next slices' list: file, what it holds, and its hits. */
	readonly toMove: readonly { file: string; what: string; hits: readonly RuleHit[] }[];
	readonly optedOut: readonly { file: string; reason: string }[];
	/** New private rules: warnings now, failures with `--strict`. */
	readonly unlisted: readonly RuleHit[];
	/** Listed files that no longer exist or hold no rule: the lists gone stale. */
	readonly stale: readonly string[];
}

const RULES: readonly RegExp[] = [
	// A handler for a building falling: `fell(id) {`, `fell(id: number): void {`.
	/^\s+fell\s*\(\s*\w*\s*(:\s*number)?\s*\)\s*(:\s*void)?\s*\{/,
	// Its own test of what lies on a building.
	/(?<!function )\bonBuilding\(/,
	// Its own read of which buildings are down.
	/\.fallen\(|\bfallenIds\(/
];

const READS_RECORD = /core\/city\/attachments['.]|from '\.\/attachments'/;

/** The lines of `source` holding a private fall rule. */
export function ruleHits(file: string, source: string): RuleHit[] {
	const out: RuleHit[] = [];
	source.split('\n').forEach((text, i) => {
		const code = text.replace(/\/\/.*$/, '');
		if (/^\s*(\*|\/\*)/.test(code)) return;
		if (RULES.some((r) => r.test(code))) out.push({ file, line: i + 1, text: text.trim() });
	});
	return out;
}

/** Sorts each file's rules by the lists (see the head of this file). */
export function auditSources(
	sources: ReadonlyMap<string, string>,
	unmoved: Readonly<Record<string, string>> = UNMOVED,
	optOuts: Readonly<Record<string, readonly string[]>> = ATTACHMENT_OPT_OUTS
): AttachmentAudit {
	const reasonOf = new Map<string, string>();
	for (const [reason, files] of Object.entries(optOuts))
		for (const f of files) reasonOf.set(f, reason);
	const onRecord: string[] = [];
	const toMove: { file: string; what: string; hits: RuleHit[] }[] = [];
	const optedOut: { file: string; reason: string }[] = [];
	const unlisted: RuleHit[] = [];
	const seen = new Set<string>();
	for (const [file, source] of [...sources].sort(([a], [b]) => a.localeCompare(b))) {
		const hits = ruleHits(file, source);
		if (!hits.length) continue;
		seen.add(file);
		const reason = reasonOf.get(file);
		if (reason) optedOut.push({ file, reason });
		else if (unmoved[file] !== undefined) toMove.push({ file, what: unmoved[file]!, hits });
		else if (READS_RECORD.test(source)) onRecord.push(file);
		else unlisted.push(...hits);
	}
	const stale = [...Object.keys(unmoved), ...reasonOf.keys()].filter((f) => !seen.has(f)).sort();
	return { onRecord, toMove, optedOut, unlisted, stale };
}

/** Every game source under `root`/src: no tests, no checks, not the record itself. */
export function gameSources(root: string): Map<string, string> {
	const out = new Map<string, string>();
	const walk = (dir: string) => {
		for (const e of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, e.name);
			if (e.isDirectory()) walk(path);
			else if (/\.ts$/.test(e.name) && !/\.(test|checks|d)\.ts$/.test(e.name)) {
				const file = relative(root, path).split(sep).join('/');
				if (file !== 'src/core/city/attachments.ts') out.set(file, readFileSync(path, 'utf8'));
			}
		}
	};
	walk(join(root, 'src'));
	return out;
}

/** The audit as lines to print. */
export function auditReport(a: AttachmentAudit): string[] {
	const out: string[] = [];
	for (const h of a.unlisted)
		out.push(
			`attachments: ${h.file}:${h.line} keeps its own fall rule (${h.text}): read the record (src/core/city/attachments.ts) or list it there`
		);
	for (const f of a.stale)
		out.push(`attachments: ${f} is listed but holds no fall rule: take it off the list`);
	return out;
}
