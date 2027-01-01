/**
 * Whether the colony fits the frame (#4066, ./colony.bench.md has what came of it): sensing,
 * acting, poses and sound timed apart and beside Directed, and what of it does not depend on the
 * machine counted. Not in `ci`: its times are the machine's.
 *
 *   npm run colony:bench                      # every scene at 1, 5, 10 and 16, some 4 minutes
 *   npm run colony:bench -- --phone           # the same in Chromium slowed to a slow phone's pace: no phone
 *   npm run colony:bench -- --sizes 20,50 --scenes quiet,flood      # more than the game ever has
 *   npm run colony:bench -- --scenes flood --sizes 16 --repeats 1
 *   npm run colony:bench -- --boot            # what it adds to the start: bytes and time
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Rollup } from 'vite';
import { SCOUT_URL } from '../../../src/render/city/scoutModel';
import { SOLDIER_URL } from '../../../src/render/city/soldierModel';
import { CPU_SLOWDOWN, slowdownFor, timeCpu } from '../../budget/cpu';
import { launchChromium } from '../../release/chromium';
import {
	BENCH_SCENES,
	COURSE,
	TRACED,
	type BenchScene,
	type Course,
	type Quantiles
} from './colony.bench.scene';
import type * as Bench from './colony.bench.run';
import type { Counts, Files, Heap, PageTiming, Timing } from './colony.bench.run';
import { revision } from './runner';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const OUT = join(ROOT, 'node_modules', '.cache', 'colony-bench');
/** The most the whole of it may add to a step's p95 with 16 of them (./colony-v2.md, section 8), ms. */
export const MOST_MS = 1;

export interface Row {
	readonly scene: BenchScene;
	readonly units: number;
	/** One for each repeat. */
	readonly timings: readonly Timing[];
	readonly page: PageTiming;
	/** Once, with `TRACED`. Not of a browser. */
	readonly traced?: Timing;
	/** Not of a browser: it would only count the same again. */
	readonly counts?: Counts;
	readonly heap?: Readonly<Record<'directed' | 'reference', Heap>>;
}

// ---- Built as the game is ----

/** `entry` and all it needs in one file, `bench.mjs` in `outDir`. */
async function bundle(outDir: string, forBrowser: boolean): Promise<string> {
	const entry = join(import.meta.dirname, `colony.bench.${forBrowser ? 'phone' : 'run'}.ts`);
	await build({
		...{ configFile: false, root: ROOT, publicDir: false, logLevel: 'error' },
		build: {
			...(forBrowser
				? { lib: { entry, formats: ['es'], fileName: () => 'bench.mjs' } }
				: { ssr: entry, target: 'node22' }),
			...{ outDir, emptyOutDir: true, minify: forBrowser },
			rollupOptions: {
				output: { format: 'es', entryFileNames: 'bench.mjs', codeSplitting: false }
			}
		},
		...(forBrowser ? {} : { ssr: { target: 'node', noExternal: true } })
	});
	return join(outDir, 'bench.mjs');
}

// ---- Playing ----

export interface Asked {
	readonly scenes: readonly BenchScene[];
	readonly sizes: readonly number[];
	readonly repeats: number;
}
type Play = Pick<typeof Bench, 'timeScene' | 'timePage'>;

const say = (line: string) => process.stderr.write(`${line}\n`);

async function inNode({ scenes, sizes, repeats }: Asked): Promise<Row[]> {
	const bench = (await import(pathToFileURL(await bundle(OUT, false)).href)) as typeof Bench;
	const file = (url: string) => join(ROOT, 'public', url);
	const files: Files = { scout: dataOf(file(SCOUT_URL)), soldier: dataOf(file(SOLDIER_URL)) };
	await bench.ready(file(SCOUT_URL));
	// Once unmeasured: a fresh process is slow at first, whoever goes first.
	for (const scene of scenes) bench.timeScene(scene, Math.max(...sizes), 0, 300);
	const rows: Row[] = [];
	for (const scene of scenes)
		for (const units of sizes) {
			const from = performance.now();
			const timings = Array.from({ length: repeats }, (_, r) => bench.timeScene(scene, units, r));
			rows.push({
				...{ scene, units, timings, page: await bench.timePage(files, scene, units) },
				traced: bench.timeScene(scene, units, 0, 480, TRACED),
				counts: bench.countScene(scene, units),
				heap: {
					directed: bench.heapOf(scene, units, 'directed'),
					reference: bench.heapOf(scene, units, 'reference')
				}
			});
			say(`${scene} n${units}: ${((performance.now() - from) / 1000).toFixed(0)} s`);
		}
	return rows;
}
const dataOf = (file: string) => `data:;base64,${readFileSync(file).toString('base64')}`;

