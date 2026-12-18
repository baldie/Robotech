/**
 * Each render target's draws, per frame, for the frame probe (render/perfProbe,
 * `npm run perf:city`; #1240, #2039). Plain arithmetic, no Babylon: the probe
 * calls `before`/`after` from the target's render observables and `endFrame`
 * at the frame's end, and the tests feed it a known sequence.
 *
 * A target's before/after pair fires more than once a frame, so a pair is not
 * a frame (#2039):
 * - a 2D-array target (the sun's cascaded shadow map) fires one pair per
 *   cascade layer, and the caster may sit in one layer only;
 * - a readiness check (`isReadyForRendering`) fires a pair with no draw.
 * So each frame sums every pair of a target, and the frame counts as drawn
 * when that sum is above zero.
 *
 * A target that refreshes every other frame (the canopy's look, refresh rate
 * 2) drew on half the frames, so a median over frames flips with the sample's
 * parity. The summary reports the mean per sampled frame next to the frames it
 * drew, and the mean on those frames: ~33.5 a frame on 1 of 2, 67 when drawn.
 */

/** The engine's running counters, read at each mark: draw calls, and indices drawn (triangles × 3). */
export interface DrawCounters {
	readonly draws: number;
	readonly indices: number;
}

/** One target over a sample (#2039). */
export interface TargetCount {
	/** Frames of the sample the target drew on (any draw), out of the sample's `frames`. */
	readonly frames: number;
	/** Mean draws per sampled frame, frames it skipped counted as 0. */
	readonly draws: number;
	/** Mean draws on the frames it drew. */
	readonly drawsWhenDrawn: number;
	/** Mean triangles per sampled frame. */
	readonly triangles: number;
}

export interface TargetTally {
	/** The target `name` begins a pass (a layer, a face, or a readiness check). */
	before(name: string): void;
	/** The pass of `name` that began last ends. */
	after(name: string): void;
	/** The frame ends: what each target drew in it is one frame's count. */
	endFrame(): void;
	reset(): void;
	/** Frames ended since the last reset. */
	readonly frames: number;
	/** Every target that drew in the sample, by name. */
	summary(): Record<string, TargetCount>;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export function targetTally(read: () => DrawCounters): TargetTally {
	// The open pass of each target: its counters at `before`.
	const open = new Map<string, DrawCounters>();
	// This frame's sums.
	const frame = new Map<string, { draws: number; indices: number }>();
	// The sample's sums: draws and indices over every frame, frames drawn.
	let totals = new Map<string, { draws: number; indices: number; frames: number }>();
	let frames = 0;
	return {
		before(name) {
			const at = read();
			open.set(name, { draws: at.draws, indices: at.indices });
		},
		after(name) {
			const at = open.get(name);
			if (!at) return;
			open.delete(name);
			const now = read();
			const f = frame.get(name) ?? { draws: 0, indices: 0 };
			f.draws += Math.max(0, now.draws - at.draws);
			f.indices += Math.max(0, now.indices - at.indices);
			frame.set(name, f);
		},
		endFrame() {
			frames++;
			for (const [name, f] of frame) {
				if (f.draws <= 0) continue;
				const t = totals.get(name) ?? { draws: 0, indices: 0, frames: 0 };
				t.draws += f.draws;
				t.indices += f.indices;
				t.frames++;
				totals.set(name, t);
			}
			frame.clear();
		},
		reset() {
			totals = new Map();
			frames = 0;
			frame.clear();
		},
		get frames() {
			return frames;
		},
		summary() {
			const out: Record<string, TargetCount> = {};
			for (const [name, t] of totals)
				out[name] = {
					frames: t.frames,
					draws: round1(t.draws / Math.max(1, frames)),
					drawsWhenDrawn: round1(t.draws / t.frames),
					triangles: Math.round(t.indices / 3 / Math.max(1, frames))
				};
			return out;
		}
	};
}
