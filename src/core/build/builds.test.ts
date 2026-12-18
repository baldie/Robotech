import { describe, expect, it } from 'vitest';

import {
	buildInfo,
	buildLabel,
	changesGame,
	DEV_BUILD,
	FIELD,
	parseLog,
	prLabel,
	prsOf,
	RECORD,
	shipsToPlayer,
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

describe('shipsToPlayer (#2012)', () => {
	it.each([
		'src/core/waves/raid.ts',
		'src/render/mission.ts',
		'src/ui/settings/build.ts',
		'src/core/economy/economy.experiment.ts',
		'src/style.css',
		'public/assets/vf1/vf1.glb',
		'public/fonts/title.woff2',
		'assets/audio/sfx/boom.ogg',
		'index.html',
		'vite.config.ts'
	])('ships %s', (path) => expect(shipsToPlayer(path)).toBe(true));
	it.each([
		'src/core/waves/raid.test.ts',
		'src/core/waves/endlessApart.sweep.test.ts',
		'src/render/vf1.bake.test.ts',
		'src/core/golden.checks.ts',
		'src/core/golden.pins.ts',
		'assets/source/vf1/vf1.blend',
		'assets/private/sketchfab/ship.glb',
		'assets/CLAUDE.md',
		'tools/autonomy/sweep-refresh.ts',
		'tools/visual/baselines/linux/boost.png',
		'.github/workflows/merge-sweep.yml',
		'.claude/agents/lark.md',
		'docs/direction/lark-ledger.md',
		'Decisions/0019-local-server.md',
		'Taste.md',
		'CutList.md',
		'CLAUDE.md',
		'package.json'
	])('does not ship %s', (path) => expect(shipsToPlayer(path)).toBe(false));
});

describe('changesGame (#2012)', () => {
	it('drops a Lark timing PR', () => {
		expect(changesGame(['.claude/agents/lark.md', 'docs/direction/lark-ledger.md'])).toBe(false);
	});
	it('drops a merge-sweep PR', () => {
		expect(
			changesGame([
				'tools/autonomy/sweep-refresh.ts',
				'tools/autonomy/refresh-merge.ts',
				'tools/autonomy/sweep-refresh.test.ts',
				'tools/autonomy/CLAUDE.md'
			])
		).toBe(false);
	});
	it('drops a test-only PR', () => {
		expect(changesGame(['src/core/net/shieldRefill.test.ts'])).toBe(false);
	});
	it('keeps a game fix', () => {
		expect(changesGame(['src/core/waves/raid.ts', 'src/core/waves/raid.test.ts'])).toBe(true);
	});
	it('keeps a mixed PR', () => {
		expect(
			changesGame([
				'docs/direction/mach-ledger.md',
				'src/render/frameCapture.ts',
				'tools/shot/scenarios/window-glint.scenario.ts',
				'tools/visual/baselines/linux/boost.png'
			])
		).toBe(true);
	});
	it('keeps a batch merge when any member changed the game', () => {
		expect(
			changesGame([
				'.claude/agents/lark.md',
				'tools/perf/trend.ts',
				'src/core/city/windowDolls.ts',
				'src/core/city/windowDolls.test.ts'
			])
		).toBe(true);
		expect(changesGame(['.claude/agents/lark.md', 'tools/perf/trend.ts'])).toBe(false);
	});
	it('keeps a build whose files are unknown (a shallow clone)', () => {
		expect(changesGame(undefined)).toBe(true);
	});
});

describe('buildInfo keeps only game builds (#2012)', () => {
	const game = ['src/core/waves/raid.ts'];
	const pipeline = ['tools/autonomy/sweep-refresh.ts'];
	const merge = (n: number, files?: string[]): RawCommit => ({
		...raw(`Merge pull request #${n} from baldie/x`, `PR ${n}`, `c${n}`),
		...(files ? { files } : {})
	});
	it('drops a pipeline build between game builds, still five deep, numbers unchanged', () => {
		const commits = [
			merge(10, game),
			merge(9, pipeline),
			merge(8, game),
			merge(7, ['.claude/agents/lark.md']),
			merge(6, game),
			merge(5, game),
			merge(4, game),
			merge(3, game)
		];
		const info = buildInfo(commits, 200);
		expect(info.number).toBe(200);
		expect(info.commit).toBe('c10');
		expect(info.builds.map((b) => b.prs[0]!.number)).toEqual([10, 8, 6, 5, 4]);
		expect(info.builds.map((b) => b.number)).toEqual([200, 198, 196, 195, 194]);
		expect(info.builds[0]).not.toHaveProperty('game');
	});
	it('keeps the running build label when the newest build is pipeline-only', () => {
		const info = buildInfo([merge(9, pipeline), merge(8, game)], 50);
		expect(info.commit).toBe('c9');
		expect(info.number).toBe(50);
		expect(info.builds.map((b) => b.commit)).toEqual(['c8']);
	});
	it('falls back to the history as it is when files are unknown (a shallow clone)', () => {
		const info = buildInfo([merge(3), merge(2), merge(1)], null);
		expect(info.builds.map((b) => b.commit)).toEqual(['c3', 'c2', 'c1']);
	});
	it('never lists an empty panel when nothing in reach changed the game', () => {
		const info = buildInfo([merge(2, pipeline), merge(1, pipeline)], 9);
		expect(info.builds.map((b) => b.commit)).toEqual(['c2', 'c1']);
	});
});
