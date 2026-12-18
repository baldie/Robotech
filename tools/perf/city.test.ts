// perf:city's per-target lines (#2039): a known per-framebuffer draw sequence,
// fed through the probe's tally (render/perfTargets) the way Babylon fires a
// target's render observables, must print what each framebuffer drew.
import { describe, expect, it } from 'vitest';
import { targetTally, type TargetTally } from '../../src/render/perfTargets.ts';
import { targetLines, type PerfSample } from './city.ts';

/** A fake engine: draw calls and indices, counted as the passes draw. */
function fakeEngine() {
	const counters = { draws: 0, indices: 0 };
	const tally = targetTally(() => counters);
	const draw = (calls: number, triangles: number) => {
		counters.draws += calls;
		counters.indices += triangles * 3;
	};
	return { tally, draw };
}

/** One pass of a target: Babylon's onBefore/onAfterRenderObservable around its draws. */
function pass(
	tally: TargetTally,
	draw: (c: number, t: number) => void,
	name: string,
	calls = 0,
	tris = 0
) {
	tally.before(name);
	if (calls) draw(calls, tris);
	tally.after(name);
}

const CSM = 'sun_CSMShadowMap';
const CANOPY = 'opaqueSceneTexture';

/**
 * The issue's street frame: the sun's 3-cascade map draws the caster (7 draws,
 * 151,253 triangles) in its first layer only, after a readiness check with no
 * draw; the canopy's 256² pass (67 draws, 145,205 triangles) every other frame;
 * then the camera.
 */
function streetFrames(frames: number, firstHasCanopy: boolean) {
	const { tally, draw } = fakeEngine();
	for (let f = 0; f < frames; f++) {
		pass(tally, draw, CSM); // isReadyForRendering: a pair, no draw
		pass(tally, draw, CSM, 7, 151_253);
		pass(tally, draw, CSM);
		pass(tally, draw, CSM);
		if ((f % 2 === 0) === firstHasCanopy) pass(tally, draw, CANOPY, 67, 145_205);
		draw(148, 546_000); // the camera: no target's
		tally.endFrame();
	}
	return tally;
}

const sample = (tally: TargetTally): PerfSample =>
	({ frames: tally.frames, targets: tally.summary() }) as unknown as PerfSample;

describe('perf:city per-target counts (#2039)', () => {
	it('counts the cascaded map every frame, its layers summed, not as 0', () => {
		const t = streetFrames(6, true).summary()[CSM]!;
		expect(t).toEqual({ frames: 6, draws: 7, drawsWhenDrawn: 7, triangles: 151_253 });
	});

	it('reads an every-other-frame pass as half its draws a frame, whatever the parity', () => {
		for (const first of [true, false]) {
			const t = streetFrames(6, first).summary()[CANOPY]!;
			expect(t.frames).toBe(3);
			expect(t.draws).toBe(33.5);
			expect(t.drawsWhenDrawn).toBe(67);
		}
	});

	it('keeps the frames drawn beside the mean on a short sample', () => {
		// At ~1 FPS a sample is 3 frames: the canopy drew on 2 or on 1.
		const two = streetFrames(3, true).summary()[CANOPY]!;
		const one = streetFrames(3, false).summary()[CANOPY]!;
		expect([two.frames, one.frames]).toEqual([2, 1]);
		expect([two.drawsWhenDrawn, one.drawsWhenDrawn]).toEqual([67, 67]);
	});

	it('leaves out a target that never drew, and a pass with no draw', () => {
		const { tally, draw } = fakeEngine();
		pass(tally, draw, 'idle');
		tally.endFrame();
		expect(tally.summary()).toEqual({});
	});

	it('starts over on reset', () => {
		const t = streetFrames(4, true);
		t.reset();
		expect(t.frames).toBe(0);
		expect(t.summary()).toEqual({});
	});

	it('prints each framebuffer as it drew', () => {
		expect(targetLines(sample(streetFrames(6, false)))).toEqual([
			`${CSM}: 7.0 draws/frame on 6/6 frames (7.0 when drawn) 151253 tris/frame`,
			`${CANOPY}: 33.5 draws/frame on 3/6 frames (67.0 when drawn) 72603 tris/frame`
		]);
	});

	it("prints a build before #2039's medians as they were", () => {
		const old = { frames: 3, targets: { [CSM]: { frames: 9, draws: 0 } } } as unknown as PerfSample;
		expect(targetLines(old)).toEqual([`${CSM}: 0 draws on 9 frames`]);
	});
});
