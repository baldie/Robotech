// The release boot check (spec §4): load a build in headless Chromium with
// software WebGL, wait until the game says it is drawing, fly for a while, and
// fail on page errors.
//
//   npm run release:boot-check -- <url>
// Reads VERCEL_AUTOMATION_BYPASS_SECRET (deployment URLs sit behind Vercel
// Authentication) and BOOT_READY_TIMEOUT_MS / BOOT_FLIGHT_MS from the env.
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { diagnoseUrl, unexpectedErrors } from './console.ts';
import { introWait } from './intro-wait.ts';

export type BootResult =
	{ ok: true; frames: number } | { ok: false; reason: string; errors: string[] };

export interface BootOptions {
	bypass?: string | undefined;
	readyTimeoutMs?: number | undefined;
	flightMs?: number | undefined;
}

/** Chromium no longer falls back to software WebGL by itself. */
export const CHROMIUM_ARGS = [
	'--use-gl=angle',
	'--use-angle=swiftshader-webgl',
	'--enable-unsafe-swiftshader'
];
const MIN_FRAMES = 30;
/** What src/ui/ready.ts puts on window; restated because tools have no DOM types. */
interface ReadyFlags {
	__robotechReady?: boolean;
	__robotechFrames?: number;
}

export async function bootCheck(url: string, opts: BootOptions = {}): Promise<BootResult> {
	const readyTimeout = opts.readyTimeoutMs ?? 120_000;
	const flightMs = opts.flightMs ?? 30_000;
	const errors: string[] = [];
	const fail = (reason: string): BootResult => ({
		ok: false,
		reason,
		errors: unexpectedErrors(errors)
	});
	const browser = await chromium.launch({ args: CHROMIUM_ARGS });
	try {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 720 },
			extraHTTPHeaders: opts.bypass
				? { 'x-vercel-protection-bypass': opts.bypass, 'x-vercel-set-bypass-cookie': 'true' }
				: {}
		});
		const page = await context.newPage();
		page.on('console', (m) => {
			if (m.type() === 'error') errors.push(m.text());
		});
		page.on('pageerror', (e) => errors.push(e.message));

		try {
			await page.goto(url, { waitUntil: 'load', timeout: readyTimeout });
		} catch (e) {
			return fail(`Could not load ${url}: ${(e as Error).message.split('\n')[0]}`);
		}
		const wall = diagnoseUrl(page.url());
		if (wall) return fail(wall);

		try {
			await page.waitForFunction(
				(min) => {
					const g = globalThis as ReadyFlags;
					return g.__robotechReady === true && (g.__robotechFrames ?? 0) >= min;
				},
				MIN_FRAMES,
				{ timeout: readyTimeout }
			);
		} catch {
			const status = await page
				.locator('#loading')
				.textContent()
				.catch(() => null);
			return fail(
				`The game did not report ${MIN_FRAMES} rendered frames within ${readyTimeout / 1000}s` +
					(status ? ` (loading line: "${status}")` : '')
			);
		}

		// The launch intro is the default opening (#65): launch the way a friend
		// does, with one press, and wait out the deck shot and the catapult, so
		// the gate covers the path players take. A build without the intro
		// (?intro=0) has no overlay and goes straight to flight.
		if ((await page.locator('#intro').count()) > 0) {
			const count = (): Promise<number> =>
				page.evaluate(() => (globalThis as ReadyFlags).__robotechFrames ?? 0);
			const inFlight = (): Promise<boolean> =>
				// A string, not a function: tools have no DOM types.
				page.evaluate("document.body.dataset.intro === 'flight'") as Promise<boolean>;
			await page.keyboard.press('Space');
			const start = Date.now();
			const first = await count();
			let seen = first;
			let lastFrameAt = start;
			// Frames, not just seconds: see intro-wait.ts (#130).
			for (;;) {
				if (await inFlight()) break;
				const now = Date.now();
				const n = await count();
				if (n !== seen) {
					seen = n;
					lastFrameAt = now;
				}
				const progress = {
					elapsedMs: now - start,
					frames: n - first,
					msSinceLastFrame: now - lastFrameAt
				};
				if (introWait(progress) === 'fail') {
					return fail(
						`The launch intro did not reach free flight: ${(progress.elapsedMs / 1000).toFixed(0)}s and ` +
							`${progress.frames} frames after the launch press` +
							(progress.msSinceLastFrame > 5_000
								? `, no new frame for ${(progress.msSinceLastFrame / 1000).toFixed(0)}s`
								: '')
					);
				}
				await page.waitForTimeout(250);
			}
		}

		const frames = (): Promise<number> =>
			page.evaluate(() => (globalThis as ReadyFlags).__robotechFrames ?? 0);
		const before = await frames();
		await page.locator('#scene').focus();
		// The readout comes from the flight step, so a frozen one means the
		// simulation stopped taking input even if frames still render.
		const speedBefore = await page.locator('#speed').textContent();
		// Throttle is on the mouse wheel (#123): open it up from the centre of the
		// canvas, where the mouse holds no turn, then fly a held left turn.
		const view = page.viewportSize();
		if (view) await page.mouse.move(view.width / 2, view.height / 2);
		for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -100);
		await page.keyboard.down('ArrowLeft');
		await page.waitForTimeout(flightMs);
		await page.keyboard.up('ArrowLeft');
		const after = await frames();
		if (after - before < MIN_FRAMES) {
			return fail(`Rendering stalled in flight: ${after - before} frames in ${flightMs / 1000}s`);
		}
		const throttle = await page.locator('#throttle').textContent();
		if (throttle === '50%') return fail('The mouse wheel did not move the throttle off 50%');
		const speedAfter = await page.locator('#speed').textContent();
		if (speedAfter === speedBefore) {
			return fail(
				`Speed stayed at ${speedBefore} m/s with the throttle open: the flight step is not running`
			);
		}

		const unexpected = unexpectedErrors(errors);
		if (unexpected.length > 0) return fail(`${unexpected.length} console error(s)`);
		return { ok: true, frames: after };
	} finally {
		await browser.close();
	}
}

function envMs(name: string): number | undefined {
	const v = Number(process.env[name]);
	return Number.isFinite(v) && v > 0 ? v : undefined;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const url = process.argv[2];
	if (!url) {
		console.error('usage: release:boot-check <url>');
		process.exit(2);
	}
	const result = await bootCheck(url, {
		bypass: process.env['VERCEL_AUTOMATION_BYPASS_SECRET'] || undefined,
		readyTimeoutMs: envMs('BOOT_READY_TIMEOUT_MS'),
		flightMs: envMs('BOOT_FLIGHT_MS')
	});
	console.log(JSON.stringify(result));
	process.exit(result.ok ? 0 : 1);
}
