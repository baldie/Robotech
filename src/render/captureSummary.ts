/**
 * The frame capture's numbers (#1993), from what the recorder kept
 * (render/frameCapture): the snapshot line of `docs/direction/mach-ledger.md`,
 * as Mach's playbook §1 defines each number. Pure: no DOM, no clock, so the
 * phone, the emulated `npm run perf -- --capture` and the tests all compute it
 * the same way.
 *
 * - Interval p50 / p95 / p99: the wall-clock time between frames.
 * - Missed frames: intervals over 16.67 ms, counted as whole missed 60 Hz
 *   vsyncs (an interval spanning n vsyncs misses n - 1; delivered intervals sit
 *   near whole vsyncs, so the count rounds). A slow frame is one that missed at
 *   least one; the longest run of them back to back is `longestSlowRun`.
 * - Work: the loop's CPU a frame (step plus `scene.render`) and each part, p95.
 *   GPU p95 only from a timer query, else `unknown`: never an estimate.
 */

import { missedVsyncs, VSYNC_MS } from '../core/timings/vsync';

export { missedVsyncs, VSYNC_MS };

/** A measurement the device cannot give (the ledger's word). */
export type Unknown = 'unknown';

/** The worst hitches a capture names. */
export const HITCHES = 5;

/** One hitch: the interval, and the run clock and core events of the frame it followed. */
export interface Hitch {
	readonly ms: number;
	/** The run clock (ms) at the frame that ran long, or null before the run stepped. */
	readonly clockMs: number | null;
	/** The core events that frame's steps reported (`RunStep` fields set), space separated. */
	readonly events: string;
	/**
	 * CPU ms of that long frame's own loop outside `scene.render` (steps, view and HUD) and of its `scene.render`
	 * (the loop callback less the render), so a hitch says which half was slow;
	 * neither large means the time went elsewhere. Null where no frame came before.
	 */
	readonly stepMs: number | null;
	readonly renderMs: number | null;
}

/** What the recorder hands over: one entry per frame, in order. */
export interface CaptureFrames {
	readonly intervalMs: ArrayLike<number>;
	/** CPU ms of the whole loop callback, and of `scene.render` inside it. */
	readonly loopMs: ArrayLike<number>;
	readonly renderMs: ArrayLike<number>;
	/** GPU ms from the timer query; NaN where it gave none. */
	readonly gpuMs: ArrayLike<number>;
	readonly drawCalls: ArrayLike<number>;
	readonly activeMeshes: ArrayLike<number>;
	readonly count: number;
	/** The worst hitches as recorded, any order. */
	readonly hitches: readonly Hitch[];
	/** Gaps dropped (the tab hidden, the game paused): not frames the player saw. */
	readonly gaps: number;
}

/** Where and on what it ran. */
export interface CaptureContext {
	/** What differed from the default (ui/captureOptions). */
	readonly options: string;
	readonly run: string;
	readonly at: string;
	readonly commit: string;
	readonly device: string;
	readonly browser: string;
	readonly profile: string;
	readonly renderer: string;
	readonly scenario: string;
	readonly jsHeapMB: number | Unknown;
	readonly notes: string;
}

export interface CaptureSnapshot {
	/** First, so a paste opens with it (#2817). A capture made before has none: its options are unknown. */
	readonly options?: string;
	readonly v: 1;
	readonly run: string;
	readonly at: string;
	readonly commit: string;
	readonly device: string;
	readonly browser: string;
	readonly profile: string;
	readonly tool: 'capture';
	readonly scenario: string;
	readonly reps: 1;
	readonly frames: number;
	readonly seconds: number;
	readonly intervalMs: { p50: number; p95: number; p99: number };
	readonly workMs: {
		cpuP95: number | Unknown;
		stepP95: number | Unknown;
		renderP95: number | Unknown;
		gpuP95: number | Unknown;
	};
	readonly missedFrames: number;
	readonly framesOver16Ms: number;
	readonly worstHitchesMs: number[];
	readonly hitches: Hitch[];
	readonly longestSlowRun: number;
	readonly counts: { drawCalls: number; activeMeshes: number };
	readonly load: { firstFrameMs: Unknown; flyableMs: Unknown };
	readonly memoryMB: Unknown;
	readonly jsHeapMB: number | Unknown;
	readonly renderer: string;
	readonly gaps: number;
	readonly spread: string;
	readonly notes: string;
}

const round = (ms: number) => Math.round(ms * 100) / 100;

/** The q quantile, nearest rank (as render/perfProbe). NaN entries are skipped; none left, null. */
export function quantile(xs: ArrayLike<number>, count: number, q: number): number | null {
	const kept: number[] = [];
	for (let i = 0; i < count; i++) {
		const x = xs[i]!;
		if (!Number.isNaN(x)) kept.push(x);
	}
	if (!kept.length) return null;
	kept.sort((a, b) => a - b);
	return kept[Math.min(kept.length - 1, Math.floor(q * kept.length))]!;
}

export function summarizeCapture(f: CaptureFrames, ctx: CaptureContext): CaptureSnapshot {
	const n = f.count;
	let missed = 0;
	let over = 0;
	let run = 0;
	let longest = 0;
	let total = 0;
	const step = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		const iv = f.intervalMs[i]!;
		total += iv;
		if (iv > VSYNC_MS) over++;
		const m = missedVsyncs(iv);
		missed += m;
		run = m > 0 ? run + 1 : 0;
		longest = Math.max(longest, run);
		step[i] = Math.max(0, f.loopMs[i]! - f.renderMs[i]!);
	}
	const q = (xs: ArrayLike<number>, p: number) => quantile(xs, n, p);
	const ms = (x: number | null) => (x === null ? 'unknown' : round(x));
	const hitches = [...f.hitches]
		.sort((a, b) => b.ms - a.ms)
		.slice(0, HITCHES)
		.map((h) => ({
			...h,
			ms: round(h.ms),
			stepMs: h.stepMs === null ? null : round(h.stepMs),
			renderMs: h.renderMs === null ? null : round(h.renderMs)
		}));
	return {
		options: ctx.options,
		v: 1,
		run: ctx.run,
		at: ctx.at,
		commit: ctx.commit,
		device: ctx.device,
		browser: ctx.browser,
		profile: ctx.profile,
		tool: 'capture',
		scenario: ctx.scenario,
		reps: 1,
		frames: n,
		seconds: round(total / 1000),
		intervalMs: {
			p50: round(q(f.intervalMs, 0.5) ?? 0),
			p95: round(q(f.intervalMs, 0.95) ?? 0),
			p99: round(q(f.intervalMs, 0.99) ?? 0)
		},
		workMs: {
			cpuP95: ms(q(f.loopMs, 0.95)),
			stepP95: ms(q(step, 0.95)),
			renderP95: ms(q(f.renderMs, 0.95)),
			gpuP95: ms(q(f.gpuMs, 0.95))
		},
		missedFrames: missed,
		framesOver16Ms: over,
		worstHitchesMs: hitches.map((h) => h.ms),
		hitches,
		longestSlowRun: longest,
		counts: {
			drawCalls: Math.round(q(f.drawCalls, 0.5) ?? 0),
			activeMeshes: Math.round(q(f.activeMeshes, 0.5) ?? 0)
		},
		load: { firstFrameMs: 'unknown', flyableMs: 'unknown' },
		memoryMB: 'unknown',
		jsHeapMB: ctx.jsHeapMB,
		renderer: ctx.renderer,
		gaps: f.gaps,
		spread: 'one capture: no reps',
		notes: ctx.notes
	};
}
