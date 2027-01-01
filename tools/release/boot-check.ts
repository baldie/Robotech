// The release boot check (spec §4): load a build in headless Chromium with
// software WebGL, wait until the game says it is drawing, fly for a while, and
// fail on page errors, as a desktop window flown on the wheel and keys. On
// demand it also runs as a phone (#1430; devices.ts: touch, high DPR),
// launched by a tap and flown by two thumbs, its touch controls inside the
// screen and clear of each other. The phone is off by default (David,
// 2026-12-14): only `--profile phone|all` or PHONE_CHECKS=1 runs it, so the
// release gate never does.
//
//   npm run release:boot-check -- <url> [--profile desktop|phone|all]
// Reads VERCEL_AUTOMATION_BYPASS_SECRET (deployment URLs sit behind Vercel
// Authentication) and BOOT_READY_TIMEOUT_MS / BOOT_FLIGHT_MS from the env.
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from 'playwright';
import { readTouchControls, touchLayoutProblems } from '../visual/touchLayout.ts';
import { launchChromium } from './chromium.ts';
import { diagnoseUrl, unexpectedErrors } from './console.ts';
import { checkFlight, type Helm } from './flight-check.ts';
import { frameCount, passIntro, pollFrames, waitForFrames } from './frames.ts';
import { PROBE_TIMEOUT_MS, flightWait } from './intro-wait.ts';
import { defaultProfiles, parseProfile, profileOptions, type Profile } from './devices.ts';
import { Fingers } from './touch.ts';
import { answerRelay } from './relay.ts';
import { PageTrace } from './stall.ts';

export { CHROMIUM_ARGS } from './chromium.ts';

export type BootResult =
	{ ok: true; frames: number } | { ok: false; reason: string; errors: string[] };

export interface BootOptions {
	bypass?: string | undefined;
	readyTimeoutMs?: number | undefined;
	flightMs?: number | undefined;
	/** Which devices to boot as, in order (#1430). Default: the desktop alone, or both with PHONE_CHECKS=1. */
	profiles?: readonly Profile[] | undefined;
}

const MIN_FRAMES = 30;
/** How long the speed has to fall once the throttle eases off; a slow renderer gets flightWait's frames. */
const EASE_OFF_MS = 10_000;

export async function bootCheck(url: string, opts: BootOptions = {}): Promise<BootResult> {
	const profiles = opts.profiles ?? defaultProfiles();
	const browser = await launchChromium();
	try {
		let frames = 0;
		for (const profile of profiles) {
			const result = await bootOne(browser, url, profile, opts);
			// The desktop's reasons read as before; a phone's say it was the phone.
			if (!result.ok)
				return profile === 'desktop' ? result : { ...result, reason: `phone: ${result.reason}` };
			frames += result.frames;
		}
		return { ok: true, frames };
	} finally {
		await browser.close();
	}
}

/** Where the phone's two thumbs land and slide to, as fractions of the view (#1430). */
export const PHONE_THUMBS = {
	/** The steering finger: lands on the right half, which aims (#2054), slides left (a left turn). */
	steer: { from: { x: 0.7, y: 0.55 }, to: { x: 0.52, y: 0.55 } },
	/** The throttle lever: lands on the left half, slides up (open, short of boost), then back past its start (shut). */
	lever: { from: { x: 0.3, y: 0.6 }, to: { x: 0.3, y: 0.51 }, back: { x: 0.3, y: 0.69 } }
};

async function bootOne(
	browser: Browser,
	url: string,
	profile: Profile,
	opts: BootOptions
): Promise<BootResult> {
	const readyTimeout = opts.readyTimeoutMs ?? 120_000;
	const flightMs = opts.flightMs ?? 30_000;
	const phone = profile === 'phone';
	const errors: string[] = [];
	const fail = (reason: string): BootResult => ({
		ok: false,
		reason,
		errors: unexpectedErrors(errors)
	});
	const context = await browser.newContext({
		...profileOptions(profile),
		extraHTTPHeaders: opts.bypass
			? { 'x-vercel-protection-bypass': opts.bypass, 'x-vercel-set-bypass-cookie': 'true' }
			: {}
	});
	try {
		const page = await context.newPage();
		// A frozen page must fail the check, not hang the release job (#134).
		page.setDefaultTimeout(PROBE_TIMEOUT_MS);
		page.on('console', (m) => {
			if (m.type() === 'error') errors.push(m.text());
		});
		page.on('pageerror', (e) => errors.push(e.message));
		// The title's world list (#2258): a cold or down relay is not a broken build.
		await answerRelay(page);
		const trace = new PageTrace(page);

		try {
			await page.goto(url, { waitUntil: 'load', timeout: readyTimeout });
		} catch (e) {
			return fail(`Could not load ${url}: ${(e as Error).message.split('\n')[0]}`);
		}
		const wall = diagnoseUrl(page.url());
		if (wall) return fail(wall);

		const notReady = await waitForFrames(page, MIN_FRAMES, readyTimeout, trace);
		if (notReady) return fail(notReady);

		try {
			const intro = await passIntro(page, undefined, phone ? 'tap' : 'key');
			if (intro) return fail(intro);

			const broken = await checkFlight(
				phone ? await touchHelm(page, flightMs) : keyHelm(page, flightMs)
			);
			if (broken) return fail(broken);
			if (phone) {
				// The controls line names the device in use (ui/hud/controls.ts): a
				// touch player's reads "right thumb steers" or "Tilt to steer", a keyboard's names keys.
				const hint = (await page.locator('#controls').textContent()) ?? '';
				if (!/to steer|thumb steers/.test(hint))
					return fail(`The game did not read the phone as touch: its controls line says "${hint}"`);
				const layout = touchLayoutProblems(await readTouchControls(page));
				if (layout.length > 0) return fail(`Touch controls: ${layout.join('; ')}`);
			}
		} catch (e) {
			// A crash or a frozen page: keep the console errors gathered so far.
			return fail(`The page stopped responding: ${(e as Error).message.split('\n')[0]}`);
		}

		const unexpected = unexpectedErrors(errors);
		if (unexpected.length > 0) return fail(`${unexpected.length} console error(s)`);
		return { ok: true, frames: await frameCount(page) };
	} finally {
		await context.close();
	}
}

