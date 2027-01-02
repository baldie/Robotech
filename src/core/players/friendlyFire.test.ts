/**
 * No friendly fire in a shared world (#3033; multiplayer spec section 7.4): a
 * player's rounds and blasts go through a teammate, their Veritech and the car
 * they drive, to whatever is behind. What they bring down on one: felled.test.ts.
 */
import { describe, expect, it } from 'vitest';
import type { MovedCar } from '../drive';
import { copyMissiles, type Missile } from '../missile/missile';
import { gunner, SMALL } from '../net/mp/coop.checks';
import { blastsOnMoved, gunOnMoved, movedStruck, type Run, type RunStep } from '../run';
import { afoot, calm, go, hands, start, two } from './stepWorld.checks';
import { machineOf, seatOf, type World } from './world';

const whole = (world: World, id: string) => {
	const m = machineOf(world, id);
	return m.shield.hitAt === null && m.hull.hits === 0 && world.players[id]!.mia === null;
};
/** Ada's Battloid, the Intruder 60 m before its gun, and Ben's half way between them. */
const ada = gunner(0);
const ben = ((): Run => {
	const run = gunner(1);
	const { position } = ada.craft;
	const craft = { ...run.craft, position: { ...position, z: position.z + 30 } };
	return { ...run, craft, craftBefore: craft };
})();

describe('a player’s fire and their teammates (#3033)', () => {
	it.each([
		['the shooter first', two(ada, ben)],
		['the shooter second', two({ ...ben }, ada)]
	])('a round passes through one and brings down the Intruder behind, %s', (first, world) => {
		const [shooter, mate] = first === 'the shooter first' ? ['ada', 'ben'] : ['ben', 'ada'];
		const shot = go(world, 60, { [shooter]: hands({ fire: () => true }) }, SMALL);
		expect(shot.world.lead!.health.left).toBe(0);
		expect(shot.world.lead!.hitBy).toBe(shooter);
		expect(whole(shot.world, mate)).toBe(true);
	});

	it('a dumbfire bursting on one hurts only whoever fired it, when they are as near', () => {
		const burst = (shooterAway: number) => {
			const from = gunner(0);
			const at = { ...ben.craft.position, z: ben.craft.position.z + 1 };
			const missiles = copyMissiles(from.missiles!);
			const round: Missile = {
				live: true,
				gen: 1,
				// Its motor out this tick.
				age: 1e6,
				position: { ...at },
				before: { ...at },
				velocity: { x: 0, y: 0, z: 0 },
				checked: { ...at },
				homing: false,
				dumb: true,
				course: { x: 0, y: 0, z: 1 },
				from: { ...at },
				on: -1,
				weaveRate: 0,
				weavePhase: 0,
				reach: 0,
				arc: 0,
				seen: null,
				steps: 0
			};
			const craft = { ...from.craft, position: { ...at, x: at.x + shooterAway } };
			const slots = missiles.slots.map((s, i) => (i === 0 ? round : s));
			const firer: Run = {
				...from,
				lead: null,
				craft,
				craftBefore: craft,
				missiles: { ...missiles, slots }
			};
			const out = go(two(firer, { ...ben, lead: null }), 2, {}, SMALL);
			const bursts = out.steps.flatMap((s) => s.steps['ada']!.missiles?.bursts ?? []);
			expect(bursts).toHaveLength(1);
			return [whole(out.world, 'ada'), whole(out.world, 'ben')];
		};
		expect(burst(200)).toEqual([true, true]);
		expect(burst(20)).toEqual([false, true]);
	});

	it('the car one drives takes none of it, and the empty one behind it does', () => {
		const world = go(two(afoot(calm), start(calm, { kind: 'drive', dying: false })), 1, {}, calm);
		const mine = world.world.cars!.find((c) => c.drivenBy === 'ben')!;
		const cls = calm.drive!.cars[mine.id]!.cls;
		const other = calm.drive!.cars.find((c) => c.id !== mine.id && c.cls === cls)!;
		const { x, y, z, heading, health } = mine;
		const behind: MovedCar = { id: other.id, x: x + 12, y, z, heading, health, dead: false };
		const run: Run = { ...seatOf(world.world, 'ada'), cars: [mine, behind] };
		const none = { contact: null, hit: null };
		const from = { x: x - 30, y: y + 0.7, z };
		const to = { ...from, x: x + 30 };
		const fired = {
			...none,
			run,
			gun: { from, shots: [{ to, travelMs: 0, lands: 'world' }], events: [] }
		} as unknown as RunStep;
		const struck = (step: RunStep) => [...new Set(step.run.carStrikes?.map((s) => s.id) ?? [])];
		expect(struck(gunOnMoved(fired, calm))).toEqual([other.id]);
		const at = { x: x + 1, y, z };
		const burst = {
			...none,
			run,
			missiles: { bursts: [{ at, dumb: true }] }
		} as unknown as RunStep;
		expect(struck(movedStruck(burst, calm))).not.toContain(mine.id);
		const blew = { ...none, run, carBlasts: [{ id: 0, at }] } as unknown as RunStep;
		expect(struck(blastsOnMoved(blew, calm))).not.toContain(mine.id);
	});
});
