// Every rule keeps a home (#1422). CLAUDE.md is split by reader: the root file,
// a CLAUDE.md beside the code each area rule is about, and Tower's own file.
// A rule may move between them, never vanish. `ruleMarks` collects what marks a
// rule — every `## heading` and every **bold** span, outside code — across all
// of them, and `claude-md.test.ts` compares that with `claude-md-rules.txt`.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** Read beside the CLAUDE.md files: only Tower acts on it, so Claude Code never auto-loads it. */
export const EXTRA_RULE_FILES = ['docs/direction/tower.md'];

const SKIP_DIRS = new Set(['node_modules', 'dist', 'test-results', 'public']);
const SKIP_PATHS = new Set(['assets/source', 'assets/private']);

/** Every CLAUDE.md in the repo (root first), then the extra rule files. Paths use `/`. */
export function ruleFiles(root: string): string[] {
	const found: string[] = [];
	const walk = (dir: string): void => {
		for (const name of readdirSync(dir).sort()) {
			const full = join(dir, name);
			const rel = relative(root, full).split(sep).join('/');
			if (statSync(full).isDirectory()) {
				if (name.startsWith('.') || SKIP_DIRS.has(name) || SKIP_PATHS.has(rel)) continue;
				walk(full);
			} else if (name === 'CLAUDE.md') {
				found.push(rel);
			}
		}
	};
	walk(root);
	found.sort((a, b) => (a === 'CLAUDE.md' ? -1 : b === 'CLAUDE.md' ? 1 : a.localeCompare(b)));
	return [...found, ...EXTRA_RULE_FILES, ...skillFiles(root)];
}

/** Project skills (`.claude/skills/<name>/SKILL.md`): procedures moved out of the root file keep their rule marks (#2627). */
function skillFiles(root: string): string[] {
	const dir = join(root, '.claude', 'skills');
	try {
		return readdirSync(dir)
			.sort()
			.map((name) => `.claude/skills/${name}/SKILL.md`)
			.filter((rel) => statSync(join(root, rel), { throwIfNoEntry: false })?.isFile());
	} catch {
		return [];
	}
}

/**
 * The rule marks in one markdown text: `## heading` lines (any depth from 2) and
 * `**bold**` spans, skipping fenced and indented code blocks. Each comes back as
 * written, e.g. `## Mechanics` or `**Git LFS**`.
 */
export function ruleMarks(markdown: string): string[] {
	const marks: string[] = [];
	let fenced = false;
	for (const line of markdown.split(/\r?\n/)) {
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced;
			continue;
		}
		if (fenced || /^( {4}|\t)/.test(line)) continue;
		const heading = /^(#{2,6})\s+(.+?)\s*#*\s*$/.exec(line);
		if (heading) marks.push(`${heading[1]} ${heading[2]}`);
		for (const m of line.matchAll(/\*\*(.+?)\*\*/g)) marks.push(`**${m[1]}**`);
	}
	return marks;
}

/** The distinct rule marks across every rule file, sorted. */
export function collectRuleMarks(root: string): string[] {
	const all = new Set<string>();
	for (const file of ruleFiles(root)) {
		for (const mark of ruleMarks(readFileSync(join(root, file), 'utf8'))) all.add(mark);
	}
	return [...all].sort();
}

/** The committed list: one mark per line; blank lines and `#` comments (a `#` then a space) ignored. */
export function parseRuleList(text: string): string[] {
	return text
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter((l) => l && !/^# /.test(l));
}

/** Whitespace-separated words, as `wc -w` counts them: code and table pipes included. */
export function wordCount(text: string): number {
	return text.split(/\s+/).filter(Boolean).length;
}
