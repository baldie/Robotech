import { describe, expect, it } from 'vitest';
import type { SpacyHangar } from '../city/spacyHangar';
import { HOLDS, holdProgress, pressHold } from '../hold/hold';
import { HOLD_MS } from '../input/tapHold';
import {
	createLift,
	deckTop,
	LIFT,
	liftHold,
	liftOffer,
	liftUseHold,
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
	veritechs: [],
	console: { x: 0, y: -32, z: -13, yaw: 0 },
	passage: null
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
		const going = run(open, { ...on(), held: true }, HOLDS.lift + 20);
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
		const up = run(free, { ...bottom, held: true }, HOLDS.lift + 20);
		expect(up.ride).toBe('up');
		// The deck waits under the door until it is open (#1774), then rides.
		expect(run(up, bottom, LIFT.rideMs + LIFT.doorMs + 200).deck).toBe(0);
	});

	it('shuts its door over the lowered deck nobody rides, and opens it for the ride up before the deck moves (#1774)', () => {
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		const going = run(open, { ...on(), held: true }, HOLDS.lift + 20);
		// Open all the way down.
		expect(run(going, on(), LIFT.rideMs / 2).door).toBe(1);
		const down = run(going, on(), LIFT.rideMs + 200);
		const gone = { ...on(1), craft: { x: 30, y: H.floor + STAND, z: -40 }, soles: H.floor };
		const shut = run(down, gone, LIFT.doorMs + 100);
		expect(shut.door).toBe(0);
		// The pilot on foot on the apron (no machine of theirs near): still shut.
		expect(run(shut, { ...gone, craft: null }, 3000).door).toBe(0);
		// Back in and held: the hold fills with the door shut, the door opens, then the deck rides.
		const up = run(shut, { ...on(1), held: true }, HOLDS.lift + 20);
		expect(up.ride).toBe('up');
		const opening = run(up, on(1), LIFT.doorMs / 2);
		expect(opening.door).toBeGreaterThan(0);
		expect(opening.door).toBeLessThan(1);
		expect(opening.deck).toBe(1);
		const rising = run(opening, on(1), LIFT.doorMs / 2 + 500);
		expect(rising.door).toBe(1);
		expect(rising.deck).toBeLessThan(1);
	});

	it('rides up under red, but red stops a ride down (#1774)', () => {
		const foe = { x: 200, y: 0, z: 0 };
		// A foe 200 m from the lift: a lowered deck, the door shut, the hold fills and the deck rides up.
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		const going = run(open, { ...on(), held: true }, HOLDS.lift + 20);
		const down = run(going, on(1), LIFT.rideMs + LIFT.doorMs + 200);
		expect(down.door).toBe(0);
		const red = { ...on(1), foes: [foe] };
		const below = stepLift(H, down, red, 16);
		expect(below.light).toBe('red');
		expect(liftOffer(below)).toBe('raise');
		const up = run(below, { ...red, held: true }, HOLDS.lift + 20);
		expect(up.ride).toBe('up');
		expect(run(up, red, LIFT.rideMs + LIFT.doorMs + 200).deck).toBe(0);
		// At the street the same foe stops a ride down.
		const top = run(createLift(), { ...on(), foes: [foe] }, LIFT.doorMs + 100);
		expect(top.light).toBe('red');
		expect(liftOffer(top)).toBeNull();
		expect(run(top, { ...on(), foes: [foe], held: true }, 2000).ride).toBeNull();
	});

	it('is red while a foe has the player spotted, at any range, and the ride down waits until it loses them (#1774)', () => {
		// A foe 600 m off, far outside `alarm`, but it has them spotted.
		const far = [{ x: 600, y: 0, z: 0 }];
		const spotted = { ...on(), foes: far, spotted: true };
		const top = run(createLift(), spotted, LIFT.doorMs + 100);
		expect(top.light).toBe('red');
		expect(run(top, { ...spotted, held: true }, 2000).ride).toBeNull();
		// It loses them: the hold fills.
		const lost = { ...on(), foes: far, spotted: false };
		const green = stepLift(H, top, lost, 16);
		expect(green.light).toBe('green');
		expect(run(green, { ...lost, held: true }, HOLDS.lift + 20).ride).toBe('down');
	});

	it("takes Battloid to Fighter's hold from the press, its ring filling over it, and letting go early cancels it (#1842)", () => {
		// One shared table (#1764): the lift's hold is tied to the press threshold; the repair keeps its 5 s.
		expect(HOLDS.lift).toBe(HOLDS.press);
		expect(HOLD_MS).toBe(HOLDS.press);
		expect(HOLDS.repair).toBe(5000);
		const ring = (l: SpacyLift, press = 0) => holdProgress(pressHold(liftUseHold(l), press));
		const open = run(createLift(), on(), LIFT.doorMs + 100);
		expect(ring(open)).toBe(0);
		// The press half way to a hold (not yet `held`): the ring is half round (the device's share), the deck still.
		const pressing = run(open, on(), HOLD_MS / 2);
		expect(pressing.ride).toBeNull();
		expect(ring(pressing, 0.5)).toBeCloseTo(0.5, 6);
		expect(ring(pressing, 1)).toBe(1);
		// Any other hold is drawn as core has it.
		expect(pressHold({ action: 'repair', heldMs: 10 }, 1)).toEqual({
			action: 'repair',
			heldMs: 10
		});
		expect(pressHold(null, 1)).toBeNull();
		// The press turns into a hold: the first held tick rides, the threshold counted once.
		const going = stepLift(H, pressing, { ...on(), held: true }, 1000 / 60);
		expect(going.ride).toBe('down');
		expect(ring(going)).toBe(0);
		// Held all the way down, it makes one ride; let go, up again from the hall takes the same hold.
		const down = run(going, { ...on(1), held: true }, LIFT.rideMs + 200);
		expect(down.ride).toBeNull();
		expect(run(down, { ...on(1), held: true }, 1000).ride).toBeNull();
		const bottom = stepLift(H, down, on(1), 16);
		expect(ring(bottom)).toBe(0);
		expect(stepLift(H, bottom, { ...on(1), held: true }, 1000 / 60).ride).toBe('up');
	});
});
