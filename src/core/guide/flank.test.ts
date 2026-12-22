import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { edgeKey } from '../city/ways';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { createAlert } from './alert';
import type { Lead } from './lead';
import {
	FLANK,
	FLANK_ARRIVE,
	createFlank,
	flankEnabled,
	flankOf,
	flankOrders,
	flanking,
	stepFlank,
	type Flank
} from './flank';
import {
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamWorld
} from './roam';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** #411's rules: every foe always knows where you are. */
const rules: RoamRules = { ...roamRules(world), learned: null };

/** The street along z at `xs[I]`, from the cross street `zs[J]` on up. */
const I = 8;
const J = 4;
const x = world.xs[I]!;
const z0 = world.zs[J]!;

/** A foe on that street, `dz` m short of the cross street `zs[J]`, going up it on a hunt. */
function foe(role: Role, dz: number, salt = 0): Lead {
	const walks = role !== 'boss';
	const at = { x, y: walks ? REGULT.stand : ROAM.height.hunt, z: z0 - dz };
	const made = startRoam(
		{
			travelled: 0,
			position: at,
			before: at,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: true,
			health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
			role,
			...(walks
				? {
						walker: {
							stand: REGULT.stand,
							grounded: true,
							stride: 0,
							hopMs: 0,
							...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
						}
					}
				: {})
		},
		rules,
		salt
	);
	return {
		...made,
		roam: {
			...made.roam!,
			node: { i: I, j: J },
			from: { i: I, j: J - 1 },
			joined: true,
			brain: { ...made.roam!.brain, action: 'hunt' }
		}
	};
}

/** A Veritech on its legs on that street, `d` m past the cross street `zs[J]`. */
const machine = (d: number, dx = 0): Quarry => ({
	position: { x: x + dx, y: 8, z: z0 + d },
	afoot: false,
	forward: { x: 0, y: 0, z: -1 }
});

const flankOfFoe = (f: Lead | null | undefined): Flank | undefined => f?.roam?.flank;
/** Metres on plan from `p` to the segment `a`-`b`. */
function offLine(p: Vec3, a: Vec3, b: Vec3): number {
	const dx = b.x - a.x;
	const dz = b.z - a.z;
	const l2 = dx * dx + dz * dz;
	const k = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
	return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
}

