// The audio smoke check (#109): load a build in headless Chromium, launch the
// way a player does, then drive the throttle, boost and mute while reading the
// master bus through window.__robotechAudio (src/ui/engineAudio.ts). A second
// page, loaded with ?engine=off, waits for the intruder's flight sound (#145)
// and listens to it alone. The catapult (#168) must have fired once in the
// launch. The battle ambience (#228) is read on its own tap under the engine,
// and a roll of the craft must whoosh. Every encoded loop and one-shot, both
// codecs, is also decoded in a blank page. It catches
// broken audio, never judges good audio; tools/release/audio-judge.ts says
// what broken means.
//
//   npm run audio:check              serves ./dist on a free port (run `npm run build` first)
//   npm run audio:check -- <url>     checks a running build
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { serveDir } from '../visual/serve.ts';
import { CHROMIUM_ARGS } from './boot-check.ts';
import {
	KICK_SPAN_S,
	intruderUrl,
	judgeAudio,
	type AudioMeasurements,
	type Decoded,
	type Level,
	type Phase
} from './audio-judge.ts';
import { passIntro, waitForFrames } from './frames.ts';
import { SFX_ONESHOTS } from '../audio/sfx-loops.ts';

const loopsFile = resolve(import.meta.dirname, '../../assets/audio/sfx/loops.json');
/** Spool (0.18 s) and parameter glide, three times over, with room for a slow software renderer. */
const SETTLE_MS = 800;
/** How long each phase is listened to. */
const LISTEN_MS = 1000;
const STEP_TIMEOUT_MS = 20_000;
/** How long the whoosh's tap is held past its start: it is loudest 0.2-0.4 s in (#228). */
const WHOOSH_SPAN_S = 0.8;
/**
 * The intruder appears 12 s into free flight (core/mission/sequencer), about
 * 500 m ahead. Room for a slow software renderer, whose game clock can run
 * well behind the wall clock.
 */
const INTRUDER_TIMEOUT_MS = 60_000;

/** What src/ui/engineAudio.ts puts on window; restated because tools have no DOM types. */
interface Probe {
	files: Record<string, string>;
	state(): string;
	codec(): string | null;
	params(): Phase['params'];
	level(layer?: 'ambience' | 'whoosh'): Level | null;
	catapults(): number;
	whooshes?(): { count: number; gain: number };
	holdPeak(layer?: 'whoosh'): Promise<boolean>;
	heldPeak(layer?: 'whoosh'): (Level & NonNullable<Phase['held']>) | null;
}
type Win = { __robotechAudio?: Probe };
interface OfflineGlobal {
	OfflineAudioContext: new (
		channels: number,
		length: number,
		rate: number
	) => {
		decodeAudioData(data: ArrayBuffer): Promise<{
			duration: number;
			numberOfChannels: number;
			getChannelData(channel: number): Float32Array;
		}>;
	};
}

/** Listens to the master bus for `ms` and folds the windows into one level. */
/** Folds a phase's analyser windows into one level. */
function fold(levels: (Level | null)[]): Level {
	const got = levels.filter((l): l is Level => l !== null);
	return {
		rms: Math.sqrt(got.reduce((a, l) => a + l.rms * l.rms, 0) / Math.max(1, got.length)),
		peak: Math.max(0, ...got.map((l) => l.peak)),
		finite: got.length > 0 && got.every((l) => l.finite)
	};
}

/** Listens to the master bus (or `layer`'s own tap, #228) for `ms` and folds the windows into one level. */
async function listen(page: Page, ms: number, layer?: 'ambience'): Promise<Phase> {
	const { levels, params } = await page.evaluate(
		async ([ms, layer]) => {
			const probe = (globalThis as unknown as Win).__robotechAudio!;
			const levels: (Level | null)[] = [];
			const end = performance.now() + ms;
			do {
				levels.push(probe.level(layer));
				await new Promise((r) => setTimeout(r, 40));
			} while (performance.now() < end);
			return { levels, params: probe.params() };
		},
		[ms, layer] as const
	);
	return { level: fold(levels), params };
}

