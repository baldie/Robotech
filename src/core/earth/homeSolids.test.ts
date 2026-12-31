// The chimneys and porch rails of the Earth town's homes (#3494), through `stepRun`:
// solid where they are drawn to the pilot, the Cyclone and the hand blaster, and
// every door still open to who goes in by it. Town 5 has every home once.
import { describe, expect, it } from 'vitest';
import { placeRect } from '../city/prefabs';
import { createInteriors } from '../city/interior';
import { rubbleShape } from '../city/ruin';
import { STAND_STILL } from '../onfoot/pilot';
import { SHOULDER } from '../onfoot/camera';
import { PILOT } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands, use } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { away, begin, play, rules, rulesFor, sim } from './flowers.checks';
import { HOME_PLANS, HOME_SCALE, kindOf, type HomeKind } from './homePlans';
import { homesOf, type Home } from './homes.checks';
import { scaled } from './homePrefabs';
import { staysOn } from './thrown.checks';
import { at, townOf } from './scout.checks';
import { skyOf } from './scoutFly';

/** A spot of a plan, or a way over one: x and z. */
type Spot = readonly [x: number, z: number];
interface Piece {
	readonly what: string;
	readonly kind: HomeKind;
	/** As drawn in the shipped model (public/assets/sealed/homes), in the plan's units: x0, x1, z0, z1, and its top. */
	readonly drawn: readonly [number, number, number, number];
	readonly top: number;
	/** Ways straight at it, from a spot in the open to one past it. */
	readonly ways: readonly (readonly [from: Spot, to: Spot])[];
}
const PIECES: readonly Piece[] = [
	{
		what: 'chimney',
		kind: 'colonial',
		drawn: [-5.85, -5.05, -0.5, 0.5],
		top: 8.8,
		// Along the wall both ways, and face on.
		ways: [
			[
				[-5.45, -2],
				[-5.45, 2]
			],
			[
				[-5.45, 2],
				[-5.45, -2]
			],
			[
				[-7.5, 0],
				[-5.2, 0]
			]
		]
	},
	{
		what: 'chimney',
		kind: 'bungalow',
		drawn: [4.3, 4.9, -1.95, -1.05],
		top: 5.1,
		ways: [
			[
				[4.78, -3.5],
				[4.78, 0.5]
			],
			[
				[4.78, 0.5],
				[4.78, -3.5]
			],
			[
				[6.5, -1.5],
				[4.6, -1.5]
			]
		]
	},
	{
		what: 'front rail, left',
		kind: 'bungalow',
		drawn: [-4.4, 0.8, 8.13, 8.27],
		top: 1.08,
		ways: [
			[
				[-2, 9.3],
				[-2, 7]
			],
			[
				[-2, 7],
				[-2, 9.3]
			],
			// Its end past the middle pier.
			[
				[0.65, 9.3],
				[0.65, 7]
			]
		]
	},
	{
		what: 'front rail, right',
		kind: 'bungalow',
		drawn: [2.6, 4.4, 8.13, 8.27],
		top: 1.08,
		ways: [
			[
				[3.4, 9.3],
				[3.4, 7]
			],
			[
				[2.75, 9.3],
				[2.75, 7]
			]
		]
	},
	{
		what: 'front rail, left',
		kind: 'farmhouse',
		drawn: [-5.4, -0.5, 6.43, 6.57],
		top: 1.08,
		ways: [
			[
				[-3, 7.6],
				[-3, 5.4]
			],
			[
				[-3, 5.4],
				[-3, 7.6]
			],
			[
				[-0.7, 7.6],
				[-0.7, 5.4]
			]
		]
	},
	{
		what: 'front rail, right',
		kind: 'farmhouse',
		drawn: [1.3, 5.4, 6.43, 6.57],
		top: 1.08,
		ways: [
			[
				[3.5, 7.6],
				[3.5, 5.4]
			],
			[
				[3.5, 5.4],
				[3.5, 7.6]
			],
			[
				[1.5, 7.6],
				[1.5, 5.4]
			]
		]
	},
	{
		what: 'side rail',
		kind: 'farmhouse',
		drawn: [-7.77, -7.63, -1.9, 2.2],
		top: 1.08,
		ways: [
			[
				[-8.8, 1],
				[-6.6, 1]
			],
			[
				[-6.6, 1],
				[-8.8, 1]
			]
		]
	},
	{
		what: 'deck rail, left',
		kind: 'mobile',
		drawn: [-2.57, -2.43, 2.4, 3.9],
		top: 1.58,
		ways: [
			[
				[-3.8, 3.2],
				[-1.5, 3.2]
			],
			[
				[-1.6, 3.2],
				[-3.8, 3.2]
			]
		]
	},
	{
		what: 'deck rail, right',
		kind: 'mobile',
		drawn: [0.03, 0.17, 2.4, 3.1],
		top: 1.58,
		ways: [
			[
				[1.3, 2.75],
				[-0.9, 2.75]
			],
			[
				[-0.9, 2.75],
				[1.3, 2.75]
			]
		]
	},
	{
		what: 'deck rail, front',
		kind: 'mobile',
		drawn: [-2.5, -1.7, 3.83, 3.97],
		top: 1.58,
		ways: [
			[
				[-2.1, 5],
				[-2.1, 3]
			],
			[
				[-2.1, 3],
				[-2.1, 5]
			]
		]
	}
];

