/**
 * A player's missile meeting the enemy's in a shared world (#4532): both are
 * gone for every player, whoever is stepped first, and everybody is told.
 */
import { describe, expect, it } from 'vitest';
import { createArmour } from '../drive/armour';
import { armoured } from '../earth/armourJump.checks';
import type { SwarmMissile } from '../earth/royalSwarm';
import { launched } from '../earth/royalSwarm';
import { scoutAt } from '../earth/scout';
import { createBoss } from '../foes/bossMoves';
import type { Shell } from '../guide/roam';
import type { Vec3 } from '../math';
import type { Missile, MissileState } from '../missile/missile';
import { placePilot } from '../onfoot/placePilot';
import { heardBy, type WorldEvent } from '../players/events';
import { code, deathless, start } from '../players/stepWorld.checks';
import { watcher } from '../players/hunted.checks';
import { createWorld, joinWorld, seatOf, stepWorld, type World } from '../players/world';
import type { Run, RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from './rules';
import { coopRules } from './mp/hostedWorld';
import { startRun } from './start';
import { viewOf } from './view';

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const earth: RunRules = coopRules(
	buildCityRules(cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false }), code)
);

/** `pool` with one missile in the air at `at`, going `velocity`. */
function withOne(pool: MissileState, at: Vec3, velocity: Vec3): MissileState {
	const n = Math.hypot(velocity.x, velocity.y, velocity.z);
	const course = { x: velocity.x / n, y: velocity.y / n, z: velocity.z / n };
	const m: Missile = {
		...(pool.slots[0] as Missile),
		...{ live: true, gen: 1, position: { ...at }, before: { ...at }, checked: { ...at } },
		...{ velocity: { ...velocity }, course, from: { ...at } }
	};
	return { ...pool, slots: [m, ...pool.slots.slice(1)] };
}
const inAir = (pool: MissileState | null | undefined) =>
	pool?.slots.filter((m) => m.live).length ?? 0;
const ORDERS = [
	['ada', 'ben'],
	['ben', 'ada']
] as const;
const world = (order: readonly string[], runs: Record<string, Run>): World =>
	order
		.slice(1)
		.reduce((w, id) => joinWorld(w, id, runs[id]!), createWorld(runs[order[0]!]!, order[0]!));

describe('on Earth, against a Royal Command Battloid’s (#4532)', () => {
	const AT = { x: -60, y: 9, z: 0 };
	const theirs = (at: Vec3, aim: Vec3): SwarmMissile => ({
		...launched(
			{ id: 'r', nth: 4, from: { ...at, x: at.x + 20 }, at: aim, heading: -Math.PI / 2 },
			50
		),
		...{ at, before: { ...at, x: at.x + 0.5 }, dir: { x: -1, y: 0, z: 0 }, ageMs: 900 }
	});
	/** Ada in armour, a missile of hers in the air `aside` of one coming at Ben, on foot behind her. */
	function played(order: readonly string[], aside: number, aloft = false) {
		const mate = placePilot(
			startRun(earth, { from: 'deck', speed: 0, stages: [] }),
			earth,
			{ x: -84, y: 0, z: 0 },
			Math.PI / 2
		);
		const stood = armoured(earth, -76, 0, Math.PI / 2);
		const swarm = [theirs(AT, { x: -84, y: 1, z: 0 })];
		const pool = withOne(
			createArmour().missiles,
			{ x: AT.x - 1.5, y: AT.y, z: AT.z + aside },
			{ x: 60, y: 0, z: 0 }
		);
		const drive = stood.drive!;
		const ada: Run = aloft
			? { ...mate, aloft: { id: drive.id, missiles: pool } }
			: { ...stood, drive: { ...drive, armour: { ...drive.armour!, missiles: pool } } };
		// Somebody of theirs a long way off: the Invid, and what they fired, are stepped while there is one.
		const far = scoutAt(earth.scouts!.world, { x: 600, z: 0 }, 0, 1);
		const shared = { scouts: [far], swarm };
		let now = world(order, { ada: { ...ada, ...shared }, ben: { ...mate, ...shared } });
		const before = now;
		const first = stepWorld(now, {}, earth);
		now = first.world;
		let hurt = false;
		const more: WorldEvent[] = [];
		for (let t = 0; t < 120; t++) {
			const out = stepWorld(now, {}, earth);
			now = out.world;
			more.push(...out.events);
			hurt ||= !!now.players['ben']!.mia || !!now.players['ben']!.pilotHurt;
		}
		return { before, first, hurt, more };
	}

	describe.each(ORDERS)('%s stepped first', (...order) => {
		it.each([
			['from the armour', false],
			['its rider off it', true]
		])('both are out of every player’s sky in the one tick, %s', (_, aloft) => {
			const { first, hurt, more, before } = played(order, 0, aloft);
			for (const id of order) expect(viewOf(before, id, earth).swarm, id).toHaveLength(1);
			for (const id of order) expect(viewOf(first.world, id, earth).swarm ?? [], id).toEqual([]);
			const ada = seatOf(first.world, 'ada');
			expect(inAir(ada.aloft?.missiles ?? ada.drive?.armour?.missiles)).toBe(0);
			expect(hurt).toBe(false);
			// Everybody sees it burst, once.
			for (const id of order) {
				const told = { run: viewOf(first.world, id, earth), events: first.events };
				expect(heardBy(id, told).intercepts, id).toHaveLength(1);
			}
			expect(more.filter((e) => e.kind === 'intercepts')).toEqual([]);
		});

		it('a near miss leaves both flying, and theirs still comes down', () => {
			const { first, more } = played(order, 6);
			for (const id of order) expect(viewOf(first.world, id, earth).swarm, id).toHaveLength(1);
			expect(inAir(seatOf(first.world, 'ada').drive?.armour?.missiles)).toBe(1);
			expect(first.events.filter((e) => e.kind === 'intercepts')).toEqual([]);
			expect(more.flatMap((e) => (e.kind === 'scouts' ? (e.said.bursts ?? []) : []))).toHaveLength(
				1
			);
		});
	});
});