describe('the flank (#1150): the second foe down a street goes round by the next', () => {
	it('is standard, and `?flank=off` is its kill switch', () => {
		expect(flankEnabled('')).toBe(true);
		expect(flankEnabled('?flank=off')).toBe(false);
		expect(roamRules(world).flank).toBe(FLANK);
	});

	it('gives each unit type its own: only the officer goes round', () => {
		expect(FLANK.tactical).toBeNull();
		expect(FLANK.boss).toBeNull();
		expect(flankOf(FLANK, 'officer')).toBe(FLANK.officer);
		// No role (a run without waves): the power armour comes straight at you.
		expect(flankOf(FLANK, undefined)).toBeNull();
		// A flank is given up before the foe would have forgotten the way.
		expect(FLANK.officer.most / ROAM.legs.charge).toBeLessThan(FLANK.officer.maxMs / 1000);
	});

	describe('flankOrders', () => {
		const grunt = foe('tactical', 5, 1);
		const officer = foe('officer', 30, 2);
		const q = machine(240);

		it('sends the officer behind another foe round by the parallel street', () => {
			const [g, o] = flankOrders([grunt, officer], world, q);
			// The one ahead holds the street, untouched.
			expect(g).toBe(grunt);
			const f = flankOfFoe(o)!;
			expect(f.goals).toHaveLength(2);
			const [entry, exit] = f.goals as [Vec3, Vec3];
			// Off at the cross street just ahead, onto the next street over...
			expect(entry.z).toBe(z0);
			expect([world.xs[I - 1], world.xs[I + 1]]).toContain(entry.x);
			// ...down it, and out at the first cross street at or past the machine.
			expect(exit.x).toBe(entry.x);
			expect(exit.z).toBeGreaterThanOrEqual(q.position.z - 20);
			expect(world.zs).toContain(exit.z);
			expect(exit.z - q.position.z).toBeLessThan(200);
			expect(f.for).toEqual(q.position);
		});

		it('goes round on the side the machine is on', () => {
			for (const dx of [-12, 12]) {
				const [, o] = flankOrders([grunt, officer], world, machine(240, dx));
				expect(Math.sign(flankOfFoe(o)!.goals[0]!.x - x)).toBe(Math.sign(dx));
			}
		});

		it('leaves alone a foe with the street to itself, the one in front, and the ones that never flank', () => {
			// Nobody ahead of it.
			expect(flankOrders([officer], world, q)[0]).toBe(officer);
			// The other one is behind it.
			const behind = foe('tactical', 80, 1);
			expect(flankOrders([behind, officer], world, q)[1]).toBe(officer);
			// The other one is on another street.
			const aside: Lead = { ...grunt, position: { ...grunt.position, x: world.xs[I + 1]! } };
			expect(flankOrders([aside, officer], world, q)[1]).toBe(officer);
			// A grunt behind an officer comes straight on; so does the boss.
			const front = foe('officer', 5, 2);
			for (const role of ['tactical', 'boss'] as const) {
				const back = foe(role, 30, 3);
				const out = flankOrders([front, back], world, q);
				expect(out[0]).toBe(front);
				expect(out[1]).toBe(back);
			}
		});

		it('only against a machine it has spotted, down its street, far enough off, on a hunt of its own', () => {
			const none = (foes: Lead[], quarry = q) =>
				expect(flankOrders(foes, world, quarry).every((f, k) => f === foes[k])).toBe(true);
			// A pilot on foot it comes straight at.
			none([grunt, officer], { position: q.position, afoot: true, forward: null });
			// The machine close: no room to go round.
			none([grunt, officer], machine(FLANK.officer.least - 40));
			// The machine well off to the side of its street.
			none([grunt, officer], machine(240, FLANK.officer.beside + 30));
			// With eyes and ears (#449), only once it has spotted you...
			const unaware: Lead = { ...officer, roam: { ...officer.roam!, alert: createAlert() } };
			none([grunt, unaware]);
			// ...and the foe ahead holds the street only if it has you too.
			const blind: Lead = { ...grunt, roam: { ...grunt.roam!, alert: createAlert() } };
			none([blind, officer]);
			const spotted: Lead = {
				...officer,
				roam: {
					...officer.roam!,
					alert: { ...createAlert(), state: 'spotted', at: q.position, sees: true }
				}
			};
			expect(flanking(flankOfFoe(flankOrders([grunt, spotted], world, q)[1]!))).toBe(true);
			// Not on a hunt, falling back, on a post, resting from its last, or still dropping in.
			const with_ = (roam: Partial<NonNullable<Lead['roam']>>): Lead => ({
				...officer,
				roam: { ...officer.roam!, ...roam }
			});
			none([grunt, with_({ brain: { ...officer.roam!.brain, action: 'wander' } })]);
			none([
				grunt,
				with_({
					retreat: { phase: 'back', ms: 0, coolMs: 0, rolled: true, hitAt: 0, sinceMs: 0 }
				})
			]);
			none([grunt, with_({ flank: { ...createFlank(), restMs: 500 } })]);
			none([grunt, with_({ joined: false })]);
			const down: Lead = { ...grunt, health: { ...grunt.health, left: 0 } };
			none([down, officer]);
		});

		it('sends two officers behind the same foe round by different streets', () => {
			const second = foe('officer', 60, 4);
			const [, a, b] = flankOrders([grunt, officer, second], world, q);
			const ax = flankOfFoe(a)!.goals[1]!.x;
			const bx = flankOfFoe(b)!.goals[1]!.x;
			expect(ax).not.toBe(bx);
			// And a third finds both taken.
			const third = foe('officer', 90, 5);
			expect(flankOrders([grunt, a ?? null, b ?? null, third], world, q)[3]).toBe(third);
		});

		it('never by a run of street that is built over (#664)', () => {
			const [, o] = flankOrders([grunt, officer], world, q);
			const [entry] = flankOfFoe(o)!.goals as [Vec3, Vec3];
			const over = world.xs.indexOf(entry.x);
			// That way shut where it turns off: it goes round the other side.
			const shut: RoamWorld = {
				...world,
				closed: new Set([...(world.closed ?? []), edgeKey(I, J, over, J)])
			};
			const other = flankOfFoe(flankOrders([grunt, officer], shut, q)[1]);
			expect(other!.goals[0]!.x).toBe(world.xs[2 * I - over]);
			// Both ways shut: it comes on down its street.
			const both: RoamWorld = {
				...world,
				closed: new Set([...shut.closed!, edgeKey(I, J, 2 * I - over, J)])
			};
			expect(flankOrders([grunt, officer], both, q)[1]).toBe(officer);
		});
	});

	describe('stepFlank', () => {
		const f = FLANK.officer;
		const a = { x: 0, y: 0, z: 0 };
		const b = { x: 0, y: 0, z: 200 };
		const at = { x: -150, y: 8, z: 200 };
		const laid: Flank = { goals: [a, b], for: at, ms: 0, restMs: 0 };
		const base = { flanker: f, eye: { x: 100, y: 0, z: 0 }, at, dtMs: STEP_MS };

		it('passes each waypoint in turn, then rests before another', () => {
			const going = stepFlank(laid, base);
			expect(going.goals).toEqual([a, b]);
			expect(going.ms).toBeCloseTo(STEP_MS);
			const turned = stepFlank(going, { ...base, eye: { x: FLANK_ARRIVE - 1, y: 0, z: 0 } });
			expect(turned.goals).toEqual([b]);
			const done = stepFlank(turned, { ...base, eye: { x: 0, y: 0, z: 198 } });
			expect(flanking(done)).toBe(false);
			expect(done.restMs).toBe(f.againMs);
			let rested = done;
			for (let ms = 0; ms < f.againMs; ms += STEP_MS) rested = stepFlank(rested, base);
			expect(rested.restMs).toBe(0);
			// Rested, it is left as it is.
			expect(stepFlank(rested, base)).toBe(rested);
		});

		it('gives it up when the machine has gone, moved well off, or it has taken too long', () => {
			expect(flanking(stepFlank(laid, { ...base, at: null }))).toBe(false);
			const moved = { ...at, z: at.z + f.stale + 10 };
			expect(flanking(stepFlank(laid, { ...base, at: moved }))).toBe(false);
			expect(flanking(stepFlank(laid, { ...base, at: { ...at, z: at.z + f.stale - 10 } }))).toBe(
				true
			);
			expect(flanking(stepFlank({ ...laid, ms: f.maxMs }, base))).toBe(false);
		});
	});

	describe('in the city', () => {
		const grunt = foe('tactical', 5, 1);
		const q = machine(240);
		const [, ordered] = flankOrders([grunt, foe('officer', 30, 2)], world, q);
		const [entry, exit] = flankOfFoe(ordered)!.goals as [Vec3, Vec3];

		/** Steps it till its flank is over, or `seconds` have gone. */
		function walk(lead: Lead, r: RoamRules, seconds: number) {
			let l = lead;
			let onEntry = false;
			let fastest = 0;
			let facedWay = 0;
			let steps = 0;
			let shots = 0;
			let widest = 0;
			// Its way: up its street to the cross street, along that, down the next.
			const way = [lead.position, { x, y: 0, z: z0 }, entry, exit];
			let ms = 0;
			for (; ms < seconds * 1000 && flanking(l.roam!.flank); ms += STEP_MS) {
				const out = stepRoam(l, r, q, STEP_MS);
				l = out.lead;
				shots += out.shots.length;
				widest = Math.max(
					widest,
					Math.min(...[0, 1, 2].map((k) => offLine(l.position, way[k]!, way[k + 1]!)))
				);
				if (Math.hypot(l.position.x - entry.x, l.position.z - entry.z) < FLANK_ARRIVE)
					onEntry = true;
				const v = l.roam!.velocity;
				const ground = Math.hypot(v.x, v.z);
				fastest = Math.max(fastest, ground);
				if (ground > 20) {
					const f = rotateVector(l.orientation, { x: 0, y: 0, z: 1 });
					steps++;
					if ((f.x * v.x + f.z * v.z) / ground > 0.7) facedWay++;
				}
			}
			return { lead: l, onEntry, fastest, facedWay, steps, shots, widest, seconds: ms / 1000 };
		}

		it('it runs off its street, down the next and out past the machine, by the streets', () => {
			const went = walk(ordered!, rules, 40);
			expect(flanking(went.lead.roam!.flank)).toBe(false);
			expect(went.onEntry).toBe(true);
			// It came out where the flank ends, in good time, at its charge, by those streets
			// (a turn at the charge swings as wide as any charge's does).
			expect(Math.hypot(went.lead.position.x - exit.x, went.lead.position.z - exit.z)).toBeLessThan(
				FLANK_ARRIVE
			);
			expect(went.seconds).toBeLessThan(FLANK.officer.maxMs / 1000);
			expect(went.fastest).toBeGreaterThan(ROAM.legs.speed.wander + 4);
			expect(went.widest).toBeLessThan(world.xw[I]!);
			// It faces the way it runs, its guns quiet.
			expect(went.facedWay / went.steps).toBeGreaterThan(0.85);
			expect(went.shots).toBe(0);
			expect(went.lead.roam!.flank!.restMs).toBe(FLANK.officer.againMs);
			// Then it comes at the machine down the cross street: from the side, off its old street.
			let l = went.lead;
			let nearest = Infinity;
			for (let ms = 0; ms < 8000; ms += STEP_MS) {
				l = stepRoam(l, rules, q, STEP_MS).lead;
				nearest = Math.min(
					nearest,
					Math.hypot(l.position.x - q.position.x, l.position.z - q.position.z)
				);
			}
			expect(nearest).toBeLessThan(Math.abs(exit.x - x) + 40);
			expect(Math.abs(l.position.z - exit.z)).toBeLessThan(world.zw[world.zs.indexOf(exit.z)]! / 2);
		});

		it('with `?flank=off` a flank it holds is not walked: it comes straight on', () => {
			const off: RoamRules = { ...rules, flank: null };
			let l = ordered!;
			for (let ms = 0; ms < 3000; ms += STEP_MS) l = stepRoam(l, off, q, STEP_MS).lead;
			expect(Math.abs(l.position.x - x)).toBeLessThan(world.xw[I]! / 2);
			expect(l.position.z).toBeGreaterThan(ordered!.position.z + 30);
		});

		it('a foe with no flank steps exactly as with the flank off', () => {
			let a = foe('officer', 30, 2);
			let b = a;
			const off: RoamRules = { ...rules, flank: null };
			for (let ms = 0; ms < 6000; ms += STEP_MS) {
				a = stepRoam(a, rules, q, STEP_MS).lead;
				b = stepRoam(b, off, q, STEP_MS).lead;
			}
			expect(a.position).toEqual(b.position);
			expect(a.roam!.seed).toBe(b.roam!.seed);
		});
	});
});