const homes = homesOf(sim.layout.buildings);
const quiet: Run = { ...begin(), scouts: [] };
const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
const mounted = stepRun(
	placePilot(quiet, rules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0),
	use,
	rules
).run;

/** The plan's frame in the world, and back. */
function frame({ b }: Home) {
	const { x, z, yaw } = b.prefab!;
	const world = ([px, pz]: Spot) => {
		const r = placeRect(scaled({ x0: px, x1: px, z0: pz, z1: pz }), x, z, yaw);
		return { x: r.x0, z: r.z0 };
	};
	const [o, ux, uz] = [world([0, 0]), world([1, 0]), world([0, 1])];
	const back = (p: { readonly x: number; readonly z: number }): Spot => {
		const [dx, dz] = [p.x - o.x, p.z - o.z];
		const s2 = HOME_SCALE * HOME_SCALE;
		return [
			(dx * (ux.x - o.x) + dz * (ux.z - o.z)) / s2,
			(dx * (uz.x - o.x) + dz * (uz.z - o.z)) / s2
		];
	};
	return { world, back };
}
/** The top of what `spot` of the plan's deck or ground is, over the street (m). */
function floorAt(h: Home, [x, z]: Spot): number {
	const plan = HOME_PLANS[kindOf(h.id)];
	const deck = plan.solids.some(
		(s) => s.y0 === 0 && s.y1 < 1 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1
	);
	return deck ? h.b.prefab!.y + plan.storeys[0]!.y * HOME_SCALE + 0.05 : 0;
}

const cases = PIECES.flatMap((piece) =>
	homes
		.filter((h) => kindOf(h.id) === piece.kind)
		.flatMap((h) => piece.ways.map(([from, to]) => ({ piece, h, from, to })))
);
const named = ({ piece, h, from, to }: (typeof cases)[number]) =>
	`${h.id} ${piece.what} from ${from} to ${to}`;
/** How far (m) past the near face of `piece` a thing at `p` has got, going from `from` to `to`; over 0 is in or through it. */
function past({ piece, from, to }: (typeof cases)[number], p: Spot): number {
	const k = from[0] === to[0] ? 1 : 0;
	const way = Math.sign(to[k]! - from[k]!);
	const near = piece.drawn[k * 2 + (way > 0 ? 0 : 1)]!;
	return (p[k]! - near) * way * HOME_SCALE;
}
/** Whether what went from `was` to `now` went into `piece` by its near face: round its end is no matter. */
function into(c: (typeof cases)[number], was: Spot, now: Spot): boolean {
	const across = c.from[0] === c.to[0] ? 0 : 1;
	const [lo, hi] = [c.piece.drawn[across * 2]!, c.piece.drawn[across * 2 + 1]!];
	return past(c, was) <= 0 && past(c, now) > 0 && now[across]! > lo && now[across]! < hi;
}

