// A parked car on fire keeps its fire when another car rams it (#2880): the
// ram makes it a moved car, and it still blows when its fuse says, by the one
// rule every car burns by (#1853, drive/fuse). On a real city's run stepped by
// `stepRun`: the rounds land in the street's own record, and the ram is driven.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { CAR_BLAST } from '../city/carBlast';
import { startRun } from '../net/start';
import type { StreetSim } from '../city/street';
import { stepRun, type Run, type RunStep } from '../run';
import { FUSE, kit, rules, still } from './carFuse.checks';
import { loneCar } from './runOver.checks';

const street = rules.street as StreetSim;
const target = loneCar(rules);
const prop = street.placements.findIndex((p) => p.x === target.x && p.z === target.z);

/** The pilot at the wheel, rolling at `speed` m/s up the tail of `target`, which `rounds` rounds hit on the first step. */
function rolling(speed: number, rounds: number = CAR_BLAST.hp): Run {
	const run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'drive', dying: false }]
	});
	const d = run.drive!;
	const back = target.hd + kit.cars[d.id]!.hd + 0.5;
	const fx = Math.sin(target.heading),
		fz = Math.cos(target.heading);
	const now = run.street!;
	const pending = Array.from({ length: rounds }, () => ({ key: prop, due: 0, damage: 1 }));
	return {
		...run,
		drive: {
			...d,
			x: target.x - fx * back,
			y: target.y,
			z: target.z - fz * back,
			heading: target.heading,
			vx: fx * speed,
			vz: fz * speed
		},
		street: { ...now, damage: { ...now.damage, pending } }
	};
}

/** Steps `run` for `ms` with nothing held: every step. */
function on(run: Run, ms: number): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		steps.push(stepRun(run, still, rules));
		run = steps.at(-1)!.run;
	}
	return steps;
}
const struck = (run: Run) => run.cars?.find((c) => c.id === target.id);
const fuseOf = (run: Run) => run.street!.damage.fuses.find((f) => f.key === prop)?.fuse;

describe('a burning parked car rammed by a driven one (#2880)', () => {
	it.each([6, 14])(
		'at %d m/s it burns on with the fuse it had, and blows once, on time',
		(speed) => {
			const steps = on(rolling(speed), FUSE + 1000);
			const lit = steps.map((s) => fuseOf(s.run)).find((f) => f);
			expect(lit, 'the rounds set it alight').toBeDefined();
			const hit = steps.find((s) => struck(s.run));
			expect(hit, 'it was rammed').toBeDefined();
			expect(hit!.run.clock).toBeLessThan(lit!.until);
			expect(struck(hit!.run)).toMatchObject({ health: 0, dead: true, burning: lit });
			// One blast from it, the car's own or the street's, on the step the fuse burns down.
			const blasts = steps.flatMap((s) => [
				...(s.carBlasts ?? []).filter((b) => b.id === target.id).map(() => s.run.clock),
				...(s.street?.blasts ?? []).filter((b) => b.id === prop).map(() => s.run.clock)
			]);
			expect(blasts).toHaveLength(1);
			expect(blasts[0]).toBeGreaterThanOrEqual(lit!.until);
			expect(blasts[0]).toBeLessThan(lit!.until + STEP_MS);
			expect(struck(steps.at(-1)!.run)).toMatchObject({ blown: true });
		}
	);

	it('leaves one only dented as it was: dead, no fire, no blast', () => {
		const steps = on(rolling(6, CAR_BLAST.dentAt), 2000);
		const after = struck(steps.at(-1)!.run);
		expect(after).toMatchObject({ dead: true });
		expect(after!.health).toBeGreaterThan(0);
		expect(after!.burning).toBeUndefined();
		expect(steps.some((s) => s.carBlasts)).toBe(false);
	});
});
