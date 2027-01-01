// The city frame bench (#795): `npm run perf:city`. Not in `ci`: its timings
// are the machine's. It serves `dist/` on a port the OS picks (never 5173 or
// 4173, CLAUDE.md), opens the pinned city at a set of poses in Chromium on the
// GPU, holds each pose still (`?perf=hold`, render/perfProbe) and records the
// steady-state frame: the wall-clock interval, the CPU split between the game's
// step and the render, the GPU time where the browser has a timer query, and
// the counts that do not depend on load (draw calls, active meshes, triangles,
// materials, render targets, post-processes).
//
//   npm run build && npm run perf:city
//   npm run perf:city -- --poses street,spare --reps 5 --seconds 3
//   npm run perf:city -- --query cityshadows=off     (every pose, one switch more)
//   npm run perf:city -- --json out.json --breakdown
//   npm run perf:city -- --dist C:/Users/David/Robotech-perf-dist   (another build)
//   npm run perf:city -- --phone           (#675's phone path: Pixel 7, CPU 4x slower)
//   npm run perf:city -- --headed          (if headless will not take the GPU)
//   npm run perf:city -- --live            (no `?perf=hold`: the run steps, so `step` is real; #1176)
//
// Other agents share this machine, so each pose is sampled `--reps` times and
// the spread is reported beside the median: compare before and after back to
// back, and trust the counts over the milliseconds.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { devices, type Browser, type Page } from 'playwright';
import { serveDir } from '../visual/serve.ts';
import { waitForFrames } from '../release/frames.ts';
import { CHROMIUM_ARGS, chromiumPath, launchChromium } from '../release/chromium.ts';
import { noCard } from '../visual/noCard.ts';

/** The city every pose is of: the visual shots' (tools/visual/shots.ts). */
const CITY_SEED = 5;

export interface Pose {
	readonly name: string;
	/** Added to the city's query. */
	readonly query: string;
	/** The biome it is of; absent, the city. */
	readonly biome?: 'earth';
	/** Seconds of play before sampling: the spare's bay takes about ten to open and lift, longer on a loaded machine. */
	readonly settleS?: number;
	/** Hold the run still (`?perf=hold`) from the first frame; off for poses that stand still anyway. */
	readonly hold?: boolean;
}

/**
 * Poses across the city (core/city/biome citySpawn): over the roofs, down in the
 * streets, along the hold's walls, and the spare Veritech's lift pad, where
 * David's screenshot read 36 FPS (#795).
 */
export const POSES: readonly Pose[] = [
	{ name: 'roofs', query: '' },
	{ name: 'street', query: 'at=street' },
	{ name: 'streetback', query: 'at=streetback' },
	{ name: 'window', query: 'at=window' },
	{ name: 'wallnear', query: 'at=wallnear' },
	{ name: 'holdwall', query: 'at=holdwall' },
	{ name: 'canyon', query: 'at=canyon' },
	{ name: 'lobby', query: 'at=lobby' },
	{ name: 'avenue', query: 'at=avenue' },
	{ name: 'roofline', query: 'at=roofline' },
	{ name: 'aerial', query: 'at=aerial' },
	{ name: 'overview', query: 'at=overview' },
	{ name: 'breakables', query: 'at=breakables' },
	// Low down the street whose walls wear the most facade relief (#1051).
	{ name: 'lowrise', query: 'at=lowrise' },
	// Low down the street whose towers wear the most relief (#1052).
	{ name: 'towers', query: 'at=towers' },
	// Behind a building, toward its back wall's dumpster and bags (#1216).
	{ name: 'alley', query: 'at=alley' },
	{ name: 'spare', query: 'spare=bay', settleS: 16, hold: false },
	// The Earth town (#2889): down its main street, and its edge facing the longest open ground.
	{ name: 'earth', query: '', biome: 'earth' },
	{ name: 'earthedge', query: 'at=edge', biome: 'earth' },
	// ...and from the Alpha Fighter (#4473): over its roofs, and the whole of it from as high as the climb goes.
	{ name: 'earthover', query: 'alphahives=on&scout=off&shothangar=over', biome: 'earth' },
	{ name: 'earthhigh', query: 'alphahives=on&scout=off&shothangar=high', biome: 'earth' },
	// ...with wave eight up in the air after it (#4364): run it with `--live`, and after the 35 s it takes them to get there.
	{
		name: 'earthairfight',
		query: 'alphahives=on&at=chase&wave=8&shothangar=over',
		biome: 'earth',
		settleS: 50,
		hold: false
	}
];

