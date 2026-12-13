import { describe, expect, it } from 'vitest';
import {
	acceptComment,
	afterMerge,
	checksDone,
	conflictKind,
	keepBothSides,
	ownShots,
	planConflicts,
	readArtifact,
	refreshable,
	type CheckState
} from './refresh';

const B = 'tools/visual/baselines/linux';

describe('conflictKind (#1189: which conflicts resolve without a builder)', () => {
	it('takes a committed Linux baseline PNG as a baseline', () => {
		expect(conflictKind(`${B}/city-street.png`)).toBe('baseline');
		expect(conflictKind(`tools\\visual\\baselines\\linux\\spawn.png`)).toBe('baseline');
	});

	it('does not take another platform, a nested file or a non-PNG as a baseline', () => {
		expect(conflictKind('tools/visual/baselines/win32/spawn.png')).toBe('code');
		expect(conflictKind(`${B}/old/spawn.png`)).toBe('code');
		expect(conflictKind(`${B}/README.md`)).toBe('code');
		expect(conflictKind('public/assets/city-street.png')).toBe('code');
	});

	it('takes the append-only files as append-only', () => {
		expect(conflictKind('Taste.md')).toBe('append-only');
		expect(conflictKind('CutList.md')).toBe('append-only');
		expect(conflictKind('src/core/experiments.ts')).toBe('append-only');
	});

	it('takes everything else as code', () => {
		for (const p of ['src/main.ts', 'CLAUDE.md', 'docs/Taste.md', 'package-lock.json']) {
			expect(conflictKind(p)).toBe('code');
		}
	});

	it('plans a mixed set, and a code path means stop', () => {
		const plan = planConflicts([`${B}/deck.png`, 'Taste.md', 'src/core/city/pick.ts']);
		expect(plan).toEqual({
			baselines: [`${B}/deck.png`],
			appendOnly: ['Taste.md'],
			code: ['src/core/city/pick.ts']
		});
		expect(planConflicts([`${B}/deck.png`, 'CutList.md']).code).toEqual([]);
	});
});

describe('ownShots (#1189: the shots this PR accepted itself)', () => {
	it('names each baseline once, sorted, from git log --name-only output', () => {
		const log = [
			`${B}/city-street.png`,
			'',
			`${B}/city-roofs.png`,
			`${B}/city-street.png`,
			'src/main.ts'
		];
		expect(ownShots(log)).toEqual(['city-roofs', 'city-street']);
	});

	it('is empty for a PR that never accepted a shot', () => {
		expect(ownShots(['src/main.ts', ''])).toEqual([]);
	});
});

describe('keepBothSides (#1189: append-only conflicts)', () => {
	it("keeps main's entries, then the PR's, in a Markdown list", () => {
		const text = [
			'# Cut list',
			'',
			'- old entry',
			'<<<<<<< HEAD',
			'- PR entry',
			'=======',
			'- main entry',
			'>>>>>>> origin/main',
			''
		].join('\n');
		expect(keepBothSides('CutList.md', text)).toEqual({
			ok: true,
			text: ['# Cut list', '', '- old entry', '- main entry', '- PR entry', ''].join('\n')
		});
	});

	it('handles diff3 markers, dropping the base', () => {
		const text = ['<<<<<<< HEAD', 'a', '||||||| base', 'old', '=======', 'b', '>>>>>>> main'].join(
			'\n'
		);
		expect(keepBothSides('Taste.md', text)).toEqual({ ok: true, text: 'b\na' });
	});

	it('keeps a line both sides added only once', () => {
		const text = ['<<<<<<< HEAD', 'same', 'mine', '=======', 'same', '>>>>>>> main'].join('\n');
		expect(keepBothSides('Taste.md', text)).toEqual({ ok: true, text: 'same\nmine' });
	});

	it('refuses broken or missing markers', () => {
		expect(keepBothSides('Taste.md', 'no markers').ok).toBe(false);
		expect(keepBothSides('Taste.md', '<<<<<<< HEAD\na\n=======\nb\n').ok).toBe(false);
		expect(keepBothSides('Taste.md', 'a\n=======\nb').ok).toBe(false);
	});

	const experiments = (hunk: string[]) =>
		[
			"import x from 'y';",
			'export const EXPERIMENTS: readonly Experiment[] = [',
			'\ttoggle({',
			"\t\tparam: 'old',",
			'\t\tissue: 1',
			'\t}),',
			...hunk,
			'];',
			''
		].join('\n');

	it('keeps both whole entries inside the EXPERIMENTS list', () => {
		const text = experiments([
			'<<<<<<< HEAD',
			"\ttoggle({ param: 'mine', issue: 3 }),",
			'=======',
			"\ttoggle({ param: 'main', issue: 2 }),",
			'>>>>>>> origin/main'
		]);
		const out = keepBothSides('src/core/experiments.ts', text);
		expect(out.ok).toBe(true);
		if (out.ok) {
			expect(out.text).toContain(
				"\ttoggle({ param: 'main', issue: 2 }),\n\ttoggle({ param: 'mine', issue: 3 }),\n];"
			);
			expect(out.text).not.toMatch(/<<<<<<<|=======|>>>>>>>/);
		}
	});

	it('refuses an EXPERIMENTS conflict that splits an entry', () => {
		const text = experiments([
			'\ttoggle({',
			'<<<<<<< HEAD',
			"\t\tparam: 'mine'",
			'=======',
			"\t\tparam: 'main'",
			'>>>>>>> origin/main',
			'\t}),'
		]);
		const out = keepBothSides('src/core/experiments.ts', text);
		expect(out.ok).toBe(false);
	});

	it('refuses an experiments.ts conflict outside the list (that is code)', () => {
		const text = [
			'<<<<<<< HEAD',
			"import x from 'y';",
			'=======',
			"import x from 'z';",
			'>>>>>>> origin/main',
			'export const EXPERIMENTS: readonly Experiment[] = [',
			'];'
		].join('\n');
		const out = keepBothSides('src/core/experiments.ts', text);
		expect(out).toEqual({
			ok: false,
			reason: 'src/core/experiments.ts: a conflict outside the EXPERIMENTS list'
		});
	});
});

