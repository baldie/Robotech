// The Accelerate button in a shared world (#3294): the driver's page drives on
// its own button at once, the room steps the same, and nothing is put right.
import { describe, expect, it } from 'vitest';
import { forwardSpeed } from '../../drive';
import { STAND_STILL, type FootIntent } from '../../onfoot';
import type { Press } from '../messages';
import { startRun } from '../start';
import { quietCity } from './carPages.checks';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const rules = quietCity();
const car = rules.drive!.cars.find((c) => rules.drive!.condition(c.id) === 'whole')!;

/** Beside the first car's driver's door; everybody else a street's width further off. */
const beside = (seat: number) => {
	const out = (car.hw + 0.6 + seat * 3) * rules.drive!.code.DRIVER_SIDE;
	const at = {
		x: car.x + Math.cos(car.heading) * out,
		y: car.y,
		z: car.z - Math.sin(car.heading) * out
	};
	return startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'pilot', at, yaw: car.heading }]
	});
};

/** In with the button still held; held on; let go; pressed; the brake over it. */
const IN = 30;
const FREE = 60;
const GO = 63;
const BRAKE = 130;
function driver(tick: number): { presses?: Press[]; foot: FootIntent } {
	const held = { ...STAND_STILL, gas: true, sprint: true };
	if (tick < IN) return { foot: STAND_STILL };
	if (tick === IN) return { presses: ['exit'], foot: held };
	if (tick < FREE) return { foot: held };
	if (tick < GO) return { foot: STAND_STILL };
	return { foot: tick < BRAKE ? held : { ...held, forward: -1 } };
}

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }]
];

describe('the Accelerate button in a shared world (#3294)', () => {
	it.each(PIPES)(
		'on %s drives by a fresh press, and is never corrected',
		(_, pipe) => {
			let seated = 0;
			const h = createSharedRoom({
				rules,
				pipe,
				world: { start: () => beside(seated++) },
				script: (i, tick) =>
					i === 0 ? record(tick, driver(tick)) : record(tick, { foot: STAND_STILL })
			});
			const [mine, other] = h.pages;
			const speeds: number[] = [];
			let waited = 0;
			// The car on the page, by its run's clock: the room comes to each of them later.
			const drawn = new Map<number, unknown>();
			let same = 0;
			for (let t = 0; t < 200; t++) {
				h.run(1);
				if (mine!.run) drawn.set(mine!.run.clock, mine!.run.drive ?? null);
				const truth = h.inside.truth(mine!.mp.you!);
				if (truth && drawn.has(truth.clock)) {
					expect(drawn.get(truth.clock), `tick ${t}`).toEqual(truth.drive ?? null);
					same++;
				}
				const d = mine!.run?.drive;
				if (!d) continue;
				speeds.push(forwardSpeed(d));
				if (d.gasSpent) waited++;
				else if (!speeds.some((v) => v > 0)) expect(forwardSpeed(d)).toBe(0);
			}
			expect(waited).toBeGreaterThan(20);
			expect(Math.max(...speeds)).toBeGreaterThan(8);
			// The brake over the button, held to the end: into reverse.
			expect(speeds.at(-1)).toBeLessThan(0);
			// Every step of it as the room took it: nothing to pull the car back for.
			expect(same).toBeGreaterThan(150);
			expect(mine!.client.drift).toMatchObject({ desyncs: 0, worst: { metres: 0, radians: 0 } });
			expect(h.pages.map((p) => p.wrong)).toEqual([0, 0]);
			const there = h.inside.truth(other!.mp.you!)!.cars!.find((c) => c.id === car.id)!;
			expect(Math.hypot(there.x - car.x, there.z - car.z)).toBeGreaterThan(5);
		},
		20_000
	);
});
