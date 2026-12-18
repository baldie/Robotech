import { describe, expect, it } from 'vitest';
import { appendLine } from './store.ts';
import { parsePerfArgs } from './perf.ts';
import { DEFAULT_ROUTE, routeFrames } from './route.ts';
import {
	ISSUE_MARKER,
	judge,
	median,
	parseRuns,
	pickPerfIssue,
	quantile,
	regressionComment,
	summarize,
	formatRun,
	PERSIST,
	type PerfRun
} from './trend.ts';
import { SWIFTSHADER_P95 } from './swiftshader-p95.fixture.ts';

const RENDERER = 'SwiftShader';

function run(n: number, p95Ms = 600, drawCalls = 290, extra: Partial<PerfRun> = {}): PerfRun {
	return {
		sha: `${String(n).padStart(4, '0')}${'a'.repeat(36)}`,
		at: new Date(Date.UTC(2026, 11, 14, 0, n)).toISOString(),
		route: 1,
		renderer: RENDERER,
		frames: 600,
		p50Ms: p95Ms * 0.8,
		p95Ms,
		meanMs: p95Ms * 0.85,
		drawCalls,
		activeMeshes: 160,
		flagged: [],
		...extra
	};
}

const history = (count: number, p95 = 600, draws = 290) =>
	Array.from({ length: count }, (_, i) => run(i + 1, p95, draws));

/** Judges each run against the stored ones before it, as the job does, and stores the result. */
function replay(runs: readonly PerfRun[]): { stored: PerfRun[]; posts: number[] } {
	const stored: PerfRun[] = [];
	const posts: number[] = [];
	runs.forEach((r, i) => {
		const v = judge(stored, r);
		if (regressionComment(v, 'baldie/Robotech')) posts.push(i);
		stored.push(v.run);
	});
	return { stored, posts };
}

/** Ten steady runs, then two over the p95 line: the next run over it is the third in a row. */
const twoOver = () => replay([...history(10), run(11, 800), run(12, 800)]).stored;

