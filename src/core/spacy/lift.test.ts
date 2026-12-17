import { describe, expect, it } from 'vitest';
import type { SpacyHangar } from '../city/spacyHangar';
import { REPAIR } from '../depot/repair';
import { HOLDS } from '../hold/hold';
import { USE_HOLD_MS } from '../input/useHold';
import {
	createLift,
	deckTop,
	LIFT,
	liftFill,
	liftHold,
	liftOffer,
	stepLift,
	type LiftSees,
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

	it("takes the transform's hold, the ring filling, and letting go early cancels it (#1842)", () => {
		// Tied to Battloid to Fighter's hold; the repair keeps its own 5 s.
		expect(LIFT.holdMs).toBe(HOLDS.press);
		expect(REPAIR.holdMs).toBe(USE_HOLD_MS);
		expect(REPAIR.holdMs).not.toBe(LIFT.holdMs);
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		expect(liftFill(open)).toBe(0);
		const held = { ...on(), held: true };
		// Held half the hold, the deck has not started: the ring is part-filled.
		const half = run(open, held, LIFT.holdMs / 2);
		expect(half.ride).toBeNull();
		expect(half.deck).toBe(0);
		expect(liftFill(half)).toBeGreaterThan(0.45);
		expect(liftFill(half)).toBeLessThan(0.55);
		// Let go early: the hold is cancelled, the ring empty, and the next hold starts from nothing.
		const dropped = stepLift(H, half, on(), 16);
		expect(dropped.ride).toBeNull();
		expect(liftFill(dropped)).toBe(0);
		const again = run(dropped, held, LIFT.holdMs - 100);
		expect(again.ride).toBeNull();
		// The ring completes: the ride starts.
		const going = run(again, held, 200);
		expect(going.ride).toBe('down');
		expect(liftFill(going)).toBe(0);
		// Up again from the hall takes the same hold.
		const down = run(going, held, LIFT.rideMs + 200);
		const bottom = stepLift(H, down, on(1), 16);
		expect(run(bottom, { ...on(1), held: true }, LIFT.holdMs - 100).ride).toBeNull();
		expect(run(bottom, { ...on(1), held: true }, LIFT.holdMs + 100).ride).toBe('up');
	});
});
