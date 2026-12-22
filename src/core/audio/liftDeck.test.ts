import { describe, expect, it } from 'vitest';
import type { SpacyHangar } from '../city/spacyHangar';
import { createLift, type SpacyLift } from '../spacy/lift';
import { riseOf, SPARE, type Bay } from '../spare/spare';
import {
	LIFT_DECK_GAIN,
	LIFT_DECK_MAX,
	LIFT_DECK_NEAR,
	liftDeckGain,
	liftDeckGroanHz,
	pickActiveLiftDeck,
	pickLiftDeckAudio,
	spacyLiftSample,
	spareBaySample,
	stepLiftDeckCue
} from './liftDeck';

const HANGAR: SpacyHangar = {
	building: 0,
	at: { x: 100, z: -40 },
	ground: 0,
	floor: -14,
	pad: { x0: 90, x1: 110, z0: -50, z1: -30 }
} as SpacyHangar;

describe('liftDeckGain (#2228)', () => {
	it('returns full gain within LIFT_DECK_NEAR and 0 at or beyond LIFT_DECK_MAX', () => {
		expect(liftDeckGain(0)).toBe(LIFT_DECK_GAIN);
		expect(liftDeckGain(LIFT_DECK_NEAR)).toBe(LIFT_DECK_GAIN);
		expect(liftDeckGain(LIFT_DECK_MAX)).toBe(0);
		expect(liftDeckGain(LIFT_DECK_MAX + 50)).toBe(0);
	});

	it('falls off monotonically between near and max and rejects invalid distances', () => {
		const mid = liftDeckGain((LIFT_DECK_NEAR + LIFT_DECK_MAX) / 2);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(LIFT_DECK_GAIN);
		expect(liftDeckGain(-1)).toBe(0);
		expect(liftDeckGain(Number.NaN)).toBe(0);
		expect(liftDeckGain(Number.POSITIVE_INFINITY)).toBe(0);
	});
});

describe('liftDeckGroanHz (#2228)', () => {
	it('modulates hydraulic pitch smoothly across 0..1 progress and clamps out-of-range inputs', () => {
		const low = liftDeckGroanHz(0);
		const mid = liftDeckGroanHz(0.5);
		const high = liftDeckGroanHz(1);
		expect(low).toBeGreaterThan(30);
		expect(mid).toBeGreaterThan(low);
		expect(high).toBeGreaterThan(mid);
		expect(liftDeckGroanHz(-0.5)).toBe(low);
		expect(liftDeckGroanHz(2)).toBe(high);
	});
});

describe('spareBaySample (#2228)', () => {
	const bay: Bay = { at: { x: 10, y: 0, z: 20 }, atMs: 1000 };

	it('maps opening, rising, and stopped phases from bay rise state', () => {
		expect(spareBaySample(null, null)).toBeNull();
		expect(spareBaySample(bay, riseOf(bay, 1000, SPARE))?.phase).toBe('idle');
		expect(spareBaySample(bay, riseOf(bay, 1500, SPARE))?.phase).toBe('opening');
		const mid = spareBaySample(bay, riseOf(bay, 1000 + SPARE.doorsMs + 1000, SPARE));
		expect(mid?.phase).toBe('rising');
		expect(mid?.progress).toBeGreaterThan(0);
		expect(mid?.progress).toBeLessThan(1);
		const done = spareBaySample(bay, riseOf(bay, 1000 + SPARE.doorsMs + SPARE.riseMs + 100, SPARE));
		expect(done?.phase).toBe('stopped');
		expect(done?.progress).toBe(1);
	});
});

describe('spacyLiftSample (#2228)', () => {
	it('maps opening, rising (up and down), and stopped phases from hangar lift state', () => {
		expect(spacyLiftSample(undefined, null)).toBeNull();
		const base = createLift(0);
		expect(spacyLiftSample(HANGAR, base)?.phase).toBe('stopped');

		const openingDoor: SpacyLift = { ...base, door: 0.4, ride: null };
		expect(spacyLiftSample(HANGAR, openingDoor)?.phase).toBe('opening');

		const rideUpWaitingDoor: SpacyLift = { ...base, door: 0.5, deck: 1, ride: 'up' };
		expect(spacyLiftSample(HANGAR, rideUpWaitingDoor)?.phase).toBe('opening');

		const rideUpMoving: SpacyLift = { ...base, door: 1, deck: 0.6, ride: 'up' };
		expect(spacyLiftSample(HANGAR, rideUpMoving)?.phase).toBe('rising');

		const rideDownMoving: SpacyLift = { ...base, door: 1, deck: 0.4, ride: 'down' };
		expect(spacyLiftSample(HANGAR, rideDownMoving)?.phase).toBe('rising');
	});
});

describe('stepLiftDeckCue (#2228)', () => {
	it('fires latch on cycle start, groan while rising, and thud on stop', () => {
		const start = stepLiftDeckCue('idle', 'opening');
		expect(start).toEqual({ phase: 'opening', latch: true, groan: false, thud: false });

		const move = stepLiftDeckCue(start.phase, 'rising');
		expect(move).toEqual({ phase: 'rising', latch: false, groan: true, thud: false });

		const hold = stepLiftDeckCue(move.phase, 'rising');
		expect(hold).toEqual({ phase: 'rising', latch: false, groan: true, thud: false });

		const stop = stepLiftDeckCue(hold.phase, 'stopped');
		expect(stop).toEqual({ phase: 'stopped', latch: false, groan: false, thud: true });

		const settled = stepLiftDeckCue(stop.phase, 'stopped');
		expect(settled).toEqual({ phase: 'stopped', latch: false, groan: false, thud: false });
	});

	it('fires latch when jumping directly from stopped to rising and suppresses thud on idle reset', () => {
		const direct = stepLiftDeckCue('stopped', 'rising');
		expect(direct).toEqual({ phase: 'rising', latch: true, groan: true, thud: false });

		const reset = stepLiftDeckCue('rising', 'idle');
		expect(reset).toEqual({ phase: 'idle', latch: false, groan: false, thud: false });
	});
});

describe('pickActiveLiftDeck (#2228)', () => {
	it('enforces a single active voice preferring rising over opening over stopped', () => {
		const opening = { phase: 'opening' as const, at: { x: 0, y: 0, z: 0 }, progress: 0 };
		const rising = { phase: 'rising' as const, at: { x: 50, y: 0, z: 0 }, progress: 0.5 };
		const stopped = { phase: 'stopped' as const, at: { x: 1, y: 0, z: 0 }, progress: 1 };
		expect(pickActiveLiftDeck([null, stopped, opening, rising], { x: 0, y: 0, z: 0 })).toBe(rising);
		expect(pickActiveLiftDeck([null, stopped, opening], { x: 0, y: 0, z: 0 })).toBe(opening);
		expect(pickActiveLiftDeck([null, null], null)).toBeNull();
	});
});

describe('pickLiftDeckAudio (#2228, #2477)', () => {
	it('is on by default and ?liftdeckaudio=off/0/false is the kill switch', () => {
		expect(pickLiftDeckAudio('')).toBe(true);
		expect(pickLiftDeckAudio('?liftdeckaudio=on')).toBe(true);
		expect(pickLiftDeckAudio('?liftdeckaudio=off')).toBe(false);
		expect(pickLiftDeckAudio('?liftdeckaudio=0')).toBe(false);
		expect(pickLiftDeckAudio('?liftdeckaudio=FALSE')).toBe(false);
	});
});
