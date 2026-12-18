// `npm run perf` (#1431): the frame-time trend. Serves `dist/` on a port the OS
// picks (never 5173 or 4173, CLAUDE.md), flies the fixed seeded route
// (tools/perf/route.ts) on the fake clock with real rendering, and prints the
// median and p95 real frame time, draw calls and active meshes, against the
// median of the last 10 `main` runs in the store (tools/perf/store.ts).
//
//   npm run build && npm run perf                 (measure and compare; writes nothing)
//   npm run perf -- --seconds 5 --frame-ms 100    (a shorter route; never recorded)
//   npm run perf -- --record                      (main's job: store the run, post a regression)
//   npm run perf -- --record --dry-run            (what --record would store and post)
//   npm run perf -- --phone --ghosts 7            (as a Pixel 7 with 7 scripted remote craft, #1808)
//   npm run perf -- --json out.json               (the run and its frames)
//   npm run perf -- --phone --capture cap.json    (also the on-device frame capture's snapshot, #1993)
//
// It never blocks: a regression is a comment on the pinned performance issue,
// never a failing exit. It exits non-zero only when it could not measure.
// --record reads GITHUB_SHA (else HEAD), GH_REPO (else the app's repo), and
// PERF_ISSUE (else it searches for the issue, trend.ts pickPerfIssue). With
// GH_TOKEN set it runs `gh` as that token (the runner's); without, as the
// Robotech Runner app (tools/autonomy/app-token.ts).
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP } from '../autonomy/app-token.ts';
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';
import { DEFAULT_ROUTE, flyRoute, routeId, type RouteOptions } from './route.ts';
import { appendRun, readStore, STORE_PATH } from './store.ts';
import {
	formatRun,
	judge,
	PERSIST,
	METRICS,
	parseRuns,
	pickPerfIssue,
	regressionComment,
	summarize,
	type IssueRef,
	type Verdict
} from './trend.ts';

export interface PerfArgs {
	route: RouteOptions;
	record: boolean;
	dryRun: boolean;
	json: string | null;
	/** Where to write the frame capture's snapshot line (#1993), or null for none. */
	capture: string | null;
	dist: string;
}

