// The background-server bench (#2768): `npm run perf:pipe`. Not in `ci`: its
// timings are the machine's. It plays one scripted fight in the built game as a
// Pixel 7 in real time (the fake clock of `npm run perf` cannot time a second
// thread), with single player's server on the page's thread and in its Web
// Worker (`?netpipe=worker`, #2432), taking turns, and compares them: the frame
// interval, the main thread's work, hitches, the start, how far the foes run
// behind, and memory.
//
//   npm run build && npm run perf:pipe                     (3 runs of each)
//   npm run perf:pipe -- --reps 5 --json out.json
//   npm run perf:pipe -- --draw                            (drawn for real, on SwiftShader)
//   npm run perf:pipe -- --start-only --reps 5             (the start alone)
//   npm run perf:pipe -- --dist ../other/dist              (another build)
//
// What it is not: a phone. The CPU is this machine's slowed `--cpu` times (4).
// With no GPU, SwiftShader draws on the game's own cores, half a second a frame,
// and hides what the switch changes; so the GPU's draw calls are dropped unless
// `--draw`, as if the GPU were never the limit, and the CPU alone sets the pace.
// Chrome's throttle slows the page alone and refuses workers, so the Worker is
// slowed here instead (WORKER_SLOWDOWN): each message it handles takes `--cpu`
// times as long, its answer held till then. Without that the Worker would look
// `--cpu` times too good.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Browser, CDPSession } from 'playwright';
import { advance, createAccumulator } from '../../src/core/loop.ts';
import { CHROMIUM_ARGS, launchChromium } from '../release/chromium.ts';
import { PHONE } from '../release/devices.ts';
import { noCard } from '../visual/noCard.ts';
import { serveDir } from '../visual/serve.ts';

/** The fight: city 5 with the arrival over, on the first endless wave (#1590), and no death to end it. */
export const PIPE_QUERY =
	'biome=city&cityseed=5&intro=0&at=chase&wave=endless&death=off&supplyseed=1&perf=on';

export const MODES = ['loopback', 'worker'] as const;
export type Mode = (typeof MODES)[number];

/** A key held for so many ticks: long enough for a slow frame to see it. */
const press = (tick: number, code: string, ticks: number) => [
	{ tick, type: 'keydown' as const, code },
	{ tick: tick + ticks, type: 'keyup' as const, code }
];
/** Keys by sim tick, so both modes and every frame rate fly the same hands. */
export const SCRIPT = [
	...press(60, 'KeyA', 120),
	// The raid breaks in at tick 240 and its cutscene is skipped: the wave comes on in play.
	...press(300, 'KeyF', 16),
	// The gun held and always turning, a swarm every four seconds.
	{ tick: 360, type: 'keydown' as const, code: 'KeyQ' },
	{ tick: 360, type: 'keydown' as const, code: 'KeyA' },
	// Transform held: Fighter to Battloid. Then tapped: to Guardian.
	...press(480, 'KeyX', 60),
	...press(900, 'KeyX', 12),
	...[420, 660, 1020, 1140].flatMap((tick) => press(tick, 'KeyZ', 16))
].sort((a, b) => a.tick - b.tick);

/** Parts of the route, sim ticks from and to. */
export const SEGMENTS = {
	all: [0, Infinity],
	fight: [360, Infinity],
	form: [480, 660]
} as const;
export type Segment = keyof typeof SEGMENTS;

/** One frame as the page kept it: `tick` the sim ticks run before it. */
export interface PipeFrame {
	readonly tick: number;
	readonly intervalMs: number;
	readonly loopMs: number;
	readonly renderMs: number;
}

/** The sim ticks each of a run of frame intervals steps: the game's own loop. */
export function ticksOf(intervals: readonly number[]): number[] {
	let loop = createAccumulator();
	return intervals.map((ms) => (loop = advance(loop, ms)).steps);
}

export function quantile(xs: readonly number[], q: number): number {
	const s = [...xs].sort((a, b) => a - b);
	return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))]! : 0;
}

export interface Spread {
	readonly p50: number;
	readonly p95: number;
	readonly p99: number;
}
const spread = (xs: readonly number[]): Spread => ({
	p50: quantile(xs, 0.5),
	p95: quantile(xs, 0.95),
	p99: quantile(xs, 0.99)
});

/** A hitch is a frame over twice the run's median interval. */
export const HITCH = 2;

