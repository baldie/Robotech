import { describe, expect, it } from 'vitest';
import { clearLine } from '../guide/alert';
import { INVID_SCOUT } from '../guide/skill';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { NEIGHBORS, neighborView, NO_NEIGHBORS } from './neighbors';
import { SCOUT, scoutAt, sidesOf, stepScout, type Scout } from './scout';
import { at, townOf } from './scout.checks';
import { stormHides } from './storm';
import { STORM } from './stormRing';

const { world, sim } = townOf(5);
const EAST = Math.PI / 2;
/** Its place on the main street, all clear for a good way east. */
const HERE = at(-60, 0);

/** A Scout exactly at `position`, that has just moved by `went` (m, on plan). */
const scout = (id: number, position: Vec3, heading = EAST, went = { x: 0, z: 0 }): Scout => ({
	...scoutAt(world, position, heading, id),
	position,
	before: { position: { ...position, x: position.x - went.x, z: position.z - went.z }, heading }
});
/** One `ahead` m down the street from HERE, and `right` m to that side of it. */
const off = (id: number, ahead: number, right = 0) => scout(id, at(HERE.x + ahead, HERE.z - right));
const down = (s: Scout): Scout => ({ ...s, health: { ...s.health, left: 0 } });
const view = (me: Scout, ...others: Scout[]) => neighborView(me, [me, ...others], world.sight);
const me = scout(1, HERE);
/** How far off each it sees is, m. */
const seenAt = (v: ReturnType<typeof view>) =>
	v.neighbors.map((n) => Math.round(n.separation * NEIGHBORS.range * 1e6) / 1e6);

/** Two spots either side of a house, in range of each other, and the way from the first to the second. */
function acrossHouse() {
	for (const { lot } of sim.layout.buildings) {
		const [a, b] = sidesOf(lot, 4);
		const [from, to] = [at(a!.x, a!.z), at(b!.x, b!.z)];
		const eye = { ...from, y: SCOUT.eye };
		if (to.x - from.x < NEIGHBORS.range && !clearLine(world.sight, eye, { ...to, y: 1.25 }))
			return { from, to };
	}
	throw new Error('no house in this town to stand either side of');
}

