import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT } from './alert';
import { createShield } from '../collision/shield';
import { FALLBACK } from './fallback';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { cityRoam } from './cityRoam';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { MIDTURN, midturnEnabled, turnerOf, turnsBack } from './midturn';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry, type RoamRules } from './roam';
import { streetField, streetsTo } from './wayfind';

describe('the mid-street turn (#1150): a foe counts how far along the street it is', () => {
	const layout = macrossCity(3);
	const world = roamWorld(layout, cityWorld(layout));

	it('is standard, and `?midturn=off` is its kill switch', () => {
		expect(midturnEnabled('')).toBe(true);
		expect(midturnEnabled('?midturn=off')).toBe(false);
		expect(roamRules(world).midturn).toBe(MIDTURN);
		expect(cityRoam(world, CITY_BEHAVIOUR, '')!.midturn).toBe(MIDTURN);
		expect(cityRoam(world, CITY_BEHAVIOUR, '?midturn=off')!.midturn).toBeNull();
	});

	it('gives each unit type its own: the Regult plods on, the Glaug takes the shorter way', () => {
		expect(MIDTURN.tactical.slack).toBeGreaterThan(MIDTURN.officer.slack);
		expect(MIDTURN.officer.slack).toBe(0);
		expect(turnerOf(MIDTURN, undefined)).toBe(MIDTURN.boss);
	});

	describe('turnsBack', () => {
		it('with no turner, goes by the ends alone, as before', () => {
			expect(turnsBack(-100, -110, 190, 10, null)).toBe(true);
			expect(turnsBack(-110, -100, 10, 190, null)).toBe(false);
		});
		it('counts the street left to each end', () => {
			// 10 m short of the end ahead, whose way on is 10 m longer: it goes on.
			expect(turnsBack(-100, -110, 190, 10, MIDTURN.officer)).toBe(false);
			// 10 m along, the way back is the shorter: it turns.
			expect(turnsBack(-100, -110, 10, 190, MIDTURN.officer)).toBe(true);
		});
		it('the grunt turns only for a way back that saves its slack', () => {
			const g = MIDTURN.tactical;
			expect(turnsBack(-100, -100 - g.slack, 50, 50, g)).toBe(false);
			expect(turnsBack(-100, -101 - g.slack, 50, 50, g)).toBe(true);
		});
	});

	describe('in Macross City', () => {
		// City 3: the street (3,3) to (4,3), 173 m. A sound at (4,0) is 493 m by
		// street from (3,3) and 617 m from (4,3): the end behind ranks better,
		// but 90 % along, the way on is the shorter by 15 m.
		const base: RoamRules = { ...roamRules(world, CITY_BEHAVIOUR, null, ALERT), learned: null };
		const goal = { x: world.xs[4]!, y: 0, z: world.zs[0]! };

		it('is a street where the end behind ranks better, and the way on is shorter', () => {
			const f = streetField(world, 4, 0);
			const back = streetsTo(world, f, 3, 3);
			const on = streetsTo(world, f, 4, 3);
			const length = world.xs[4]! - world.xs[3]!;
			expect(back).toBeLessThan(on);
			expect(0.9 * length + back).toBeGreaterThan(0.1 * length + on);
		});

		/** Where an officer 90 % down that street is after `s` seconds, heading for the sound. */
		function after(rules: RoamRules, role: Role, s: number) {
			const x = world.xs[3]! + 0.9 * (world.xs[4]! - world.xs[3]!);
			const at = { x, y: REGULT.stand, z: world.zs[3]! };
			let l = startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: lookRotation({ x: 1, y: 0, z: 0 }),
					moving: true,
					health: createHealth('heavy'),
					role,
					walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 }
				},
				rules
			);
			l = { ...l, roam: { ...l.roam!, node: { i: 4, j: 3 }, from: { i: 3, j: 3 }, joined: true } };
			const quarry: Quarry = {
				position: { x: 1e5, y: 0, z: 1e5 },
				afoot: true,
				forward: null,
				noise: [{ at: goal, reach: 1e7 }]
			};
			let reached = Infinity;
			for (let k = 0; k < (s * 1000) / STEP_MS; k++) {
				l = stepRoam(l, rules, quarry, STEP_MS).lead;
				if (reached === Infinity && Math.hypot(l.position.x - goal.x, l.position.z - goal.z) < 12)
					reached = ((k + 1) * STEP_MS) / 1000;
			}
			return { x: l.position.x, start: x, reached };
		}

		it('90 % along, it goes on to the next corner, not the whole street back', () => {
			const on = after(base, 'officer', 2);
			expect(on.x).toBeGreaterThan(on.start);
			const off = after({ ...base, midturn: null }, 'officer', 2);
			expect(off.x).toBeLessThan(off.start);
		});

		it('and reaches the sound no later', () => {
			const on = after(base, 'officer', 60).reached;
			const off = after({ ...base, midturn: null }, 'officer', 60).reached;
			expect(on).toBeLessThan(Infinity);
			expect(on).toBeLessThanOrEqual(off);
		});
	});
	describe('backing up and running are unchanged', () => {
		// Their ranks are only a way, not metres to a goal: the count stays out of them.
		const w7 = roamWorld(macrossCity(7), cityWorld(macrossCity(7)));
		const runs: RoamRules = {
			...roamRules(w7),
			learned: null,
			fallback: { ...FALLBACK, tactical: { ...FALLBACK.tactical!, chance: 1 } }
		};
		const at = { x: w7.xs[3]!, y: REGULT.stand, z: w7.zs[3]! };
		/** A foe whose shield is beaten flat, a Veritech (`dx`, `dz`) m off: its path while it falls back. */
		function path(rules: RoamRules, role: Role, seed: number, dx: number, dz: number) {
			let l = startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: lookRotation({ x: 0, y: 0, z: 1 }),
					moving: true,
					health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
					role,
					shield: { ...createShield(), capacity: 2, spent: 2, down: true, hitAt: 1000 },
					walker: {
						stand: REGULT.stand,
						grounded: true,
						stride: 0,
						hopMs: 0,
						...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
					}
				},
				rules,
				seed
			);
			const quarry: Quarry = {
				position: { x: at.x + dx, y: 8, z: at.z + dz },
				afoot: false,
				forward: { x: -dx, y: 0, z: -dz }
			};
			const out: number[] = [];
			for (let k = 0; k < (12 * 1000) / STEP_MS; k++) {
				if (l.shield && k % 24 === 0)
					l = { ...l, shield: { ...l.shield, hitAt: l.shield.hitAt + 1 } };
				l = stepRoam(l, rules, quarry, STEP_MS).lead;
				// Only while it falls back: once over, it hunts, and counts as any foe does.
				if ((l.roam!.retreat?.phase ?? 'none') === 'none') {
					if (out.length) break;
					continue;
				}
				out.push(l.position.x, l.position.z);
			}
			return out;
		}

		it('a grunt that broke and runs, and an officer backing away, go as with the count off', () => {
			let steps = 0;
			for (const role of ['tactical', 'officer'] as const)
				for (const seed of [0, 1])
					for (const [dx, dz] of [
						[0, 150],
						[90, 60],
						// Where its back-off ranks the ends by metres from the machine and the
						// end behind can rank the better: a count here would change its way.
						[0, 100],
						[26, -97],
						[-100, 0],
						[125, 217]
					] as const) {
						const a = path(runs, role, seed, dx, dz);
						expect(a).toEqual(path({ ...runs, midturn: null }, role, seed, dx, dz));
						steps += a.length / 2;
					}
			// It did fall back, and for a good while.
			expect(steps).toBeGreaterThan(32 * 60);
		});
	});
});