function readouts(page: Page) {
	return {
		speed: () => page.locator('#speed').textContent(),
		throttle: () => page.locator('#throttle').textContent(),
		until: (arrived: () => Promise<boolean>) =>
			pollFrames(page, (p) => flightWait(p, EASE_OFF_MS), arrived)
	};
}

/** The desktop's flight: the throttle on ↑/↓ (#920, #3396), a held left turn on A. */
function keyHelm(page: Page, flightMs: number): Helm {
	return {
		...readouts(page),
		lever: 'The up arrow',
		async fly() {
			await page.locator('#scene').focus();
			// Throttle is on ↑/↓ (#920, #3396; mouse wheel zooms camera): hold ↑ with a held left turn (A in Fighter, #908).
			const view = page.viewportSize();
			if (view) await page.mouse.move(view.width / 2, view.height / 2);
			await page.keyboard.down('ArrowUp');
			await page.keyboard.down('KeyA');
			const flight = await pollFrames(page, (p) => flightWait(p, flightMs));
			await page.keyboard.up('KeyA');
			await page.keyboard.up('ArrowUp');
			return flight;
		},
		async easeOff() {
			// Hold ↓ until the throttle drops from full.
			await page.keyboard.down('ArrowDown');
			await pollFrames(page, (p) => flightWait(p, 900));
			await page.keyboard.up('ArrowDown');
		}
	};
}

/**
 * The phone's flight, by touch alone (#1430): one thumb drags a left turn and
 * holds it, a second drags the throttle lever up and holds it, as a friend
 * flies with drag steering (or with tilt and no motion sensor, which falls
 * back to drag). Both stay down until the lever has been pulled back.
 */
async function touchHelm(page: Page, flightMs: number): Promise<Helm> {
	const view = page.viewportSize() ?? { width: 412, height: 839 };
	const at = (p: { x: number; y: number }) => ({ x: p.x * view.width, y: p.y * view.height });
	const fingers = await Fingers.on(page);
	let lever = 0;
	const { until, ...reads } = readouts(page);
	return {
		...reads,
		lever: 'The second finger',
		async fly() {
			const steer = await fingers.press(at(PHONE_THUMBS.steer.from));
			await fingers.drag(steer, at(PHONE_THUMBS.steer.to));
			lever = await fingers.press(at(PHONE_THUMBS.lever.from));
			await fingers.drag(lever, at(PHONE_THUMBS.lever.to));
			return pollFrames(page, (p) => flightWait(p, flightMs));
		},
		easeOff: () => fingers.drag(lever, at(PHONE_THUMBS.lever.back)),
		async until(arrived) {
			const eased = await until(arrived);
			await fingers.lift();
			return eased;
		}
	};
}

function envMs(name: string): number | undefined {
	const v = Number(process.env[name]);
	return Number.isFinite(v) && v > 0 ? v : undefined;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const args = process.argv.slice(2);
	const profileAt = args.indexOf('--profile');
	const profiles = profileAt >= 0 ? parseProfile(args[profileAt + 1] ?? '') : undefined;
	const url = args.find((a, i) => !a.startsWith('--') && (profileAt < 0 || i !== profileAt + 1));
	if (!url) {
		console.error('usage: release:boot-check <url> [--profile desktop|phone|all]');
		process.exit(2);
	}
	const result = await bootCheck(url, {
		bypass: process.env['VERCEL_AUTOMATION_BYPASS_SECRET'] || undefined,
		readyTimeoutMs: envMs('BOOT_READY_TIMEOUT_MS'),
		flightMs: envMs('BOOT_FLIGHT_MS'),
		profiles
	});
	console.log(JSON.stringify(result));
	process.exit(result.ok ? 0 : 1);
}