describe('what a Scout sees of the others (#3500)', () => {
	it('has the neutral view alone, dead, or with nobody but the dead and Soldiers about', () => {
		expect(NO_NEIGHBORS).toEqual({ neighbors: [], density: 0 });
		expect(view(me)).toBe(NO_NEIGHBORS);
		expect(view(down(me), off(2, 5))).toBe(NO_NEIGHBORS);
		expect(view(me, down(off(2, 5)), { ...off(3, 6), kind: 'soldier' })).toBe(NO_NEIGHBORS);
	});

	it('says how far, which way round and which way it moves, by the way it faces itself', () => {
		// East is ahead; south (-z) is to its right.
		const step = (6 * STEP_MS) / 1000;
		const south = scout(2, at(HERE.x + 9, HERE.z - 9), 0, { x: 0, z: -step });
		const [n] = view(me, south).neighbors;
		expect(n!.separation).toBeCloseTo(Math.hypot(9, 9) / NEIGHBORS.range);
		expect(n!.bearing).toBeCloseTo(0.25);
		expect(n!.moving.ahead).toBeCloseTo(0);
		expect(n!.moving.right).toBeCloseTo(1);
		const away = scout(2, at(HERE.x + 15, 0), 0, { x: step, z: 0 });
		const v = view(me, away);
		expect(v.neighbors[0]!.moving.ahead).toBeCloseTo(1);
		expect(v.neighbors[0]!.bearing).toBeCloseTo(0);
		expect(v.density).toBeCloseTo(0.5 / NEIGHBORS.most);
		// One all but standing goes no way at all.
		const creeps = scout(2, at(HERE.x + 15, 0), 0, { x: step / 60, z: 0 });
		expect(view(me, creeps).neighbors[0]!.moving).toEqual({ ahead: 0, right: 0 });
	});

	it('sees one at the very end of its range, and none past it', () => {
		const edge = view(me, off(2, NEIGHBORS.range));
		expect(edge.neighbors).toHaveLength(1);
		expect(edge.neighbors[0]!.separation).toBe(1);
		expect(edge.density).toBe(0);
		expect(view(me, off(2, NEIGHBORS.range + 0.01))).toBe(NO_NEIGHBORS);
	});

	it('sees behind it only close by, and nothing off to the side of what it bends over', () => {
		expect(view(me, off(2, -INVID_SCOUT.near + 0.1)).neighbors).toHaveLength(1);
		expect(view(me, off(2, -INVID_SCOUT.near - 0.1))).toBe(NO_NEIGHBORS);
		const aside = off(2, 6, 6);
		expect(view(me, aside).neighbors).toHaveLength(1);
		expect(view({ ...me, mind: { ...me.mind, tends: true } }, aside)).toBe(NO_NEIGHBORS);
		expect(view({ ...me, mind: { ...me.mind, peek: 0 } }, aside)).toBe(NO_NEIGHBORS);
	});

	it('sees none through a house, and one it cannot see takes no place from one it can', () => {
		const { from, to } = acrossHouse();
		const looker = scout(1, from);
		const behind = [2, 3, 4, 5].map((id) => scout(id, to));
		expect(view(looker, ...behind)).toBe(NO_NEIGHBORS);
		// Four out of its sight and nearer, one in it.
		const hidden = [2, 3, 4, 5].map((id) => off(id, -6));
		expect(seenAt(view(me, ...hidden, off(6, 20)))).toEqual([20]);
		const inView = scout(6, { ...from, x: from.x + 1 });
		expect(view(looker, ...behind, inView).neighbors).toHaveLength(1);
	});

	it('sees none through the dust', () => {
		const x = STORM.blind + 200;
		const [a, b] = [scout(1, at(x, 0)), scout(2, at(x + 25, 0))];
		expect(stormHides(a.position, b.position)).toBe(true);
		expect(neighborView(a, [a, b], world.sight).neighbors).toHaveLength(1);
		expect(neighborView(a, [a, b], world.sight, stormHides)).toBe(NO_NEIGHBORS);
	});

	it('takes the nearest few, the lower id first of two as far off, however they are listed', () => {
		const all = [off(7, 10, 4), off(3, 10, -4), off(5, 25), off(9, 5), off(4, 8), off(2, 28)];
		const v = view(me, ...all);
		expect(v.neighbors).toHaveLength(NEIGHBORS.most);
		expect(seenAt(v).slice(0, 2)).toEqual([5, 8]);
		// 3 is to its left and 7 to its right, as far off.
		expect(v.neighbors[2]!.bearing).toBeLessThan(0);
		expect(v.neighbors[3]!.bearing).toBeCloseTo(-v.neighbors[2]!.bearing);
		expect(view(me, ...[...all].reverse())).toEqual(v);
		expect(
			neighborView(me, [all[3]!, all[0]!, me, ...all.slice(1, 3), all[5]!, all[4]!], world.sight)
		).toEqual(v);
	});

	it('makes finite sense of others standing just where it does', () => {
		const v = view(me, off(2, 0), off(3, 0), off(4, 0), off(5, 0), off(6, 0));
		expect(v.neighbors).toHaveLength(NEIGHBORS.most);
		expect(v.density).toBe(1);
		for (const n of v.neighbors)
			expect(n).toEqual({ separation: 0, bearing: 0, moving: { ahead: 0, right: 0 } });
	});

	it('hears nothing of C by way of B in the one tick', () => {
		const b = off(2, 20);
		const c = off(3, 45);
		const moved = scout(3, at(HERE.x + 40, 3), 0, { x: 0.1, z: 0 });
		expect(view(b, c)).not.toEqual(view(b, moved));
		for (const other of [moved, down(c)]) expect(view(me, b, other)).toEqual(view(me, b, c));
	});

	it('is not told what another knows, is after or was told, nor of a player nobody can see', () => {
		const b = off(2, 12);
		const knows: Scout = {
			...b,
			alert: { ...b.alert, state: 'spotted', at: at(1, 2), sees: true },
			mind: {
				...b.mind,
				fled: { x: 3, z: 4 },
				place: 2,
				felt: { at: at(5, 6), ms: 9, quietMs: 0 }
			},
			told: { look: at(7, 8) } as unknown as NonNullable<Scout['told']>
		};
		expect(view(me, knows)).toEqual(view(me, b));
		// A second of the two of them on their rounds, the player here or there past anyone's eyes.
		const run = (player: Vec3) => {
			let all = [me, b];
			const views = [];
			for (let k = 0; k < 60; k++) {
				const was = all;
				views.push(was.map((s) => neighborView(s, was, world.sight)));
				all = was.map((s) => stepScout(s, { position: player, afoot: true }, world, STEP_MS).scout);
			}
			return views;
		};
		const views = run(at(900, 0));
		expect(views.flat().some((v) => v.neighbors.length > 0)).toBe(true);
		expect(run(at(-900, 300))).toEqual(views);
	});

	it('changes nothing it is given', () => {
		const freeze = <T>(o: T): T => {
			if (o && typeof o === 'object' && !Object.isFrozen(o))
				Object.values(Object.freeze(o)).forEach(freeze);
			return o;
		};
		const all = freeze([off(4, 9), me, off(2, 6), off(3, 6, 2)].map((s) => structuredClone(s)));
		const was = structuredClone(all);
		expect(neighborView(all[1]!, all, world.sight).neighbors).toHaveLength(3);
		expect(all).toEqual(was);
	});

	it('counts views, candidate checks, occlusion rays, and admitted neighbors without changing the view (#3508)', () => {
		const all = [me, off(2, 6), off(3, 12), off(4, -20), off(5, 8), off(6, 15), off(7, 22)];
		const plain = neighborView(me, all, world.sight);
		const probe = { views: 0, checks: 0, rays: 0, seen: 0 };
		const probed = neighborView(me, all, world.sight, undefined, NEIGHBORS, probe);
		expect(probed).toEqual(plain);
		expect(probe.views).toBe(1);
		expect(probe.checks).toBe(6);
		expect(probe.rays).toBe(NEIGHBORS.most);
		expect(probe.seen).toBe(NEIGHBORS.most);
	});
});
