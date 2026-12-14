import { describe, expect, it } from 'vitest';
import type { SpacyHangar } from '../city/spacyHangar';
import {
	createLift,
	deckTop,
	LIFT,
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
		const going = stepLift(H, open, { ...on(), held: true }, 16);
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
		const up = stepLift(H, free, { ...bottom, held: true }, 16);
		expect(up.ride).toBe('up');
		expect(run(up, bottom, LIFT.rideMs + 200).deck).toBe(0);
	});

	it('keeps its door open while the deck is down', () => {
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		const down = run(stepLift(H, open, { ...on(), held: true }, 16), on(), LIFT.rideMs + 200);
		const gone = { ...on(1), craft: { x: 30, y: H.floor + STAND, z: -40 }, soles: H.floor };
		expect(run(down, gone, 3000).door).toBe(1);
	});
});
