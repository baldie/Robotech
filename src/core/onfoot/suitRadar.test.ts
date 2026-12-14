import { describe, expect, it } from 'vitest';
import {
	easeRadarZoom,
	pickRadarZoom,
	radarFit,
	radarScale,
	RADAR_ZOOM,
	stepSuitRadar,
	SUIT_PRESS,
	suitPressAt,
	suitPressOf,
	type SuitRadar
} from './suitRadar';
import { createPilot, PILOT, ridePilot, STAND_STILL, stepPilot, type Pilot } from './pilot';
import { box } from '../collision/proxy';

const STEP = 1000 / 60;

/** The record after a run of steps, each the button held or not. */
function run(held: readonly boolean[], start?: SuitRadar, taken: readonly boolean[] = []) {
	let s = start;
	held.forEach((h, i) => (s = stepSuitRadar(s, h, !!taken[i], STEP)));
	return s;
}

describe('the suit radar button (#1158): the press edge from the input record', () => {
	it('has no record until the first press, so a pilot who never presses keeps theirs as it was', () => {
		expect(run([false, false, false])).toBeUndefined();
	});

	it('is on while held and off the step it is let go (#1236), one press however long', () => {
		const once = run([true, true, true, true]);
		expect(once).toMatchObject({ on: true, presses: 1, held: true });
		expect(run([false], once)).toMatchObject({ on: false, presses: 1, held: false });
		const twice = run([true, true, false, false, true]);
		expect(twice).toMatchObject({ on: true, presses: 2, held: true });
		expect(run([true, true, false])).toMatchObject({ on: false, presses: 1 });
	});

	it('counts a press that was only ever one step long (a click latched between steps)', () => {
		const click = run([false, true]);
		expect(click).toMatchObject({ on: true, presses: 1 });
		expect(run([false], click)).toMatchObject({ on: false, presses: 1 });
	});

	it('leaves a press a lift button took alone, and does not fire it a step later while still held', () => {
		expect(run([true, true, true], undefined, [true])).toMatchObject({ on: false, presses: 0 });
		const held = run([true, true]);
		const after = run([true, true], held, [true]);
		expect(after).toMatchObject({ on: true, presses: 1 });
		const released = run([false, true, true], held, [false, true]);
		expect(released).toMatchObject({ on: false, presses: 1 });
	});

	it('counts the time since the press and settles, so a still record stops changing', () => {
		const s = run([true, ...Array<boolean>(10).fill(false)])!;
		expect(s.sinceMs).toBeCloseTo(10 * STEP, 6);
		const rested = run(Array<boolean>(200).fill(false), s)!;
		expect(rested.sinceMs).toBe(SUIT_PRESS.restMs);
		expect(stepSuitRadar(rested, false, false, STEP)).toBe(rested);
	});
});

