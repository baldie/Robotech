// The chimneys and porch rails of the Earth town's homes (#3494), through `stepRun`:
// solid where they are drawn to the pilot, the Cyclone and the hand blaster, and
// every door still open to who goes in by it. Town 5 has every home once.
import { describe, expect, it } from 'vitest';
import { placeRect } from '../city/prefabs';
import { createInteriors } from '../city/interior';
import { STAND_STILL } from '../onfoot/pilot';
import { SHOULDER } from '../onfoot/camera';
import { PILOT } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { begin, rules, sim } from './flowers.checks';
import { HOME_PLANS, HOME_SCALE, kindOf, type HomeKind } from './homePlans';
import { homesOf, type Home } from './homes.checks';
import { scaled } from './homePrefabs';
import { at } from './scout.checks';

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
				[4.85, -3.5],
				[4.85, 0.5]
			],
			[
				[4.85, 0.5],
				[4.85, -3.5]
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
			for (let t = 0; t < 150; t++)
				run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), rules).run;
			return past(c, back(run.foot!.position)) > 0;
		});
		expect(through.map(named)).toEqual([]);
	}, 30_000);

	it('stop a shot of the hand blaster', () => {
		const through = cases.filter((c) => {
			const { world, back } = frame(c.h);
			const [a, b] = [world(c.from), world(c.to)];
			const far = Math.hypot(b.x - a.x, b.z - a.z);
			const [ux, uz] = [(b.x - a.x) / far, (b.z - a.z) / far];
			// The reticle is over the right shoulder: that far to the left, it is on the line. Aimed a hand under a rail's top.
			const y = floorAt(c.h, c.from);
			const stand = at(a.x - uz * SHOULDER.right, a.z + ux * SHOULDER.right, y);
			const plan = HOME_PLANS[c.piece.kind];
			const over = (c.piece.top - plan.storeys[0]!.y) * HOME_SCALE;
			const aim = c.h.b.prefab!.y + plan.storeys[0]!.y * HOME_SCALE + Math.min(over - 0.15, 1.2);
			const near = -past(c, c.from);
			const placed = placePilot(quiet, rules, stand, Math.atan2(ux, uz));
			const pitch = Math.atan2(aim - (y + PILOT.height - 0.12 + SHOULDER.up), near);
			const run = { ...placed, foot: { ...placed.foot!, pitch } };
			const { shot } = stepRun(run, hands({ shoot: () => true }), rules).blaster!;
			// On its near face, or on its deck short of it.
			return past(c, back(shot!.to)) > 0.05;
		});
		expect(through.map(named)).toEqual([]);
	});

	it('stop the Cyclone', () => {
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const beside = placePilot(quiet, rules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
		const mounted = stepRun(beside, use, rules).run;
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
				run = stepRun(run, hands({ foot: () => ({ ...STAND_STILL, forward: 1 }) }), rules).run;
				if (run.drive && past(c, back(run.drive)) > 0) return true;
			}
			return false;
		});
		expect(through.map(named)).toEqual([]);
	}, 30_000);
});
