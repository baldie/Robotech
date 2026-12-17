import { describe, expect, it } from 'vitest';
import type { SpacyHangar } from '../city/spacyHangar';
import { REPAIR } from '../depot/repair';
import { HOLDS } from '../hold/hold';
import { HOLD_MS } from '../input/tapHold';
import { USE_HOLD_MS } from '../input/useHold';
import {
	createLift,
	deckTop,
	LIFT,
	liftFill,
	liftHold,
	liftOffer,
	pastTap,
	stepLift,
	type LiftSees,
	type LiftTuning,
	type SpacyLift
} from './lift';

const H: SpacyHangar = {
	building: 0,
	ground: 0,
	pad: { x0: -7, x1: 7, z0: -7, z1: 7 },
	at: { x: 0, y: 0, z: 0 },
	side: 14,
	out: [0, 1],
	hall: { x0: -50, x1: 50, z0: -60, z1: 13 },
	floor: -32,
	ceiling: -6,
	lights: [],
	destroids: [],
	veritechs: []
};

const STAND = 5;
const on = (deck = 0): LiftSees => ({
	craft: { x: 1, y: deckTop(H, deck) + STAND, z: -1 },
	soles: deckTop(H, deck),
	speed: 0,
	form: true,
	held: false,
	foes: []
});

const run = (lift: SpacyLift, sees: LiftSees, ms: number) => {
	let l = lift;
	for (let t = 0; t < ms; t += 1000 / 60) l = stepLift(H, l, sees, 1000 / 60);
	return l;
};

describe("the hangar's lift (#1258)", () => {
	it('opens its door for the machine near it, and shuts it once it goes', () => {
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		expect(open.door).toBe(1);
		const far = { ...on(), craft: { x: 200, y: 5, z: 0 }, soles: 0 };
		expect(run(open, far, LIFT.doorMs + 100).door).toBe(0);
	});

	it('is yellow idle, green with the machine still on its deck in a form it takes, red with a Zentradi near', () => {
		expect(createLift().light).toBe('yellow');
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		expect(open.light).toBe('green');
		expect(liftOffer(open)).toBe('lower');
		expect(stepLift(H, open, { ...on(), speed: 3 }, 16).light).toBe('yellow');
		expect(stepLift(H, open, { ...on(), form: false }, 16).light).toBe('yellow');
		expect(stepLift(H, open, { ...on(), craft: null }, 16).light).toBe('yellow');
		const near = { ...on(), foes: [{ x: LIFT.alarm - 20, y: 0, z: 0 }] };
		expect(stepLift(H, open, near, 16).light).toBe('red');
		// Red, the hold does nothing.
		expect(stepLift(H, open, { ...near, held: true }, 16).ride).toBeNull();
		const farFoe = { ...on(), foes: [{ x: LIFT.alarm + 20, y: 0, z: 0 }] };
		expect(stepLift(H, open, farFoe, 16).light).toBe('green');
	});

	it('rides down on the hold, holding the machine on its deck, and up again on a new hold', () => {
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		const going = run(open, { ...on(), held: true }, LIFT.holdMs + 20);
		expect(going.ride).toBe('down');
		expect(liftHold(H, going)).toBeCloseTo(deckTop(H, going.deck) + STAND, 6);
		// Held all the way, it still makes one ride: down, and a stop.
		const down = run(going, { ...on(), held: true }, LIFT.rideMs + 200);
		expect(down.ride).toBeNull();
		expect(down.deck).toBe(1);
		expect(deckTop(H, down.deck)).toBe(H.floor);
		expect(liftHold(H, down)).toBeNull();
		// Let go, then held again at the bottom: up.
		const bottom = { ...on(1) };
		const free = stepLift(H, down, bottom, 16);
		expect(liftOffer(free)).toBe('raise');
		const up = run(free, { ...bottom, held: true }, LIFT.holdMs + 20);
		expect(up.ride).toBe('up');
		expect(run(up, bottom, LIFT.rideMs + 200).deck).toBe(0);
	});

	it('keeps its door open while the deck is down', () => {
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		const going = run(open, { ...on(), held: true }, LIFT.holdMs + 20);
		const down = run(going, on(), LIFT.rideMs + 200);
		const gone = { ...on(1), craft: { x: 30, y: H.floor + STAND, z: -40 }, soles: H.floor };
		expect(run(down, gone, 3000).door).toBe(1);
	});

	it("takes the transform's hold from the press, its ring filling over it, and letting go early cancels it (#1842)", () => {
		// Tied to Battloid to Fighter's hold; the repair keeps its own 5 s.
		expect(LIFT.holdMs).toBe(HOLDS.press);
		expect(HOLD_MS).toBe(HOLDS.press);
		expect(REPAIR.holdMs).toBe(USE_HOLD_MS);
		expect(REPAIR.holdMs).not.toBe(LIFT.holdMs);
		// `held` arrives past the tap, so nothing is left for core to count.
		expect(pastTap()).toBe(0);
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		expect(liftFill(open)).toBe(0);
		// The press half way to a hold (not yet `held`): the ring is half round, the deck still.
		const pressing = run(open, on(), HOLD_MS / 2);
		expect(pressing.ride).toBeNull();
		expect(liftFill(pressing, 0.5)).toBeCloseTo(0.5, 6);
		expect(liftFill(pressing, 1)).toBe(1);
		// Not ready, no ring, whatever the press.
		expect(liftFill({ ...pressing, ride: 'down' }, 0.5)).toBe(0);
		// The press turns into a hold: the first held tick rides.
		const going = stepLift(H, pressing, { ...on(), held: true }, 1000 / 60);
		expect(going.ride).toBe('down');
		expect(liftFill(going, 1)).toBe(0);
		// Held all the way down, it makes one ride; up again from the hall takes the same hold.
		const down = run(going, { ...on(1), held: true }, LIFT.rideMs + 200);
		expect(down.ride).toBeNull();
		expect(run(down, { ...on(1), held: true }, 1000).ride).toBeNull();
		const bottom = stepLift(H, down, on(1), 16);
		expect(stepLift(H, bottom, { ...on(1), held: true }, 1000 / 60).ride).toBe('up');
	});

	it('a longer hold than the press counts the rest in core, its ring filling, letting go early cancels it (#1730)', () => {
		// The lift's own hold past the tap, as it was with the repair's 5 s: core fills that share.
		const t = { ...LIFT, holdMs: HOLD_MS + 1000 } as unknown as LiftTuning;
		expect(pastTap(t)).toBe(1000);
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		const held = { ...on(), held: true };
		const step = (l: SpacyLift, sees: LiftSees, ms: number) => {
			for (let x = 0; x < ms; x += 1000 / 60) l = stepLift(H, l, sees, 1000 / 60, t);
			return l;
		};
		const half = step(open, held, 500);
		expect(half.ride).toBeNull();
		// The press full (its share), half of core's: (350 + 500) / 1350.
		expect(liftFill(half, 1, t)).toBeCloseTo((HOLD_MS + 500) / t.holdMs, 1);
		const dropped = stepLift(H, half, on(), 16, t);
		expect(liftFill(dropped, 0, t)).toBe(0);
		expect(step(dropped, held, 900).ride).toBeNull();
		expect(step(dropped, held, 1100).ride).toBe('down');
	});
});