describe('the regression rule (#1431)', () => {
	it('marks p95 frame time more than 25% over the median of the last 10 runs', () => {
		const v = judge(history(10), run(99, 760));
		expect(v.compared).toBe(10);
		expect(v.over.map((r) => r.metric)).toEqual(['p95Ms']);
		expect(v.over[0]!.baseline).toBe(600);
		expect(v.over[0]!.rise).toBeCloseTo(760 / 600 - 1);
		expect(v.over[0]!.streak).toBe(1);
		expect(v.run.flagged).toEqual(['p95Ms']);
	});

	it('posts draw calls on one run: the counts carry no runner noise', () => {
		expect(judge(history(10), run(99, 600, 370)).fresh.map((r) => r.metric)).toEqual(['drawCalls']);
		expect(judge(history(10), run(99, 800, 400)).fresh.map((r) => r.metric)).toEqual(['drawCalls']);
		expect(judge(twoOver(), run(13, 800, 400)).fresh.map((r) => r.metric)).toEqual([
			'p95Ms',
			'drawCalls'
		]);
	});

	it('leaves exactly 25% alone: the line is "more than"', () => {
		expect(judge(history(10), run(99, 750, 290)).over).toEqual([]);
		expect(judge(history(10), run(99, 751, 290)).over).toHaveLength(1);
	});

	it('never flags a drop', () => {
		expect(judge(history(10), run(99, 200, 100)).over).toEqual([]);
	});

	it('takes the median, so one noisy run in the window does not move the line', () => {
		const h = history(10);
		h[4] = run(5, 5000, 290);
		expect(judge(h, run(99, 740)).over).toEqual([]);
	});

	it('looks at the last 10 runs only', () => {
		// 10 old slow runs, then 10 fast ones: the baseline is the fast ones'.
		const h = [...history(10, 1000), ...history(10, 600).map((r, i) => run(20 + i, r.p95Ms))];
		expect(judge(h, run(99, 800)).over[0]?.baseline).toBe(600);
	});

	it('flags nothing with fewer than 3 comparable runs', () => {
		expect(judge(history(2), run(99, 5000)).over).toEqual([]);
		expect(judge(history(2), run(99, 5000)).compared).toBe(2);
		expect(judge(history(3), run(99, 5000)).over).toHaveLength(1);
	});

	it('compares only runs of the same route and renderer', () => {
		const other = [
			...history(10).map((r) => ({ ...r, route: 0 })),
			...history(10).map((r) => ({ ...r, renderer: 'A real GPU', p95Ms: 5 }))
		];
		expect(judge(other, run(99, 5000)).compared).toBe(0);
	});

	it('skips an earlier record of the same commit (a re-run)', () => {
		const h = [...history(10), run(99, 5000)];
		const v = judge(h, run(99, 610));
		expect(v.compared).toBe(10);
		expect(v.previous?.sha).toBe(run(10).sha);
	});

	it('posts p95 only on the third comparable run in a row over the line (#1994)', () => {
		expect(PERSIST.p95Ms).toBe(3);
		const first = judge(history(10), run(11, 800));
		expect(first.fresh).toEqual([]);
		const second = judge([...history(10), first.run], run(12, 800));
		expect(second.over[0]?.streak).toBe(2);
		expect(second.fresh).toEqual([]);
		const third = judge(twoOver(), run(13, 800));
		expect(third.fresh.map((r) => r.metric)).toEqual(['p95Ms']);
		expect(third.fresh[0]!.streak).toBe(3);
	});

	it('never posts p95 for noise that alternates over and under the line', () => {
		const runs = Array.from({ length: 40 }, (_, i) => run(i + 1, i % 2 ? 900 : 600));
		expect(replay(runs).posts).toEqual([]);
	});

	it('posts once: runs after the post stay quiet while the metric stays high', () => {
		const posted = replay([...history(10), run(11, 800), run(12, 800), run(13, 800)]);
		expect(posted.posts).toEqual([12]);
		const v = judge(posted.stored, run(14, 820));
		expect(v.over).toHaveLength(1);
		expect(v.fresh).toEqual([]);
		expect(v.run.flagged).toEqual(['p95Ms']);
		expect(regressionComment(v, 'baldie/Robotech')).toBeNull();
	});

	it('posts again once the metric fell back and stayed high again', () => {
		const p95s = [800, 800, 800, ...Array<number>(10).fill(600), 800, 800, 800];
		const runs = [...history(10), ...p95s.map((p, i) => run(11 + i, p))];
		expect(replay(runs).posts).toEqual([12, 25]);
	});

	it('still posts draw calls when frame time was already over the line', () => {
		const v = judge(twoOver(), run(13, 800, 400));
		expect(v.fresh.map((r) => r.metric)).toContain('drawCalls');
		const quiet = replay([...history(10), run(11, 800, 400), run(12, 800, 400)]);
		expect(quiet.posts).toEqual([10]);
	});

	it("stays nearly quiet on main's real SwiftShader series, which posted 15 false alarms", () => {
		const runs = SWIFTSHADER_P95.map((p95, i) => run(i + 1, p95, 299));
		// The rule before #1994 posts 16 times on this series; three in a row posts twice,
		// on the two stretches where slow runners came three at a time.
		expect(replay(runs).posts).toEqual([36, 61]);
	});
});

describe('the regression comment', () => {
	it('names the commit range since the last measured run', () => {
		const v = judge(history(10), run(99, 600, 370));
		const body = regressionComment(v, 'baldie/Robotech')!;
		expect(body).toContain(
			`https://github.com/baldie/Robotech/compare/${run(10).sha}...${run(99).sha}`
		);
		expect(body).toContain('draw calls');
		expect(body).toContain('+28%');
		expect(body).toContain('Median of last 10 runs');
		// Never a lone capital letter on the first line (the verdict lock reads those).
		expect(body.split('\n')[0]).toMatch(/^<!-- perf-trend: /);
	});

	it('says a frame-time rise held three runs, and that the counts are the signal', () => {
		const v = judge(twoOver(), run(13, 800));
		const body = regressionComment(v, 'baldie/Robotech')!;
		expect(body).toContain('p95 frame time');
		expect(body).toContain('3 runs in a row');
		expect(body).toMatch(/milliseconds are a lead/);
		expect(body).toMatch(/counts are the signal/);
	});

	it('is null when nothing is newly over the line', () => {
		expect(regressionComment(judge(history(10), run(99)), 'baldie/Robotech')).toBeNull();
	});
});