export interface SegmentStats {
	readonly frames: number;
	readonly interval: Spread;
	/** The main thread's CPU a frame: the loop, and its two halves. */
	readonly work: Spread;
	readonly step: Spread;
	readonly render: Spread;
	/** The step's CPU for one sim tick: a slow machine runs several a frame, a phone at 60 runs one. */
	readonly stepPerTick: number;
	readonly hitches: number;
	readonly worstMs: number;
}

export function statsOf(frames: readonly PipeFrame[], segment: Segment): SegmentStats {
	const [from, to] = SEGMENTS[segment];
	const typical = quantile(
		frames.map((f) => f.intervalMs),
		0.5
	);
	const ticks = ticksOf(frames.map((f) => f.intervalMs));
	const kept = frames
		.map((f, i) => ({ ...f, ticks: ticks[i]! }))
		.filter((f) => f.tick >= from && f.tick < to);
	const intervals = kept.map((f) => f.intervalMs);
	const steps = kept.map((f) => Math.max(0, f.loopMs - f.renderMs));
	const total = kept.reduce((n, f) => n + f.ticks, 0);
	return {
		frames: kept.length,
		interval: spread(intervals),
		work: spread(kept.map((f) => f.loopMs)),
		step: spread(steps),
		render: spread(kept.map((f) => f.renderMs)),
		stepPerTick: total ? steps.reduce((a, b) => a + b, 0) / total : 0,
		hitches: intervals.filter((ms) => ms > HITCH * typical).length,
		worstMs: intervals.length ? Math.max(...intervals) : 0
	};
}

/** The run's moments, ms from the page's start; null for one that never came. */
export interface Marks {
	/** The first frame that stepped the run: the craft answers. */
	readonly control: number | null;
	/** The first step the page heard back from its server: on the page's thread, the first frame's. */
	readonly foesMove: number | null;
	/** The server first under two frames behind the page: the foes are where they should be. */
	readonly caughtUp: number | null;
	/** The Worker asked for, up, and told of the city. */
	readonly workerAsked: number | null;
	readonly workerReady: number | null;
	readonly worldSent: number | null;
	/** Main-thread ms the page took to post the city's message (its copy). */
	readonly worldPostMs: number;
}

export interface PipeRun {
	readonly mode: Mode;
	readonly marks: Marks;
	readonly frames: readonly PipeFrame[];
	/** Ms from an input record posted to its answer read; empty on the loopback, which answers at once. */
	readonly answerMs: readonly number[];
	readonly forms: readonly string[];
	readonly foesDown: string | null;
	readonly heapMB: { readonly page: number; readonly worker: number };
	/** The page's process, its own share of memory (Linux Pss); null elsewhere. */
	readonly processMB: number | null;
	readonly errors: readonly string[];
}

