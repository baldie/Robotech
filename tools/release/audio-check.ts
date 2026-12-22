// The audio smoke check (#109): load a build in headless Chromium, launch the
// way a player does, then drive the throttle, boost and mute while reading the
// master bus through window.__robotechAudio (src/ui/engineAudio.ts). A second
// page, loaded with ?engine=off, waits for the intruder's flight sound (#145)
// and listens to it alone. The catapult (#168) must have fired once in the
// launch. The battle ambience (#228) is read on its own tap under the engine,
// and a roll of the craft must not whoosh (#1382); a page started low in a city
// street boosts past its walls, and that fly-by must whoosh, at FLYBY_GAIN. The shield's hit (#241), on its own
// context and probe (window.__robotechShield), must run after the launch press;
// a third page, started on a close pass that grazes the hull, must hear a hit
// and a mute that silences it. David's film clips (#310) ride the engine's bus:
// the SDF-1's alarm must sound once on the deck (twice running, #390) and
// boost must play the afterburner's ignition. Every encoded loop and
// one-shot, both codecs, is also decoded in a blank page, the sounds the
// game loads only in the city among them (#570). A last page, opened on foot
// in the stereo's shop with the disc in hand (#993, `?repairpose=stereo`),
// presses Use and holds the master through the insert click: it must reach
// the ear at its own level, not swallowed by the walls. It catches
// broken audio, never judges good audio; tools/release/audio-judge.ts says
// what broken means.
//
//   npm run audio:check              serves ./dist on a free port (run `npm run build` first)
//   npm run audio:check -- <url>     checks a running build
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserContext, Page } from 'playwright';
import { serveDir } from '../visual/serve.ts';
import { launchChromium } from './chromium.ts';
import {
	KICK_SPAN_S,
	flybyUrl,
	insertUrl,
	type FlybyMeasurements,
	intruderUrl,
	judgeAudio,
	type InsertMeasurements,
	shieldUrl,
	type AudioMeasurements,
	type Decoded,
	type Level,
	type Phase,
	type ShieldMeasurements
} from './audio-judge.ts';
import { passIntro, waitForFrames } from './frames.ts';
import { SFX_FILM, SFX_ONESHOTS } from '../audio/sfx-loops.ts';
import { OVERHEAT_CLIP_NAMES } from '../../src/core/audio/overheat.ts';
import { EMPTY_MISSILES_CLIP } from '../../src/core/audio/emptyMissiles.ts';
import { FLYBY_GAIN, pickWhooshLevel } from '../../src/core/audio/ambience.ts';

const loopsFile = resolve(import.meta.dirname, '../../assets/audio/sfx/loops.json');
/** Spool (0.18 s) and parameter glide, three times over, with room for a slow software renderer. */
const SETTLE_MS = 800;
/** How long each phase is listened to. */
const LISTEN_MS = 1000;
const STEP_TIMEOUT_MS = 20_000;
/** How long the whoosh's tap is held past its start: it is loudest 0.2-0.4 s in (#228). */
const WHOOSH_SPAN_S = 0.8;
/** How long the roll is held before it is listened to: the old bank whoosh fired within a frame or two (#1382). */
const ROLL_MS = 1500;
/** How long the boost down the street may take to pass a wall fast, on a slow software renderer (#1382). */
const FLYBY_TIMEOUT_MS = 60_000;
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
	/** How often each film use played (#310); absent with ?film=off. */
	film?(): { alarm: number; boost: number };
	/** The sounds the game loads only where needed (#570); absent from builds before it. */
	lazyFiles?(): Promise<Record<string, string>>;
	indoors?(): boolean | null;
	holdPeak(layer?: 'whoosh'): Promise<boolean>;
	heldPeak(layer?: 'whoosh'): (Level & NonNullable<Phase['held']>) | null;
}
type Win = { __robotechAudio?: Probe };

/**
 * Watches the shield's bus (src/ui/shieldAudio.ts ShieldProbe) from the page's
 * first moment, as an init script: the close pass grazes the hull within its
 * first frames, before a check could start listening. Every 50 ms, between
 * the frames of a slow software renderer, it reads the probe's ~0.7 s window
 * and keeps the loudest. In 'hit' mode only windows read after hit number
 * `since` count; in 'muted' mode every window does. Never part of the game.
 */
