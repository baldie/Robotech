/**
 * Send timings to Mach (#3864): what David's own devices run beside the live
 * game (core/timings/switch), in a chunk no other device downloads. It times
 * the frames (render/timingsRecorder), keeps a copy on the device as each
 * stretch closes and when the tab hides, and sends a part about every five
 * minutes (ui/timingsQueue). Nothing is drawn and nothing is said if it fails.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
// The graphics timer (a side-effect import), as render/perfProbe has it.
import '@babylonjs/core/Engines/AbstractEngine/abstractEngine.query';
import '@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery';
import '@babylonjs/core/Engines/Extensions/engine.query';
import type { Scene } from '@babylonjs/core/scene';
import {
	browserName,
	chipName,
	dayOf,
	firstFrameOf,
	isPart,
	optionWords,
	sharedOptions,
	TIMINGS,
	type Load,
	type Place,
	type PlayLook,
	type TimingsPart
} from '../core/timings/part';
import { createLoadWatch } from '../core/timings/loads';
import type { Vec3 } from '../core/math';
import type { TimingsRecorder, TimingsStore } from '../core/timings/switch';
import { isPhone } from '../render/devices/phone';
import { timeChip } from '../render/chipSpeed';
import { createSessionRecorder } from '../render/timingsRecorder';
import { captureOptions, type BootedOptions } from './captureOptions';
import { runningBuild } from './settings/build';
import { createTimingsQueue } from './timingsQueue';

/** What an earlier visit left waits this long after boot, out of the way of the loading. */
const BOOT_WAIT_MS = 15_000;
/** Hidden with less play than this in the part, it is kept on the device and goes on when the tab is back. */
const SEND_LEAST_S = 60;
/** Runs of the chip's sum at the start, untimed: its first few are slow while the browser compiles it. */
const CHIP_WARM_RUNS = 10;

/** Whether the page was in the background before `ms`, where the browser keeps note of it (Chrome's do). */
const awayBefore = (ms: number | null) =>
	performance
		.getEntriesByType('visibility-state')
		.some((e) => e.name === 'hidden' && e.startTime < (ms ?? 0));

export interface TimingsPage {
	/** `dry` records and neither keeps nor sends (tools/perf/timingsCost.ts). */
	readonly mode: 'send' | 'dry';
	readonly engine: AbstractEngine;
	readonly scene: Scene;
	readonly store: TimingsStore | null;
	/** The renderer's own name. */
	readonly renderer: string;
	/** The relay's address (core/net/host). */
	readonly relay: string;
	booted(): BootedOptions;
	look(onScreen: (at: Vec3) => boolean): PlayLook;
	place(): Place;
	/** The page opened on the title. */
	readonly titled: boolean;
	/** Nobody else is, or could be, in this world. */
	alone(): boolean;
	/** The city's seed, playing alone; else null. */
	seed(): number | null;
	/** From opening the page to the game's first frame, ms. */
	firstFrame(): number | null;
	/** The frame probe is on (`?perf=`) and owns the graphics timer. */
	readonly probed: boolean;
}