/** GPU, never SwiftShader; no vsync or frame cap, so the interval is the frame's real cost. */
export const GPU_ARGS = [
	'--ignore-gpu-blocklist',
	'--enable-gpu',
	'--use-angle=d3d11',
	'--disable-gpu-vsync',
	'--disable-frame-rate-limit',
	'--enable-webgl-draft-extensions',
	'--disable-background-timer-throttling',
	'--disable-renderer-backgrounding',
	'--disable-backgrounding-occluded-windows'
];

/**
 * The bench's browser (#873): Playwright's own on the GPU, as before; or, where
 * only a container's Chromium is installed (a cloud session, no GPU), that
 * one on SwiftShader, uncapped all the same. Its milliseconds are the CPU's.
 */
export function launchBench(headless = true): Promise<Browser> {
	const container = chromiumPath() !== undefined;
	const uncapped = GPU_ARGS.filter((a) => !/^--(use-angle|enable-gpu)/.test(a));
	return launchChromium({ headless, args: container ? [...CHROMIUM_ARGS, ...uncapped] : GPU_ARGS });
}

export interface PerfSample {
	frames: number;
	intervalMs: { mean: number; p50: number; p95: number };
	fps: number;
	loopMs: number;
	stepMs: number;
	renderMs: number;
	activeMeshesMs: number;
	renderTargetsMs: number;
	gpuMs: number | null;
	drawCalls: number;
	activeMeshes: number;
	triangles: number;
	materials: number;
	renderTargets: number;
	postProcesses: number;
	meshes: number;
	/** #1240's split (render/perfProbe): a build before it leaves these out. */
	drawCallsMin?: number;
	drawCallsMax?: number;
	cameraDraws?: number;
	cameraTriangles?: number;
	targetDraws?: number;
	targetTriangles?: number;
	targetFrames?: number;
	rendersPerFrame?: number;
	/**
	 * Each target (#2039): frames it drew, mean draws a sampled frame. A build
	 * before #2039 reports `draws` as the median of its passes, and no
	 * `drawsWhenDrawn` or `triangles`.
	 */
	targets?: Record<
		string,
		{ frames: number; draws: number; drawsWhenDrawn?: number; triangles?: number }
	>;
}

interface PerfGroup {
	material: string;
	meshes: number;
	drawCalls: number;
	instances: number;
	triangles: number;
	names: string[];
}

interface Probe {
	reset(): void;
	sample(): PerfSample;
	breakdown(): PerfGroup[];
	hold(on: boolean): void;
}

export interface PoseResult {
	pose: string;
	samples: PerfSample[];
	breakdown?: PerfGroup[];
	/** The page's live JS heap after a forced GC, MB (CDP Runtime.getHeapUsage; #1176). */
	heapMB?: number;
	errors: string[];
}

