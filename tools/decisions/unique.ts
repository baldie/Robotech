// Every Decisions/ record has its own number (#1435). Three records once
// shared 0017, so "Decision 0017" named any of them. A new record takes the
// next free number.
//
//   node --no-warnings tools/decisions/unique.ts     (part of `npm run lint`)
//
// `lint` runs it so a docs-only PR, which runs format and lint only
// (tools/ci/scope.ts), is held to it too.
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DECISIONS_DIR = resolve(import.meta.dirname, '../../Decisions');

/** A record's file name: four digits, a dash, a slug, `.md`. */
export const RECORD = /^(\d{4})-[a-z0-9-]+\.md$/;

/** One line per number two or more records share, and per file that is not named as a record. */
export function decisionProblems(names: readonly string[]): string[] {
	const byNumber = new Map<string, string[]>();
	const problems: string[] = [];
	for (const name of names) {
		if (name === 'README.md') continue;
		const m = RECORD.exec(name);
		if (!m) {
			problems.push(`${name}: not named NNNN-slug.md`);
			continue;
		}
		byNumber.set(m[1]!, [...(byNumber.get(m[1]!) ?? []), name]);
	}
	for (const [n, files] of [...byNumber].sort()) {
		if (files.length > 1)
			problems.push(`${n} is used by ${files.length}: ${files.sort().join(', ')}`);
	}
	return problems;
}

/** The next free number, four digits. */
export function nextNumber(names: readonly string[]): string {
	const used = names.map((n) => RECORD.exec(n)?.[1]).filter((n): n is string => !!n);
	return String(Math.max(0, ...used.map(Number)) + 1).padStart(4, '0');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const names = readdirSync(DECISIONS_DIR);
	const problems = decisionProblems(names);
	for (const p of problems) console.error(`Decisions/: ${p}`);
	if (problems.length) {
		console.error(`Renumber the later record(s); the next free number is ${nextNumber(names)}.`);
		process.exit(1);
	}
}
