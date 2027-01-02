/**
 * A session's timings as they are taken (#3864), on David's own devices only
 * (core/timings/switch). Render only reads: it hears each frame's times and
 * each step's events, and looks at the run about once a second.
 *
 * It times the game it runs in, so it stays out of the way: a frame adds to a
 * few counts and allocates nothing unless it froze, the percentiles come from
 * those counts with nothing sorted, and the size is the same after a minute and
 * after three hours.
 */
import {
	eventNames,
	TIMINGS,
	type Body,
	type Freeze,
	type Measured,
	type PlayLook,
	type Stretch,
	type SupplyAt
} from '../core/timings/part';
import { missedVsyncs } from '../core/timings/vsync';
import { happened } from './frameCapture';

/** Play between two looks at the run, ms. */
const LOOK_MS = 1000;
/** Frames dropped after a pause or a hidden tab: the menu closing, and the time away. */
const SETTLE_FRAMES = 2;
/** How long before a freeze an event still counts as just happened, ms of the run. */
const RECENT_MS = 1000;
/** A frame this much longer than the device's own pace dropped. */
const DROPPED = 1.5;
/** A stretch shorter than this says nothing: left out. */
const LEAST_MS = 1000;

/** Counts of times in ms: tenths up to 50, then fives up to a second. */
const FINE = 500;
const COARSE = 190;
/** A bin's upper edge, ms. */
const edge = (i: number) => (i < FINE ? (i + 1) / 10 : 50 + (i - FINE + 1) * 5);
class Counts {
	private readonly bins = new Uint32Array(FINE + COARSE);
	private total = 0;
	add(ms: number) {
		if (!(ms >= 0)) return;
		const i = ms < 50 ? Math.floor(ms * 10) : FINE + Math.floor((ms - 50) / 5);
		this.bins[Math.min(i, FINE + COARSE - 1)]!++;
		this.total++;
	}
	clear() {
		this.bins.fill(0);
		this.total = 0;
	}
	/** How many were over `ms`, to a bin. */
	over(ms: number): number {
		let n = 0;
		for (let i = FINE + COARSE - 1; i >= 0 && edge(i) > ms; i--) n += this.bins[i]!;
		return n;
	}
	/** The q quantile, nearest rank, as its bin's upper edge; unknown with none counted. */
	at(q: number): Measured {
		if (!this.total) return 'unknown';
		const rank = Math.min(this.total - 1, Math.floor(q * this.total));
		let seen = 0;
		let i = 0;
		while ((seen += this.bins[i]!) <= rank) i++;
		return edge(i);
	}
}

/** Of a stretch's chip timings, the slowest quarter is left out: a run something else broke into. */
const CHIP_KEPT = 0.75;
/**
 * The chip's speed from a stretch's timings, ms to 0.01. The mean, not the best:
 * a browser's clock steps by 0.1 ms, a third of one run, and the best of a few
 * would only say which step it landed on.
 */
function chipOf(runs: readonly number[]): number | null {
	if (!runs.length) return null;
	const kept = [...runs].sort((a, b) => a - b).slice(0, Math.ceil(runs.length * CHIP_KEPT));
	return Math.round((kept.reduce((a, b) => a + b, 0) / kept.length) * 100) / 100;
}

const tenth = (x: number) => Math.round(x * 10) / 10;
const sameRun = (a: SupplyAt | null = null, b: SupplyAt | null = null) =>
	a?.seed === b?.seed && a?.draw === b?.draw;
const crowd = (look: PlayLook) => Object.values(look.near).reduce((a, b) => a + b, 0);