const run = (
	name: string,
	conclusion: string | null,
	id = 1,
	status = 'completed'
): CheckState => ({
	name,
	status,
	conclusion,
	id
});

describe('afterMerge (#1189: which failing shots are this PR’s own)', () => {
	const green = [run('ci', 'success'), run('visual', 'success')];
	const visualRed = [run('ci', 'success'), run('visual', 'failure')];
	const own = ['city-roofs', 'city-street'];

	it('is done when both checks are green', () => {
		expect(afterMerge({ runs: green, own })).toEqual({ kind: 'green' });
		expect(checksDone(green)).toBe(true);
	});

	it('waits while a check is missing or running', () => {
		expect(afterMerge({ runs: [run('ci', 'success')], own }).kind).toBe('wait');
		const running = [run('ci', null, 1, 'in_progress'), run('visual', 'success')];
		expect(afterMerge({ runs: running, own }).kind).toBe('wait');
		expect(checksDone(running)).toBe(false);
	});

	it('counts a re-run by its latest run', () => {
		const rerun = [run('ci', 'success'), run('visual', 'failure', 1), run('visual', 'success', 2)];
		expect(afterMerge({ runs: rerun, own })).toEqual({ kind: 'green' });
	});

	it('stops on a red ci: that is code, never a shot', () => {
		const runs = [run('ci', 'failure'), run('visual', 'success')];
		expect(afterMerge({ runs, own }).kind).toBe('stop');
	});

	it('accepts when every failing shot is one this PR accepted before', () => {
		const artifact = { failing: ['city-street'], unrendered: [] };
		expect(afterMerge({ runs: visualRed, own, artifact })).toEqual({
			kind: 'accept',
			shots: ['city-street']
		});
	});

	it('stops when a shot this PR never accepted fails', () => {
		const artifact = { failing: ['city-street', 'spawn'], unrendered: [] };
		const out = afterMerge({ runs: visualRed, own, artifact });
		expect(out).toEqual({ kind: 'stop', reason: 'shots this PR never accepted changed: spawn' });
	});

	it('stops when the PR never accepted any shot', () => {
		const artifact = { failing: ['deck'], unrendered: [] };
		expect(afterMerge({ runs: visualRed, own: [], artifact }).kind).toBe('stop');
	});

	it('stops when visual failed with no diff (console errors) or a shot went unrendered', () => {
		expect(
			afterMerge({ runs: visualRed, own, artifact: { failing: [], unrendered: [] } }).kind
		).toBe('stop');
		expect(
			afterMerge({
				runs: visualRed,
				own,
				artifact: { failing: ['city-street'], unrendered: ['menu'] }
			}).kind
		).toBe('stop');
		expect(afterMerge({ runs: visualRed, own }).kind).toBe('stop');
	});

	it('stops on a cancelled or timed-out visual', () => {
		const runs = [run('ci', 'success'), run('visual', 'cancelled')];
		expect(afterMerge({ runs, own }).kind).toBe('stop');
	});
});

describe('readArtifact', () => {
	it('reads failing shots from triptychs and unrendered ones from missing actuals', () => {
		const files = ['spawn.actual.png', 'deck.actual.png', 'deck.png', 'x/menu.actual.png'];
		expect(readArtifact(files, ['spawn', 'deck', 'menu', 'title'])).toEqual({
			failing: ['deck'],
			unrendered: ['title']
		});
	});
});

describe('refreshable (#1189: the sweep hint)', () => {
	it('is true when only baselines and append-only files overlap', () => {
		expect(
			refreshable(
				[`${B}/deck.png`, 'src/a.ts', 'Taste.md'],
				[`${B}/deck.png`, 'Taste.md', 'src/b.ts']
			)
		).toBe(true);
	});

	it('is false when a code file overlaps, nothing overlaps, or a list was truncated', () => {
		expect(refreshable([`${B}/deck.png`, 'src/a.ts'], [`${B}/deck.png`, 'src/a.ts'])).toBe(false);
		expect(refreshable(['src/a.ts'], ['src/b.ts'])).toBe(false);
		const many = Array.from({ length: 300 }, (_, i) => `${B}/s${i}.png`);
		expect(refreshable(many, many)).toBe(false);
	});
});

describe('comments', () => {
	it('lists the re-accepted shots with the run linked, and the footer when given', () => {
		const body = acceptComment({
			shots: ['city-street', 'city-roofs'],
			runId: 42,
			runUrl: 'https://github.com/baldie/Robotech/actions/runs/42',
			mergedSha: 'abcdef1234',
			footer: '— footer'
		});
		expect(body).toContain('[run 42](https://github.com/baldie/Robotech/actions/runs/42)');
		expect(body).toContain('- `city-street`');
		expect(body.split('\n').at(-1)).toBe('— footer');
		// Never a lone capital letter on the first line (#1064: reads as David's verdict).
		expect(body.split('\n')[0]).not.toMatch(/^[A-Z]$/);
	});
});
