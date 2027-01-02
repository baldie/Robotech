/** The player's missiles meeting the enemy's in the air (#4532), one step at a time. */
import { describe, expect, it } from 'vitest';
import { ARMOUR, launcherAt } from '../drive/armour';
import { launched as swarmOf, stepSwarm, type SwarmMissile } from '../earth/royalSwarm';
import type { FlightState } from '../flight/model';
import { createPilot } from '../onfoot/pilot';
import { boxOccluders } from '../world/occlusion';
import { box } from '../collision/proxy';
import type { Vec3 } from '../math';
import {
	createMissiles,
	MISSILE,
	stepMissiles,
	type Burst,
	type Incoming,
	type Missile,
	type MissileState,
	type MissileTuning,
	type MissileWorld
} from './missile';

const STEP = 1000 / 60;
const craft: FlightState = {
	position: { x: 0, y: 0, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 0
};
const NONE: MissileWorld = { occluders: null, target: null };

/** One missile in the air from the origin up +z at `speed`, its motor not yet lit. */
function one(speed: number, over: Partial<Missile> = {}): MissileState {
	const state = createMissiles(2);
	const zero = () => ({ x: 0, y: 0, z: 0 });
	const m: Missile = {
		...(state.slots[0] as Missile),
		...{ live: true, gen: 1, position: zero(), before: zero(), checked: zero(), from: zero() },
		...{ velocity: { x: 0, y: 0, z: speed }, course: { x: 0, y: 0, z: 1 } },
		...over
	};
	return { ...state, slots: [m, state.slots[1]!] };
}
/** An enemy missile at `z` ahead and `x` aside, coming the other way at `speed`. */
const coming = (z: number, x = 0, speed = 0): Incoming => ({
	before: { x, y: 0, z: z + (speed * STEP) / 1000 },
	at: { x, y: 0, z }
});
const step = (state: MissileState, incoming: readonly Incoming[], world = NONE) =>
	stepMissiles(state, false, true, craft, { ...world, incoming }, STEP);

describe('a missile meeting one of theirs (#4532)', () => {
	it('bursts on it, off the target, and is gone', () => {
		const state = one(60);
		const out = step(state, [coming(5)]);
		expect(out.bursts).toMatchObject([{ met: 0, onTarget: false }]);
		expect(out.hits).toBe(0);
		expect(state.slots[0]!.live).toBe(false);
		expect(step(state, [coming(5)]).bursts).toHaveLength(0);
	});

	it('meets it however fast the two close: never one step this side and the next beyond', () => {
		for (let z = 20; z < 50; z += 1.7) {
			const state = one(1500, { dumb: false });
			let met = 0;
			let at = z + 60;
			for (let t = 0; t < 8 && !met; t++) {
				const was = at;
				at -= 1800 / 60;
				const theirs = { before: { x: 0, y: 0, z: was }, at: { x: 0, y: 0, z: at } };
				met = step(state, [theirs]).bursts.filter((b) => b.met === 0).length;
			}
			expect(met, `from ${z}`).toBe(1);
		}
	});

	it('goes by one that is wide of it, and both fly on', () => {
		const state = one(60);
		expect(step(state, [coming(0.5, MISSILE.meets + 1)]).bursts).toHaveLength(0);
		expect(state.slots[0]!.live).toBe(true);
	});

	it('takes one each: two at one of theirs spend one of them', () => {
		const state = one(60);
		const twin = { ...(state.slots[0] as Missile), position: { x: 1, y: 0, z: 0 } };
		const both = { ...state, slots: [state.slots[0]!, twin] };
		const out = step(both, [coming(5)]);
		expect(out.bursts).toHaveLength(1);
		expect(both.slots.filter((m) => m.live)).toHaveLength(1);
		const two = { ...state, slots: [state.slots[0]!, twin] };
		const met = step({ ...two, slots: two.slots.map((m) => ({ ...m, live: true }) as Missile) }, [
			coming(5),
			coming(5, 1)
		]).bursts.map((b) => b.met);
		expect(met.sort()).toEqual([0, 1]);
	});

	it('not through a wall, nor a Heavy Rocket, which flies on through them', () => {
		const wall = boxOccluders([box({ x: 0, y: 0, z: 0.6 }, { x: 50, y: 50, z: 0.1 })]);
		const out = step(one(60), [coming(13)], { occluders: wall, target: null });
		expect(out.bursts).toMatchObject([{ onTarget: false }]);
		expect(out.bursts[0]!.met).toBeUndefined();
		const rocket = one(60, { dumb: true });
		expect(step(rocket, [coming(5)]).bursts).toHaveLength(0);
	});
});

describe('opposing volleys in the street (#4532)', () => {
	const ME: Vec3 = { x: 0, y: 1, z: 0 };
	/** The armour's salvo and a Royal Command Battloid's swarm let go at each other from `off` m. */
	function volleys(off: number, aside = 0) {
		const state = createMissiles(16);
		const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const foe = { x: aside, y: 8, z: off };
		const arms = launcherAt(pilot, foe, ARMOUR, ARMOUR.loft);
		let swarm: readonly SwarmMissile[] = [];
		const bursts: Burst[] = [];
		let reached = 0;
		for (let t = 0; t < 240; t++) {
			const went = bursts.length;
			bursts.push(
				...stepMissiles(
					state,
					t === 0,
					true,
					arms,
					{
						...{ occluders: null, target: foe, targetId: 1, share: [1] },
						...{ foes: [{ id: 1, at: foe }], incoming: swarm }
					},
					STEP,
					ARMOUR.missiles as unknown as MissileTuning
				).bursts
			);
			const gone = new Set(bursts.slice(went).map((b) => b.met));
			swarm = swarm.filter((_, k) => !gone.has(k));
			swarm = stepSwarm(
				swarm,
				() => ME,
				(_, b) => {
					const there = Math.hypot(b.x - ME.x, b.y - ME.y, b.z - ME.z) < 1;
					if (there) reached++;
					return there || b.y < 0 ? b : null;
				},
				STEP
			).swarm;
			if (t < 40 && t % 4 === 0)
				swarm = [
					...swarm,
					swarmOf({ id: 'a', nth: t / 4, from: foe, at: ME, heading: Math.PI }, 1)
				];
		}
		const met = bursts.filter((b) => b.met !== undefined).length;
		return { met, hits: bursts.filter((b) => b.onTarget).length, reached };
	}

	it('some of theirs are met, and some of yours get through', () => {
		const all = [25, 35, 45, 60].map((off) => volleys(off));
		const sum = (of: 'met' | 'hits') => all.reduce((n, v) => n + v[of], 0);
		expect(sum('met'), JSON.stringify(all)).toBeGreaterThanOrEqual(3);
		expect(sum('hits'), JSON.stringify(all)).toBeGreaterThanOrEqual(4);
		for (const { met, hits } of all) expect(met + hits).toBe(ARMOUR.missiles.salvo);
	});
});
