import { describe, expect, it } from 'vitest';

import {
	buildInfo,
	buildLabel,
	DEV_BUILD,
	FIELD,
	parseLog,
	prLabel,
	prsOf,
	RECORD,
	type RawCommit
} from './builds';

const raw = (
	subject: string,
	body = '',
	commit = 'a5a0887',
	time = '2026-12-12T02:41:00Z'
): RawCommit => ({
	commit,
	time,
	subject,
	body
});
const log = (...commits: RawCommit[]) =>
	commits.map((c) => [c.commit, c.time, c.subject, c.body].join(FIELD) + RECORD + '\n').join('');

describe('parseLog', () => {
	it('reads git log records, bodies with newlines included', () => {
		const out = parseLog(
			log(
				raw('Merge pull request #930 from baldie/issue-920', 'Hold the reticle (#920)\n'),
				raw('Tweak', '', 'b36205a')
			)
		);
		expect(out).toEqual([
			raw('Merge pull request #930 from baldie/issue-920', 'Hold the reticle (#920)'),
			raw('Tweak', '', 'b36205a')
		]);
	});
	it('reads empty history as no commits', () => {
		expect(parseLog('')).toEqual([]);
		expect(parseLog('\n')).toEqual([]);
	});
});

describe('prsOf', () => {
	it('reads a merge commit: the PR number from the subject, the title from the body', () => {
		expect(
			prsOf(
				raw(
					'Merge pull request #930 from baldie/issue-920',
					"Hold the gun reticle inside the gun pod's arc (#920)"
				)
			)
		).toEqual([
			{ number: 930, title: "Hold the gun reticle inside the gun pod's arc (#920)", issues: [920] }
		]);
	});
	it('reads a squash merge: the title and `(#N)` from the subject', () => {
		expect(prsOf(raw('Use key is F, with a centred prompt (#931)', '* one\n* two'))).toEqual([
			{ number: 931, title: 'Use key is F, with a centred prompt', issues: [] }
		]);
	});
	it('names both issues a PR closed', () => {
		const [pr] = prsOf(
			raw(
				'Merge pull request #940 from baldie/issue-12',
				'Two fixes in one\nCloses #12, closes #13\nSee #99 too'
			)
		);
		expect(pr).toEqual({ number: 940, title: 'Two fixes in one', issues: [12, 13] });
		expect(prLabel(pr!)).toBe('#940 Two fixes in one · closes #12, #13');
	});
	it('does not repeat an issue the title already names', () => {
		expect(prLabel({ number: 930, title: 'Hold it (#920)', issues: [920] })).toBe(
			'#930 Hold it (#920)'
		);
	});
	it('finds no PR in a direct push', () => {
		expect(prsOf(raw('Fix a typo'))).toEqual([]);
	});
});

describe('buildInfo', () => {
	const commits = Array.from({ length: 7 }, (_, i) =>
		raw(`Merge pull request #${900 + i} from baldie/x`, `PR ${900 + i}`, `c${i}`)
	);
	it('numbers the last five builds down from the first-parent count, newest first', () => {
		const info = buildInfo(commits, 122);
		expect(info.known).toBe(true);
		expect(info.number).toBe(122);
		expect(info.commit).toBe('c0');
		expect(info.builds.map((b) => b.number)).toEqual([122, 121, 120, 119, 118]);
		expect(info.builds[0]!.prs[0]!.number).toBe(900);
	});
	it('leaves the number out when the clone was too shallow to count', () => {
		const info = buildInfo(commits, null);
		expect(info.number).toBeNull();
		expect(buildLabel({ ...info, time: '' })).toBe('Build');
	});
	it('is the dev build for empty history', () => {
		expect(buildInfo([], null)).toEqual(DEV_BUILD);
		expect(buildLabel(DEV_BUILD)).toBe('Build dev');
	});
	it('labels a build with its number and time, never its commit (#1029)', () => {
		const label = buildLabel(buildInfo(commits, 412));
		expect(label).toMatch(/^Build 412 · Dec 1[12] \d\d:\d\d$/);
		expect(label).not.toContain('c0');
	});
});
