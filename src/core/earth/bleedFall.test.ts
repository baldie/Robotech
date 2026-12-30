// An Invid killed up in the air (#3545) lies in one pool, where it comes down: not one for every step of its fall.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Run, RunRules } from '../run';
import { inSky } from './arrivals';
import type { Bled } from './bleed';
import { royalAt } from './royal';
import { ROYAL_CODE } from './royalStep';
import { scoutAt, scoutUp, stepScout, type Scout } from './scout';
import { apart, townOf } from './scout.checks';
import { skyOf } from './scoutFly';
import { kill, play, skyRules, skyRun } from './skyfall.checks';

const KINDS = ['scout', 'soldier', 'shockTrooper'] as const;
const crowd = skyRules(5, '&wave=8&bigger=waves');
const high = play(skyRun(crowd), 24, crowd);
const falling = (s: Scout) => !scoutUp(s) && (s.flight?.phase === 'air' || !!s.drop);

interface Laid extends Bled {
	/** Whether any Invid was still on its way down, dead, as it was laid. */
	readonly early: boolean;
}
/** What is bled in `seconds` of `run`, and the run after them. */
function bledIn(run: Run, rules: RunRules, seconds: number) {
	const bled: Laid[] = [];
	const end = play(run, seconds, rules, ({ run: now, scouts }) => {
		const early = now.scouts!.some(falling);
		bled.push(...(scouts?.bled ?? []).map((b) => ({ ...b, early })));
	});
	const of = (kind: Bled['kind']) => bled.filter((b) => b.kind === kind);
	return { end, pools: of('pool'), splashes: of('splash') };
}
const still = (run: Run, id: number): Vec3 => run.scouts!.find((s) => s.id === id)!.position;

describe('an Invid shot out of the sky (#3545)', () => {
	it.each(KINDS)('lies in one pool, where it lands: a %s', (kind) => {
		const s = high.scouts!.find((o) => (o.kind ?? 'scout') === kind)!;
		expect(inSky(s)).toBe(true);
		expect(s.position.y).toBeGreaterThan(30);
		// Hurt a little, which is enough up there, or killed outright.
		for (const damage of [0.25, s.health.max]) {
			const { end, pools, splashes } = bledIn(kill(high, crowd, s.id, damage), crowd, 8);
			expect(pools).toHaveLength(1);
			expect(pools[0]).toMatchObject({ at: still(end, s.id), early: false });
			expect(splashes).toHaveLength(1);
		}
	});

	it('is one pool each for two of them', () => {
		const two = high.scouts!.filter((s) => !s.kind).slice(0, 2);
		const shot = two.reduce((run, s) => kill(run, crowd, s.id), high);
		const { end, pools } = bledIn(shot, crowd, 8);
		expect(pools).toHaveLength(2);
		for (const { id } of two)
			expect(pools.filter((p) => apart(p.at, still(end, id)) < 0.01)).toHaveLength(1);
	});

	it('lies in one pool, where it lands: an enforcer (#3773)', () => {
		const tenth = skyRules(5, '&wave=10&bigger=waves');
		const aloft = play(skyRun(tenth), 25, tenth);
		const e = aloft.scouts!.find((o) => o.kind === 'enforcer')!;
		expect(inSky(e)).toBe(true);
		expect(e.position.y).toBeGreaterThan(30);
		const { end, pools, splashes } = bledIn(kill(aloft, tenth, e.id, e.health.max), tenth, 8);
		expect(still(end, e.id).y).toBeLessThan(2);
		expect(pools).toHaveLength(1);
		expect(pools[0]).toMatchObject({ at: still(end, e.id), early: false });
		expect(splashes).toHaveLength(1);
	});
});

describe('an Invid killed in a flight of its own (#3545)', () => {
	it('lies in one pool, where it lands', () => {
		const rules = skyRules(5, '');
		const world = rules.scouts!.world;
		const stood = scoutAt(world, { x: -60, z: 0 }, 0, 1);
		const { position: p } = stood;
		const flier: Scout = {
			...stood,
			position: { ...p, y: p.y + 14 },
			flight: { phase: 'air', ms: 500, to: { x: p.x, z: p.z + 20 }, vy: 0, legs: 1 }
		};
		const run = play({ ...skyRun(rules, { x: 0, z: 300 }), scouts: [flier] }, 0.2, rules);
		expect(run.scouts![0]!.flight?.phase).toBe('air');
		const { end, pools } = bledIn(kill(run, rules, 1), rules, 5);
		expect(pools).toHaveLength(1);
		expect(pools[0]).toMatchObject({ at: still(end, 1), early: false });
	});

	it('lies in one pool where it lands: a Royal Command Battloid (#3432)', () => {
		const town = skyRules(5, '&bigger=waves');
		// The town's rules do not bring its code themselves till its waves do.
		const rules: RunRules = { ...town, scouts: { ...town.scouts!, royals: ROYAL_CODE } };
		const s = royalAt(rules.scouts!.world, { x: -60, z: 0 }, 0, 50, 14);
		const run: Run = { ...skyRun(rules, { x: 0, z: 300 }), scouts: [s] };
		expect(s.flight?.phase).toBe('air');
		const { end, pools } = bledIn(kill(run, rules, 50, s.health.max), rules, 5);
		expect(pools).toHaveLength(1);
		expect(pools[0]).toMatchObject({ at: still(end, 50), early: false });
	});

	it('leaves no second pool when the roof it lies on goes from under it', () => {
		const { world: dry, sim } = townOf(5);
		const world = { ...dry, bleeds: true as const };
		const sky = skyOf(sim.layout, sim.world);
		const id = sim.layout.buildings.findIndex(
			(b, k) => !b.prefab && b.parts[0]!.y1 >= 8 && !!sky.roof(k)
		);
		const { lot } = sim.layout.buildings[id]!;
		const mid = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
		const stood = scoutAt(dry, mid, 0);
		const y = sky.roof(id)!.surface(mid.x, mid.z)!;
		let s: Scout = {
			...stood,
			position: { ...mid, y },
			roof: id,
			health: { ...stood.health, left: 0 }
		};
		const pools: number[] = [];
		for (let t = 0; t < 300; t++) {
			const step = stepScout(s, null, world, STEP_MS, t < 60 ? undefined : (b) => b === id);
			s = step.scout;
			if (step.bled?.some((b) => b.kind === 'pool')) pools.push(t);
		}
		expect(s.position.y).toBeLessThan(y - 2);
		expect(pools).toEqual([0]);
	});
});
