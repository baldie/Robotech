import { describe, expect, it } from 'vitest';
import { chaseCamera } from '../camera/chase';
import { CITY, cityLayout, pilasters } from '../city/layout';
import { length, rotateVector, sub } from '../math';
import {
	ARRIVAL,
	arrivalCamera,
	arrivalCover,
	arrivalOver,
	controlWeight,
	createArrival,
	finishArrival,
	pickArrival,
	stepArrival,
	type Arrival
} from './arrival';
import { ceilingBreach } from './ceiling';

const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const STEP = 1000 / 60;

/** Steps an arrival until `until` says stop, or 20 s. */
function run(entry: number, until: (a: Arrival) => boolean = () => false) {
	let { arrival, craft } = createArrival(breach, entry);
	const crafts = [craft];
	for (let t = 0; t < 20_000 && !until(arrival); t += STEP) {
		const next = stepArrival(arrival, craft, STEP);
		arrival = next.arrival;
		craft = next.craft;
		crafts.push(craft);
	}
	return { arrival, craft, crafts };
}

describe('ceilingBreach', () => {
	it('sits on the ceiling, in one bay between the girders and the ribs', () => {
		const { hole, half } = breach;
		expect(hole.y).toBe(CITY.ceiling);
		const girders = pilasters();
		const bay = girders.findIndex((x, i) => hole.x > x && hole.x < girders[i + 1]!);
		expect(bay).toBeGreaterThanOrEqual(0);
		expect(hole.x - half.x).toBeGreaterThan(girders[bay]! + 5);
		expect(hole.x + half.x).toBeLessThan(girders[bay + 1]! - 5);
		for (let z = CITY.z0 + 175; z < CITY.z1 - 20; z += 350) {
			expect(Math.abs(hole.z - z)).toBeGreaterThan(half.z + 3);
		}
	});

	it('lines up over the boulevard as near as its bay allows, heading for the window wall', () => {
		const boulevard = layout.streets.find((s) => s.median > 0)!;
		expect(Math.abs(breach.hole.z - boulevard.at)).toBeLessThan(120);
		expect(breach.heading).toEqual({ x: 1, y: 0, z: 0 });
	});

	it('is a hole the fighter fits through', () => {
		expect(breach.half.x).toBeGreaterThan(30);
		expect(breach.half.z).toBeGreaterThan(30);
	});
});

describe('the descent', () => {
	it('starts above the ceiling, hidden, and comes down through the middle of the hole', () => {
		const { crafts } = run(140, (a) => a.phase !== 'descent');
		expect(crafts[0]!.position.y).toBeGreaterThan(CITY.ceiling + 20);
		const i = crafts.findIndex((c) => c.position.y < CITY.ceiling);
		const through = crafts[i]!.position;
		expect(Math.abs(through.x - breach.hole.x)).toBeLessThan(10);
		expect(Math.abs(through.z - breach.hole.z)).toBeLessThan(1);
	});

	it('levels off over the roofs, inside the hold, nose level and wings level', () => {
		const { craft } = run(140, (a) => a.phase !== 'descent');
		expect(craft.position.y).toBeGreaterThan(260);
		expect(craft.position.y).toBeLessThan(CITY.ceiling - CITY.girderDepth - 60);
		expect(craft.position.x).toBeLessThan(CITY.x1 - 600);
		const nose = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
		const up = rotateVector(craft.orientation, { x: 0, y: 1, z: 0 });
		expect(nose.y).toBeCloseTo(0, 2);
		expect(nose.x).toBeGreaterThan(0.99);
		expect(up.y).toBeGreaterThan(0.99);
	});

	it('never climbs on the way down', () => {
		const { crafts } = run(140, (a) => a.phase !== 'descent');
		for (let i = 1; i < crafts.length; i++) {
			expect(crafts[i]!.position.y).toBeLessThanOrEqual(crafts[i - 1]!.position.y + 1e-9);
		}
	});

	it('takes the same line at any entry speed, quicker or slower within limits', () => {
		const slow = run(40, (a) => a.phase !== 'descent');
		const fast = run(320, (a) => a.phase !== 'descent');
		expect(slow.craft.position.x).toBeCloseTo(fast.craft.position.x, 0);
		expect(slow.craft.position.y).toBeCloseTo(fast.craft.position.y, 0);
		expect(slow.craft.speed).toBe(ARRIVAL.speed[0]);
		expect(fast.craft.speed).toBe(ARRIVAL.speed[1]);
		const seconds = (r: { crafts: unknown[] }) => (r.crafts.length * STEP) / 1000;
		expect(seconds(slow)).toBeLessThan(4.5);
		expect(seconds(fast)).toBeGreaterThan(2);
	});

	it('is a step, not a jump: the craft moves its speed each step', () => {
		const { crafts } = run(150, (a) => a.phase !== 'descent');
		for (let i = 1; i < crafts.length; i++) {
			const moved = length(sub(crafts[i]!.position, crafts[i - 1]!.position));
			expect(moved).toBeLessThan((150 * STEP) / 1000 + 0.01);
		}
	});
});