const SHIELD_WATCH = `
globalThis.__shieldWatch = { mode: 'hit', since: 0, reads: 0, peak: 0, rms: 0, finite: true };
setInterval(() => {
	const p = globalThis.__robotechShield, w = globalThis.__shieldWatch;
	const level = p?.level();
	if (!level || (w.mode === 'hit' && p.hits() <= w.since)) return;
	w.reads++;
	w.peak = Math.max(w.peak, level.peak);
	w.rms = Math.max(w.rms, level.rms);
	w.finite = w.finite && level.finite;
}, 50);
`;
/** The probe's level window: 32768 samples, 0.74 s at 44.1 kHz, with room. */
const SHIELD_WINDOW_MS = 800;
/** The one-shots the shield's own context plays (#720, #799, #989): with ?shield=off they load nothing. */
const SHIELD_BUS_SOUNDS: ReadonlySet<string> = new Set<string>([
	'shield_hit',
	...OVERHEAT_CLIP_NAMES,
	EMPTY_MISSILES_CLIP.name
]);

/** Windows read before a phase of the shield's bus is taken: well over 0.2 s. */
const SHIELD_READS = 6;
/** How long a restarted close pass may take to graze, on a slow software renderer. */
const GRAZE_TIMEOUT_MS = 60_000;
/** Restarts tried for a graze that did not come (#246 review): the muted one must be heard. */
const GRAZE_RESTARTS = 3;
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

	const engineFiles = (await probe('files')) as Record<string, string> | undefined;
	// The shield's hit (#241) has its own context and probe; ?shield=off has neither.
	const fromShield = on('shield') ? await shieldState(page) : undefined;
	const shield = fromShield?.shield;
	// The city's, the car alarms', glass, footsteps and doors (#570): loaded only
	// where they play, which this flight never reaches, so asked for by name.
	const lazyFiles = (await probe('lazyFiles?.()')) as Record<string, string> | undefined;
	const files = engineFiles && { ...engineFiles, ...fromShield?.files, ...lazyFiles };
	// The launch is over: the catapult fired on its stroke, once (#168).
	const catapults = (await probe('catapults?.()')) as number | undefined;
	// And the SDF-1's alarm sounded on the deck, once, twice running (#310, #390);
	// with ?intro=0 there was no deck.
	const filmOn = on('film') && (await page.evaluate('!!globalThis.__robotechAudio?.film'));
	const deck = search.get('intro') !== '0';
	const alarms = filmOn && deck ? ((await probe('film().alarm')) as number) : null;

	await throttleTo(page, 'up', '100%');
	await page.waitForTimeout(SETTLE_MS);
	const full = await listen(page, LISTEN_MS);

	await page.keyboard.down('ShiftLeft');
	await page.waitForTimeout(SETTLE_MS);
	const boost = await listen(page, LISTEN_MS);
	await page.keyboard.up('ShiftLeft');
	// Boost lit the afterburner's ignition (#310), heard in that phase.
	const ignitions = filmOn ? ((await probe('film().boost')) as number) : 0;

	await throttleTo(page, 'down', '0%');
	await page.waitForTimeout(SETTLE_MS);
	const idle = await listen(page, LISTEN_MS);

	// The battle under the engine (#228), on its own tap: long since faded up.
	const ambience = on('ambience') ? await listen(page, LISTEN_MS, 'ambience') : undefined;
	// A hard roll no longer whooshes (#1382: the whoosh is the fly-by's now).
	// The bus is listened to through it, and the whooshes it started counted.
	let roll: Phase | undefined;
	let rollWhooshes: number | undefined;
	if (on('whoosh')) {
		const before = ((await probe('whooshes?.()')) as { count: number } | undefined)?.count;
		await page.locator('#scene').focus();
		// → rolls the fighter (#908): held long past where the old bank whoosh fired.
		await page.keyboard.down('ArrowRight');
		await page.waitForTimeout(ROLL_MS);
		roll = await listen(page, LISTEN_MS / 2);
		await page.keyboard.up('ArrowRight');
		const after = ((await probe('whooshes?.()')) as { count: number } | undefined)?.count;
		if (before !== undefined && after !== undefined) rollWhooshes = after - before;
	}

	// The Sound mute (src/ui/music.ts, #274) silences every effect. The buttons
	// live in the settings menu (#128), which pauses the run, so they are
	// clicked in place rather than through the menu: the engine keeps its level.
	const mute = () => page.locator('#sound').evaluate((button: { click(): void }) => button.click());
	await mute();
	await page.waitForTimeout(SETTLE_MS / 2);
	const muted = await listen(page, LISTEN_MS / 2);
	await mute();
	await page.waitForTimeout(SETTLE_MS / 2);
	const unmuted = await listen(page, LISTEN_MS / 2);
	// The Music mute must leave the effects playing.
	const muteMusic = () =>
		page.locator('#music').evaluate((button: { click(): void }) => button.click());
	await muteMusic();
	await page.waitForTimeout(SETTLE_MS / 2);
	const musicMuted = await listen(page, LISTEN_MS / 2);
	await muteMusic();
	await page.locator('#scene').focus();

	return {
		state,
		codec,
		idle,
		full,
		boost,
		muted,
		unmuted,
		musicMuted,
		files: files ? await decodeAll(page.context(), page.url(), files) : {},
		loops: JSON.parse(await readFile(loopsFile, 'utf8')) as AudioMeasurements['loops'],
		// ?shield=off loads no shield file and exposes no probe: nothing to decode.
		oneShots: [
			...SFX_ONESHOTS.map((shot) => shot.name).filter(
				(name) => !SHIELD_BUS_SOUNDS.has(name) || on('shield')
			),
			// David's film clips (#310), played whole; ?film=off exposes none.
			...(filmOn ? SFX_FILM : [])
		],
		...(filmOn ? { film: { alarms, ignitions } } : {}),
		...(catapults === undefined ? {} : { catapults }),
		...(ambience ? { ambience } : {}),
		...(roll ? { roll } : {}),
		...(rollWhooshes === undefined ? {} : { rollWhooshes }),
		...(shield === undefined ? {} : { shield })
	};
}

