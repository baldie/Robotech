import { describe, expect, it } from 'vitest';
import { guardedPaths, isGuarded, judge } from './path-guard.ts';

describe('isGuarded', () => {
	it.each([
		'.github/workflows/ci.yml',
		'.github/CODEOWNERS',
		'tools/autonomy/labels.ts',
		'tools/autonomy/path-guard.ts',
		'CONSTITUTION.md',
		'CLAUDE.md',
		'AGENTS.md',
		'Canon.md',
		'vercel.json',
		// Case-folded: on Windows these would overwrite the real files.
		'claude.md',
		'TOOLS/Autonomy/x.ts',
		'./CLAUDE.md'
	])('guards %s', (path) => {
		expect(isGuarded(path)).toBe(true);
	});

	it.each([
		'src/main.ts',
		'tools/visual/run.ts',
		'tools/autonomy-notes.md',
		'docs/CLAUDE.md',
		'Decisions/0001.md',
		'CutList.md',
		// Agents log unseen guesses here (#256); the reviewer checks the lines.
		'Taste.md',
		'README.md',
		'public/vercel.json',
		'github/x.yml'
	])('lets %s through', (path) => {
		expect(isGuarded(path)).toBe(false);
	});
});

describe('guardedPaths', () => {
	it('returns the guarded ones, once each, in order', () => {
		expect(guardedPaths(['src/a.ts', 'CLAUDE.md', 'Canon.md', 'CLAUDE.md'])).toEqual([
			'CLAUDE.md',
			'Canon.md'
		]);
	});
});

describe('judge', () => {
	const page = (...files: { filename: string; previous_filename?: string }[]) => files;

	it('passes a PR that touches nothing guarded', () => {
		expect(judge([page({ filename: 'src/a.ts' }, { filename: 'README.md' })], 2)).toEqual({
			ok: true,
			guarded: []
		});
	});

	it('fails a PR that touches a guarded path', () => {
		const v = judge([page({ filename: 'src/a.ts' }), page({ filename: 'CONSTITUTION.md' })], 2);
		expect(v).toEqual({ ok: false, guarded: ['CONSTITUTION.md'] });
	});

	it('fails a rename out of a guarded path', () => {
		const v = judge([page({ filename: 'notes.md', previous_filename: 'Canon.md' })], 1);
		expect(v).toEqual({ ok: false, guarded: ['Canon.md'] });
	});

	it('fails closed when the API listed fewer files than the PR changed', () => {
		const v = judge([page({ filename: 'src/a.ts' })], 3001);
		expect(v.ok).toBe(false);
		expect(v.reason).toMatch(/1 of 3001/);
	});

	it('fails closed on an unreadable count', () => {
		expect(judge([page({ filename: 'src/a.ts' })], Number.NaN).ok).toBe(false);
	});
});