/** Runs in the page before the game: keeps frames, marks and the Worker's traffic, and plays the script. */
function pageProbe({ script, draw }: { script: typeof SCRIPT; draw: boolean }) {
	interface Port {
		postMessage(m: unknown, t?: unknown): void;
		addEventListener(type: string, f: (e: { data: unknown }) => void): void;
	}
	const g = globalThis as unknown as Record<string, unknown> & {
		Worker: new (url: unknown, o?: { name?: string }) => Port;
		WebGL2RenderingContext: { prototype: Record<string, unknown> };
		KeyboardEvent: new (type: string, o: object) => unknown;
		document: {
			getElementById(id: string): { focus(): void; dispatchEvent(e: unknown): void } | null;
			body: { dataset: Record<string, string | undefined> } | null;
		};
	};
	if (!draw)
		for (const call of ['drawArrays', 'drawElements', 'drawRangeElements'])
			for (const name of [call, `${call}Instanced`])
				if (name in g.WebGL2RenderingContext.prototype)
					g.WebGL2RenderingContext.prototype[name] = () => {};
	const marks: Record<string, number | null> = {
		control: null,
		foesMove: null,
		caughtUp: null,
		workerAsked: null,
		workerReady: null,
		worldSent: null,
		worldPostMs: 0
	};
	const frames: { tick: number; intervalMs: number; loopMs: number; renderMs: number }[] = [];
	const answerMs: number[] = [];
	const forms: string[] = [];
	const sentAt = new Map<number, number>();
	const bench = { marks, frames, answerMs, forms, tick: 0 };
	g['__pipeBench'] = bench;
	let lastSent = -1;
	let lastHeard = -1;
	const Real = g.Worker;
	g.Worker = function (url: unknown, o?: { name?: string }) {
		const worker = new Real(url, o);
		if (o?.name !== 'robotech-server') return worker;
		marks['workerAsked'] = performance.now();
		worker.addEventListener('message', ({ data }) => {
			const m = data as { kind?: string; tick?: number };
			const now = performance.now();
			if (m.kind === 'ready') marks['workerReady'] ??= now;
			if (m.kind !== 'tick') return;
			marks['foesMove'] ??= now;
			lastHeard = m.tick!;
			answerMs.push(now - sentAt.get(m.tick!)!);
			sentAt.delete(m.tick!);
		});
		const post = worker.postMessage.bind(worker);
		worker.postMessage = (m: unknown, t?: unknown) => {
			const sent = m as { kind?: string; input?: { tick: number } };
			const at = performance.now();
			post(m, t);
			if (sent.kind === 'world') {
				marks['worldSent'] ??= at;
				marks['worldPostMs']! += performance.now() - at;
			}
			if (sent.kind === 'input') sentAt.set((lastSent = sent.input!.tick), at);
		};
		return worker;
	} as unknown as typeof Real;

	// The frame probe (`?perf=on`) is up before the first frame: hear every one of them.
	let carry = 0;
	let next = 0;
	const attach = setInterval(() => {
		const probe = g['__robotechPerf'] as
			| { listen(f: (x: { intervalMs: number; loopMs: number; renderMs: number }) => void): void }
			| undefined;
		if (!probe) return;
		clearInterval(attach);
		probe.listen((f) => {
			const now = performance.now();
			const total = carry + Math.min(f.intervalMs, 250);
			const steps = Math.floor(total / (1000 / 60));
			carry = total - steps * (1000 / 60);
			frames.push({
				tick: bench.tick,
				intervalMs: f.intervalMs,
				loopMs: f.loopMs,
				renderMs: f.renderMs
			});
			bench.tick += steps;
			if (steps > 0) marks['control'] ??= now;
			if (marks['workerAsked'] === null) {
				if (steps > 0) marks['caughtUp'] ??= marks['foesMove'] ??= now;
			} else if (lastHeard >= 0 && lastSent - lastHeard <= Math.max(2, 2 * steps))
				marks['caughtUp'] ??= now;
			const form = g.document.body?.dataset['form'];
			if (form && forms.at(-1) !== form) forms.push(form);
			for (; next < script.length && script[next]!.tick <= bench.tick; next++) {
				const { type, code } = script[next]!;
				// Flight's keys are the canvas's own (render/devices/flightInput).
				const scene = g.document.getElementById('scene');
				scene?.focus();
				scene?.dispatchEvent(
					new g.KeyboardEvent(type, {
						code,
						key: code.slice(3).toLowerCase(),
						bubbles: true,
						cancelable: true
					})
				);
			}
		});
	}, 1);
}

/** Put ahead of the Worker's own code: each message it handles costs `rate` times its time, its answers held till then. */
export const WORKER_SLOWDOWN = (rate: number) => `(() => {
	const listen = self.addEventListener.bind(self), post = self.postMessage.bind(self);
	let held = null;
	self.postMessage = (m, t) => { if (held) held.push([m, t]); else post(m, t); };
	const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
	self.addEventListener = (type, f, o) => listen(type, type !== 'message' ? f : (e) => {
		const t0 = performance.now();
		held = [];
		try { f(e); } finally {
			spin((performance.now() - t0) * ${rate - 1});
			const out = held; held = null;
			for (const [m, t] of out) post(m, t);
		}
	}, o);
})();
`;

/** Pss of the browser's biggest renderer process, MB: the page's, its Worker's memory in it. */
function rendererMB(): number | null {
	if (process.platform !== 'linux') return null;
	let most = 0;
	for (const pid of readdirSync('/proc').filter((d) => /^\d+$/.test(d)))
		try {
			if (!readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('--type=renderer')) continue;
			const pss = /^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'));
			most = Math.max(most, Number(pss?.[1] ?? 0) / 1024);
		} catch {
			// Gone between the listing and the read.
		}
	return most || null;
}

/** The live heap of the page's Worker after a GC, MB; 0 with none. */
async function workerHeapMB(cdp: CDPSession): Promise<number> {
	let session: string | null = null;
	const answers = new Map<number, (r: { usedSize?: number }) => void>();
	cdp.on('Target.attachedToTarget', (e) => {
		if (e.targetInfo.type === 'worker' && /server\.worker/.test(e.targetInfo.url))
			session = e.sessionId;
	});
	cdp.on('Target.receivedMessageFromTarget', (e) => {
		const m = JSON.parse(e.message) as { id?: number; result?: { usedSize?: number } };
		if (e.sessionId === session && m.id !== undefined) answers.get(m.id)?.(m.result ?? {});
	});
	await cdp.send('Target.setAutoAttach', {
		autoAttach: true,
		waitForDebuggerOnStart: false,
		flatten: false
	});
	await new Promise((r) => setTimeout(r, 500));
	const sessionId = session as string | null;
	if (!sessionId) return 0;
	const ask = async (id: number, method: string) => {
		const answer = new Promise<{ usedSize?: number }>((r) => answers.set(id, r));
		await cdp.send('Target.sendMessageToTarget', {
			sessionId,
			message: JSON.stringify({ id, method })
		});
		return answer;
	};
	await ask(1, 'HeapProfiler.collectGarbage');
	return ((await ask(2, 'Runtime.getHeapUsage')).usedSize ?? 0) / 1048576;
}