/** The arms a slowed browser plays: a tick there takes four times as long. */
const PHONE_COURSE: readonly Course[] = ['directed', 'again', 'reference', 'parts'];

/** The same, in Chromium at a quarter of a reference machine's pace (tools/budget/cpu): no phone, its heat or its graphics. */
async function inBrowser({ scenes, sizes, repeats }: Asked) {
	const code = readFileSync(await bundle(`${OUT}-phone`, true));
	const browser = await launchChromium();
	try {
		const page = await browser.newPage();
		const reads = await timeCpu(page);
		const slowdown = slowdownFor(reads);
		const HOST = 'http://localhost:9';
		// Its clock is to 5 us, not 100, on a page that is kept to itself.
		const alone = {
			'cross-origin-opener-policy': 'same-origin',
			'cross-origin-embedder-policy': 'require-corp'
		};
		await page.route(`${HOST}/**`, (route) => {
			const { pathname } = new URL(route.request().url());
			if (pathname === '/')
				return route.fulfill({
					...{ contentType: 'text/html', headers: alone },
					body: '<script type="module">import * as b from "/bench.mjs"; window.bench = b;</script>'
				});
			if (pathname === '/bench.mjs')
				return route.fulfill({ contentType: 'text/javascript', body: code, headers: alone });
			return route.fulfill({ path: join(ROOT, 'public', pathname), headers: alone });
		});
		await page.goto(HOST);
		await page.waitForFunction('window.bench');
		if (!(await page.evaluate('crossOriginIsolated'))) throw new Error('Its clock is a coarse one');
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
		const files = JSON.stringify({ scout: SCOUT_URL, soldier: SOLDIER_URL } satisfies Files);
		const course = JSON.stringify(PHONE_COURSE);
		const call = <K extends keyof Play>(name: K, ...args: readonly (string | number)[]) =>
			page.evaluate<Awaited<ReturnType<Play[K]>>>(`window.bench.${name}(${args.join()})`);
		const rows: Row[] = [];
		for (const scene of scenes)
			for (const units of sizes) {
				const of = `"${scene}"`;
				// Shorter than Node's, but for the flood, which has to be got over.
				const lasts = scene === 'flood' ? 720 : 480;
				const from = performance.now();
				await call('timeScene', of, units, 0, 200, course);
				const timings: Timing[] = [];
				for (let r = 0; r < repeats; r++)
					timings.push(await call('timeScene', of, units, r, lasts, course));
				rows.push({
					...{ scene, units, timings },
					page: await call('timePage', files, of, units, lasts)
				});
				say(`${scene} n${units}, slowed: ${((performance.now() - from) / 1000).toFixed(0)} s`);
			}
		return { rows, slowdown, reads };
	} finally {
		await browser.close();
	}
}

/** What the setting adds to the start, on or off: its code comes with every page, and its rules only when asked for. */
async function boot() {
	const mine = /[\\/]src[\\/]core[\\/]earth[\\/]colony/;
	const entry = join(ROOT, 'src/core/earth/colonyOption.ts');
	const made = (await build({
		...{ configFile: false, root: ROOT, publicDir: false, logLevel: 'error' },
		build: {
			lib: { entry, formats: ['es'], fileName: () => 'colony.mjs' },
			...{ write: false, minify: true },
			// All but its own files left out.
			rollupOptions: {
				external: (id, from) =>
					!!from && !mine.test(id.startsWith('.') ? resolve(dirname(from), id) : id)
			}
		}
	})) as Rollup.RollupOutput[];
	const code = made.flatMap((m) => m.output.map((o) => ('code' in o ? o.code : ''))).join('');
	const bench = (await import(pathToFileURL(await bundle(OUT, false)).href)) as typeof Bench;
	return { bytes: Buffer.byteLength(code), gzipBytes: gzipSync(code).length, ...bench.bootOf() };
}

// ---- What came of it ----

