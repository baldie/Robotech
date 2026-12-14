import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { collectRuleMarks, parseRuleList, ruleFiles, ruleMarks } from './claude-md';

const ROOT = join(__dirname, '..');
const LIST = 'tools/claude-md-rules.txt';

describe('ruleMarks', () => {
	it('takes ## headings and bold spans, not code', () => {
		const md = [
			'# Title',
			'## Where things live',
			'**Git LFS** (#814). Text with **skip LFS by default** inside.',
			'```',
			'## not a heading',
			'**not bold**',
			'```',
			'    npm run status -- **no** # also code',
			'### Deeper'
		].join('\n');
		expect(ruleMarks(md)).toEqual([
			'## Where things live',
			'**Git LFS**',
			'**skip LFS by default**',
			'### Deeper'
		]);
	});
});

describe('CLAUDE.md rules (#1422)', () => {
	const files = ruleFiles(ROOT);

	it('finds the root file, the folder files and the Tower file', () => {
		expect(files[0]).toBe('CLAUDE.md');
		for (const f of [
			'assets/CLAUDE.md',
			'tools/autonomy/CLAUDE.md',
			'tools/ci/CLAUDE.md',
			'tools/release/CLAUDE.md',
			'tools/shot/CLAUDE.md',
			'tools/visual/CLAUDE.md',
			'docs/direction/tower.md'
		]) {
			expect(files).toContain(f);
		}
	});

	it('the root CLAUDE.md names every folder file in its pointer table', () => {
		const root = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8');
		for (const f of files.slice(1))
			expect(root, `root CLAUDE.md should name ${f}`).toContain(`\`${f}\``);
	});

	it('no rule vanishes: every heading and bold lead-in is still somewhere', () => {
		const listed = parseRuleList(readFileSync(join(ROOT, LIST), 'utf8'));
		const found = new Set(collectRuleMarks(ROOT));
		const gone = listed.filter((m) => !found.has(m));
		expect(
			gone,
			`These rule marks are in ${LIST} but in no CLAUDE.md file or ${files.at(-1)}. ` +
				'A rule may move, never vanish: restore it, or if dropping it was decided, ' +
				`remove its line from ${LIST} in the same PR and say why.`
		).toEqual([]);
	});

	it('every heading and bold span is on the list, so the next removal is caught', () => {
		const listed = new Set(parseRuleList(readFileSync(join(ROOT, LIST), 'utf8')));
		const fresh = collectRuleMarks(ROOT).filter((m) => !listed.has(m));
		expect(fresh, `New rule marks: add each as a line of ${LIST}.`).toEqual([]);
	});
});
