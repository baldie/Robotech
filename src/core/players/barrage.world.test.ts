/**
 * The Destroid's barrage in a shared world (#3033; multiplayer spec section
 * 7.4, #1618, #1976 A): its rounds harm every player they reach, on foot or in
 * a Veritech, whoever is stepped first and whoever planted the beacon, after
 * the same warning.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Lead } from '../guide/lead';
import * as onFoot from '../onfoot';
import type { Run, RunRules } from '../run';
import { guardianAt, watcher, worldOf } from './hunted.checks';
import { calm, sim, start } from './stepWorld.checks';
import { machineOf, seatOf, stepWorld, withSeat, type World, type WorldStep } from './world';

/** Its strike plays live, as wherever the waves come (#1599). */
const rules: RunRules = { ...calm, beacon: { ...calm.beacon!, cut: null } };

const pose: Run = start(rules, { kind: 'beacon', pose: 'strike', fireIn: 1, shot: 'hatch' });
/** What it is aimed at: one Intruder at the crossing nearest the beacon. It has nobody to hunt here. */
const target: Lead = (() => {
	const { x, z } = pose.beacon!.planted!.at;
	const near = (all: readonly number[], to: number) =>
		all.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
	const foe = watcher();
	const position = { x: near(sim.roam.xs, x), y: foe.position.y, z: near(sim.roam.zs, z) };
	return { ...foe, position, before: position };
})();
const waves: Run['waves'] = { index: 1, phase: 'fighting', phaseMs: 0, escorts: [] };
/** On their roof, the beacon down and the volley about to leave. */
const planter: Run = { ...pose, lead: target, waves, foeSerial: 7 };
/** Somebody else in the same world, well away. */
const beside = (): Run => {
	const at = { ...target.position, x: target.position.x + 400 };
	return { ...guardianAt(target, at, rules), lead: target, waves, beacon: pose.beacon! };
};

interface Played {
	readonly steps: readonly WorldStep[];
	/** The tick each was first hurt on, by name. */
	readonly hurt: Readonly<Record<string, number>>;
	/** The ticks a round landed on. */
	readonly landed: readonly number[];
}

const hurt = (world: World, id: string) => {
	const m = machineOf(world, id);
	return !!world.players[id]!.mia || m.shield.hitAt !== null || m.hull.hits > 0;
};

/** Once the volley leaves, its first round's place under ada's Veritech, its last's at cat's feet. */
function play(order: readonly string[]): Played {
	const runs: Record<string, Run> = { ada: beside(), ben: planter, cat: beside() };
	let world = worldOf(Object.fromEntries(order.map((id) => [id, runs[id]!])));
	const steps: WorldStep[] = [];
	const first: Record<string, number> = {};
	const landed: number[] = [];
	let placed = false;
	for (let t = 0; t < 600; t++) {
		const out = stepWorld(world, {}, rules);
		world = out.world;
		steps.push(out);
		if (Object.values(out.steps).some((s) => s.beacon?.landed)) landed.push(t);
		for (const id of order) if (placed && first[id] === undefined && hurt(world, id)) first[id] = t;
		const rounds = world.beacon?.strike?.rounds ?? [];
		if (!placed && rounds.length) {
			placed = true;
			const [a, b] = [rounds[0]!.to, rounds.at(-1)!.to];
			const ada = seatOf(world, 'ada');
			const position = { x: a.x + 6, y: a.y + 7.9, z: a.z };
			const craft = { ...ada.craft, position };
			world = withSeat(world, 'ada', { ...ada, craft, craftBefore: craft });
			const cat = seatOf(world, 'cat');
			const foot = onFoot.createPilot({ x: b.x + 2, y: b.y + 0.1, z: b.z }, 0);
			world = withSeat(world, 'cat', { ...cat, foot, footBefore: foot });
			// The Intruder gone, so she stands where it stood.
			world = { ...world, lead: null };
		}
		if (landed.length === rounds.length && rounds.length) break;
	}
	return { steps, hurt: first, landed };
}

describe('the barrage harms every player in its reach (#3033)', () => {
	describe.each([[['ben', 'ada', 'cat']], [['ada', 'cat', 'ben']]])('stepped as %s', (order) => {
		let played: Played;
		beforeAll(() => {
			played = play(order);
		});

		it('a Veritech and a pilot on foot, on the tick a round lands, and never the planter', () => {
			const { hurt, landed } = played;
			expect(Object.keys(hurt).sort()).toEqual(['ada', 'cat']);
			expect(landed).toContain(hurt['ada']);
			expect(landed).toContain(hurt['cat']);
			// Each of them warned till the first round lands.
			const before = played.steps.slice(0, landed[0]);
			expect(before.length).toBeGreaterThan(60);
			for (const id of order)
				expect(
					before.every((s) => s.steps[id]!.barrage?.warn),
					id
				).toBe(true);
		});
	});
});
