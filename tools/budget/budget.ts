// `npm run budget` (#1432): the first-play budget. The constitution's bar is a
// friend on an unknown device playing within seconds; this measures it on a
// slow phone's profile and fails when a change makes it worse.
//
// It serves `dist/` (gzipped, as the host sends it) on a port the OS picks,
// opens it in headless Chromium throttled to DevTools' "Fast 3G" with a 4x CPU
// slowdown, and records every byte on the wire until two moments: the first
// frame, and the player able to fly (the loading line gone, the launch press
// armed). It prints both, with the largest assets on the way, and exits 1 when
// a number is over `tools/budget/first-play.json`, naming the assets that grew.
//
//   npm run build && npm run budget              (measure and judge)
//   npm run budget -- --update                   (take today's numbers + 10% as the budget)
//   npm run budget -- --json out.json            (the measurement, every asset)
//
// The CPU slowdown is 4x of one reference speed, not of whatever machine this
// is: the browser is timed first and the slowdown scaled to it (cpu.ts, #3101).
// It exits 2 when it could not measure.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium, CHROMIUM_ARGS } from '../release/chromium.ts';
import { REFERENCE_MS, slowdownFor, timeCpu } from './cpu.ts';
import { serveH2 } from './serveH2.ts';
import {
	formatReport,
	judge,
	makeBudget,
	mb,
	middleRun,
	secs,
	summarize,
	type Budget,
	type Fetch,
	type Measurement
} from './judge.ts';

export const BUDGET_PATH = resolve(import.meta.dirname, 'first-play.json');

/**
 * DevTools' "Fast 3G" preset (as Chrome defines it: 1.6 Mbps down and 750 kbps
 * up at 90% goodput, 150 ms RTT times 3.75) with a 4x CPU slowdown, scaled to
 * the machine by cpu.ts: the slow phone of #1432.
 */
export const PROFILE = {
	name: 'Fast 3G (1.44 Mbps down, 562.5 ms latency) + 4x CPU',
	latency: 562.5,
	downloadThroughput: (1.6 * 1_000_000 * 0.9) / 8,
	uploadThroughput: (750 * 1000 * 0.9) / 8
} as const;

/** A first visit on Fast 3G is slow by design; past this it is broken, not slow. */
const TIMEOUT_MS = 10 * 60_000;

/** What the init script leaves on window: when each moment came, ms since navigation start. */
interface Marks {
	__budgetFirstFrame?: number;
	__budgetFly?: number;
}

/**
 * Runs in the page before any of its scripts. Polls (a cheap interval, so the
 * game's own code is untouched) for the first counted frame and for the
 * loading line's removal (src/main.ts removes it once the scene and the opening
 * biome are in, the moment the launch press is armed).
 */
const MARKS_SCRIPT = `(() => {
	performance.setResourceTimingBufferSize(10000);
	const t = setInterval(() => {
		if (window.__budgetFirstFrame === undefined && (window.__robotechFrames ?? 0) >= 1)
			window.__budgetFirstFrame = performance.now();
		if (window.__budgetFly === undefined && document.readyState !== 'loading' && !document.getElementById('loading'))
			window.__budgetFly = performance.now();
		if (window.__budgetFirstFrame !== undefined && window.__budgetFly !== undefined) clearInterval(t);
	}, 20);
})();`;

/** The CPU slowdown for this machine, timed in a browser of its own so the visit measured is a first one. */
async function measureSlowdown(): Promise<number> {
	const browser = await launchChromium();
	try {
		const ms = await timeCpu(await browser.newPage());
		const slowdown = slowdownFor(ms);
		console.log(
			`CPU: ${ms.toFixed(1)} ms on the fixed work (reference ${REFERENCE_MS} ms), so a ${slowdown.toFixed(2)}x slowdown`
		);
		return slowdown;
	} finally {
		await browser.close();
	}
}