/** Rolls the mouse wheel (#123) from the canvas centre, where it holds no turn. */
async function throttleTo(page: Page, direction: 'up' | 'down', text: string): Promise<void> {
	await page.locator('#scene').focus();
	const view = page.viewportSize();
	if (view) await page.mouse.move(view.width / 2, view.height / 2);
	// 5% a click: 25 clicks cross the whole range from anywhere.
	for (let i = 0; i < 25; i++) await page.mouse.wheel(0, direction === 'up' ? -100 : 100);
	// A string, not a function: tools have no DOM types.
	await page.waitForFunction(
		`document.querySelector('#throttle')?.textContent === ${JSON.stringify(text)}`,
		null,
		{ timeout: STEP_TIMEOUT_MS }
	);
}

/**
 * Decodes every encoded loop in a blank page of the same browser, away from
 * the game's busy main thread, and measures each whole file.
 */
async function decodeAll(
	context: BrowserContext,
	base: string,
	files: Record<string, string>
): Promise<Record<string, Decoded>> {
	const blank = await context.newPage();
	try {
		const out: Record<string, Decoded> = {};
		for (const [name, url] of Object.entries(files)) {
			const response = await context.request.get(new URL(url, base).href);
			if (!response.ok()) {
				out[name] = { error: `HTTP ${response.status()}` };
				continue;
			}
			const bytes = (await response.body()).toString('base64');
			out[name] = await blank.evaluate(async (b64) => {
				try {
					const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
					const { OfflineAudioContext: Offline } = globalThis as unknown as OfflineGlobal;
					const buffer = await new Offline(2, 1, 48_000).decodeAudioData(data.buffer);
					let peak = 0,
						sum = 0,
						n = 0;
					for (let c = 0; c < buffer.numberOfChannels; c++) {
						for (const x of buffer.getChannelData(c)) {
							peak = Math.max(peak, Math.abs(x));
							sum += x * x;
							n++;
						}
					}
					return {
						duration: buffer.duration,
						channels: buffer.numberOfChannels,
						peak,
						rms: Math.sqrt(sum / n)
					};
				} catch (e) {
					return { error: String(e) };
				}
			}, bytes);
		}
		return out;
	} finally {
		await blank.close();
	}
}

/**
 * Measures a page that is already in free flight after the launch press, with
 * the throttle anywhere. Leaves it unmuted with the throttle at idle.
 */
