// The frame-time trend's rule (#1431): one JSON line per `main` run on the
// `decision-media` branch, and a run is over the line when p95 frame time or
// draw calls rise more than 25% against the median of the last 10 comparable
// runs. Pure: tools/perf/perf.ts measures, stores and posts.
//
// It is a trend, never a gate: runner timing is noisy, so nothing here fails
// a merge or a deploy. A metric posts one comment on the pinned performance
// issue, naming the commits since the last measured run, once it has been over
// the line PERSIST[metric] comparable runs in a row; while it stays high the
// following runs stay quiet, until it drops back under the line and rises again.
//
// Draw calls post on one run: they are deterministic. SwiftShader p95 swings
// 2.4 s to 6.2 s on the same build from runner hardware alone, and posted a
// false regression about every other run on one-run evidence (#1994), so a
// frame-time rise must hold three runs.

export const WINDOW = 10;
export const THRESHOLD = 0.25;
/** Fewer comparable runs than this and nothing is flagged: one or two noisy runs are no baseline. */
export const MIN_HISTORY = 3;

/** The metrics the rule watches, and how each reads in a comment. */
export const METRICS = {
	p95Ms: 'p95 frame time',
	drawCalls: 'draw calls'
} as const;
export type Metric = keyof typeof METRICS;

/** How many comparable runs in a row a metric must be over the line before it posts (#1994). */
export const PERSIST: Record<Metric, number> = { p95Ms: 3, drawCalls: 1 };

export interface PerfRun {
	/** The `main` commit measured. */
	sha: string;
	/** ISO-8601 UTC, when it was measured. */
	at: string;
	/** tools/perf/route.ts ROUTE_VERSION: runs compare only within one. */
	route: number;
	/** The WebGL renderer: a SwiftShader run never compares with a GPU one. */
	renderer: string;
	frames: number;
	p50Ms: number;
	p95Ms: number;
	meanMs: number;
	drawCalls: number;
	activeMeshes: number;
	/** Metrics over the line this run, so later runs can count a streak and post only once. */
	flagged: Metric[];
}

export function quantile(xs: readonly number[], q: number): number {
	if (!xs.length) return 0;
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]!;
}