describe('the chimneys and rails of the homes (#3494)', () => {
	it('are of every home that has them', () => {
		// Three each of the colonials, the bungalows, the farmhouses and the mobile homes.
		expect(new Set(cases.map((c) => c.h.id)).size).toBe(12);
	});

	it('stop the pilot on foot', () => {
		const through = cases.filter((c) => {
			const { world, back } = frame(c.h);
			const [a, b] = [world(c.from), world(c.to)];
			const yaw = Math.atan2(b.x - a.x, b.z - a.z);
			let run = placePilot(quiet, rules, at(a.x, a.z, floorAt(c.h, c.from)), yaw);
			for (let t = 0; t < 150; t++) {
				const was = back(run.foot!.position);
				run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), rules).run;
				if (into(c, was, back(run.foot!.position))) return true;
			}
			return false;
		});
		expect(through.map(named)).toEqual([]);
	}, 30_000);

	it('stop a shot of the hand blaster', () => {
		const shots = cases.flatMap((c) => {
			const { world, back } = frame(c.h);
			const [a, b] = [world(c.from), world(c.to)];
			const far = Math.hypot(b.x - a.x, b.z - a.z);
			const [ux, uz] = [(b.x - a.x) / far, (b.z - a.z) / far];
			// The reticle is over the right shoulder: that far to the left, it is on the line. Aimed a hand under a rail's top.
			const y = floorAt(c.h, c.from);
			const stand = at(a.x - uz * SHOULDER.right, a.z + ux * SHOULDER.right, y);
			const plan = HOME_PLANS[c.piece.kind];
			// Beside a wall there is no room to stand that way round.
			const [px, pz] = back(stand);
			const { body } = plan;
			if (px > body.x0 && px < body.x1 && pz > body.z0 && pz < body.z1) return [];

			const over = (c.piece.top - plan.storeys[0]!.y) * HOME_SCALE;
			const aim = c.h.b.prefab!.y + plan.storeys[0]!.y * HOME_SCALE + Math.min(over - 0.15, 1.2);
			const near = -past(c, c.from);
			const placed = placePilot(quiet, rules, stand, Math.atan2(ux, uz));
			const pitch = Math.atan2(aim - (y + PILOT.height - 0.12 + SHOULDER.up), near);
			const run = { ...placed, foot: { ...placed.foot!, pitch } };
			const { shot } = stepRun(run, hands({ shoot: () => true }), rules).blaster!;
			// On its near face, or on its deck short of it.
			return [{ c, through: past(c, back(shot!.to)) > 0.05 }];
		});
		// Every piece of every home was shot at.
		const pieces = (of: typeof cases) => new Set(of.map((c) => `${c.h.id} ${c.piece.what}`)).size;
		expect(pieces(shots.map((s) => s.c))).toBe(pieces(cases));
		expect(shots.filter((s) => s.through).map((s) => named(s.c))).toEqual([]);
	});

	it('stop the Cyclone', () => {
		expect(mounted.drive?.cls).toBe('cyclone');
		// From out on the ground: it is not ridden off a porch.
		const ridden = cases.filter((c) => floorAt(c.h, c.from) === 0);
		const through = ridden.filter((c) => {
			const { world, back } = frame(c.h);
			const [a, b] = [world(c.from), world(c.to)];
			const far = Math.hypot(b.x - a.x, b.z - a.z);
			const [ux, uz] = [(b.x - a.x) / far, (b.z - a.z) / far];
			let run: Run = {
				...mounted,
				drive: {
					...mounted.drive!,
					x: a.x - ux * 0.5,
					y: 0,
					z: a.z - uz * 0.5,
					heading: Math.atan2(ux, uz),
					vx: ux * 9,
					vz: uz * 9
				}
			};
			for (let t = 0; t < 60 && run.drive; t++) {
				const was = back(run.drive);
				run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, gas: true }) }), rules).run;
				if (run.drive && into(c, was, back(run.drive))) return true;
			}
			return false;
		});
		expect(through.map(named)).toEqual([]);
	}, 30_000);
});