describe('the handover', () => {
	it('hands control back over the handover window, then is flight', () => {
		const at = run(140, (a) => a.phase === 'handover');
		expect(controlWeight(at.arrival)).toBe(0);
		const half = run(140, (a) => a.phase === 'handover' && a.phaseMs >= ARRIVAL.handoverMs / 2);
		expect(controlWeight(half.arrival)).toBeGreaterThan(0.2);
		expect(controlWeight(half.arrival)).toBeLessThan(0.8);
		const done = run(140, (a) => a.phase === 'flight');
		expect(controlWeight(done.arrival)).toBe(1);
	});

	it('the descent has no control at all', () => {
		const { arrival } = createArrival(breach, 140);
		expect(controlWeight(arrival)).toBe(0);
	});
});

describe('arrivalCover', () => {
	it('starts black, holds, then fades in before the fighter breaks through', () => {
		const start = createArrival(breach, 140).arrival;
		expect(arrivalCover(start)).toBe(1);
		const held = run(140, (a) => a.ms >= ARRIVAL.coverMs - 1);
		expect(arrivalCover(held.arrival)).toBe(1);
		const clear = run(140, (a) => a.ms >= ARRIVAL.coverMs + ARRIVAL.fadeMs);
		expect(arrivalCover(clear.arrival)).toBe(0);
		expect(clear.craft.position.y).toBeGreaterThan(CITY.ceiling);
	});
});

describe('arrivalCamera', () => {
	const seat = (pose: { position: { x: number; y: number; z: number } }) =>
		chaseCamera(pose as never, null, STEP, 0.12);

	it('opens below the hole, looking up at it', () => {
		const { arrival, craft } = createArrival(breach, 140);
		const view = arrivalCamera(arrival, breach, craft, seat(craft))!;
		expect(view.eye.y).toBeLessThan(CITY.ceiling - 100);
		expect(view.eye.y).toBeGreaterThan(250);
		const look = sub(view.target, view.eye);
		expect(look.y / length(look)).toBeGreaterThan(0.5);
		expect(length(sub(view.target, breach.hole))).toBeLessThan(1);
	});

	it('follows the fighter once it is through', () => {
		const { arrival, craft } = run(140, (a) => a.travelled > ARRIVAL.lead + 60);
		const view = arrivalCamera(arrival, breach, craft, seat(craft))!;
		expect(length(sub(view.target, craft.position))).toBeLessThan(1);
	});

	it('ends in the chase seat before the handover, so the chase camera takes over without a cut', () => {
		const { arrival, craft } = run(140, (a) => a.travelled > a.path.total - 10);
		const chase = seat(craft);
		const view = arrivalCamera(arrival, breach, craft, chase)!;
		expect(length(sub(view.eye, chase.eye))).toBeLessThan(0.01);
		expect(view.boomOrientation).toEqual(craft.orientation);
	});

	it('swings round the fighter, never through it', () => {
		const { crafts } = run(140, (a) => a.phase !== 'descent');
		let { arrival, craft } = createArrival(breach, 140);
		for (let i = 1; i < crafts.length; i++) {
			({ arrival, craft } = stepArrival(arrival, craft, STEP));
			const view = arrivalCamera(arrival, breach, craft, seat(craft));
			if (!view) break;
			expect(length(sub(view.eye, craft.position))).toBeGreaterThan(25);
		}
	});

	it('is gone once the descent is over', () => {
		const { arrival, craft } = run(140, (a) => a.phase === 'handover');
		expect(arrivalCamera(arrival, breach, craft, seat(craft))).toBeNull();
	});
});

describe('pickArrival', () => {
	it('is on by default (#302, David’s verdict on #215)', () => {
		expect(pickArrival('')).toBe(true);
		expect(pickArrival('?autopilot=on')).toBe(true);
	});

	it('?arrival=off asks for #200’s cut to black; so does ?autopilot=off', () => {
		expect(pickArrival('?arrival=off')).toBe(false);
		expect(pickArrival('?autopilot=on&arrival=off')).toBe(false);
		expect(pickArrival('?autopilot=off')).toBe(false);
	});

	it('?arrival=on turns it on whatever the autopilot word says', () => {
		expect(pickArrival('?arrival=on')).toBe(true);
		expect(pickArrival('?autopilot=off&arrival=on')).toBe(true);
	});
});

describe('arrivalOver (#1478)', () => {
	it('is over with no arrival, and once off the route, though the run keeps its arrival', () => {
		expect(arrivalOver(null)).toBe(true);
		expect(arrivalOver(createArrival(breach, 140).arrival)).toBe(false);
		// The chase start and every run that came in: the arrival in 'flight' to the end of the run.
		const done = finishArrival(breach, 140).arrival;
		expect(done).not.toBeNull();
		expect(arrivalOver(done)).toBe(true);
		const landed = run(140, (a) => a.phase === 'flight').arrival;
		expect(arrivalOver(landed)).toBe(true);
	});
});