export async function measureAudio(page: Page): Promise<AudioMeasurements> {
	const probe = (fn: string) =>
		page.evaluate(`globalThis.__robotechAudio?.${fn}`) as Promise<unknown>;
	const state = String(await probe('state()'));
	await page
		.waitForFunction('globalThis.__robotechAudio?.codec() != null', null, {
			timeout: STEP_TIMEOUT_MS
		})
		.catch(() => {});
	const codec = (await probe('codec()')) as string | null;
	await probe('level()'); // the first read makes the analyser; let it fill
	const search = new URL(page.url()).searchParams;
	const on = (key: string) => search.get(key)?.trim().toLowerCase() !== 'off';
	if (on('ambience')) await probe("level('ambience')");

	const files = (await probe('files')) as Record<string, string> | undefined;
	// The launch is over: the catapult fired on its stroke, once (#168).
	const catapults = (await probe('catapults?.()')) as number | undefined;

	await throttleTo(page, 'up', '100%');
	await page.waitForTimeout(SETTLE_MS);
	const full = await listen(page, LISTEN_MS);

	await page.keyboard.down('ShiftLeft');
	await page.waitForTimeout(SETTLE_MS);
	const boost = await listen(page, LISTEN_MS);
	await page.keyboard.up('ShiftLeft');

	await throttleTo(page, 'down', '0%');
	await page.waitForTimeout(SETTLE_MS);
	const idle = await listen(page, LISTEN_MS);

	// The battle under the engine (#228), on its own tap: long since faded up.
	const ambience = on('ambience') ? await listen(page, LISTEN_MS, 'ambience') : undefined;
	// A hard roll whooshes (#228). The bus is listened to through it, and the
	// whoosh's own tap is held on the audio thread: the rush is short, and a
	// slow software renderer's 43 ms analyser windows can miss it (#238 review).
	let roll: Phase | undefined;
	let whooshes: { count: number; gain: number } | undefined;
	if (on('whoosh')) {
		const held = (await page
			.evaluate("globalThis.__robotechAudio.holdPeak?.('whoosh')")
			.catch(() => false)) as boolean;
		await page.locator('#scene').focus();
		await page.keyboard.down('KeyD');
		// Listen from the whoosh's start, not the key's: a slow software renderer
		// can take a few frames to roll past the trigger, and the rush is short.
		await page
			.waitForFunction('(globalThis.__robotechAudio?.whooshes?.().count ?? 0) > 0', null, {
				timeout: STEP_TIMEOUT_MS
			})
			.catch(() => {});
		const heard = (await probe("heldPeak('whoosh')?.to")) as number | undefined;
		roll = await listen(page, LISTEN_MS / 2);
		await page.keyboard.up('KeyD');
		if (held && heard !== undefined) {
			// Through the loud part of the rush (0.2-0.4 s in) and past it.
			const covered = await page
				.waitForFunction(
					`(globalThis.__robotechAudio.heldPeak('whoosh')?.to ?? 0) >= ${heard + WHOOSH_SPAN_S}`,
					null,
					{ timeout: STEP_TIMEOUT_MS, polling: 100 }
				)
				.then(
					() => true,
					() => false
				);
			const tap = covered ? ((await probe("heldPeak('whoosh')")) as Level | null) : null;
			roll = {
				...roll,
				tap: tap
					? { rms: tap.rms, peak: tap.peak, finite: tap.finite }
					: { rms: 0, peak: 0, finite: true }
			};
		}
		whooshes = (await probe('whooshes?.()')) as typeof whooshes;
	}

	// The one mute button: music and engine together (src/ui/music.ts). It
	// lives in the settings menu (#128), which pauses the run, so it is clicked
	// in place rather than through the menu: the engine keeps its level.
	const mute = () => page.locator('#music').evaluate((button: { click(): void }) => button.click());
	await mute();
	await page.waitForTimeout(SETTLE_MS / 2);
	const muted = await listen(page, LISTEN_MS / 2);
	await mute();
	await page.waitForTimeout(SETTLE_MS / 2);
	const unmuted = await listen(page, LISTEN_MS / 2);
	await page.locator('#scene').focus();

	return {
		state,
		codec,
		idle,
		full,
		boost,
		muted,
		unmuted,
		files: files ? await decodeAll(page.context(), page.url(), files) : {},
		loops: JSON.parse(await readFile(loopsFile, 'utf8')) as AudioMeasurements['loops'],
		oneShots: SFX_ONESHOTS.map((shot) => shot.name),
		...(catapults === undefined ? {} : { catapults }),
		...(ambience ? { ambience } : {}),
		...(roll ? { roll } : {}),
		...(whooshes ? { whooshes } : {})
	};
}

export type AudioResult =
	| { ok: true; ms: number; notes: string[]; measurements: AudioMeasurements }
	| {
			ok: false;
			reason: string;
			problems: string[];
			notes?: string[];
			measurements?: AudioMeasurements;
	  };

/**
 * Waits on a page in free flight for the intruder's sound to start (contact),
 * then listens; null if it never does.
 */
export async function measureIntruder(page: Page): Promise<Phase | null> {
	// Tap the bus before contact, as measureAudio does before its first phase:
	// an analyser first made once the loop is already up read silence here.
	await probeLevel(page);
	const contact = await page
		.waitForFunction('(globalThis.__robotechAudio?.params()?.intruderGain ?? 0) > 1e-3', null, {
			timeout: INTRUDER_TIMEOUT_MS
		})
		.then(
			() => true,
			() => false
		);
	if (!contact) return null;
	await page.waitForTimeout(SETTLE_MS / 4);
	return listen(page, LISTEN_MS);
}

const probeLevel = (page: Page) => page.evaluate('globalThis.__robotechAudio?.level()');

/**
 * Runs the check on a page in free flight; times itself, so the cost stays
 * visible. `openIntruder`, when given, launches a second page with the engine
 * off (see intruderUrl). It is opened after the engine is measured, never
 * alongside: the intruder must be caught at contact, before a craft flying
 * straight on leaves it behind, and two pages would compete for focus.
 */