describe('the ways in past them (#3494)', () => {
	const interiors = createInteriors(sim.layout, homes.length + 1);
	const doors = [...new Set(cases.map((c) => c.h))].flatMap((h) =>
		interiors.interiorFor(h.building).doors.map((d) => ({ h, d }))
	);
	/** `by` metres out of door `d`, or in at it. */
	const off = (d: (typeof doors)[number]['d'], by: number) => ({
		x: (d.a[0] + d.b[0]) / 2 + d.out[0] * by,
		z: (d.a[1] + d.b[1]) / 2 + d.out[1] * by
	});
	const door = ({ h, d }: (typeof doors)[number]) => `${h.id} ${d.back ? 'back' : 'front'}`;

	it('let the pilot in at every door, front and back', () => {
		const shut = doors.filter(({ d }) => {
			// From beyond the furthest rail or step.
			const a = off(d, 3.6);
			let run = placePilot(quiet, rules, at(a.x, a.z), Math.atan2(-d.out[0], -d.out[1]));
			for (let t = 0; t < 240; t++)
				run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), rules).run;
			const p = run.foot!.position;
			const b = off(d, 0);
			return (p.x - b.x) * d.out[0] + (p.z - b.z) * d.out[1] > -0.5;
		});
		expect(shut.map(door)).toEqual([]);
	}, 30_000);

	it('let the Cyclone up to every door', () => {
		const shut = doors.flatMap((at) => {
			const { d } = at;
			const a = off(d, 6);
			let run: Run = {
				...mounted,
				drive: {
					...mounted.drive!,
					x: a.x,
					y: 0,
					z: a.z,
					heading: Math.atan2(-d.out[0], -d.out[1]),
					vx: -d.out[0] * 4,
					vz: -d.out[1] * 4
				}
			};
			let near = Infinity;
			for (let t = 0; t < 180 && run.drive; t++) {
				run = stepRun(
					run,
					hands({ foot: () => ({ ...STAND_STILL, gas: t < 45 }) }),
					staysOn(rules)
				).run;
				if (!run.drive) break;
				const b = off(d, 0);
				near = Math.min(near, (run.drive.x - b.x) * d.out[0] + (run.drive.z - b.z) * d.out[1]);
			}
			// Its nose at the sill: no house lets it further in.
			return near > bike.hd + 0.05 ? [`${door(at)} ${near.toFixed(2)}`] : [];
		});
		expect(shut).toEqual([]);
	}, 30_000);
});

describe('the roofs under the chimneys (#3494)', () => {
	it("are still a Scout's to land on, clear of the brick", () => {
		const sky = skyOf(sim.layout, sim.world);
		const bricks = PIECES.filter((p) => p.what === 'chimney');
		for (const h of homes) {
			const roof = sky.roof(h.building);
			// Only the bungalow with no roof left has none.
			expect(!!roof, h.id).toBe(h.id !== 'bungalow-hurt');
			const chimney = bricks.find((p) => p.kind === kindOf(h.id));
			if (!roof || !chimney) continue;
			const [x0, x1, z0, z1] = chimney.drawn;
			const { world, back } = frame(h);
			const [x, z] = back(roof.free(world([(x0 + x1) / 2, (z0 + z1) / 2])));
			const off = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
			expect(off * HOME_SCALE, h.id).toBeGreaterThan(1.8);
		}
	});
});

/** The tree down across the back of the cape cod house (#3495), as drawn (tools/assets/homes), in the plan's units. */
const TRUNK = { foot: [3.1, 0.1, -9.6], eaves: [2.5, 3.3, -3.9], half: 0.23 } as const;