/**
 * The shield's context and decode (#241) on a page past the launch press,
 * and its files. Null if the build exposes no probe.
 */
export async function shieldState(
	page: Page
): Promise<{ shield: ShieldMeasurements | null; files: Record<string, string> }> {
	if (!(await page.evaluate('!!globalThis.__robotechShield'))) return { shield: null, files: {} };
	// The context resumes asynchronously after the press, as the engine's does (listenKick).
	await page
		.waitForFunction("globalThis.__robotechShield.state() === 'running'", null, {
			timeout: STEP_TIMEOUT_MS
		})
		.catch(() => {});
	const state = String(await page.evaluate('globalThis.__robotechShield.state()'));
	await page
		.waitForFunction('globalThis.__robotechShield.codec() != null', null, {
			timeout: STEP_TIMEOUT_MS
		})
		.catch(() => {});
	const codec = (await page.evaluate('globalThis.__robotechShield.codec()')) as string | null;
	const files = (await page.evaluate('globalThis.__robotechShield.files')) as Record<
		string,
		string
	>;
	return { shield: { state, codec }, files };
}

/** Waits for `n` more windows of the watched shield bus, then reads the loudest so far. */
async function watched(page: Page, n: number): Promise<Level> {
	const from = (await page.evaluate('globalThis.__shieldWatch.reads')) as number;
	await page
		.waitForFunction(`globalThis.__shieldWatch.reads >= ${from + n}`, null, {
			timeout: STEP_TIMEOUT_MS,
			polling: 100
		})
		.catch(() => {});
	const { peak, rms, finite } = (await page.evaluate('globalThis.__shieldWatch')) as Level;
	return { peak, rms, finite };
}

/**
 * Waits for the shield's hit count to pass `since`. If no graze comes on its
 * own, restarts the run (the Restart button), which puts the craft back on
 * the close pass to graze again and keeps the mute, up to GRAZE_RESTARTS
 * times. False if none came.
 */
async function grazed(page: Page, since: number): Promise<boolean> {
	const past = (ms: number) =>
		page
			.waitForFunction(`globalThis.__robotechShield.hits() > ${since}`, null, {
				timeout: ms,
				polling: 100
			})
			.then(
				() => true,
				() => false
			);
	if (await past(STEP_TIMEOUT_MS / 4)) return true;
	for (let i = 0; i < GRAZE_RESTARTS; i++) {
		await page.locator('#reset').evaluate((button: { click(): void }) => button.click());
		if (await past(GRAZE_TIMEOUT_MS)) return true;
	}
	return false;
}