export interface SessionRecorder {
	idle: boolean;
	/** Something hides the world (ui/worldCover): this frame is a wait, which `loads` times, not play. */
	covered: boolean;
	/** One frame. True when it closed a stretch. */
	frame(intervalMs: number, loopMs: number, renderMs: number, gpuMs: number): boolean;
	step(clockMs: number, step: object): void;
	fell(metres: number): void;
	/** The stretch under way wants the chip timed once more, between frames. */
	readonly wantsChip: boolean;
	/** One timing of the chip's fixed sum (render/chipSpeed), ms. */
	chip(ms: number): void;
	/** The tab was hidden: its next interval is the time away. */
	gap(): void;
	/** The part so far, the stretch under way in it. */
	part(): { readonly stretches: readonly Stretch[]; readonly freezes: readonly Freeze[] };
	/** Seconds of play in the part so far. */
	readonly seconds: number;
	/** The part holds all it may: nothing more is taken until `next`. */
	readonly full: boolean;
	/** Starts the next part, empty. */
	next(): void;
}

export function createSessionRecorder(look: () => PlayLook, drawn: () => string): SessionRecorder {
	const interval = new Counts();
	const cpu = new Counts();
	const step = new Counts();
	const render = new Counts();
	const gpu = new Counts();
	const all = [interval, cpu, step, render, gpu];

	let stretches: Stretch[] = [];
	/** Each with the stretch it was in, counted over the part. */
	let freezes: { readonly of: number; readonly freeze: Freeze }[] = [];
	let stretchNumber = 0;
	/** Play since the place opened or the body changed, ms. */
	let sinceMs = 0;
	/** Play in the closed stretches, ms. */
	let closedMs = 0;
	let settle = 0;

	// The stretch under way.
	let playedMs = 0;
	let frames = 0;
	let missed = 0;
	let slow = 0;
	let slowRun = 0;
	let worst = 0;
	let from = 0;
	let nextLook = 0;
	let now: PlayLook | null = null;
	/** The last look, over the edge of a stretch. */
	let last: PlayLook | null = null;
	let busiest: PlayLook | null = null;
	let players = 0;
	let shown = 0;
	const bodies = new Set<Body>();
	let fell: number | null = null;
	let wantsChip = false;
	const chipRuns: number[] = [];

	// This frame's events, and when each kind last happened up to the frame before: a
	// long interval is measured as the frame after the one that ran long begins.
	const events = new Set<string>();
	const happenedAt = new Map<string, number>();
	let clock = 0;
	let clockBefore = 0;
	const roll = () => {
		for (const name of events) happenedAt.set(name, clock);
		events.clear();
		clockBefore = clock;
	};

	const begin = () => {
		for (const counts of all) counts.clear();
		playedMs = frames = missed = slow = slowRun = worst = nextLook = players = shown = 0;
		stretchNumber++;
		from = clock;
		now = busiest = null;
		bodies.clear();
		fell = null;
		wantsChip = false;
		chipRuns.length = 0;
	};
	const stretch = (): Stretch | null => {
		if (!now || !busiest || playedMs < LEAST_MS) return null;
		const p5 = interval.at(0.05) as number;
		const chip = chipOf(chipRuns);
		return {
			clock: tenth(from / 1000),
			seconds: tenth(playedMs / 1000),
			frames,
			p5,
			p50: interval.at(0.5) as number,
			p95: interval.at(0.95) as number,
			p99: interval.at(0.99) as number,
			worst: tenth(worst),
			missed,
			slowRun,
			dropped: interval.over(p5 * DROPPED),
			cpu: cpu.at(0.95),
			step: step.at(0.95),
			render: render.at(0.95),
			gpu: gpu.at(0.95),
			place: now.place,
			bodies: [...bodies],
			wave: now.wave,
			players,
			near: busiest.near,
			shown,
			drawn: drawn(),
			fell,
			supply: now.supply ?? null,
			...(chip !== null && { chip })
		};
	};
	/** Closes the stretch under way; whether there was one to keep. */
	const close = (): boolean => {
		const done = stretch();
		if (done) {
			stretches.push(done);
			closedMs += playedMs;
		}
		begin();
		return done !== null;
	};
	const least = (of: typeof freezes) => of.reduce((a, b) => (b.freeze.ms < a.freeze.ms ? b : a));
	const froze = (ms: number, at: PlayLook) => {
		// The worst few of each stretch, so the first seconds' loading can't fill the list; then the worst of all.
		const here = freezes.filter((f) => f.of === stretchNumber);
		const rivals =
			here.length >= TIMINGS.freezesEach
				? here
				: freezes.length >= TIMINGS.freezes
					? freezes
					: null;
		if (rivals) {
			const out = least(rivals);
			if (out.freeze.ms >= ms) return;
			freezes.splice(freezes.indexOf(out), 1);
		}
		const recent = [...happenedAt]
			.filter(([, t]) => clockBefore - t >= 0 && clockBefore - t <= RECENT_MS)
			.sort((a, b) => b[1] - a[1]);
		freezes.push({
			of: stretchNumber,
			freeze: {
				...at,
				ms: tenth(ms),
				clock: tenth(clockBefore / 1000),
				since: Math.round(sinceMs / 1000),
				after: eventNames(recent.map(([name]) => name))
			}
		});
	};

	const recorder: SessionRecorder = {
		idle: false,
		covered: false,
		get full() {
			return stretches.length >= TIMINGS.stretches;
		},
		get seconds() {
			return (closedMs + playedMs) / 1000;
		},
		frame(intervalMs, loopMs, renderMs, gpuMs) {
			if (recorder.full) return false;
			if (recorder.idle) {
				settle = SETTLE_FRAMES;
				roll();
				return false;
			}
			if (recorder.covered) {
				// The next frame's interval is this one's length: that goes too, and no more.
				settle = Math.max(settle, 1);
				// What it uncovers may be another place: look again at the first frame counted.
				nextLook = playedMs;
				roll();
				return false;
			}
			if (settle > 0 || !(intervalMs > 0)) {
				settle = Math.max(0, settle - 1);
				roll();
				return false;
			}
			let closed = false;
			if (playedMs >= nextLook) {
				let seen = look();
				// A stretch is of one place and one run: a new run has its own supplies.
				if (now && (now.place !== seen.place || !sameRun(now.supply, seen.supply))) {
					closed = close();
					if (recorder.full) return true;
					seen = look();
				}
				if (now ? now.body !== seen.body : last?.body !== seen.body || last.place !== seen.place)
					sinceMs = 0;
				now = last = seen;
				if (!busiest || crowd(seen) > crowd(busiest)) busiest = seen;
				bodies.add(seen.body);
				shown = Math.max(shown, seen.shown);
				players = Math.max(players, seen.players);
				nextLook = playedMs + LOOK_MS;
				wantsChip = true;
			}
			interval.add(intervalMs);
			cpu.add(loopMs);
			step.add(Math.max(0, loopMs - renderMs));
			render.add(renderMs);
			gpu.add(gpuMs);
			frames++;
			worst = Math.max(worst, intervalMs);
			const lost = missedVsyncs(intervalMs);
			missed += lost;
			slow = lost > 0 ? slow + 1 : 0;
			slowRun = Math.max(slowRun, slow);
			if (intervalMs >= TIMINGS.freezeMs) froze(intervalMs, now!);
			roll();
			playedMs += intervalMs;
			sinceMs += intervalMs;
			if (playedMs >= TIMINGS.stretchS * 1000) closed = close() || closed;
			return closed;
		},
		step(clockMs, stepped) {
			if (recorder.idle) return;
			clock = clockMs;
			const fields = stepped as Record<string, unknown>;
			for (const key in fields) if (key !== 'run' && happened(fields[key])) events.add(key);
		},
		fell(metres) {
			if (recorder.idle || !(metres <= TIMINGS.fallM)) return;
			fell = Math.min(fell ?? Infinity, Math.round(metres));
		},
		get wantsChip() {
			return wantsChip && !recorder.idle && !recorder.covered;
		},
		chip(ms) {
			wantsChip = false;
			if (ms >= 0) chipRuns.push(ms);
		},
		gap() {
			settle = SETTLE_FRAMES;
		},
		part() {
			const open = recorder.full ? null : stretch();
			return {
				stretches: open ? [...stretches, open] : [...stretches],
				freezes: freezes.map((f) => f.freeze).sort((a, b) => b.ms - a.ms)
			};
		},
		next() {
			stretches = [];
			freezes = [];
			closedMs = 0;
			begin();
		}
	};
	return recorder;
}
