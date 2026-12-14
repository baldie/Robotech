import { describe, expect, it } from 'vitest';
import {
	ACQUIRE_MS,
	ACQUIRE_START,
	COLLAPSE_STEPS,
	FLY_STEPS,
	OVERSHOOT_PX,
	SNAP_MS,
	pickAcquire,
	placeMarker,
	stepAcquire,
	type AcquireState,
	type Placement
} from './targetMarker';

describe('placeMarker', () => {
	it('boxes a target that is on screen, in screen fractions with y down', () => {
		const p = placeMarker({ x: 0.5, y: 0.5, behind: false });
		expect(p.kind).toBe('box');
		expect(p.x).toBeCloseTo(0.75, 6);
		expect(p.y).toBeCloseTo(0.25, 6);
	});

	it('pins an off-screen target to the nearest edge, pointing at it', () => {
		const p = placeMarker({ x: 3, y: 0, behind: false });
		expect(p.kind).toBe('arrow');
		expect(p.x).toBeGreaterThan(0.9);
		expect(p.x).toBeLessThan(1);
		expect(p.y).toBeCloseTo(0.5, 6);
		expect(p.angle).toBeCloseTo(0, 6);
	});

	it('points up for a target above the view', () => {
		const p = placeMarker({ x: 0, y: 4, behind: false });
		expect(p.y).toBeLessThan(0.1);
		expect(p.angle).toBeCloseTo(-90, 6);
	});

	it('mirrors a target behind the camera, so the arrow says which way to turn', () => {
		// A point behind and to the left projects to the right of centre.
		const p = placeMarker({ x: 0.4, y: 0, behind: true });
		expect(p.kind).toBe('arrow');
		expect(p.x).toBeLessThan(0.1);
		expect(Math.abs(p.angle)).toBeCloseTo(180, 6);
	});

	it('still gives a direction for a target dead astern', () => {
		const p = placeMarker({ x: 0, y: 0, behind: true });
		expect(p.kind).toBe('arrow');
		expect(p.y).toBeGreaterThan(0.9);
	});

	it('aims in pixels, not normalised units, on a wide screen', () => {
		// Up and to the right by equal NDC amounts is 29.4 degrees above
		// horizontal on a 16:9 screen, not 45.
		const p = placeMarker({ x: 1.5, y: 1.5, behind: false }, 16 / 9);
		expect(p.kind).toBe('arrow');
		expect(p.angle).toBeCloseTo((Math.atan2(-1, 16 / 9) * 180) / Math.PI, 6);
	});

	it('aims in pixels on a portrait screen', () => {
		const p = placeMarker({ x: 2, y: -1, behind: false }, 9 / 16);
		expect(p.angle).toBeCloseTo((Math.atan2(1, 2 * (9 / 16)) * 180) / Math.PI, 6);
	});
});

describe('target acquire (#266)', () => {
	const box = (x = 0.5, y = 0.5): Placement => ({ kind: 'box', x, y, angle: 0 });
	const arrow: Placement = { kind: 'arrow', x: 0.97, y: 0.5, angle: 0 };
	const frame = (
		state: AcquireState,
		place: Placement | null,
		{ acquired = false, dtMs = 1000 / 60, motion = true } = {}
	) => stepAcquire(state, { acquired, place, dtMs, motion });

	it('stays today’s marker until first contact', () => {
		let state = ACQUIRE_START;
		for (let i = 0; i < 30; i++) {
			const step = frame(state, box());
			expect(step.look).toBeNull();
			expect(step.snap).toBe(false);
			state = step.state;
		}
	});

	it('flies in over four held steps on twos, overshoots, snaps once, then rests', () => {
		let step = frame(ACQUIRE_START, box(), { acquired: true });
		const spreads: number[] = [];
		const overshoots: number[] = [];
		let snaps = 0;
		let frames = 0;
		while (step.look) {
			if (step.look.kind === 'fly') {
				if (spreads.at(-1) !== step.look.spread || step.look.overshoot)
					spreads.push(step.look.spread);
				overshoots.push(step.look.overshoot);
			}
			step = frame(step.state, box());
			if (step.snap) snaps++;
			frames++;
		}
		expect(spreads.slice(0, FLY_STEPS.length)).toEqual([...FLY_STEPS]);
		expect(overshoots.at(-1)).toBe(OVERSHOOT_PX);
		expect(snaps).toBe(1);
		// About 130 ms in, one step overshot: ten frames at 60 Hz (eleven with float drift).
		expect(frames).toBeGreaterThanOrEqual(Math.round(ACQUIRE_MS / (1000 / 60)));
		expect(frames).toBeLessThanOrEqual(Math.round(ACQUIRE_MS / (1000 / 60)) + 1);
		expect(SNAP_MS).toBeGreaterThan(125);
		expect(SNAP_MS).toBeLessThan(140);
		expect(frame(step.state, box()).look).toBeNull();
	});

	it('waits for the intruder to come into view after contact, and plays only once', () => {
		let step = frame(ACQUIRE_START, arrow, { acquired: true });
		expect(step.look).toBeNull();
		step = frame(step.state, arrow);
		step = frame(step.state, box());
		expect(step.look?.kind).toBe('fly');
		for (let i = 0; i < 20; i++) step = frame(step.state, box());
		step = frame(step.state, null);
		step = frame(step.state, box());
		expect(step.look).toBeNull();
	});

	it('still snaps across a long frame', () => {
		let step = frame(ACQUIRE_START, box(), { acquired: true });
		step = frame(step.state, box(), { dtMs: 500 });
		expect(step.snap).toBe(true);
		expect(step.look).toBeNull();
	});

	it('collapses a box into the edge arrow in two steps, moving toward it', () => {
		let step = frame(ACQUIRE_START, box(0.6, 0.5));
		step = frame(step.state, arrow);
		const looks = [];
		while (step.look) {
			looks.push(step.look);
			step = frame(step.state, arrow);
		}
		const scales = [...new Set(looks.map((l) => (l.kind === 'collapse' ? l.scale : -1)))];
		expect(scales).toEqual(COLLAPSE_STEPS.map((s) => s.scale));
		const first = looks[0]!;
		expect(first.kind).toBe('collapse');
		if (first.kind === 'collapse') {
			expect(first.x).toBeGreaterThan(0.6);
			expect(first.x).toBeLessThan(arrow.x);
		}
	});

	it('under reduced motion snaps at once with no fly-in and no collapse', () => {
		let step = frame(ACQUIRE_START, box(), { acquired: true, motion: false });
		expect(step.snap).toBe(true);
		expect(step.look).toBeNull();
		step = frame(step.state, arrow, { motion: false });
		expect(step.look).toBeNull();
	});

	it('is off unless the link or the Experimental toggle says on', () => {
		expect(pickAcquire('')).toBe(false);
		expect(pickAcquire('?acquire=on')).toBe(true);
		expect(pickAcquire('?acquire=off')).toBe(false);
	});
});