export const median = (xs: readonly number[]): number => {
	if (!xs.length) return 0;
	const s = [...xs].sort((a, b) => a - b);
	const m = s.length >> 1;
	return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

const round1 = (x: number) => Math.round(x * 10) / 10;

/** A run's record from its frames, before the rule has flagged anything. */
export function summarize(input: {
	sha: string;
	at: Date;
	route: number;
	renderer: string;
	frameMs: readonly number[];
	drawCalls: number;
	activeMeshes: number;
}): PerfRun {
	const f = input.frameMs;
	return {
		sha: input.sha,
		at: input.at.toISOString(),
		route: input.route,
		renderer: input.renderer,
		frames: f.length,
		p50Ms: round1(quantile(f, 0.5)),
		p95Ms: round1(quantile(f, 0.95)),
		meanMs: round1(f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0),
		drawCalls: input.drawCalls,
		activeMeshes: input.activeMeshes,
		flagged: []
	};
}

function isRun(x: unknown): x is PerfRun {
	const r = x as Partial<PerfRun> | null;
	return (
		!!r &&
		typeof r.sha === 'string' &&
		typeof r.at === 'string' &&
		typeof r.route === 'number' &&
		typeof r.renderer === 'string' &&
		typeof r.p95Ms === 'number' &&
		typeof r.drawCalls === 'number'
	);
}

/** The store's lines, oldest first; a torn or foreign line is skipped, never fatal. */
export function parseRuns(jsonl: string): PerfRun[] {
	const out: PerfRun[] = [];
	for (const line of jsonl.split('\n')) {
		if (!line.trim()) continue;
		try {
			const r: unknown = JSON.parse(line);
			if (isRun(r)) out.push({ ...r, flagged: Array.isArray(r.flagged) ? r.flagged : [] });
		} catch {
			// A half-written line: skip it.
		}
	}
	return out;
}

export function formatRun(run: PerfRun): string {
	return JSON.stringify(run);
}

export interface Rise {
	metric: Metric;
	value: number;
	baseline: number;
	/** value / baseline - 1. */
	rise: number;
	/** Comparable runs in a row over the line, this one included. */
	streak: number;
}

export interface Verdict {
	/** The run with `flagged` filled in, ready to store. */
	run: PerfRun;
	/** How many earlier runs the baseline is the median of (0: no baseline yet). */
	compared: number;
	/** Every metric over the line this run. */
	over: Rise[];
	/** The ones whose streak just reached PERSIST: these are what gets posted. */
	fresh: Rise[];
	/** The last comparable run before this one, the start of the commit range. */
	previous: PerfRun | null;
}

/** Earlier runs this one may be compared with: same route, same renderer, another commit. */
export function comparable(history: readonly PerfRun[], run: PerfRun): PerfRun[] {
	return history.filter(
		(h) => h.route === run.route && h.renderer === run.renderer && h.sha !== run.sha
	);
}

/** 1 plus how many of the latest earlier runs in a row had the metric over the line. */
function streak(past: readonly PerfRun[], metric: Metric): number {
	let n = 1;
	for (let i = past.length - 1; i >= 0 && past[i]!.flagged.includes(metric); i--) n++;
	return n;
}

export function judge(
	history: readonly PerfRun[],
	run: PerfRun,
	window = WINDOW,
	threshold = THRESHOLD
): Verdict {
	const past = comparable(history, run).slice(-window);
	const previous = past.at(-1) ?? null;
	if (past.length < MIN_HISTORY)
		return { run: { ...run, flagged: [] }, compared: past.length, over: [], fresh: [], previous };
	const over: Rise[] = [];
	for (const metric of Object.keys(METRICS) as Metric[]) {
		const baseline = median(past.map((p) => p[metric]));
		const value = run[metric];
		if (baseline > 0 && value > baseline * (1 + threshold))
			over.push({
				metric,
				value,
				baseline,
				rise: value / baseline - 1,
				streak: streak(past, metric)
			});
	}
	const fresh = over.filter((o) => o.streak === PERSIST[o.metric]);
	return {
		run: { ...run, flagged: over.map((o) => o.metric) },
		compared: past.length,
		over,
		fresh,
		previous
	};
}

const short = (sha: string) => sha.slice(0, 7);

/** The comment for the pinned performance issue, or null when there is nothing new to say. */
export function regressionComment(v: Verdict, repo: string, footer = ''): string | null {
	if (!v.fresh.length) return null;
	const { run, previous } = v;
	const range = previous
		? `[\`${short(previous.sha)}…${short(run.sha)}\`](https://github.com/${repo}/compare/${previous.sha}...${run.sha})`
		: `[\`${short(run.sha)}\`](https://github.com/${repo}/commit/${run.sha})`;
	const unit = (m: Metric, x: number) => (m === 'p95Ms' ? `${x.toFixed(1)} ms` : String(x));
	const held = v.fresh.filter((r) => r.streak > 1);
	const rows = v.fresh.map(
		(r) =>
			`| ${METRICS[r.metric]} | ${unit(r.metric, r.baseline)} | ${unit(r.metric, r.value)} | +${Math.round(r.rise * 100)}% |`
	);
	return [
		`<!-- perf-trend: ${run.sha} -->`,
		`Frame-time trend (#1431): ${v.fresh.map((r) => METRICS[r.metric]).join(' and ')} rose more than ${Math.round(THRESHOLD * 100)}% on \`main\`, somewhere in ${range}.`,
		'',
		`| Metric | Median of last ${v.compared} runs | This run | Rise |`,
		'|---|---|---|---|',
		...rows,
		...(held.length
			? [
					'',
					`${held.map((r) => METRICS[r.metric]).join(' and ')} stayed over the line ${held[0]!.streak} runs in a row before posting (#1994). On SwiftShader, milliseconds are a lead: the same build swings by more than 2x between runners. The draw-call and mesh counts are the signal.`
				]
			: []),
		'',
		`Route v${run.route}, ${run.frames} frames on ${run.renderer}. Median frame ${run.p50Ms.toFixed(1)} ms, active meshes ${run.activeMeshes}. A trend, not a gate: runner timing is noisy, so check with \`npm run perf\` (or \`npm run perf:city\` on a GPU) before acting on it.`,
		...(footer ? ['', footer] : [])
	].join('\n');
}

/** The marker in the pinned performance issue's body that names it as this trend's. */
export const ISSUE_MARKER = '<!-- perf-trend-issue -->';

export interface IssueRef {
	number: number;
	title: string;
	body?: string | null;
	state?: string;
	pull_request?: unknown;
}

/**
 * The pinned performance issue among search results: an open issue (not a PR)
 * whose body holds the marker, else one titled "Performance…". Null when there
 * is none yet: the run still records, and says so.
 */
export function pickPerfIssue(issues: readonly IssueRef[]): number | null {
	const open = issues.filter((i) => !i.pull_request && (i.state ?? 'open') === 'open');
	const marked = open.find((i) => (i.body ?? '').includes(ISSUE_MARKER));
	if (marked) return marked.number;
	return open.find((i) => /^performance\b/i.test(i.title.trim()))?.number ?? null;
}