describe('the press holds while the button does (#1304)', () => {
	const reach = Math.ceil(SUIT_PRESS.reachMs / STEP);
	const release = Math.ceil((SUIT_PRESS.restMs - SUIT_PRESS.holdMs) / STEP);

	it('keeps the press at 1 for a hold of N ticks, however long, and counts it once', () => {
		let s: SuitRadar | undefined;
		for (let i = 0; i < 600; i++) {
			s = stepSuitRadar(s, true, false, STEP);
			if (i >= reach) expect(suitPressOf(s), `tick ${i}`).toBe(1);
		}
		expect(s).toMatchObject({ on: true, presses: 1, sinceMs: SUIT_PRESS.holdMs });
		// Still: a held record stops changing, so nothing downstream sees a new press.
		expect(stepSuitRadar(s, true, false, STEP)).toBe(s);
	});

	it('eases back to 0 over the release beat from the step it is let go, never jumping', () => {
		let s = run(Array<boolean>(120).fill(true))!;
		let last = suitPressOf(s);
		expect(last).toBe(1);
		for (let i = 0; i < release + 2; i++) {
			s = stepSuitRadar(s, false, false, STEP)!;
			const p = suitPressOf(s);
			expect(p).toBeLessThanOrEqual(last);
			expect(last - p).toBeLessThan(0.25);
			last = p;
		}
		expect(last).toBe(0);
		expect(s).toMatchObject({ on: false, presses: 1, sinceMs: SUIT_PRESS.restMs });
		// Not before the beat is through.
		const mid = run(Array<boolean>(release - 2).fill(false), run(Array<boolean>(120).fill(true)));
		expect(suitPressOf(mid)).toBeGreaterThan(0);
	});

	it('plays a tap as the whole press, as before', () => {
		const tap = [true, ...Array<boolean>(60).fill(false)];
		let s: SuitRadar | undefined;
		const seen = tap.map((h, i) => {
			s = stepSuitRadar(s, h, false, STEP);
			return [suitPressOf(s), suitPressAt(i * STEP)] as const;
		});
		for (const [got, want] of seen) expect(got).toBeCloseTo(want, 9);
		expect(s).toMatchObject({ presses: 1, sinceMs: SUIT_PRESS.restMs });
	});

	it('plays the press through for a hold shorter than the hand on the cuff', () => {
		const short = Math.floor(SUIT_PRESS.holdMs / STEP) - 2;
		const a = run([...Array<boolean>(short).fill(true), ...Array<boolean>(60).fill(false)]);
		const b = run([true, ...Array<boolean>(short + 59).fill(false)]);
		expect(a?.sinceMs).toBe(b?.sinceMs);
	});

	it('does not hold the hand up for a press a lift took', () => {
		const s = run([false, ...Array<boolean>(120).fill(true)], run([true, false]), [false, true]);
		expect(s).toMatchObject({ on: false, presses: 1, sinceMs: SUIT_PRESS.restMs });
		expect(suitPressOf(s)).toBe(0);
	});
});

describe('the press as the pilot steps (#1158)', () => {
	const ground = [box({ x: 0, y: -0.5, z: 0 }, { x: 50, y: 0.5, z: 50 })];

	it('is stepped with the pilot, walking or riding a lift, and kept across steps', () => {
		let pilot: Pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		pilot = stepPilot(pilot, { ...STAND_STILL, radar: true }, STEP, PILOT, ground).pilot;
		expect(pilot.radar).toMatchObject({ on: true, presses: 1 });
		pilot = stepPilot(pilot, { ...STAND_STILL, forward: 1 }, STEP, PILOT, ground).pilot;
		expect(pilot.radar).toMatchObject({ on: false, presses: 1, held: false });
		pilot = ridePilot(pilot, { ...STAND_STILL, radar: true }, 3, STEP, PILOT);
		expect(pilot.radar).toMatchObject({ on: true, presses: 2 });
	});

	it('holds the press while the pilot slow-walks with the button held, and lets it go on release (#1304)', () => {
		let pilot: Pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		for (let i = 0; i < 120; i++) {
			pilot = stepPilot(
				pilot,
				{ ...STAND_STILL, forward: 1, radar: true },
				STEP,
				PILOT,
				ground
			).pilot;
			if (i * STEP >= SUIT_PRESS.reachMs) expect(suitPressOf(pilot.radar), `tick ${i}`).toBe(1);
		}
		expect(pilot.radar).toMatchObject({ on: true, presses: 1 });
		for (let i = 0; i < 60; i++)
			pilot = stepPilot(pilot, { ...STAND_STILL, forward: 1 }, STEP, PILOT, ground).pilot;
		expect(suitPressOf(pilot.radar)).toBe(0);
		expect(pilot.radar).toMatchObject({ on: false, presses: 1 });
	});

	it('adds nothing to a pilot who never presses it', () => {
		const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		expect(stepPilot(pilot, STAND_STILL, STEP, PILOT, ground).pilot.radar).toBeUndefined();
		expect('radar' in ridePilot(pilot, STAND_STILL, 3, STEP, PILOT)).toBe(false);
	});
});