const middle = (all: readonly number[]) => {
	const sorted = [...all].sort((a, b) => a - b);
	const half = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
};
type At = keyof Quantiles;
const over = (r: Row, f: (t: Timing) => number) => middle(r.timings.map(f));
/** What `name` takes over Directed's own at `at`, each repeat by itself: the middle, the least and the most. */
export function added(r: Row, name: Course, at: At = 'p95') {
	const all = r.timings.map((t) => t.steps[name]![at] - t.steps.directed![at]);
	return { middle: middle(all), least: Math.min(...all), most: Math.max(...all) };
}
/** Whether the colony's own work keeps within `MOST_MS`, by its own clock: a step's noise is as much as that. */
export const fits = (r: Row): boolean => over(r, (t) => t.parts.all.p95) < MOST_MS;

const ms = (v: number) => v.toFixed(v < 0.0995 ? 3 : 2);
const signed = (v: number) => `${v < 0 ? '-' : '+'}${ms(Math.abs(v))}`;
const three = (f: (at: At) => number) =>
	(['p50', 'p95', 'p99'] as const).map((k) => ms(f(k))).join(' / ');
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)}`;
const table = (heads: readonly string[], rows: readonly (readonly (string | number)[])[]) =>
	[heads, heads.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');

export function report(rows: readonly Row[]): string {
	const has = (name: Course) => rows.every((r) => r.timings.every((t) => t.steps[name]));
	const arms = COURSE.filter(has);
	const steps = table(
		['Scene', 'Units', ...arms.map((a) => `${a} p50 / p95 / p99`)],
		rows.map((r) => [
			...[r.scene, r.units],
			...arms.map((a) => three((at) => over(r, (t) => t.steps[a]![at])))
		])
	);
	const deltas = table(
		['Scene', 'Units', ...arms.slice(1).map((a) => `${a} [least, most]`)],
		rows.map((r) => [
			...[r.scene, r.units],
			...arms.slice(1).map((a) => {
				const d = added(r, a);
				return `${signed(d.middle)} [${signed(d.least)}, ${signed(d.most)}]`;
			})
		])
	);
	const parts = table(
		[
			'Scene',
			'Units',
			'Sensing',
			'of it, reports',
			'Acting',
			'Cues',
			'All p50 / p95 / p99',
			`Under ${MOST_MS} ms`
		],
		rows.map((r) => [
			...[r.scene, r.units],
			...(['sense', 'reports', 'act', 'cues'] as const).map((p) =>
				ms(over(r, (t) => t.parts[p].p95))
			),
			three((at) => over(r, (t) => t.parts.all[at])),
			fits(r) ? 'yes' : '**no**'
		])
	);
	const page = table(
		[
			'Scene',
			'Units',
			'Poses, Directed p50 / p95 / p99',
			'Poses, colony',
			'What a page is sent',
			'What is heard',
			'Sounds / silent'
		],
		rows.map(({ scene, units, page: p }) => [
			...[scene, units, three((at) => p.plain[at]), three((at) => p.minds[at])],
			...[ms(p.shown.p95), ms(p.heard.p95), `${p.plays} / ${p.silent}`]
		])
	);
	const out = [
		`### Steps, ms\n\n${steps}`,
		`### Added to a step's p95, ms\n\n${deltas}`,
		`### The colony's own work in a step, p95 ms\n\n${parts}`,
		`### The page's, ms\n\n${page}`
	];
	const floods = rows.filter((r) => r.scene === 'flood');
	if (floods.length)
		out.push(
			`### Once the flood is over, p95 ms\n\n${table(
				['Units', ...arms],
				floods.map((r) => [r.units, ...arms.map((a) => ms(over(r, (t) => t.after[a]!.p95)))])
			)}`
		);
	const traced = rows.flatMap((r) => (r.traced ? [{ ...r, steps: r.traced.steps }] : []));
	if (traced.length)
		out.push(
			`### With a trace on, p50 / p95 / p99 ms\n\n${table(
				['Scene', 'Units', ...TRACED],
				traced.map(({ scene, units, steps: s }) => [
					...[scene, units, ...TRACED.map((a) => three((at) => s[a]![at]))]
				])
			)}`
		);
	const counted = rows.flatMap((r) =>
		r.counts && r.heap ? [{ ...r, c: r.counts, h: r.heap }] : []
	);
	if (counted.length)
		out.push(
			`### Counts, the same on any machine\n\n${table(
				[
					'Scene',
					'Units',
					'Put to one',
					'most a tick',
					'Lines looked along',
					'most a tick',
					'Sensed',
					'Looks at others, Directed / colony',
					'Choices',
					'Cues',
					'Most waiting / lying',
					'Dropped',
					'Settled in, ticks: senses / minds'
				],
				counted.map(({ scene, units, c }) => [
					...[scene, units, c.asked, c.askedMost, c.looks, c.looksMost, c.told],
					...[`${c.neighborLooks.directed} / ${c.neighborLooks.reference}`, c.chose, c.cues],
					`${c.pendingMost} / ${c.patchesMost}`,
					Object.values(c.dropped).reduce((a, b) => a + b, 0),
					c.settledIn ? `${c.settledIn.senses} / ${c.settledIn.minds}` : ''
				])
			)}`,
			`### Memory and JSON, KB\n\n${table(
				[
					'Scene',
					'Units',
					'Made a tick, Directed / colony',
					'Kept at the end',
					'Ledger at its most',
					'Minds',
					'of them sent to a page'
				],
				counted.map(({ scene, units, c, h }) => [
					...[scene, units],
					`${h.directed.perTickKb.toFixed(0)} / ${h.reference.perTickKb.toFixed(0)}`,
					`${h.directed.keptKb.toFixed(0)} / ${h.reference.keptKb.toFixed(0)}`,
					...[kb(c.bytes.ledger), kb(c.bytes.minds), kb(c.bytes.page)]
				])
			)}`
		);
	return out.join('\n\n');
}

