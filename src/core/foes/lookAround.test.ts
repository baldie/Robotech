import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { EXPERIMENTS } from '../experiments';
import { createHealth } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { POD_WALK } from './podGait';
import { foeLook, PODS } from './pods';
import { createAlert, type Alert } from '../guide/alert';
import {
	gazeAt,
	LOOK_AROUND,
	pickLookAround,
	stepGaze,
	type Gaze,
	type GazeSense
} from './lookAround';

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
/** Faces +x: a quarter turn about y. */
const EAST = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

function sense(over: Partial<GazeSense> = {}): GazeSense {
	return {
		position: { x: 0, y: 13, z: 0 },
		orientation: IDENTITY,
		speed: 0,
		grounded: true,
		alert: null,
		...over
	};
}

function run(gaze: Gaze | null, s: GazeSense, ms: number): { gaze: Gaze; yaws: number[] } {
	const yaws: number[] = [];
	let g = gaze;
	for (let t = 0; t < ms; t += STEP_MS) {
		g = stepGaze(g, s, STEP_MS, LOOK_AROUND, 7);
		yaws.push(g.yaw);
	}
	return { gaze: g!, yaws };
}

const heard = (at: { x: number; y: number; z: number }): Alert => ({
	...createAlert(),
	state: 'heard',
	at
});

describe('look around (#805)', () => {
	it('sweeps its body left and right while it stands, within its arc', () => {
		const { yaws } = run(null, sense(), 30000);
		const max = Math.max(...yaws);
		const min = Math.min(...yaws);
		expect(max).toBeGreaterThan(LOOK_AROUND.arc * 0.3);
		expect(min).toBeLessThan(-LOOK_AROUND.arc * 0.3);
		for (const y of yaws) expect(Math.abs(y)).toBeLessThanOrEqual(LOOK_AROUND.arc + 1e-6);
	});

	it('never spins (#691): a calm look turns slowly and holds', () => {
		const { yaws } = run(null, sense(), 30000);
		let held = 0;
		for (let i = 1; i < yaws.length; i++) {
			const rate = (Math.abs(yaws[i]! - yaws[i - 1]!) / STEP_MS) * 1000;
			expect(rate).toBeLessThan(1.2);
			if (rate < 0.05) held++;
		}
		// Most of its time it holds a glance rather than turning.
		expect(held / yaws.length).toBeGreaterThan(0.3);
	});

	it('faces forward again when it walks: the legs carry it', () => {
		const looking = run(null, sense(), 4000).gaze;
		const walked = run({ ...looking, yaw: 0.5, target: 0.5 }, sense({ speed: 9 }), 2000).gaze;
		expect(Math.abs(walked.yaw)).toBeLessThan(0.02);
	});

	it('faces forward in a jump', () => {
		const g = run({ ...run(null, sense(), 100).gaze, yaw: -0.5 }, sense({ grounded: false }), 2000);
		expect(Math.abs(g.gaze.yaw)).toBeLessThan(0.02);
	});

	it('turns sharply toward what it heard, on the side it heard it', () => {
		// Facing +z; the sound off to its +x side, ahead.
		const s = sense({ alert: heard({ x: 50, y: 0, z: 50 }) });
		const { gaze, yaws } = run(null, s, 1500);
		expect(gaze.yaw).toBeCloseTo(Math.PI / 4, 1);
		// Quicker than a calm look: most of the way there in half a second.
		expect(yaws[30]!).toBeGreaterThan((Math.PI / 4) * 0.6);
	});

	it('turns no further than its alert arc, when the sound is behind it', () => {
		const s = sense({ alert: heard({ x: 10, y: 0, z: -100 }) });
		const { yaws } = run(null, s, 3000);
		for (const y of yaws) expect(Math.abs(y)).toBeLessThanOrEqual(LOOK_AROUND.alertArc + 1e-6);
		expect(yaws.at(-1)!).toBeCloseTo(LOOK_AROUND.alertArc, 2);
	});

	it('reads its facing from its orientation', () => {
		// Facing +x, the sound straight ahead: no turn.
		const s = sense({ orientation: EAST, alert: heard({ x: 100, y: 0, z: 0 }) });
		expect(Math.abs(run(null, s, 2000).gaze.yaw)).toBeLessThan(0.02);
		// Facing +x, the sound at +z is to its left: a turn the other way.
		const left = sense({ orientation: EAST, alert: heard({ x: 100, y: 0, z: 100 }) });
		expect(run(null, left, 2000).gaze.yaw).toBeCloseTo(-Math.PI / 4, 1);
	});

	it('is the same every run (seeded)', () => {
		expect(run(null, sense(), 10000).yaws).toEqual(run(null, sense(), 10000).yaws);
	});

	it('drawn between steps', () => {
		const g: Gaze = { ...run(null, sense(), 100).gaze, was: 0.1, yaw: 0.3 };
		expect(gazeAt(g, 0.5)).toBeCloseTo(0.2);
		expect(gazeAt(null, 0.5)).toBe(0);
	});

	it("is off by default (Options > Experimental, #255); on with the toggle's word", () => {
		expect(pickLookAround('')).toBeNull();
		expect(pickLookAround('?lookaround=off')).toBeNull();
		expect(pickLookAround('?lookaround=0')).toBeNull();
		expect(pickLookAround('?lookaround=on')).toBe(LOOK_AROUND);
	});

	it('is an Experimental toggle whose On is the word the picker reads', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'lookaround')!;
		expect(entry.kind).toBe('switch');
		expect(entry.label).toBe('Enemies look around');
		expect(entry.options[0]!.value).toBeNull();
		expect(pickLookAround(`?lookaround=${entry.options[1]!.value}`)).toBe(LOOK_AROUND);
	});

	it('is drawn on a pod whose legs walk, and on no other', () => {
		const at = { x: 0, y: 13, z: 0 };
		const pod: Lead = {
			travelled: 0,
			position: at,
			before: at,
			orientation: IDENTITY,
			moving: false,
			health: createHealth('grunt'),
			role: 'tactical',
			walker: { stand: 13, grounded: true, stride: 0, hopMs: 0 },
			gaze: { yaw: 0.4, was: 0.2, rate: 0, target: 0.4, holdMs: 1000, seed: 1 }
		};
		expect(foeLook(pod, PODS, POD_WALK, 0.5).gaze).toBeCloseTo(0.3);
		// Its legs not walking (`?podwalk=off`), or no gaze: in line.
		expect(foeLook(pod, PODS, null, 0.5).gaze).toBeUndefined();
		expect(foeLook({ ...pod, gaze: null }, PODS, POD_WALK).gaze).toBeUndefined();
	});
});