const median = (xs: readonly number[]) => {
	const s = [...xs].sort((a, b) => a - b);
	return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const spread = (xs: readonly number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);

async function measure(
	browser: Browser,
	base: string,
	pose: Pose,
	opts: Options
): Promise<PoseResult> {
	// `--phone` (#675's path): a Pixel 7, touch and all, so the game takes its phone path; the GPU stays the desktop's.
	const context = await browser.newContext(
		opts.phone ? { ...devices['Pixel 7'] } : { viewport: opts.viewport, deviceScaleFactor: 1 }
	);
	const page: Page = await context.newPage();
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => {
		// The autoplay notice is every headless load's: not the game's.
		if ((m.type() === 'error' || m.type() === 'warning') && !/AudioContext/.test(m.text()))
			errors.push(m.text());
	});
	const cdp = await context.newCDPSession(page);
	// A phone's CPU, roughly (#795 asks for a throttled profile too).
	if (opts.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpu });
	const hold = !opts.live && (pose.hold ?? true);
	const query = [
		`biome=${pose.biome ?? 'city'}`,
		`cityseed=${CITY_SEED}`,
		'intro=0',
		`perf=${hold ? 'hold' : 'on'}`,
		pose.query,
		opts.query
	]
		.filter(Boolean)
		.join('&');
	try {
		await page.goto(`${base}?${noCard(query)}`, { waitUntil: 'load', timeout: 180_000 });
		const notReady = await waitForFrames(page, 30, 180_000);
		if (notReady) return { pose: pose.name, samples: [], errors: [notReady, ...errors] };
		const probed = await page.evaluate(
			() => !!(globalThis as { __robotechPerf?: Probe }).__robotechPerf
		);
		if (!probed)
			return {
				pose: pose.name,
				samples: [],
				errors: [
					'No frame probe on the page (a build without #795, or it failed to start)',
					...errors
				]
			};
		// Interiors and kits stream in over the first seconds: let them land.
		await page.waitForTimeout((pose.settleS ?? opts.settleS) * 1000);
		const samples: PerfSample[] = [];
		for (let i = 0; i < opts.reps; i++) {
			await page.evaluate(() => (globalThis as { __robotechPerf?: Probe }).__robotechPerf!.reset());
			await page.waitForTimeout(opts.seconds * 1000);
			samples.push(
				await page.evaluate(() =>
					(globalThis as { __robotechPerf?: Probe }).__robotechPerf!.sample()
				)
			);
		}
		const breakdown = opts.breakdown
			? await page.evaluate(() =>
					(globalThis as { __robotechPerf?: Probe }).__robotechPerf!.breakdown()
				)
			: undefined;
		if (opts.shots) await page.screenshot({ path: `${opts.shots}/${pose.name}.png` });
		await cdp.send('HeapProfiler.collectGarbage');
		const { usedSize } = await cdp.send('Runtime.getHeapUsage');
		const heapMB = usedSize / (1024 * 1024);
		return { pose: pose.name, samples, ...(breakdown ? { breakdown } : {}), heapMB, errors };
	} finally {
		await context.close();
	}
}

interface Options {
	poses: readonly Pose[];
	reps: number;
	seconds: number;
	settleS: number;
	query: string;
	viewport: { width: number; height: number };
	headless: boolean;
	breakdown: boolean;
	json: string | null;
	shots: string | null;
	url: string | null;
	/** The build to serve when no `--url`: `dist` by default. */
	dist: string;
	/** CPU slowdown (Chrome's throttling), 1 for none. */
	cpu: number;
	/** Emulate a Pixel 7 (and 4x CPU unless `--cpu` says otherwise). */
	phone: boolean;
	/** Never hold the run (`?perf=on`), so every step runs and `step` is measured. */
	live: boolean;
}

