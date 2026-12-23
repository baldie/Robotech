/**
 * A tree that stops the gun's rounds shields a car the player left behind it
 * (#2723), as it does one the city parked there (#480, city/street).
 */
import { describe, expect, it } from 'vitest';
import { breakKindOf } from '../city/breakables';
import { itemSize } from '../city/kits';
import type { StreetSim } from '../city/street';
import { rulesOf, SCRIPTS } from '../golden.checks';
import type { Aim } from '../gun/gun';
import { type Vec3 } from '../math';
import { startRun } from '../net/start';
import { stepRun, type Run, type RunRules } from '../run';
import type { MovedCar } from './drive';

const rules = rulesOf(SCRIPTS.find((s) => s.name === 'city brawl')!);
const sim = rules.street as StreetSim;
const { props, cars } = { props: sim.placements, cars: rules.drive!.cars };
const start: Run = startRun(rules, { from: 'chase', speed: 150, stages: [] });

const hands = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	fire: () => true
};

/** A tree, a car left 5 m behind it and the gun 25 m in front, one line through all three. */
interface Line {
	readonly tree: number;
	readonly run: Run;
	readonly rules: RunRules;
}
const lineThrough = (tree: number): Line => {
	const p = props[tree]!;
	const car: MovedCar = {
		id: cars[0]!.id,
		x: p.x + 5,
		y: p.y,
		z: p.z,
		heading: 0,
		health: 3,
		dead: false
	};
	const origin: Vec3 = { x: p.x - 25, y: p.y + 3, z: p.z };
	const [dx, dy] = [car.x - origin.x, car.y + 0.7 - origin.y];
	const far = Math.hypot(dx, dy);
	const direction: Vec3 = { x: dx / far, y: dy / far, z: 0 };
	const fighterAim = (): Aim => ({ origin, direction });
	return {
		tree,
		// The craft hovers high above: only its gun's line is on the street.
		run: {
			...start,
			boost: false,
			craft: { ...start.craft, speed: 0, position: { x: p.x, y: 150, z: p.z } },
			cars: [car]
		},
		rules: { ...rules, guardian: { ...rules.guardian!, fighterAim } }
	};
};
const health = (run: Run) => run.cars![0]!.health;

/** Two seconds of the trigger held: every run, and the rounds a tree stopped up to it. */
function fight({ run, rules: r }: Line, ticks = 120) {
	const seen: { run: Run; stopped: number; fired: number; sparks: number }[] = [];
	let [stopped, fired, sparks] = [0, 0, 0];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, hands, r);
		run = step.run;
		fired += step.gun?.shots.length ?? 0;
		stopped += step.gun?.shots.filter((s) => s.tree).length ?? 0;
		sparks += step.cars?.length ?? 0;
		seen.push({ run, stopped, fired, sparks });
	}
	return seen;
}

/** Those with the line clear but for the tree: with no street, the same rounds reach the car. */
const lines = props
	.flatMap((p, i) =>
		breakKindOf(p.item) === 'tree' && !p.tip && p.y < 0.5 && itemSize(p.item)[1] * p.scale > 9
			? [i]
			: []
	)
	.slice(0, 40)
	.map(lineThrough)
	.filter((l) => health(fight({ ...l, rules: { ...l.rules, street: null } }, 60).at(-1)!.run) < 3)
	.slice(0, 3);

describe('a tree shields a car left behind it (#2723)', () => {
	it('the car takes nothing while the tree stands, and is hit once it is down', () => {
		expect(lines.length).toBeGreaterThan(0);
		for (const line of lines) {
			const seen = fight(line, 240);
			const standing = seen.filter((s) => !s.run.street?.breaks.down[line.tree]);
			const last = standing.at(-1)!;
			// Every round so far stopped on the tree.
			expect(last.stopped).toBeGreaterThan(5);
			expect(last.stopped).toBe(last.fired);
			expect(health(last.run)).toBe(3);
			expect(last.run.carStrikes ?? []).toEqual([]);
			expect(last.sparks).toBe(0);
			// The tree down, the same line reaches the car.
			expect(standing.length).toBeLessThan(seen.length);
			expect(health(seen.at(-1)!.run)).toBeLessThan(3);
		}
	});
});
