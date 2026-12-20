import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { createAlert } from './alert';
import { cityRoam } from './cityRoam';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { createFlank } from './flank';
import { freeHalf } from './footwork';
import type { Lead } from './lead';
import {
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';
import {
	SPACING,
	fileLat,
	spacerOf,
	spacingEnabled,
	spacingOrders,
	stepFile,
	type File
} from './spacing';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** #411's rules: every foe always knows where you are. No flank, so a Glaug stays in the column. */
const rules: RoamRules = { ...roamRules(world), learned: null, flank: null };

/** The street along z at `xs[I]`, from the cross street `zs[J]` on up. */
const I = 8;
const J = 4;
const x = world.xs[I]!;
const z0 = world.zs[J]!;
const width = world.xw[I]!;

/** A foe on that street, `dz` m short of the cross street `zs[J]` and `dx` off its centre, going up it on a hunt. */
function foe(role: Role, dz: number, salt = 0, dx = 0): Lead {
	const walks = role !== 'boss';
	const at = { x: x + dx, y: walks ? REGULT.stand : ROAM.height.hunt, z: z0 - dz };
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

const fileOf = (f: Lead | null | undefined): File | undefined => f?.roam?.file;

/** Metres on plan from `p` to the segment `a`-`b`. */
function offLine(p: Vec3, a: Vec3, b: Vec3): number {
	const dx = b.x - a.x;
	const dz = b.z - a.z;
	const l2 = dx * dx + dz * dz;
	const k = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
	return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
}

describe('spacing (#1150): two foes down one street take both sides of it', () => {
	it('is standard, and `?spacing=off` is its kill switch', () => {
		expect(spacingEnabled('')).toBe(true);
		expect(spacingEnabled('?spacing=off')).toBe(false);
		expect(spacingEnabled('?spacing=on')).toBe(true);
		expect(roamRules(world).spacing).toBe(SPACING);
		expect(cityRoam(world, CITY_BEHAVIOUR, '')!.spacing).toBe(SPACING);
		expect(cityRoam(world, CITY_BEHAVIOUR, '?spacing=off')!.spacing).toBeNull();
	});

	it('gives each unit type its own: the Regult late and slow, the Glaug at once, the boss never', () => {
		const g = SPACING.tactical;
		const o = SPACING.officer;
		expect(SPACING.boss).toBeNull();
		expect(spacerOf(SPACING, undefined)).toBeNull();
		expect(g.delayMs).toBeGreaterThan(o.delayMs * 4);
		expect(g.sideSpeed).toBeLessThan(o.sideSpeed / 2);
		expect(g.share).toBeLessThan(o.share);
	});

	describe('fileLat and stepFile', () => {
		const file: File = { side: -1, ms: 0 };
		it('stays on the centre line till its delay is up, then takes its share of the free half', () => {
			const g = SPACING.tactical;
			expect(fileLat(file, g, width)).toBe(0);
			expect(fileLat({ side: -1, ms: g.delayMs }, g, width)).toBeCloseTo(
				-g.share * freeHalf(width)
			);
			expect(fileLat({ side: 1, ms: 1e6 }, SPACING.officer, width)).toBeCloseTo(freeHalf(width));
			expect(fileLat(undefined, g, width)).toBe(0);
			expect(fileLat({ side: 1, ms: 1e6 }, null, width)).toBe(0);
		});
		it('counts the time in the column', () => {
			expect(stepFile(file, STEP_MS)).toEqual({ side: -1, ms: STEP_MS });
			expect(stepFile(undefined, STEP_MS)).toBeUndefined();
		});
	});

	describe('spacingOrders', () => {
		const q = machine(400);

		it('puts two in a column on opposite sides, the one ahead keeping the side it is on', () => {
			const front = foe('tactical', 5, 1, 2);
			const back = foe('tactical', 60, 2);
			const [a, b] = spacingOrders([back, front], world, q);
			expect(fileOf(b)).toEqual({ side: 1, ms: 0 });
			expect(fileOf(a)).toEqual({ side: -1, ms: 0 });
			// Both on the centre line: the one ahead takes the side the machine is on.
			for (const dx of [-12, 12]) {
				const [f2, b2] = spacingOrders(
					[foe('officer', 5, 1), foe('officer', 60, 2)],
					world,
					machine(400, dx)
				);
				expect(fileOf(f2)!.side).toBe(Math.sign(dx));
				expect(fileOf(b2)!.side).toBe(-Math.sign(dx));
			}
		});

		it('alternates sides down a column of three or more foes (#2070)', () => {
			// Three Regults at 0, 40 and 80 m along the street, all within the front one's 160 m reach.
			const three = spacingOrders(
				[foe('tactical', 0, 1), foe('tactical', 40, 2), foe('tactical', 80, 3)],
				world,
				machine(150)
			);
			expect(three.map((f) => fileOf(f)?.side)).toEqual([1, -1, 1]);

			// Same when listed rear-first, and stable when fed back in.
			const rearFirst = spacingOrders(
				[foe('tactical', 80, 3), foe('tactical', 40, 2), foe('tactical', 0, 1)],
				world,
				machine(150)
			);
			expect(rearFirst.map((f) => fileOf(f)?.side)).toEqual([1, -1, 1]);
			const again = spacingOrders(three, world, machine(150));
			expect(again.map((f) => fileOf(f)?.side)).toEqual([1, -1, 1]);

			// A Glaug leading two Regults alternates too.
			const mixed = spacingOrders(
				[foe('officer', 0, 1), foe('tactical', 40, 2), foe('tactical', 80, 3)],
				world,
				machine(150)
			);
			expect(mixed.map((f) => fileOf(f)?.side)).toEqual([1, -1, 1]);

			// A boss leading two Regults: boss down the middle, the two behind alternate.
			const withBoss = spacingOrders(
				[foe('boss', 0, 1, 3), foe('tactical', 40, 2), foe('tactical', 80, 3)],
				world,
				machine(150)
			);
			expect(withBoss.map((f) => fileOf(f)?.side)).toEqual([undefined, -1, 1]);
		});

		it('keeps the sides it gave, and the time each has had on its own', () => {
			const [f, b] = spacingOrders([foe('tactical', 5, 1), foe('tactical', 60, 2)], world, q);
			const aged = [f, b].map((l) => ({
				...l!,
				roam: { ...l!.roam!, file: { ...l!.roam!.file!, ms: 900 } }
			}));
			const again = spacingOrders(aged, world, q);
			expect(again[0]).toBe(aged[0]);
			expect(again[1]).toBe(aged[1]);
		});

		it('makes no room for the boss: it comes down the middle, and the one behind moves aside', () => {
			const boss = foe('boss', 5, 1, 3);
			const [b, g] = spacingOrders([boss, foe('tactical', 60, 2)], world, q);
			expect(b).toBe(boss);
			expect(fileOf(g)!.side).toBe(-1);
			// The boss behind: the one ahead still takes its side, the boss none.
			const [f, b2] = spacingOrders([foe('officer', 5, 1), foe('boss', 60, 2)], world, q);
			expect(fileOf(f)!.side).toBe(1);
			expect(fileOf(b2)).toBeUndefined();
		});

		it('leaves alone foes not in a column with each other', () => {
			const front = foe('tactical', 5, 1);
			const none = (foes: Lead[], quarry = q) =>
				expect(spacingOrders(foes, world, quarry).every((f, k) => f === foes[k])).toBe(true);
			// Alone on its street.
			none([front]);
			// Too far apart along it.
			none([front, foe('tactical', 5 + SPACING.tactical.column + 20, 2)]);
			// On another street.
			none([
				front,
				{ ...foe('tactical', 60, 2), position: { x: world.xs[I + 1]!, y: 8, z: z0 - 60 } }
			]);
			// Going the other way down it.
			const turned = foe('tactical', 60, 2);
			none([
				front,
				{ ...turned, roam: { ...turned.roam!, node: { i: I, j: J - 1 }, from: { i: I, j: J } } }
			]);
			// A pilot on foot it comes straight at.
			none([front, foe('tactical', 60, 2)], { position: q.position, afoot: true, forward: null });
			// With eyes and ears (#449), only once both have spotted the machine.
			const back = foe('tactical', 60, 2);
			none([front, { ...back, roam: { ...back.roam!, alert: createAlert() } }]);
			// Not on a hunt, going round (#1150 flank), or on a post.
			none([
				front,
				{ ...back, roam: { ...back.roam!, brain: { ...back.roam!.brain, action: 'wander' } } }
			]);
			none([
				front,
				{
					...back,
					roam: {
						...back.roam!,
						flank: { ...createFlank(), goals: [{ x: 0, y: 0, z: 0 }] }
					}
				}
			]);
			// A foe down.
			none([front, { ...back, health: { ...back.health, left: 0 } }]);
		});

		it('clears a side once the column has broken up', () => {
			const [f, b] = spacingOrders([foe('tactical', 5, 1), foe('tactical', 60, 2)], world, q);
			const apart = { ...b!, position: { ...b!.position, z: z0 - 400 } };
			const [f2, b2] = spacingOrders([f!, apart], world, q);
			expect(fileOf(f2)).toBeUndefined();
			expect(fileOf(b2)).toBeUndefined();
		});
	});

	describe('in the city', () => {
		const q = machine(520);

		/** Steps two foes down the street for `seconds`, the orders after every step. */
		function walk(role: Role, r: RoamRules, seconds: number) {
			let foes: Lead[] = [foe(role, 30, 1), foe(role, 100, 2)];
			let clearest = 0;
			let firstClearMs = -1;
			let ms = 0;
			let widest = 0;
			for (; ms < seconds * 1000; ms += STEP_MS) {
				foes = foes.map((f) => stepRoam(f, r, q, STEP_MS).lead);
				if (r.spacing) foes = spacingOrders(foes, world, q, r.spacing) as Lead[];
				const [front, back] = foes as [Lead, Lead];
				// Both still on the street, the one behind behind.
				if (Math.abs(front.position.x - x) > width / 2 || back.position.z >= front.position.z)
					break;
				const clear = offLine(front.position, back.position, q.position);
				if (clear > clearest) clearest = clear;
				if (firstClearMs < 0 && clear > 5) firstClearMs = ms;
				widest = Math.max(widest, ...foes.map((f) => Math.abs(f.position.x - x)));
			}
			return { foes, clearest, firstClearMs, widest, ms };
		}

		it('two Regults coming at the machine spread across the street, and the one behind has a line past', () => {
			const on = walk('tactical', rules, 6);
			// Clear of a pod's half-hull (5 m) from the one behind's guns to the machine.
			expect(on.clearest).toBeGreaterThan(5);
			// ...but late: a few seconds in the other's back first.
			expect(on.firstClearMs).toBeGreaterThan(SPACING.tactical.delayMs);
			// Never past its kerb.
			expect(on.widest).toBeLessThanOrEqual(freeHalf(width) + 1);
			// Off, they come in a column down the middle.
			const off = walk('tactical', { ...rules, spacing: null }, 6);
			expect(off.clearest).toBeLessThan(2);
		});

		it('two Glaugs spread at once', () => {
			const on = walk('officer', rules, 4);
			expect(on.clearest).toBeGreaterThan(5);
			expect(on.firstClearMs).toBeLessThan(SPACING.tactical.delayMs);
		});
	});
});
