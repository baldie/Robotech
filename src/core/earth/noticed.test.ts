// On-foot Invid noticing on the fixed sim tick (#3468), off real runs of the town.
import { describe, expect, it } from 'vitest';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { heardBy, stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { skyOn } from './arrivals';
import { before, begin, last, play, pulled, rulesFor } from './flowers.checks';
import { scoutAt } from './scout';
import { dataOf, townOf } from './scout.checks';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
const STAND = hands();

const onFoot = (scoutX: number, heading: number): Run => ({
	...placePilot(
		startRun(rules, { from: 'deck', speed: 0, stages: [] }),
		rules,
		{ x: -20, y: 0, z: 0 },
		0
	),
	scouts: [scoutAt(world, { x: scoutX, z: 0 }, heading)]
});

describe('noticed hum event on the fixed sim tick (#3468)', () => {
	it('rises on RunStep.noticed before the Scout spots you, reaches 1 when spotted, and stops on MIA', () => {
		let run = onFoot(-55, Math.PI / 2);
		const preSpot: number[] = [];
		let spottedAt = -1;
		let afterSpot = 0;
		let miaNoticed: number | undefined;
		for (let t = 0; t < 60 * 15; t++) {
			const step = stepRun(run, STAND, rules);
			if (spottedAt < 0 && step.scouts?.spotted) spottedAt = t;
			if (spottedAt < 0 && step.noticed !== undefined) preSpot.push(step.noticed);
			if (spottedAt >= 0 && !step.run.death.mia && step.noticed !== undefined)
				afterSpot = Math.max(afterSpot, step.noticed);
			run = step.run;
			if (run.death.mia) {
				miaNoticed = step.noticed;
				break;
			}
		}
		expect(spottedAt).toBeGreaterThan(0);
		// You feel it noticing you before it has spotted you, and it rises across the glimpse.
		expect(preSpot.length).toBeGreaterThan(3);
		expect(preSpot[0]!).toBeGreaterThan(0);
		expect(preSpot.at(-1)!).toBeGreaterThan(preSpot[0]!);
		expect(preSpot.at(-1)!).toBeLessThan(1);
		expect(afterSpot).toBe(1);
		expect(miaNoticed).toBeUndefined();
	});

	it('is omitted when no Invid is noticing you, and when riding a vehicle', () => {
		// Facing away and far out of near-sight: unaware, silent.
		const calm = onFoot(-55, -Math.PI / 2);
		expect(stepRun(calm, STAND, rules).noticed).toBeUndefined();

		// Riding the Cyclone (run.drive present): engine hum rules, never noticed hum.
		const riding: Run = {
			...onFoot(-30, Math.PI / 2),
			drive: {
				id: 1,
				cls: 'cyclone',
				x: -20,
				y: 0,
				z: 0,
				heading: 0,
				vx: 0,
				vz: 0,
				speed: 0,
				boost: 0,
				dead: false,
				dry: false,
				seat: 'driver'
			} as unknown as NonNullable<Run['drive']>
		};
		expect(stepRun(riding, STAND, rules).noticed).toBeUndefined();
	});

	it('delivers noticed only to the player whose step it was, never to a teammate', () => {
		const run = onFoot(-30, Math.PI / 2);
		const step = stepRun(run, STAND, rules);
		expect(step.noticed).toBeGreaterThan(0);
		const events = stepEvents('ada', run, step, rules);
		expect(heardBy('ada', { run: step.run as never, events }).noticed).toBe(step.noticed);
		expect(heardBy('ben', { run: step.run as never, events }).noticed).toBeUndefined();
	});

	it('is silent while a wave a torn flower called is still coming down, and heard once it stands (#4218)', () => {
		const lull = rulesFor('&at=yard&wave=lull');
		const steps = pulled(before('street', [], lull, begin(lull)), lull);
		steps.push(...play(last(steps), 40_000, STAND, lull));
		const called = steps.filter((s) => s.run.scouts?.length);
		const falling = called.filter((s) => s.run.scouts!.every(skyOn));
		// They know where the plant was all the way down, and the pilot stays on foot by it.
		expect(falling.length).toBeGreaterThan(60 * 25);
		expect(falling.every((s) => s.run.scouts!.some((i) => i.alert.state === 'heard'))).toBe(true);
		expect(falling.every((s) => s.run.foot && !s.run.drive && !s.run.death.mia)).toBe(true);
		expect(falling.filter((s) => s.noticed !== undefined)).toHaveLength(0);
		// On its feet, one searching for it is heard as ever.
		const stood = called.find((s) => s.run.scouts!.some((i) => !skyOn(i)))!;
		expect(stood.noticed).toBeGreaterThanOrEqual(0.6);
	}, 20_000);
});