describe('the store', () => {
	it('round-trips a run as one JSON line', () => {
		const r = run(1);
		expect(formatRun(r)).not.toContain('\n');
		expect(parseRuns(formatRun(r))).toEqual([r]);
	});

	it('skips torn and foreign lines', () => {
		const text = [
			formatRun(run(1)),
			'{"sha":"x"',
			'not json',
			'{"other":1}',
			formatRun(run(2))
		].join('\n');
		expect(parseRuns(text).map((r) => r.sha)).toEqual([run(1).sha, run(2).sha]);
	});

	it('appends one newline-terminated line, mending a missing last newline', () => {
		expect(appendLine('', 'a')).toBe('a\n');
		expect(appendLine('a\n', 'b')).toBe('a\nb\n');
		expect(appendLine('a', 'b')).toBe('a\nb\n');
	});

	it('summarizes frames into median and p95', () => {
		const frameMs = Array.from({ length: 100 }, (_, i) => i + 1);
		const r = summarize({
			sha: 's',
			at: new Date(0),
			route: 1,
			renderer: RENDERER,
			frameMs,
			drawCalls: 10,
			activeMeshes: 5
		});
		expect(r).toMatchObject({ frames: 100, p50Ms: 50, p95Ms: 95, meanMs: 50.5, flagged: [] });
		expect(quantile([], 0.5)).toBe(0);
		expect(median([3, 1, 2])).toBe(2);
		expect(median([1, 2, 3, 4])).toBe(2.5);
	});
});

describe('the pinned performance issue', () => {
	it('prefers the marked issue, then a "Performance" title, never a PR or a closed one', () => {
		expect(
			pickPerfIssue([
				{ number: 1, title: 'Performance thoughts', pull_request: {} },
				{ number: 2, title: 'Performance trend', state: 'closed' },
				{ number: 3, title: 'Performance trend' },
				{ number: 4, title: 'Frame time', body: `x ${ISSUE_MARKER}` }
			])
		).toBe(4);
		expect(pickPerfIssue([{ number: 3, title: 'Performance trend' }])).toBe(3);
		expect(pickPerfIssue([{ number: 5, title: 'Perf: draws double' }])).toBeNull();
		expect(pickPerfIssue([])).toBeNull();
	});
});

describe('npm run perf arguments', () => {
	it('defaults to the standard 30 s route', () => {
		const a = parsePerfArgs([]);
		expect(a).toMatchObject({ route: DEFAULT_ROUTE, record: false, dryRun: false, dist: 'dist' });
		expect(routeFrames(DEFAULT_ROUTE)).toBe(600);
	});

	it('takes a shorter look, but never records one', () => {
		expect(parsePerfArgs(['--seconds', '5', '--frame-ms', '100'])).toMatchObject({
			route: { seconds: 5, frameMs: 100 }
		});
		expect(typeof parsePerfArgs(['--record', '--seconds', '5'])).toBe('string');
		expect(parsePerfArgs(['--record', '--dry-run'])).toMatchObject({ record: true, dryRun: true });
	});

	it('refuses nonsense', () => {
		expect(typeof parsePerfArgs(['--seconds', 'x'])).toBe('string');
		expect(typeof parsePerfArgs(['--frame-ms', '0'])).toBe('string');
	});
});

describe('the route id of a phone or remote-craft run (#1808)', () => {
	it('keeps the standard route as it was and gives each variant its own', async () => {
		const { routeId, ROUTE_VERSION } = await import('./route.ts');
		expect(routeId({})).toBe(ROUTE_VERSION);
		expect(routeId({ ghosts: 0 })).toBe(ROUTE_VERSION);
		const ids = [
			routeId({ phone: true }),
			routeId({ phone: true, ghosts: 1 }),
			routeId({ phone: true, ghosts: 7 }),
			routeId({ ghosts: 7 })
		];
		expect(new Set([...ids, ROUTE_VERSION]).size).toBe(5);
	});
});

describe('npm run perf --capture (#1993)', () => {
	it('asks the route for the frame capture and names the device and the fake clock', async () => {
		const { captureLine } = await import('./perf.ts');
		const a = parsePerfArgs(['--phone', '--capture', 'cap.json']);
		expect(a).toMatchObject({ capture: 'cap.json', route: { phone: true, capture: true } });
		expect(parsePerfArgs([])).toMatchObject({ capture: null, route: { capture: false } });
		const line = captureLine(
			{ v: 1, tool: 'capture', device: 'on-device', notes: 'n' },
			{ phone: true, ghosts: 0, frameMs: 50, seconds: 30 }
		);
		expect(line).toMatchObject({ v: 1, tool: 'capture', device: 'cloud-phone-emulated' });
		expect(String(line['notes'])).toContain('fake clock');
	});
});