describe('the pose and the radar read the record (#1158)', () => {
	it('reaches the cuff, holds, and lets go: in, held, out, then nothing', () => {
		expect(suitPressAt(0)).toBe(0);
		expect(suitPressAt(SUIT_PRESS.reachMs)).toBe(1);
		expect(suitPressAt((SUIT_PRESS.reachMs + SUIT_PRESS.holdMs) / 2)).toBe(1);
		expect(suitPressAt(SUIT_PRESS.holdMs + 1)).toBeLessThan(1);
		expect(suitPressAt(SUIT_PRESS.restMs)).toBe(0);
		expect(suitPressOf(undefined)).toBe(0);
		// Never a jump: no two frames 16 ms apart differ by more than a third.
		for (let t = 0; t < SUIT_PRESS.restMs; t += 16)
			expect(Math.abs(suitPressAt(t + 16) - suitPressAt(t)), `${t} ms`).toBeLessThan(0.34);
	});

	it('grows the radar to 3x over its ease and back, never past what fits', () => {
		expect(RADAR_ZOOM.scale).toBe(3);
		let k = 0;
		for (let t = 0; t < RADAR_ZOOM.easeMs + 20; t += 16) k = easeRadarZoom(k, true, 16);
		expect(k).toBe(1);
		expect(radarScale(k, 3)).toBe(3);
		expect(radarScale(k, 2.2)).toBeCloseTo(2.2, 9);
		expect(radarScale(0, 3)).toBe(1);
		for (let t = 0; t < RADAR_ZOOM.easeMs + 20; t += 16) k = easeRadarZoom(k, false, 16);
		expect(k).toBe(0);
	});
});

describe('the enlarged radar fits the screen and clears the controls (#1158)', () => {
	// The radar as style.css places it: 144 px, under the frame rate, at the left.
	const radar = { left: 12, top: 54, right: 156, bottom: 198 };

	it('is the whole 3x on a desktop screen', () => {
		const instruments = { left: 12, top: 740, right: 400, bottom: 788 };
		expect(radarFit(radar, [instruments], 1280, 800)).toBe(3);
	});

	it('stops at the screen edge on a phone held upright, and over the thumbs', () => {
		// 390 x 844: 3x would be 432 px wide.
		const most = radarFit(radar, [], 390, 844);
		expect(12 + 144 * most).toBeLessThanOrEqual(390 - 8 + 1e-9);
		const thumbs = { left: 300, top: 560, right: 378, bottom: 820 };
		expect(radarFit(radar, [thumbs], 390, 844)).toBeCloseTo(most, 9);
	});

	it('stops short of the instruments and the thumb column on a phone on its side', () => {
		// 844 x 390: the compact HUD's panel bottom left, the thumb column bottom right.
		const panel = { left: 14, top: 300, right: 330, bottom: 376 };
		const thumbs = { left: 760, top: 150, right: 830, bottom: 376 };
		const most = radarFit(radar, [panel, thumbs], 844, 390);
		expect(most).toBeGreaterThan(1);
		const grown = { right: 12 + 144 * most, bottom: 54 + 144 * most };
		expect(grown.bottom).toBeLessThanOrEqual(panel.top - 8 + 1e-9);
		expect(grown.right).toBeLessThan(thumbs.left);
	});

	it('never shrinks it', () => {
		expect(radarFit(radar, [{ left: 0, top: 0, right: 2000, bottom: 2000 }], 100, 100)).toBe(1);
	});
});

describe('?radarzoom=off (#1158)', () => {
	it('is the kill switch; anything else keeps it on', () => {
		expect(pickRadarZoom('')).toBe(true);
		expect(pickRadarZoom('?radarzoom=on')).toBe(true);
		expect(pickRadarZoom('?radarzoom=off')).toBe(false);
		expect(pickRadarZoom('?radarzoom=0')).toBe(false);
	});
});