describe('the tree fallen on the cape cod house (#3495)', () => {
	const h = homes.find((q) => q.id === 'cape-hurt')!;
	const { world, back } = frame(h);
	/** The trunk's middle over `z` of the plan: its x and its height. */
	const trunkAt = (z: number) => {
		const [[x0, y0, z0], [x1, y1, z1]] = [TRUNK.foot, TRUNK.eaves];
		const t = (z - z0) / (z1 - z0);
		return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t };
	};
	/** Where who walks from one spot of the plan at another for `ticks` ends up, in the plan. */
	const walk = (from: Spot, to: Spot, ticks = 150, r = rules, start = quiet): Spot => {
		const [a, b] = [world(from), world(to)];
		let run = placePilot(start, r, at(a.x, a.z), Math.atan2(b.x - a.x, b.z - a.z));
		for (let t = 0; t < ticks; t++)
			run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), r).run;
		return back(run.foot!.position);
	};

	it('stops the pilot at its trunk, from either side, where it lies at body height', () => {
		for (const z of [-9.3, -8.8, -8.2, -7.6]) {
			const { x } = trunkAt(z);
			expect(walk([x + 1.7, z], [x - 1.7, z])[0], `from the right at ${z}`).toBeGreaterThan(x);
			expect(walk([x - 1.7, z], [x + 1.7, z])[0], `from the left at ${z}`).toBeLessThan(x);
		}
	});

	it('stops the pilot at its torn-up roots, from behind and from either side', () => {
		expect(walk([3.1, -12], [3.1, -8])[1]).toBeLessThan(-10.2);
		expect(walk([5.2, -10], [1, -10])[0]).toBeGreaterThan(3.6);
		expect(walk([1, -10], [5.2, -10])[0]).toBeLessThan(2.7);
	});

	it('stops the Cyclone at its trunk, and a shot of the hand blaster', () => {
		const { x, y } = trunkAt(-8.2);
		const [a, b] = [world([x + 3, -8.2]), world([x - 3, -8.2])];
		const heading = Math.atan2(b.x - a.x, b.z - a.z);
		const [ux, uz] = [Math.sin(heading), Math.cos(heading)];
		let run: Run = {
			...mounted,
			drive: { ...mounted.drive!, x: a.x, y: 0, z: a.z, heading, vx: ux * 9, vz: uz * 9 }
		};
		for (let t = 0; t < 60 && run.drive; t++)
			run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, gas: true }) }), rules).run;
		expect(back(run.drive ?? run.foot!.position)[0]).toBeGreaterThan(x);

		// The reticle is over the right shoulder: that far to the left, it is on the line.
		const stand = at(a.x - uz * SHOULDER.right, a.z + ux * SHOULDER.right);
		const placed = placePilot(quiet, rules, stand, heading);
		const eye = PILOT.height - 0.12 + SHOULDER.up;
		const pitch = Math.atan2(h.b.prefab!.y + y * HOME_SCALE - eye, 3 * HOME_SCALE);
		const aimed = { ...placed, foot: { ...placed.foot!, pitch } };
		const { shot } = stepRun(aimed, hands({ shoot: () => true }), rules).blaster!;
		expect(Math.abs(back(shot!.to)[0] - x)).toBeLessThan(0.4);
	});

	it('is walked under nearer the house, where it is overhead', () => {
		for (const z of [-6.1, -5.2]) {
			const { x } = trunkAt(z);
			expect(walk([x + 1.7, z], [x - 1.7, z])[0], `at ${z}`).toBeLessThan(x - 1);
			expect(walk([x - 1.7, z], [x + 1.7, z])[0], `at ${z}`).toBeGreaterThan(x + 1);
		}
	});

	it('goes with the house when it comes down, and none of the pile is out where it lay', () => {
		// What the pile covers, in the plan: no further back than the eaves.
		const { foot } = rubbleShape(sim.layout, h.building);
		const ends = [back({ x: foot.x0, z: foot.z0 })[1], back({ x: foot.x1, z: foot.z1 })[1]];
		expect(Math.min(...ends)).toBeGreaterThan(-4.2);
		const r = rulesFor(`&shotruin=${h.building}:falling`);
		const down = play(away(begin(r), r), 9000, undefined, r).at(-1)!.run;
		expect(r.ruins!.fallen(h.building)).toBe(true);
		const { x } = trunkAt(-8.2);
		const over = walk([x + 1.7, -8.2], [x - 1.7, -8.2], 150, r, { ...down, scouts: [] });
		expect(over[0]).toBeLessThan(x - 1);
		// ...nor is anything of it left there to meet.
		const p = world([x, -8.2]);
		expect(r.foot!.world.near(p.x, p.z, 1, 0.1, 5)).toHaveLength(0);
	}, 30_000);

	it("has its room in the yard: nothing of the families' and no tree grows in it", () => {
		// As far as each reaches, near enough (./yards REACH).
		const reach: Readonly<Record<string, number>> = {
			'yards/trampoline': 2.1,
			'yards/swings': 2.4,
			'yards/bike': 0.7
		};
		const bad = [1, 2, 3, 4, 5, 6].flatMap((seed) => {
			const { layout } = townOf(seed).sim;
			const cape = homesOf(layout.buildings).find((q) => q.id === 'cape-hurt')!;
			const of = frame(cape);
			/** How far (m) `p` is from the middle of the trunk or of the roots. */
			const off = (p: { readonly x: number; readonly z: number }) => {
				const [px, pz] = of.back(p);
				const z = Math.min(Math.max(pz, -10.4), TRUNK.eaves[2]);
				return Math.hypot(px - trunkAt(z).x, pz - z) * HOME_SCALE;
			};
			const things = [
				...(layout.yards ?? []).map((p) => ({ what: p.item, p, r: reach[p.item] ?? 1.2 })),
				...layout.props.filter((p) => p.y <= 0).map((p) => ({ what: p.kind, p, r: 1.2 }))
			];
			return things
				.filter(({ p, r }) => off(p) < r)
				.map(({ what, p }) => `seed ${seed}: ${what}, ${off(p).toFixed(1)} m off`);
		});
		expect(bad).toEqual([]);
	});
});

