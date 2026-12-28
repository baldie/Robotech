// Waves on Earth (#2906) played for minutes on end: invidWaves.test.ts is the sample.
import { describe, expect, it } from 'vitest';
import { Panes } from '../city/glass';
import { TIERS } from '../combat/damage';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { begin, hidden, playWaves, rules, sim, world } from './invidWaves.checks';
import { scoutAt } from './scout';

describe('one wave after another (#2906)', () => {
	it('plays from the chase to the third wave and past it, no Invid stuck and no wave without an end', () => {
		const { ended, run } = playWaves(330);
		expect(ended).toEqual([0, 1, 2]);
		expect(run.waves).toMatchObject({ index: 3, phase: 'fighting', kills: 12, scouts: 12 });
		expect(run.waves!.worth).toBe(12 * TIERS.grunt);
	}, 30_000);
});

describe('an end to every wave (#2906)', () => {
	// (From a roof, until it could fly up there: #3301.)
	it('can be won with an empty tank and no mines: the hand blaster, from inside a house it cannot get into', () => {
		const run = hidden(begin());
		// Well inside a ground-floor window with no glass in it, looking out.
		const gone = new Set(sim.brokenPanes.map((p) => p.id));
		const pane = sim.layout.buildings
			.flatMap((_, id) => new Panes(sim.layout).ofBuilding(id))
			.find((p) => p.y < 3 && gone.has(p.id))!;
		const [ox, oz] = pane.out;
		const off = (d: number) => ({ x: pane.x + ox * d, z: pane.z + oz * d });
		let now: Run = {
			...placePilot(run, rules, { ...off(-2.5), y: 0.1 }, Math.atan2(ox, oz)),
			tank: { ...run.tank!, level: 0 },
			waves: { ...run.waves!, index: 1 },
			scouts: [scoutAt(world, off(9), Math.atan2(-ox, -oz))]
		};
		let t = 0;
		for (; t < 60 * 260 && now.waves!.phase === 'fighting' && !now.death.mia; t++) {
			const { position: p, yaw, pitch } = now.foot!;
			const s = now.scouts![0]!.position;
			const eye = { x: p.x, y: p.y + 1.6, z: p.z };
			const to = { x: s.x - eye.x, y: s.y + 1.2 - eye.y, z: s.z - eye.z };
			const flat = Math.hypot(to.x, to.z);
			const foot = {
				...onFoot.STAND_STILL,
				turn: Math.atan2(
					Math.sin(Math.atan2(to.x, to.z) - yaw),
					Math.cos(Math.atan2(to.x, to.z) - yaw)
				),
				tilt: Math.atan2(to.y, flat) - pitch
			};
			now = stepRun(now, hands({ foot: () => foot, shoot: () => t % 15 === 0 }), rules).run;
		}
		expect(now.death.mia).toBeNull();
		expect(now.waves).toMatchObject({ phase: 'quiet', kills: 1 });
	}, 30_000);
});
