/**
 * The on-device frame capture's recorder (#1993, Mach's first phone task,
 * playbook §5). It rides the frame probe (render/perfProbe, `?perf=on`, its own
 * chunk): the probe hands it each frame's interval, CPU split, GPU time and
 * counts, and main.ts hands it each step's run clock and `RunStep`.
 *
 * Render only reads: it observes frames and core events and never steps or
 * changes the run. Its own cost stays off the frames it measures: the frames go
 * into typed arrays allocated once at `start()`, nothing touches the DOM while
 * it records, a frame allocates only when it is one of the worst hitches so
 * far, and every number is worked out after `stop()` (render/captureSummary).
 */
import { HITCHES, missedVsyncs, type CaptureFrames, type Hitch } from './captureSummary';
import type { PerfFrame } from './perfProbe';

/** Three minutes at 120 Hz: the recorder stops itself when full. */
export const CAPTURE_CAPACITY = 120 * 180;

/** Frames dropped after a pause or a hidden tab, so the menu closing is not counted as play. */
const SETTLE_FRAMES = 2;

export type CaptureState = 'idle' | 'recording' | 'done';

export interface FrameCapture {
	readonly state: CaptureState;
	/** Frames kept so far, and the wall-clock seconds they span. */
	readonly frames: number;
	readonly seconds: number;
	/** Clears and starts recording from the next frame. */
	start(): void;
	/** Stops and hands over what it kept (also after it filled up on its own). */
	stop(): CaptureFrames;
	/** True while the game is paused: those frames are not play and are dropped. */
	paused: boolean;
	/** Drops the next frames as a gap (the tab was hidden: its first interval is the time away). */
	gap(): void;
	/** The probe's listener: one call per frame, at its end. */
	frame(f: Readonly<PerfFrame>): void;
	/** One fixed step: the run clock after it, and the step's core events (its fields set). */
	step(clockMs: number, step: object): void;
}

/** A value that says something happened: set, true, or a non-empty list. */
function set(v: unknown): boolean {
	if (v === null || v === undefined || v === false || v === 0) return false;
	if (Array.isArray(v)) return v.length > 0;
	return true;
}

/**
 * `RunStep` fields that are a state, set on every step while it holds, and not
 * a happening (#4472). `noticed` is the level an Invid sees the pilot at; a
 * `held` step is the biome card holding the run; a `barrage` record is the
 * zone, which only its `siren` edge makes an event. Tagging them named a cause
 * that was not there (#4026, #3414).
 */
const STATE_FIELDS: ReadonlySet<string> = new Set(['noticed', 'held', 'full']);

/** Sub-fields of a record that are states: the record is an event only through the others. */
const STATE_PARTS: Readonly<Record<string, ReadonlySet<string>>> = {
	foot: new Set(['aboard']),
	drive: new Set(['bike']),
	barrage: new Set(['inZone', 'at', 'radius', 'warn', 'left'])
};

/**
 * A driving step's continuous readings (drive/drive `DriveEvent`): `slide` is
 * set on every step the machine is under the pilot, so a record holding only
 * these says nothing happened.
 */
const DRIVE_READINGS: ReadonlySet<string> = new Set(['slide', 'loose', 'brake', 'scrape', 'skid']);

/** A `DriveEvent` says something happened only through fields beyond its readings. */
function driveHappened(v: unknown): boolean {
	if (!v || typeof v !== 'object') return false;
	const rest: Record<string, unknown> = {};
	for (const k in v) if (!DRIVE_READINGS.has(k)) rest[k] = (v as Record<string, unknown>)[k];
	return happened(rest);
}

/** The `RunStep` fields that say something happened this step. */
export function eventKeys(step: object): string[] {
	const out: string[] = [];
	const fields = step as Record<string, unknown>;
	for (const key in fields) {
		if (key === 'run' || STATE_FIELDS.has(key)) continue;
		const v = fields[key];
		if (key === 'bolted') {
			if (driveHappened(v)) out.push(key);
			continue;
		}
		const states = STATE_PARTS[key];
		if (states && v && typeof v === 'object' && !Array.isArray(v)) {
			const rest: Record<string, unknown> = {};
			for (const k in v) if (!states.has(k)) rest[k] = (v as Record<string, unknown>)[k];
			if (key === 'drive' && !driveHappened(rest.step)) delete rest.step;
			if (happened(rest)) out.push(key);
		} else if (happened(v)) out.push(key);
	}
	return out;
}

/**
 * A field of a `RunStep` that says something happened. A record counts when
 * any of its own fields is set: the gun's `{ shots: [], events: [] }` on a
 * step that fired nothing does not.
 */