describe('in the city, against the boss’s (#4532)', () => {
	const boss = { ...watcher(deathless), boss: createBoss(1), role: 'boss' as const };
	const from = { ...boss.position, y: boss.position.y + 2 };
	const LANDS = { x: from.x, y: 1, z: from.z + 240 };
	const travelMs = 800;
	const middle = { x: from.x, y: (from.y + LANDS.y) / 2, z: from.z + 120 };
	const shell = (missile: boolean): Shell => ({
		leftMs: travelMs / 2,
		at: LANDS,
		...(missile ? { missile: { from, travelMs } } : {})
	});
	function played(order: readonly string[], shells: readonly Shell[]) {
		const flown = start(deathless);
		const lead = { ...boss, roam: { ...boss.roam!, shells } };
		const ada: Run = {
			...flown,
			lead,
			missiles: withOne(flown.missiles!, { ...middle, z: middle.z + 4 }, { x: 0, y: 0, z: -60 })
		};
		const ben: Run = { ...flown, lead };
		let now = world(order, { ada, ben });
		const events: WorldEvent[] = [];
		const blasts: Vec3[] = [];
		for (let t = 0; t < 60; t++) {
			const out = stepWorld(now, {}, deathless);
			now = out.world;
			events.push(...out.events);
			for (const id of order) blasts.push(...(out.steps[id]!.intruderFire?.blasts ?? []));
		}
		const at = (e: WorldEvent) => (e.kind === 'intercepts' ? e.said : []);
		return { now, told: events.flatMap(at), blasts };
	}
	const landed = (blasts: readonly Vec3[]) =>
		blasts.filter((b) => Math.hypot(b.x - LANDS.x, b.z - LANDS.z) < 1).length;

	it.each(ORDERS)(
		'%s stepped first: it never lands, and is told once with where it was bound',
		(...order) => {
			const { now, told, blasts } = played(order, [shell(true)]);
			expect(told).toMatchObject([{ to: LANDS }]);
			expect(landed(blasts)).toBe(0);
			expect(now.lead!.roam!.shells.filter((s) => s.missile)).toEqual([]);
			expect(inAir(now.players['ada']!.missiles)).toBe(0);
		}
	);

	it('its cannon’s shells are not missiles: they land all the same', () => {
		const { told, blasts } = played(['ada', 'ben'], [shell(false)]);
		expect(told).toEqual([]);
		expect(landed(blasts)).toBe(1);
	});

	it('only the one met is gone: the rest of the salvo lands', () => {
		const wide = { x: LANDS.x + 60, y: 1, z: LANDS.z };
		const other: Shell = { leftMs: 500, at: wide, missile: { from, travelMs } };
		const { told, blasts } = played(['ada', 'ben'], [shell(true), other]);
		expect(told).toHaveLength(1);
		expect(blasts.filter((b) => b.x === wide.x)).toHaveLength(1);
	});
});