export function parsePerfArgs(argv: readonly string[]): PerfArgs | string {
	const arg = (name: string) => {
		const i = argv.indexOf(`--${name}`);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	const num = (name: string, fallback: number) => {
		const raw = arg(name);
		return raw === undefined ? fallback : Number(raw);
	};
	const route: RouteOptions = {
		...DEFAULT_ROUTE,
		seconds: num('seconds', DEFAULT_ROUTE.seconds),
		frameMs: num('frame-ms', DEFAULT_ROUTE.frameMs),
		warmup: num('warmup', DEFAULT_ROUTE.warmup),
		phone: argv.includes('--phone'),
		ghosts: num('ghosts', 0),
		capture: arg('capture') !== undefined
	};
	if (!Number.isInteger(route.ghosts) || route.ghosts! < 0 || route.ghosts! > 7)
		return `bad --ghosts: ${String(route.ghosts)} (0 to 7)`;
	for (const [k, v] of Object.entries({
		seconds: route.seconds,
		'frame-ms': route.frameMs,
		warmup: route.warmup
	}))
		if (!Number.isFinite(v) || v < (k === 'warmup' ? 0 : 1)) return `bad --${k}: ${String(v)}`;
	const record = argv.includes('--record');
	// The store compares like with like: only the standard route is recorded.
	if (
		record &&
		(route.seconds !== DEFAULT_ROUTE.seconds ||
			route.frameMs !== DEFAULT_ROUTE.frameMs ||
			route.warmup !== DEFAULT_ROUTE.warmup)
	)
		return '--record takes the standard route only: drop --seconds, --frame-ms and --warmup';
	return {
		route,
		record,
		dryRun: argv.includes('--dry-run'),
		json: arg('json') ?? null,
		capture: arg('capture') ?? null,
		dist: arg('dist') ?? 'dist'
	};
}

function gh(args: string[], input?: string): string {
	if (process.env['GH_TOKEN'])
		return execFileSync('gh', args, {
			encoding: 'utf8',
			...(input === undefined ? {} : { input })
		});
	const run = spawnSync(
		process.execPath,
		[
			resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs'),
			resolve(import.meta.dirname, '../autonomy/app-token.ts'),
			'gh',
			...args
		],
		{ encoding: 'utf8', ...(input === undefined ? {} : { input }) }
	);
	if (run.status !== 0) throw new Error(`gh ${args[0]} ${args[1] ?? ''}: ${run.stderr}`);
	return run.stdout;
}

function findIssue(repo: string): number | null {
	const fromEnv = Number(process.env['PERF_ISSUE']);
	if (Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
	const found = JSON.parse(
		gh([
			'api',
			'-X',
			'GET',
			'search/issues',
			'-f',
			`q=repo:${repo} is:issue is:open performance in:title`,
			'--jq',
			'.items'
		])
	) as IssueRef[];
	return pickPerfIssue(found);
}

function report(v: Verdict): void {
	const r = v.run;
	console.log(
		`perf ${r.sha.slice(0, 7)}: ${r.frames} frames, median ${r.p50Ms} ms, p95 ${r.p95Ms} ms, mean ${r.meanMs} ms, draws ${r.drawCalls}, active meshes ${r.activeMeshes}`
	);
	console.log(`  renderer: ${r.renderer}`);
	if (!v.compared) {
		console.log('  no comparable main runs in the store yet');
		return;
	}
	console.log(`  against the median of the last ${v.compared} comparable main runs:`);
	if (!v.over.length) console.log('  no regression');
	for (const o of v.over)
		console.log(
			`  ${METRICS[o.metric]} up ${Math.round(o.rise * 100)}% (${o.baseline} -> ${o.value})${v.fresh.includes(o) ? ' (posts)' : o.streak > PERSIST[o.metric] ? ' (already posted)' : ` (${o.streak} of ${PERSIST[o.metric]} runs in a row before it posts)`}`
		);
}

/**
 * The page's capture as the ledger records it (#1993): the device named, and
 * the fake clock said. Playwright's clock owns the page's `performance.now()`,
 * so its intervals are the route's fake step, not real time: the fields match
 * the phone's, the interval numbers do not mean what they do there.
 */
export function captureLine(
	capture: Record<string, unknown>,
	route: Pick<RouteOptions, 'phone' | 'ghosts' | 'frameMs' | 'seconds'>
): Record<string, unknown> {
	return {
		...capture,
		device: route.phone ? 'cloud-phone-emulated' : 'cloud-swiftshader',
		scenario: `perf route ${routeId(route)}, ${route.seconds} s at ${route.frameMs} ms a frame, ghosts ${route.ghosts ?? 0}`,
		notes: `${String(capture['notes'] ?? '')}; fake clock: intervals are the route's ${route.frameMs} ms step, not real time (npm run perf times frames from outside)`
	};
}

function headSha(): string {
	return (
		process.env['GITHUB_SHA'] ||
		execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
	);
}

async function main(): Promise<number> {
	const args = parsePerfArgs(process.argv.slice(2));
	if (typeof args === 'string') {
		console.error(args);
		return 2;
	}
	const repo = process.env['GH_REPO'] || APP.repo;
	const served = await serveDir(resolve(args.dist));
	const browser = await launchChromium();
	let result;
	try {
		result = await flyRoute(browser, served.url, args.route, (l) => console.log(l));
	} finally {
		await browser.close();
		await served.close();
	}
	for (const e of result.errors) console.error(`page: ${e}`);
	const run = summarize({
		sha: headSha(),
		at: new Date(),
		route: routeId(args.route),
		renderer: result.renderer,
		frameMs: result.frameMs,
		drawCalls: result.drawCalls,
		activeMeshes: result.activeMeshes
	});
	let store = '';
	try {
		store = readStore();
	} catch (e) {
		console.error(`could not read ${STORE_PATH} on decision-media: ${(e as Error).message}`);
		if (args.record && !args.dryRun) return 1;
	}
	const history = parseRuns(store);
	// A shorter route is only a look: it never compares with the stored ones.
	const standard =
		args.route.seconds === DEFAULT_ROUTE.seconds && args.route.frameMs === DEFAULT_ROUTE.frameMs;
	const verdict = judge(standard ? history : [], run);
	report(verdict);
	if (args.json)
		writeFileSync(args.json, JSON.stringify({ ...verdict, frameMs: result.frameMs }, null, 2));
	if (args.capture && result.capture) {
		const line = captureLine(result.capture, args.route);
		writeFileSync(args.capture, `${JSON.stringify(line)}\n`);
		console.log(`frame capture: ${args.capture}`);
	}
	if (!args.record) return 0;

	const comment = regressionComment(verdict, repo);
	if (args.dryRun) {
		console.log(`\n--dry-run: would append to ${STORE_PATH}:\n${formatRun(verdict.run)}`);
		if (comment) console.log(`\n--dry-run: would post:\n${comment}`);
		return 0;
	}
	appendRun(formatRun(verdict.run), `perf: ${run.sha.slice(0, 7)} (#1431)`);
	console.log(`recorded on decision-media:${STORE_PATH}`);
	if (comment) {
		// A regression is news, never a failure: a post that cannot land is logged, not fatal.
		try {
			const issue = findIssue(repo);
			if (issue === null)
				console.log(
					'::warning::No pinned performance issue found (PERF_ISSUE unset, none titled "Performance…" open): the regression is in this log only'
				);
			else {
				gh(
					['api', '-X', 'POST', `repos/${repo}/issues/${issue}/comments`, '-F', 'body=@-'],
					comment
				);
				console.log(`posted the regression on #${issue}`);
			}
		} catch (e) {
			console.log(`::warning::Could not post the regression: ${(e as Error).message}`);
		}
	}
	return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(await main());