interface PipeOptions {
	readonly reps: number;
	/** Sim seconds played. */
	readonly seconds: number;
	readonly cpu: number;
	/** Draw for real, on SwiftShader; else the GPU's draw calls are dropped, and only the CPU sets the pace. */
	readonly draw: boolean;
	readonly query: string;
	readonly dist: string;
	readonly json: string | null;
	readonly startOnly: boolean;
	/** Both, or the one named. */
	readonly modes: readonly Mode[];
}

export async function playPipe(
	browser: Browser,
	base: string,
	mode: Mode,
	o: PipeOptions
): Promise<PipeRun> {
	const context = await browser.newContext({ ...PHONE });
	try {
		const page = await context.newPage();
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		page.on('console', (m) => {
			if (m.type() === 'error' || /background server/.test(m.text())) errors.push(m.text());
		});
		let slowed = false;
		await page.route(/\/server\.worker-[^/]*\.js$/, async (route) => {
			const got = await route.fetch();
			slowed = true;
			await route.fulfill({ response: got, body: WORKER_SLOWDOWN(o.cpu) + (await got.text()) });
		});
		await page.addInitScript(pageProbe, { script: SCRIPT, draw: o.draw });
		const cdp = await context.newCDPSession(page);
		if (o.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.cpu });
		const query = [PIPE_QUERY, mode === 'worker' ? 'netpipe=worker' : '', o.query]
			.filter(Boolean)
			.join('&');
		await page.goto(`${base}?${noCard(query)}`, { waitUntil: 'commit', timeout: 180_000 });
		// Strings, run in the page: tools have no DOM types.
		const until = (what: string) =>
			page.waitForFunction(what, undefined, { timeout: 600_000, polling: 250 });
		await until('globalThis.__pipeBench.marks.caughtUp !== null');
		if (!o.startOnly) await until(`globalThis.__pipeBench.tick >= ${Math.round(o.seconds * 60)}`);
		const got = await page.evaluate<
			Pick<PipeRun, 'marks' | 'frames' | 'answerMs' | 'forms'> & { foesDown: string | null }
		>(
			'({ ...globalThis.__pipeBench, foesDown: document.body.dataset.downed ?? document.body.dataset.wave ?? null })'
		);
		if (mode === 'worker' && (!slowed || got.marks.workerReady === null))
			throw new Error('the Worker did not start, or was not slowed');
		// The throttle off, or a GC takes minutes.
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
		await cdp.send('HeapProfiler.collectGarbage');
		const { usedSize } = await cdp.send('Runtime.getHeapUsage');
		const worker = mode === 'worker' ? await workerHeapMB(cdp) : 0;
		return {
			mode,
			...got,
			heapMB: { page: usedSize / 1048576, worker },
			processMB: rendererMB(),
			errors
		};
	} finally {
		await context.close();
	}
}

const median = (xs: readonly number[]) => quantile(xs, 0.5);
const f1 = (x: number) => (x >= 100 ? String(Math.round(x)) : x.toFixed(1));
/** The median of the runs, and their least and most. */
const over = (xs: readonly number[]) =>
	xs.length ? `${f1(median(xs))} (${f1(Math.min(...xs))}–${f1(Math.max(...xs))})` : '-';