/**
 * On a page opened by openGraze: a graze must play the hit on the shield's
 * bus, and the mute must silence it, heard through another graze if one
 * comes. Null if no hit ever played.
 */
export async function measureGraze(
	page: Page
): Promise<NonNullable<ShieldMeasurements['graze']> | null> {
	if (!(await page.evaluate('!!globalThis.__robotechShield'))) return null;
	// ?intro=0 has no launch press: any key starts the sound, as for a player.
	await page.locator('#scene').focus();
	await page.keyboard.press('KeyZ');
	if (!(await grazed(page, 0))) return null;
	const hit = await watched(page, SHIELD_READS);
	const hits = (await page.evaluate('globalThis.__robotechShield.hits()')) as number;

	const mute = () => page.locator('#sound').evaluate((button: { click(): void }) => button.click());
	// Until the music plays, its button starts it rather than muting (src/ui/music.ts).
	await page
		.waitForFunction("document.querySelector('#music')?.textContent === 'Mute music'", null, {
			timeout: STEP_TIMEOUT_MS
		})
		.catch(() => {});
	await mute();
	// Past a whole window after the mute, so no window read from here holds the
	// unmuted hit's tail (it did, on one run: #246 review).
	await page.waitForTimeout(SETTLE_MS / 2 + SHIELD_WINDOW_MS);
	// Windows read once the next hit starts: the muted bus must stay silent through it.
	const since = (await page.evaluate(`(() => {
		const n = globalThis.__robotechShield.hits();
		globalThis.__shieldWatch = { mode: 'hit', since: n, reads: 0, peak: 0, rms: 0, finite: true };
		return n;
	})()`)) as number;
	await grazed(page, since);
	const muted = await watched(page, SHIELD_READS);
	const mutedHits = ((await page.evaluate('globalThis.__robotechShield.hits()')) as number) - since;
	// Read after the muted hit: Chromium does not run an idle GainNode's glide.
	const mutedGain = (await page.evaluate('globalThis.__robotechShield.gain()')) as number | null;
	await mute();
	return { hits, hit, mutedGain, mutedHits, muted };
}

/**
 * Loads the close pass (shieldUrl) on `page` with the shield watch in place
 * from its first moment, since the spawn grazes the hull at once.
 */