export function happened(v: unknown): boolean {
	if (!set(v)) return false;
	if (typeof v !== 'object' || Array.isArray(v)) return true;
	const fields = v as Record<string, unknown>;
	for (const key in fields) if (set(fields[key])) return true;
	return false;
}

export function createFrameCapture(capacity = CAPTURE_CAPACITY): FrameCapture {
	let intervalMs = new Float32Array(0);
	let loopMs = new Float32Array(0);
	let renderMs = new Float32Array(0);
	let gpuMs = new Float32Array(0);
	let drawCalls = new Float32Array(0);
	let activeMeshes = new Float32Array(0);
	let count = 0;
	let total = 0;
	let gaps = 0;
	let settle = 0;
	let hitches: Hitch[] = [];
	let state: CaptureState = 'idle';
	// This frame's events and clock, and the last frame's: a long interval is
	// measured at the start of the frame after the one that ran long.
	let events = new Set<string>();
	let prevEvents = new Set<string>();
	let clock: number | null = null;
	let prevClock: number | null = null;
	// CPU ms of this frame's loop and render, and the last frame's: the hitch's own.
	let loop = Number.NaN;
	let rend = Number.NaN;
	let prevLoop = Number.NaN;
	let prevRend = Number.NaN;

	const frames = (): CaptureFrames => ({
		intervalMs,
		loopMs,
		renderMs,
		gpuMs,
		drawCalls,
		activeMeshes,
		count,
		hitches: [...hitches],
		gaps
	});

	const roll = () => {
		const spare = prevEvents;
		prevEvents = events;
		events = spare;
		events.clear();
		prevClock = clock;
		prevLoop = loop;
		prevRend = rend;
	};

	const capture: FrameCapture = {
		paused: false,
		get state() {
			return state;
		},
		get frames() {
			return count;
		},
		get seconds() {
			return total / 1000;
		},
		start() {
			if (intervalMs.length !== capacity) {
				intervalMs = new Float32Array(capacity);
				loopMs = new Float32Array(capacity);
				renderMs = new Float32Array(capacity);
				gpuMs = new Float32Array(capacity);
				drawCalls = new Float32Array(capacity);
				activeMeshes = new Float32Array(capacity);
			}
			count = total = gaps = 0;
			hitches = [];
			events.clear();
			prevEvents.clear();
			clock = prevClock = null;
			loop = rend = prevLoop = prevRend = Number.NaN;
			// The press that started it came from the menu: the first frames are the menu closing.
			settle = SETTLE_FRAMES;
			state = 'recording';
		},
		stop() {
			if (state === 'recording') state = 'done';
			return frames();
		},
		gap() {
			if (state !== 'recording') return;
			if (settle === 0) gaps++;
			settle = SETTLE_FRAMES;
		},
		frame(f) {
			if (state !== 'recording') return;
			loop = f.loopMs;
			rend = f.renderMs;
			if (capture.paused) {
				capture.gap();
				roll();
				return;
			}
			if (settle > 0 || !(f.intervalMs > 0)) {
				settle = Math.max(0, settle - 1);
				roll();
				return;
			}
			const i = count++;
			intervalMs[i] = f.intervalMs;
			loopMs[i] = f.loopMs;
			renderMs[i] = f.renderMs;
			gpuMs[i] = f.gpuMs;
			drawCalls[i] = f.drawCalls;
			activeMeshes[i] = f.activeMeshes;
			total += f.intervalMs;
			// A missed vsync is a hitch; only the worst few are kept, so a smooth frame allocates nothing.
			if (missedVsyncs(f.intervalMs) > 0) {
				let least = -1;
				if (hitches.length >= HITCHES) {
					least = 0;
					for (let h = 1; h < hitches.length; h++)
						if (hitches[h]!.ms < hitches[least]!.ms) least = h;
				}
				if (least < 0 || hitches[least]!.ms < f.intervalMs) {
					const hitch: Hitch = {
						ms: f.intervalMs,
						clockMs: prevClock,
						events: [...prevEvents].join(' '),
						stepMs: Number.isNaN(prevLoop) ? null : Math.max(0, prevLoop - prevRend),
						renderMs: Number.isNaN(prevRend) ? null : prevRend
					};
					if (least < 0) hitches.push(hitch);
					else hitches[least] = hitch;
				}
			}
			roll();
			if (count >= capacity) state = 'done';
		},
		step(clockMs, step) {
			if (state !== 'recording') return;
			clock = Math.round(clockMs);
			for (const key of eventKeys(step)) events.add(key);
		}
	};
	return capture;
}