/** The Markdown table: a row a number, off against on. */
export function report(runs: readonly PipeRun[], startOnly = false): string {
	const of = (mode: Mode, pick: (r: PipeRun) => number | null) =>
		over(
			runs
				.filter((r) => r.mode === mode)
				.map(pick)
				.filter((x) => x !== null)
		);
	const lines = ['| Median of runs (least–most) | Off (page) | On (Worker) |', '|---|---|---|'];
	const row = (name: string, pick: (r: PipeRun) => number | null) =>
		lines.push(`| ${name} | ${of('loopback', pick)} | ${of('worker', pick)} |`);
	const s = (ms: number | null) => (ms === null ? null : ms / 1000);
	row('Load to first control, s', (r) => s(r.marks.control));
	row('First control to foes moving, s', (r) => s(r.marks.foesMove! - r.marks.control!));
	row('First control to foes caught up, s', (r) => s(r.marks.caughtUp! - r.marks.control!));
	row('Posting the city to the Worker, page ms', (r) => r.marks.worldPostMs);
	if (!startOnly) {
		for (const segment of Object.keys(SEGMENTS) as Segment[]) {
			const at = (pick: (x: SegmentStats) => number) => (r: PipeRun) =>
				pick(statsOf(r.frames, segment));
			for (const q of ['p50', 'p95', 'p99'] as const) {
				row(
					`${segment}: interval ${q}, ms`,
					at((x) => x.interval[q])
				);
				row(
					`${segment}: main-thread work ${q}, ms`,
					at((x) => x.work[q])
				);
			}
			row(
				`${segment}: step work a tick, ms`,
				at((x) => x.stepPerTick)
			);
			row(
				`${segment}: render work p50, ms`,
				at((x) => x.render.p50)
			);
			row(
				`${segment}: hitches`,
				at((x) => x.hitches)
			);
			row(
				`${segment}: worst frame, ms`,
				at((x) => x.worstMs)
			);
			row(
				`${segment}: frames`,
				at((x) => x.frames)
			);
		}
		row('Answer from the server p50, ms', (r) => quantile(r.answerMs, 0.5));
		row('Answer from the server p95, ms', (r) => quantile(r.answerMs, 0.95));
	}
	row('JS heap, page, MB', (r) => r.heapMB.page);
	row('JS heap, Worker, MB', (r) => r.heapMB.worker);
	row('Page process, MB', (r) => r.processMB);
	return lines.join('\n');
}

export function parsePipeArgs(argv: readonly string[]): PipeOptions | string {
	const arg = (name: string) => {
		const i = argv.indexOf(`--${name}`);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	const o: PipeOptions = {
		reps: Number(arg('reps') ?? 3),
		seconds: Number(arg('seconds') ?? 21),
		cpu: Number(arg('cpu') ?? 4),
		draw: argv.includes('--draw'),
		query: arg('query') ?? '',
		dist: arg('dist') ?? 'dist',
		json: arg('json') ?? null,
		startOnly: argv.includes('--start-only'),
		modes: MODES.filter((m) => !arg('mode') || arg('mode') === m)
	};
	if (!o.modes.length) return `bad --mode: ${arg('mode')} (${MODES.join(' or ')})`;
	for (const k of ['reps', 'seconds', 'cpu'] as const)
		if (!(o[k] > 0)) return `bad --${k}: ${String(o[k])}`;
	if (o.cpu < 1) return `bad --cpu: ${o.cpu} (1 or more)`;
	return o;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const o = parsePipeArgs(process.argv.slice(2));
	if (typeof o === 'string') {
		console.error(`perf:pipe: ${o}`);
		process.exit(2);
	}
	const served = await serveDir(o.dist);
	const runs: PipeRun[] = [];
	try {
		for (let rep = 0; rep < o.reps; rep++)
			// The order turns about, so neither mode always has the warmer machine.
			for (const mode of rep % 2 ? [...o.modes].reverse() : o.modes) {
				// A browser a run: no code cache, and no other page's memory.
				const browser = await launchChromium({
					args: [...CHROMIUM_ARGS, '--disable-background-timer-throttling']
				});
				try {
					const r = await playPipe(browser, served.url, mode, o);
					runs.push(r);
					const all = statsOf(r.frames, 'all');
					console.log(
						`run ${rep + 1} ${mode}: control ${f1(r.marks.control! / 1000)} s, foes +${f1((r.marks.foesMove! - r.marks.control!) / 1000)} s, ${all.frames} frames, interval p50 ${f1(all.interval.p50)}, work p50 ${f1(all.work.p50)}, forms ${r.forms.join('>')}, waves ${r.foesDown}${r.errors.length ? `, errors: ${r.errors.join(' | ')}` : ''}`
					);
				} finally {
					await browser.close();
				}
			}
	} finally {
		await served.close();
	}
	console.log(
		`\nPixel 7 emulated, CPU ${o.cpu}x slower, ${o.draw ? 'drawn by SwiftShader' : 'GPU draw calls dropped'}. Not a phone: read the two columns against each other.\n`
	);
	console.log(report(runs, o.startOnly));
	if (o.json) writeFileSync(o.json, JSON.stringify(runs) + '\n');
}