export async function openGraze(page: Page, url: string): Promise<Page> {
	await page.addInitScript(SHIELD_WATCH);
	await launch(page, url);
	return page;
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

/** Seconds of the click held past its start: its tail is under -50 dB by 0.36 s, the song 0.69 s after the press. */
const INSERT_SPAN_S = 0.45;
/**
 * On a page opened low in a city street (flybyUrl, #1382): the whoosh's own
 * tap is held on the audio thread, then boost carries the fighter fast past
 * the street's walls, and the first fly-by's whoosh is read through its rush.
 * Null if no fly-by whooshed.
 */
export async function measureFlyby(page: Page): Promise<FlybyMeasurements | null> {
	const probe = (fn: string) =>
		page.evaluate(`globalThis.__robotechAudio?.${fn}`) as Promise<unknown>;
	await page
		.waitForFunction("globalThis.__robotechAudio?.state() === 'running'", null, {
			timeout: STEP_TIMEOUT_MS
		})
		.catch(() => {});
	const held = (await page
		.evaluate("globalThis.__robotechAudio.holdPeak?.('whoosh')")
		.catch(() => false)) as boolean;
	await page.locator('#scene').focus();
	await page.keyboard.down('ShiftLeft');
	const passed = await page
		.waitForFunction('(globalThis.__robotechAudio?.whooshes?.().count ?? 0) > 0', null, {
			timeout: FLYBY_TIMEOUT_MS,
			polling: 50
		})
		.then(
			() => true,
			() => false
		);
	await page.keyboard.up('ShiftLeft');
	if (!passed) return null;
	const whooshes = (await probe('whooshes()')) as FlybyMeasurements['whooshes'];
	const expectedGain = FLYBY_GAIN * (pickWhooshLevel(new URL(page.url()).search) ?? 0);
	const heard = held ? ((await probe("heldPeak('whoosh')?.to")) as number | undefined) : undefined;
	let tap: Level | null = null;
	if (heard !== undefined) {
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
		const level = covered ? ((await probe("heldPeak('whoosh')")) as Level | null) : null;
		tap = level ? { rms: level.rms, peak: level.peak, finite: level.finite } : null;
	}
	return { whooshes, expectedGain, tap };
}

/** Waited after the context runs for the click's clip to fetch and decode, as a player's walk to the stereo gives it. */
const INSERT_DECODE_MS = 3000;

/**
 * On a page opened at the boombox (insertUrl): one real Use press puts the
 * disc in, and the master bus, the ear, is held on the audio thread through
 * the click. Null if the click never played.
 */
export async function measureInsert(page: Page): Promise<InsertMeasurements | null> {
	const probe = (fn: string) =>
		page.evaluate(`globalThis.__robotechAudio?.${fn}`) as Promise<unknown>;
	await page.locator('#scene').focus();
	await page
		.waitForFunction("globalThis.__robotechAudio?.state() === 'running'", null, {
			timeout: STEP_TIMEOUT_MS
		})
		.catch(() => {});
	await page.waitForTimeout(INSERT_DECODE_MS);
	await probeLevel(page);
	const before = (await listen(page, LISTEN_MS)).level;
	if (!(await page.evaluate('globalThis.__robotechAudio.holdPeak()').catch(() => false)))
		return null;
	const indoors = ((await probe('indoors?.()')) ?? null) as boolean | null;
	await page.keyboard.press('KeyF');
	const played = await page
		.waitForFunction('(globalThis.__robotechAudio?.film?.().discInsert ?? 0) > 0', null, {
			timeout: STEP_TIMEOUT_MS,
			polling: 50
		})
		.then(
			() => true,
			() => false
		);
	if (!played) return null;
	const start = (await probe('heldPeak()?.to')) as number;
	await page
		.waitForFunction(
			`(globalThis.__robotechAudio.heldPeak()?.to ?? 0) >= ${start + INSERT_SPAN_S}`,
			null,
			{ timeout: STEP_TIMEOUT_MS, polling: 50 }
		)
		.catch(() => {});
	const held = (await probe('heldPeak()')) as Level | null;
	if (!held) return null;
	return { before, click: { peak: held.peak, rms: held.rms, finite: held.finite }, indoors };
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
	kick?: Phase | null,
	openShield?: () => Promise<Page>,
	openInsert?: () => Promise<Page>,
	openFlyby?: () => Promise<Page>
): Promise<AudioResult> {
	const started = Date.now();
	if (!(await page.evaluate('!!globalThis.__robotechAudio'))) {
		return { ok: false, reason: 'The build exposes no window.__robotechAudio', problems: [] };
	}
	const measured = await measureAudio(page);
	let measurements: AudioMeasurements = {
		...measured,
		...(kick === undefined ? {} : { kick }),
		...(openIntruder ? { intruder: await measureIntruder(await openIntruder()) } : {})
	};
	if (measured.shield && openShield) {
		measurements = {
			...measurements,
			shield: { ...measured.shield, graze: await measureGraze(await openShield()) }
		};
	}
	if (openInsert)
		measurements = { ...measurements, insert: await measureInsert(await openInsert()) };
	if (openFlyby) measurements = { ...measurements, flyby: await measureFlyby(await openFlyby()) };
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
	const browser = await launchChromium();
	let result: AudioResult;
	try {
		const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
		const page = await context.newPage();
		const url = given ?? served!.url + arg;
		// The intro's stroke is listened to on the way (#168 review); ?intro=0 has none.
		const kick = await launch(page, url, true);
		const alone = intruderUrl(url);
		const close = shieldUrl(url);
		const boombox = insertUrl(url);
		const street = flybyUrl(url);
		// One page at a time: each is closed as the next opens.
		let open = page;
		const next = async () => {
			await open.close();
			return (open = await context.newPage());
		};
		result = await audioCheck(
			page,
			alone
				? async () => {
						const second = await next();
						await launch(second, alone);
						return second;
					}
				: undefined,
			kick,
			close ? async () => openGraze(await next(), close) : undefined,
			boombox
				? async () => {
						const page = await next();
						await launch(page, boombox);
						return page;
					}
				: undefined,
			street
				? async () => {
						const page = await next();
						await launch(page, street);
						return page;
					}
				: undefined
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