export interface Options extends Asked {
	readonly phone: boolean;
	readonly boot: boolean;
	readonly json: string | null;
}
export function parse(args: readonly string[]): Options {
	const said = new Map<string, string>();
	const flags = new Set<string>();
	for (let k = 0; k < args.length; k++) {
		const name = args[k]!;
		if (['--phone', '--boot'].includes(name)) flags.add(name);
		else if (!['--scenes', '--sizes', '--repeats', '--json'].includes(name))
			throw new Error(`What is ${name}?`);
		else if (args[k + 1] === undefined) throw new Error(`${name} wants a value`);
		else said.set(name, args[++k]!);
	}
	const whole = (text: string, name: string) => {
		const n = Number(text);
		if (!Number.isSafeInteger(n) || n < 1) throw new Error(`${name} wants whole numbers from 1`);
		return n;
	};
	const scenes = (said.get('--scenes') ?? BENCH_SCENES.join()).split(',').map((name) => {
		const scene = BENCH_SCENES.find((s) => s === name);
		if (!scene) throw new Error(`--scenes: no ${name}, only ${BENCH_SCENES.join(', ')}`);
		return scene;
	});
	const phone = flags.has('--phone');
	return {
		...{ scenes, phone, boot: flags.has('--boot'), json: said.get('--json') ?? null },
		sizes: (said.get('--sizes') ?? '1,5,10,16').split(',').map((n) => whole(n, '--sizes')),
		repeats: whole(said.get('--repeats') ?? (phone ? '1' : '3'), '--repeats')
	};
}

async function main(args: readonly string[]) {
	const asked = parse(args);
	const machine = `${os.cpus()[0]?.model.trim()}, ${os.cpus().length} threads, ${process.platform}, Node ${process.version}`;
	const by = { ...revision(), machine };
	const keep = (what: object) => {
		if (!asked.json) return;
		mkdirSync(dirname(resolve(asked.json)), { recursive: true });
		writeFileSync(asked.json, `${JSON.stringify({ ...by, ...what }, null, '\t')}\n`);
	};
	console.log(`${by.revision}${by.dirty ? ' and changes' : ''}, ${machine}\n`);
	try {
		if (asked.boot) {
			const b = await boot();
			keep({ boot: b });
			console.log(
				`Its code: ${kb(b.bytes)} KB minified, ${kb(b.gzipBytes)} KB gzipped, in every page. Rules: ${ms(b.rulesMs)} ms to make, and ${b.colonyMs.toFixed(4)} ms more to put it on.`
			);
		} else if (asked.phone) {
			const { rows, slowdown, reads } = await inBrowser(asked);
			keep({ slowdown, reads, rows });
			console.log(
				`**Not a phone.** Chromium ${slowdown.toFixed(2)}x slower than this machine (its CPU reads ${reads.toFixed(1)} ms; ${CPU_SLOWDOWN}x of a reference one)\n\n${report(rows)}`
			);
		} else {
			const rows = await inNode(asked);
			keep({ rows });
			console.log(report(rows));
		}
	} finally {
		for (const dir of [OUT, `${OUT}-phone`]) rmSync(dir, { recursive: true, force: true });
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