export async function audioCheck(
	page: Page,
	openIntruder?: () => Promise<Page>,
	kick?: Phase | null
): Promise<AudioResult> {
	const started = Date.now();
	if (!(await page.evaluate('!!globalThis.__robotechAudio'))) {
		return { ok: false, reason: 'The build exposes no window.__robotechAudio', problems: [] };
	}
	const measurements: AudioMeasurements = {
		...(await measureAudio(page)),
		...(kick === undefined ? {} : { kick }),
		...(openIntruder ? { intruder: await measureIntruder(await openIntruder()) } : {})
	};
	const { problems, notes } = judgeAudio(measurements);
	const ms = Date.now() - started;
	return problems.length
		? {
				ok: false,
				reason: `${problems.length} audio problem(s) in ${ms} ms`,
				problems,
				notes,
				measurements
			}
		: { ok: true, ms, notes, measurements };
}

/** The deck beat is 4 s of game time, which a slow software renderer stretches. */
const KICK_TIMEOUT_MS = 90_000;

/**
 * Listens through the catapult stroke (#168): the one-shot over the jet and
 * the full burner, the loudest the bus gets. A slow software renderer can
 * hold the main thread for over a second, so the analyser's 43 ms windows
 * would miss the hit; the probe holds the peak on the audio thread instead.
 * Armed straight after the launch press, a whole deck beat before the kick;
 * read once the hold reaches KICK_SPAN_S past it. Null if the kick never
 * came or the hold could not be armed.
 */
export async function listenKick(page: Page): Promise<Phase | null> {
	const armed = await page
		.waitForFunction("globalThis.__robotechAudio?.state() === 'running'", null, {
			timeout: STEP_TIMEOUT_MS
		})
		.then(() => page.evaluate('globalThis.__robotechAudio.holdPeak()') as Promise<boolean>)
		.catch(() => false);
	if (!armed) return null;
	const done = await page
		.waitForFunction(
			`(() => {
				const h = globalThis.__robotechAudio.heldPeak();
				return h && h.kickAt !== null && h.to >= h.kickAt + ${KICK_SPAN_S};
			})()`,
			null,
			{ timeout: KICK_TIMEOUT_MS, polling: 100 }
		)
		.then(
			() => true,
			() => false
		);
	if (!done) return null;
	const held = (await page.evaluate('globalThis.__robotechAudio.heldPeak()')) as ReturnType<
		Probe['heldPeak']
	>;
	if (!held) return null;
	const params = (await page.evaluate('globalThis.__robotechAudio.params()')) as Phase['params'];
	const { peak, rms, finite, from, to, kickAt } = held;
	return { level: { peak, rms, finite }, params, held: { from, to, kickAt } };
}

/**
 * Loads `url`, waits for the game to draw, launches with one press and waits
 * for free flight. With `kick`, listens to the catapult stroke on the way and
 * returns it: null if it never came, undefined if there was no intro to hear.
 */
export async function launch(
	page: Page,
	url: string,
	kick = false
): Promise<Phase | null | undefined> {
	await page.goto(url, { waitUntil: 'load' });
	let heard: Phase | null | undefined;
	const failed =
		(await waitForFrames(page, 30, 120_000)) ??
		(await passIntro(page, kick ? async () => void (heard = await listenKick(page)) : undefined));
	if (failed) throw new Error(failed);
	return heard;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	// A URL checks that build; nothing, or only a query such as `?engine=12`,
	// serves ./dist with it.
	const arg = process.argv[2] ?? '';
	const given = /^https?:/.test(arg) ? arg : null;
	const served = given ? null : await serveDir(resolve(import.meta.dirname, '../../dist'));
	const browser = await chromium.launch({ args: CHROMIUM_ARGS });
	let result: AudioResult;
	try {
		const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
		const page = await context.newPage();
		const url = given ?? served!.url + arg;
		// The intro's stroke is listened to on the way (#168 review); ?intro=0 has none.
		const kick = await launch(page, url, true);
		const alone = intruderUrl(url);
		result = await audioCheck(
			page,
			alone
				? async () => {
						await page.close();
						const second = await context.newPage();
						await launch(second, alone);
						return second;
					}
				: undefined,
			kick
		);
	} catch (e) {
		result = { ok: false, reason: (e as Error).message.split('\n')[0]!, problems: [] };
	} finally {
		await browser.close();
		await served?.close();
	}
	console.log(JSON.stringify(result, null, 2));
	process.exit(result.ok ? 0 : 1);
}