/** The served page is HTTPS (HTTP/2, #3905) on a certificate of its own: trust that key alone. */
export async function measureFirstPlay(url: string, spki?: string): Promise<Measurement> {
	const slowdown = await measureSlowdown();
	const browser = await launchChromium(
		spki ? { args: [...CHROMIUM_ARGS, `--ignore-certificate-errors-spki-list=${spki}`] } : {}
	);
	try {
		// Phone-sized, but a desktop context otherwise: the phone path itself is
		// #1430's check, kept separate on purpose.
		const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
		await context.addInitScript(MARKS_SCRIPT);
		const page = await context.newPage();
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		const cdp = await context.newCDPSession(page);
		await cdp.send('Network.enable');
		await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
		await cdp.send('Network.emulateNetworkConditions', {
			offline: false,
			latency: PROFILE.latency,
			downloadThroughput: PROFILE.downloadThroughput,
			uploadThroughput: PROFILE.uploadThroughput
		});
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });

		// Playwright's request events include dedicated workers' fetches (the
		// mesh decoders), which the page's resource timing does not.
		const origin = new URL(url).origin;
		const pending: Promise<Fetch | null>[] = [];
		page.on('requestfinished', (req) => {
			pending.push(
				(async () => {
					const u = new URL(req.url());
					// blob: URLs (decoded textures, worker scripts) carry the page's origin but cost no network.
					if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
					if (u.origin !== origin) return null;
					const sizes = await req.sizes();
					const timing = req.timing();
					return {
						path: decodeURIComponent(u.pathname),
						bytes: sizes.responseBodySize + sizes.responseHeadersSize,
						// startTime is epoch ms; responseEnd is ms after it.
						endMs: timing.startTime + timing.responseEnd
					};
				})().catch(() => null)
			);
		});

		await page.goto(url, { waitUntil: 'commit', timeout: TIMEOUT_MS });
		try {
			await page.waitForFunction(
				() => {
					const g = globalThis as Marks;
					return g.__budgetFirstFrame !== undefined && g.__budgetFly !== undefined;
				},
				undefined,
				{ timeout: TIMEOUT_MS, polling: 250 }
			);
		} catch {
			throw new Error(
				`The game did not reach flight within ${TIMEOUT_MS / 60_000} min on ${PROFILE.name}` +
					(errors.length ? `: ${errors.join(' | ')}` : '')
			);
		}
		const marks = await page.evaluate(() => {
			const g = globalThis as Marks & { performance: { timeOrigin: number } };
			return {
				origin: g.performance.timeOrigin,
				firstFrame: g.__budgetFirstFrame!,
				fly: g.__budgetFly!
			};
		});
		const fetches = (await Promise.all(pending))
			.filter((f): f is Fetch => f !== null)
			.map((f) => ({ ...f, endMs: f.endMs - marks.origin }));
		return summarize(fetches, { firstFrameMs: marks.firstFrame, flyMs: marks.fly });
	} finally {
		await browser.close();
	}
}

export function readBudget(path = BUDGET_PATH): Budget | null {
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as Budget;
	} catch {
		return null;
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const argv = process.argv.slice(2);
	const arg = (name: string) => {
		const i = argv.indexOf(`--${name}`);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	const update = argv.includes('--update');
	const budget = readBudget();
	const served = await serveH2(arg('dist') ?? 'dist');
	let m: Measurement;
	try {
		m = await measureFirstPlay(served.url, served.spki);
		// One reading over the budget may be this run's luck: two more, and the
		// middle one is judged (#3101). The limit does not move, so growth still fails.
		if (!update && budget?.profile === PROFILE.name && !judge(m, budget).ok) {
			console.log(`Over the budget at ${secs(m.flyMs)}, ${mb(m.flyBytes)}: measuring twice more.`);
			const runs = [
				m,
				await measureFirstPlay(served.url, served.spki),
				await measureFirstPlay(served.url, served.spki)
			];
			console.log(
				`Time to fly: ${runs.map((r) => secs(r.flyMs)).join(', ')}. Judging the middle one.`
			);
			m = middleRun(runs);
		}
	} catch (e) {
		console.error(`budget: could not measure: ${(e as Error).message}`);
		process.exit(2);
	} finally {
		await served.close();
	}
	const json = arg('json');
	if (json) writeFileSync(json, JSON.stringify(m, null, '\t') + '\n');
	console.log(`First-play budget (#1432) on ${PROFILE.name}`);
	if (update) {
		const b = makeBudget(m, PROFILE.name);
		writeFileSync(BUDGET_PATH, JSON.stringify(b, null, '\t') + '\n');
		for (const line of formatReport(m, null)) console.log(line);
		console.log(`Wrote ${BUDGET_PATH}: today's numbers plus 10%.`);
		process.exit(0);
	}
	for (const line of formatReport(m, budget)) console.log(line);
	if (!budget) {
		console.log(`No budget at ${BUDGET_PATH}: run with --update to set one.`);
		process.exit(0);
	}
	if (budget.profile !== PROFILE.name) {
		console.error(`The budget was taken on "${budget.profile}": run with --update.`);
		process.exit(2);
	}
	process.exit(judge(m, budget).ok ? 0 : 1);
}