/** The wrecked farmhouse's two sheets of roof tin (#4217), as drawn (tools/assets/homes), in the plan's units: each one's low and high end, and what it is across. */
const LEANT = { foot: [2.6, 0.2, -5.4], head: [2.9, 2.6, -4.5], wide: 1.2 } as const;
const HUNG = { foot: [-3.1, 3.2, -5.1], head: [-3.4, 5.5, -4.6], wide: 1.1 } as const;

describe('the roof tin off the wrecked farmhouse (#4217)', () => {
	const h = homes.find((q) => q.id === 'farmhouse-hurt')!;
	const { world, back } = frame(h);
	const walk = (from: Spot, to: Spot, ticks = 150, r = rules, start = quiet) => {
		const [a, b] = [world(from), world(to)];
		let run = placePilot(start, r, at(a.x, a.z), Math.atan2(b.x - a.x, b.z - a.z));
		const y = run.foot!.position.y;
		let rose = 0;
		for (let t = 0; t < ticks; t++) {
			run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), r).run;
			rose = Math.max(rose, run.foot!.position.y - y);
		}
		return { spot: back(run.foot!.position), rose };
	};
	/** Where a shot of the hand blaster from `from` of the plan at `to`, `y` up, lands on the plan. */
	const shoot = (from: Spot, to: Spot, y: number): Spot => {
		const [a, b] = [world(from), world(to)];
		const heading = Math.atan2(b.x - a.x, b.z - a.z);
		const [ux, uz] = [Math.sin(heading), Math.cos(heading)];
		// The reticle is over the right shoulder: that far to the left, it is on the line.
		const stand = at(a.x - uz * SHOULDER.right, a.z + ux * SHOULDER.right);
		const placed = placePilot(quiet, rules, stand, heading);
		const eye = PILOT.height - 0.12 + SHOULDER.up;
		const far = Math.hypot(b.x - a.x, b.z - a.z);
		const pitch = Math.atan2(h.b.prefab!.y + y * HOME_SCALE - eye, far);
		const aimed = { ...placed, foot: { ...placed.foot!, pitch } };
		return back(stepRun(aimed, hands({ shoot: () => true }), rules).blaster!.shot!.to);
	};
	/** The middle of a sheet at height `y`. */
	const sheetAt = ({ foot, head }: typeof LEANT | typeof HUNG, y: number): Spot => {
		const t = (y - foot[1]) / (head[1] - foot[1]);
		return [foot[0] + (head[0] - foot[0]) * t, foot[2] + (head[2] - foot[2]) * t];
	};

	it('stops the pilot who walks at it from the yard, and is no stair', () => {
		for (const x of [2.2, 2.75, 3.1]) {
			const { spot, rose } = walk([x, -7], [x, -4]);
			expect(spot[1], `at ${x}`).toBeLessThan(-5.4);
			expect(rose, `at ${x}`).toBeLessThan(0.2);
		}
	});

	it('stops the pilot who walks along the wall at it, from either side', () => {
		expect(walk([5, -5], [1, -5]).spot[0]).toBeGreaterThan(3.2);
		// Further in there is a way through, between the sheet's lean and the wall.
		expect(walk([0.6, -5.2], [5, -5.2]).spot[0]).toBeLessThan(2.3);
	});

	it('stops the Cyclone', () => {
		const [a, b] = [world([2.75, -8.5]), world([2.75, -4])];
		const heading = Math.atan2(b.x - a.x, b.z - a.z);
		const [vx, vz] = [Math.sin(heading) * 9, Math.cos(heading) * 9];
		let run: Run = {
			...mounted,
			drive: { ...mounted.drive!, x: a.x, y: 0, z: a.z, heading, vx, vz }
		};
		for (let t = 0; t < 60 && run.drive; t++)
			run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, gas: true }) }), rules).run;
		expect(back(run.drive ?? run.foot!.position)[1]).toBeLessThan(-5.4);
	});

	it('stops a shot of the hand blaster where it is drawn, the sheet still hung from the eaves too', () => {
		for (const [sheet, y] of [
			[LEANT, 0.8],
			[LEANT, 1.4],
			[LEANT, 2.1],
			[HUNG, 3.8],
			[HUNG, 4.6]
		] as const) {
			const [x, z] = sheetAt(sheet, y);
			const hit = shoot([x, z - 4], [x, z], y);
			expect(Math.abs(hit[1] - z), `${y} up`).toBeLessThan(0.25);
		}
	});

	it('leaves the ground under the hung one, and beside the leant one, to walk on', () => {
		// Along the wall under it, then up to the back wall.
		expect(walk([-1.6, -5], [-5, -5]).spot[0]).toBeLessThan(-4.4);
		expect(walk([4.3, -7], [4.3, -4]).spot[1]).toBeGreaterThan(-4.8);
	});

	it('goes with the house when it comes down, and none of the pile is out where it leant', () => {
		const { foot } = rubbleShape(sim.layout, h.building);
		const ends = [back({ x: foot.x0, z: foot.z0 })[1], back({ x: foot.x1, z: foot.z1 })[1]];
		expect(Math.min(...ends)).toBeGreaterThan(-4.8);
		const r = rulesFor(`&shotruin=${h.building}:falling`);
		play(away(begin(r), r), 9000, undefined, r);
		expect(r.ruins!.fallen(h.building)).toBe(true);
		const p = world([2.65, -5.35]);
		expect(r.foot!.world.near(p.x, p.z, 0.2, 0.1, 5)).toHaveLength(0);
	}, 30_000);

	it("has its room in the yard: nothing of the families' and no tree stands in it", () => {
		const bad = [1, 2, 3, 4, 5, 6].flatMap((seed) => {
			const { layout } = townOf(seed).sim;
			const of = frame(homesOf(layout.buildings).find((q) => q.id === 'farmhouse-hurt')!);
			const half = LEANT.wide / 2;
			return [
				...(layout.yards ?? []).map((p) => ({ what: p.item, p })),
				...layout.props.filter((p) => p.y <= 0).map((p) => ({ what: p.kind, p }))
			]
				.filter(({ p }) => {
					const [x, z] = of.back(p);
					return Math.abs(x - 2.75) < half + 0.4 && z > -5.6 - 0.4 && z < -4.3;
				})
				.map(({ what }) => `seed ${seed}: ${what}`);
		});
		expect(bad).toEqual([]);
	});
});