function parse(argv: readonly string[]): Options {
	const arg = (name: string) => {
		const i = argv.indexOf(`--${name}`);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	const names = arg('poses')
		?.split(',')
		.map((s) => s.trim());
	const poses = names
		? names.map((n) => POSES.find((p) => p.name === n) ?? { name: n, query: `at=${n}` })
		: POSES;
	const [w, h] = (arg('size') ?? '1920x1080').split('x').map(Number);
	return {
		poses,
		reps: Number(arg('reps') ?? 3),
		seconds: Number(arg('seconds') ?? 3),
		settleS: Number(arg('settle') ?? 4),
		query: arg('query') ?? '',
		viewport: { width: w ?? 1920, height: h ?? 1080 },
		headless: !argv.includes('--headed'),
		breakdown: argv.includes('--breakdown'),
		json: arg('json') ?? null,
		shots: arg('shots') ?? null,
		url: arg('url') ?? null,
		dist: arg('dist') ?? 'dist',
		cpu: Number(arg('cpu') ?? (argv.includes('--phone') ? 4 : 1)),
		phone: argv.includes('--phone'),
		live: argv.includes('--live')
	};
}

const f1 = (x: number) => x.toFixed(1);

/**
 * A sample's per-target lines (#1240, #2039): each target's mean draws per
 * sampled frame, the frames it drew of the sample's, and its draws and
 * triangles when it did. A target drawn every other frame reads as half its
 * draws a frame on about half the frames, whatever the sample's parity.
 */
export function targetLines(x: PerfSample): string[] {
	return Object.entries(x.targets ?? {}).map(([n, t]) =>
		t.drawsWhenDrawn === undefined
			? `${n}: ${t.draws} draws on ${t.frames} frames`
			: `${n}: ${f1(t.draws)} draws/frame on ${t.frames}/${x.frames} frames` +
				` (${f1(t.drawsWhenDrawn)} when drawn)` +
				(t.triangles !== undefined ? ` ${t.triangles} tris/frame` : '')
	);
}

export async function benchCity(opts: Options): Promise<{ gpu: string; results: PoseResult[] }> {
	const served = opts.url ? null : await serveDir(opts.dist);
	const base = opts.url ?? served!.url;
	const browser = await launchBench(opts.headless);
	try {
		const probe = await browser.newPage();
		// A string, run in the page: tools have no DOM types.
		const gpu = await probe.evaluate<string>(`(() => {
			const gl = document.createElement('canvas').getContext('webgl2');
			const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
			return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'no WebGL 2';
		})()`);
		await probe.close();
		console.log(`GPU: ${gpu}`);
		if (/swiftshader/i.test(gpu))
			console.log(
				'Warning: SwiftShader, not the GPU. The milliseconds mean little; the counts hold.'
			);
		const results: PoseResult[] = [];
		for (const pose of opts.poses) {
			const r = await measure(browser, base, pose, opts);
			results.push(r);
			const s = r.samples;
			if (!s.length) {
				console.log(`${pose.name}: failed: ${r.errors.join('; ')}`);
				continue;
			}
			const fps = s.map((x) => x.fps);
			const gpuMs = s.map((x) => x.gpuMs).filter((x): x is number => x !== null);
			console.log(
				`${pose.name.padEnd(12)} fps ${f1(median(fps))} (±${f1(spread(fps) / 2)})` +
					`  frame ${f1(median(s.map((x) => x.intervalMs.p50)))} ms p95 ${f1(median(s.map((x) => x.intervalMs.p95)))}` +
					`  step ${f1(median(s.map((x) => x.stepMs)))} render ${f1(median(s.map((x) => x.renderMs)))}` +
					` (select ${f1(median(s.map((x) => x.activeMeshesMs)))}, targets ${f1(median(s.map((x) => x.renderTargetsMs)))})` +
					(gpuMs.length ? ` gpu ${f1(median(gpuMs))}` : '') +
					`  draws ${s[0]!.drawCalls} active ${s[0]!.activeMeshes} tris ${s[0]!.triangles}` +
					` mats ${s[0]!.materials} rtt ${s[0]!.renderTargets} pp ${s[0]!.postProcesses}` +
					(r.heapMB !== undefined ? `  heap ${f1(r.heapMB)} MB` : '') +
					(r.errors.length ? `  errors: ${r.errors.length}` : '')
			);
			// Every sample's counts (#1240): a frame that also draws a render target
			// (a shadow map, the canopy's pass) counts its draws on top of the camera's.
			for (const x of s)
				console.log(
					`    sample draws ${x.drawCalls} tris ${x.triangles}` +
						(x.cameraDraws !== undefined
							? ` (frames ${x.drawCallsMin}–${x.drawCallsMax})` +
								`  camera ${x.cameraDraws} draws ${x.cameraTriangles} tris` +
								`  targets ${x.targetDraws} draws/frame ${x.targetTriangles} tris/frame, drawn on ${x.targetFrames}/${x.frames} frames` +
								(x.rendersPerFrame! > 1 ? `  renders/frame ${x.rendersPerFrame}` : '') +
								targetLines(x)
									.map((l) => `\n      ${l}`)
									.join('')
							: '')
				);
			if (r.breakdown)
				for (const g of r.breakdown.slice(0, 25))
					console.log(
						`    ${String(g.drawCalls).padStart(5)} draws ${String(g.triangles).padStart(9)} tris ${String(g.instances).padStart(6)} inst  ${g.material}  [${g.names.slice(0, 3).join(', ')}]`
					);
		}
		return { gpu, results };
	} finally {
		await browser.close();
		await served?.close();
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const opts = parse(process.argv.slice(2));
	const out = await benchCity(opts);
	if (opts.json) writeFileSync(opts.json, JSON.stringify(out, null, 2));
}
