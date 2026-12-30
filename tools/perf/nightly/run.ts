// `npm run perf:nightly` (#3865): one night's run on David's PC. The task
// `npm run nightly:install` registers starts it at 4:00 AM; by hand:
//
//   npm run perf:nightly -- --look      what it sees now, and whether it would start
//   npm run perf:nightly -- --now       run now, whoever is at the PC, into a file of
//                                       this checkout: never mach-data
//     --dist <dir>                      time that build instead of main's newest
//     --date <day>                      the day it counts as
//     --nights <file>                   the file (default test-results/nightly.jsonl)
//
// `npm run perf:nights` reads what the nights said (nights.ts).
import { spawnSync } from 'node:child_process';
import { basename, dirname, join, resolve } from 'node:path';
import type { Browser } from 'playwright';
import { launchBench } from '../city.ts';
import { serveDir, type Served } from '../../visual/serve.ts';
import { openBuilds } from './builds.ts';
import { lookOnce, mayNotStart, processorSince, processorUse, watchPc } from './guard.ts';
import type { Machine } from './judge.ts';
import { loadScene } from './measure.ts';
import { runNight } from './night.ts';
import { branchStore, fileStore } from './store.ts';

const ROOT = resolve(import.meta.dirname, '../../..');
/** The rest of the PC is quiet below this share of the processor, and gets so long to be. */
const QUIET = 0.12;
/** Names a build given with --dist where main's have a commit. */
const HAND = 'by-hand-';
const QUIET_TRIES = 120;
const HARD_STOP_MS = 2.5 * 60 * 60_000;

function machine(browser: Browser): Machine {
	const r = spawnSync(
		'powershell.exe',
		[
			'-NoProfile',
			'-NonInteractive',
			'-Command',
			'Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1 Name,DriverVersion | ConvertTo-Json -Compress; (Get-CimInstance Win32_OperatingSystem).Version'
		],
		{ encoding: 'utf8', windowsHide: true }
	);
	const [card, windows] = r.stdout.trim().split(/\r?\n/);
	const { Name, DriverVersion } = JSON.parse(card!) as { Name: string; DriverVersion: string };
	return {
		card: Name,
		driver: DriverVersion,
		browser: browser.version(),
		windows: windows!.trim()
	};
}

async function main(argv: readonly string[]): Promise<number> {
	const arg = (name: string) => {
		const i = argv.indexOf(`--${name}`);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	if (process.platform !== 'win32') {
		console.error("The nightly run is for David's PC (Windows). `npm run perf:nights` reads it.");
		return 1;
	}
	if (argv.includes('--look')) {
		const look = lookOnce();
		console.log(JSON.stringify(look));
		console.log(`would ${mayNotStart(look) ? `wait: ${mayNotStart(look)}` : 'start'}`);
		return 0;
	}
	const byHand = argv.includes('--now');
	const given = arg('dist');
	if (given && !byHand) {
		console.error('--dist is for a run by hand: add --now');
		return 2;
	}
	// By hand it stays inside this checkout: Robotech-nightly is the task's own.
	const builds = byHand ? openBuilds(ROOT, join(ROOT, 'test-results/nightly')) : openBuilds(ROOT);
	const store = byHand
		? fileStore(resolve(arg('nights') ?? join(ROOT, 'test-results/nightly.jsonl')))
		: branchStore();
	const log = (line: string) => {
		console.log(line);
		builds.log(line);
	};

	let browser: Browser | null = null;
	const served = new Map<string, Served>();
	const open = async () => (browser ??= await launchBench());
	const byHandOn = arg('date');
	const today = () => {
		const d = new Date();
		const two = (n: number) => String(n).padStart(2, '0');
		return byHandOn ?? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
	};
	try {
		const night = await runNight({
			now: () => new Date(),
			today,
			sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
			log,
			nights: () => store.read(),
			save: (nights) => store.save(nights),
			look: () => (byHand ? { idleMs: Infinity, screen: 5, gpu: 0, builders: [] } : lookOnce()),
			watch: (stop) => (byHand ? () => {} : watchPc(stop)),
			kill: () => {
				builds.kill();
				void browser?.close().catch(() => {});
			},
			machine: async () => machine(await open()),
			head: async () => (given ? HAND + basename(given) : builds.head()),
			// A build given by hand is named after its folder, and any before it is beside it.
			build: async (sha) =>
				sha.startsWith(HAND)
					? { dir: resolve(dirname(given ?? ''), sha.slice(HAND.length)) }
					: builds.build(sha),
			old: () => builds.old(),
			keepOld: (sha, dir) => builds.keepOld(sha, dir),
			merges: (good, bad) =>
				bad.startsWith(HAND)
					? [{ sha: bad, parent: good, title: 'the build given' }]
					: builds.merges(good, bad),
			load: async (dir, scene) => {
				if (!served.has(dir)) served.set(dir, await serveDir(dir));
				const on = await open();
				const use = processorSince();
				const load = await loadScene(on, served.get(dir)!.url, scene);
				return { ...load, busy: use() };
			},
			quiet: async () => {
				for (let i = 0; i < QUIET_TRIES; i++) if ((await processorUse()) < QUIET) return true;
				return false;
			}
		});
		return night.state === 'ran' ? 0 : 1;
	} catch (e) {
		log(`the night could not be written down: ${(e as Error).stack ?? String(e)}`);
		return 1;
	} finally {
		await (browser as Browser | null)?.close().catch(() => {});
		for (const s of served.values()) await s.close();
	}
}

// Nothing the run waits on may keep the PC busy into the day.
setTimeout(() => process.exit(1), HARD_STOP_MS).unref();
process.exit(await main(process.argv.slice(2)));