export function mountTimings(page: TimingsPage): TimingsRecorder {
	const { engine, scene } = page;
	/** Whether a point is inside the picture, as last drawn. */
	const onScreen = ({ x, y, z }: Vec3) => {
		const m = scene.getTransformMatrix().m;
		const w = x * m[3]! + y * m[7]! + z * m[11]! + m[15]!;
		return (
			w > 0 &&
			Math.abs(x * m[0]! + y * m[4]! + z * m[8]! + m[12]!) <= w &&
			Math.abs(x * m[1]! + y * m[5]! + z * m[9]! + m[13]!) <= w
		);
	};
	const recorder = createSessionRecorder(
		() => page.look(onScreen),
		() => `${engine.getRenderWidth()}x${engine.getRenderHeight()}`
	);
	const queue = createTimingsQueue({
		store: page.store,
		url: `${page.relay.replace(/^ws/, 'http')}/timings`,
		fetch: (url, init) => fetch(url, init)
	});
	const sends = page.mode === 'send';
	// Until the game's own loop says it is being played: the page may still be loading.
	recorder.idle = true;

	const build = runningBuild();
	const facts = {
		v: 1,
		id: Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
			b.toString(16).padStart(2, '0')
		).join(''),
		build: build.known && build.commit ? build.commit : 'dev',
		device: isPhone() ? 'phone' : 'pc',
		browser: browserName(navigator.userAgent),
		chip: chipName(page.renderer),
		options: optionWords(captureOptions(page.booted()))
	} as const;
	const waits = createLoadWatch({
		titled: page.titled,
		place: () => page.place(),
		hiddenBefore: awayBefore
	});
	/** The waits that ended in this part. */
	let loads: Load[] = [];
	let number = 0;
	let day = dayOf(new Date());
	/** The part still growing, as last kept. */
	let open: TimingsPart | undefined;

	const partNow = (): TimingsPart | null => {
		const timed = recorder.part();
		// Nothing played yet. The page may still be booting (a tab hidden while it loads), with nothing to ask it.
		if (!timed.stretches.length) return null;
		const dpr = Math.round(devicePixelRatio * 100) / 100;
		const part = {
			...facts,
			options: page.alone() ? facts.options : sharedOptions(facts.options),
			part: number,
			day,
			screen: `${innerWidth}x${innerHeight} at ${dpr}`,
			seed: page.seed(),
			firstFrame: firstFrameOf(page.firstFrame(), awayBefore(page.firstFrame())),
			loads,
			...timed
		};
		return isPart(part) ? part : null;
	};
	/** Copies the part to the device; `sealed` ends it there and starts the next. */
	const keep = (sealed: boolean) => {
		if (stopped) return;
		const part = partNow();
		if (part && sends) queue.keep(part);
		open = sealed ? undefined : (part ?? open);
		if (!sealed) return;
		recorder.next();
		loads = [];
		number++;
		day = dayOf(new Date());
	};
	const send = () => {
		if (sends && !stopped) void queue.send(() => open);
	};
	let stopped = false;

	// The graphics timer, on a PC only: what it costs a phone is not known, so there it is `unknown`.
	const timesGpu =
		!isPhone() && !!engine.getCaps().timerQuery && typeof engine.captureGPUFrameTime === 'function';
	if (timesGpu && !page.probed) engine.captureGPUFrameTime(true);
	const gpuMs = () => {
		const ns = timesGpu ? engine.getGPUFrameTimeCounter().current : 0;
		return ns > 0 ? ns * 1e-6 : Number.NaN;
	};

	for (let i = 0; i < CHIP_WARM_RUNS; i++) timeChip();

	let began = 0;
	let interval = 0;
	let drawing = 0;
	let drew = 0;
	const onBegin = engine.onBeginFrameObservable.add(() => {
		const now = performance.now();
		interval = began ? now - began : 0;
		began = now;
		drew = 0;
	});
	const onDraw = scene.onBeforeAnimationsObservable.add(() => (drawing = performance.now()));
	const onDrawn = scene.onAfterRenderObservable.add(() => (drew += performance.now() - drawing));
	const onEnd = engine.onEndFrameObservable.add(() => {
		// The copy is made between frames, not inside the one just timed.
		if (recorder.frame(interval, performance.now() - began, drew, gpuMs()))
			setTimeout(() => {
				const full = recorder.full;
				keep(full);
				if (full) send();
			}, 0);
		// Between frames too, so it is in no frame's work; one short run at a time.
		else if (recorder.wantsChip) setTimeout(() => recorder.chip(timeChip()), 0);
	});

	// A phone closes a hidden tab without a word: this may be the last chance.
	const onHide = () => {
		recorder.gap();
		if (document.visibilityState !== 'hidden') return;
		waits.away();
		keep(recorder.seconds >= SEND_LEAST_S);
		send();
	};
	document.addEventListener('visibilitychange', onHide);
	const boot = setTimeout(send, BOOT_WAIT_MS);

	if (!sends) (globalThis as { __robotechTimings?: unknown }).__robotechTimings = partNow;

	return {
		get idle() {
			return recorder.idle;
		},
		set idle(idle) {
			recorder.idle = idle;
		},
		get covered() {
			return recorder.covered;
		},
		set covered(covered) {
			recorder.covered = covered;
		},
		frame(frame) {
			const load = waits.frame(frame, performance.now());
			if (load && loads.length < TIMINGS.loads) loads.push(load);
		},
		step: recorder.step,
		fell: recorder.fell,
		stop() {
			stopped = true;
			clearTimeout(boot);
			document.removeEventListener('visibilitychange', onHide);
			engine.onBeginFrameObservable.remove(onBegin);
			engine.onEndFrameObservable.remove(onEnd);
			scene.onBeforeAnimationsObservable.remove(onDraw);
			scene.onAfterRenderObservable.remove(onDrawn);
			if (timesGpu && !page.probed) engine.captureGPUFrameTime(false);
			queue.stop();
		}
	};
}
