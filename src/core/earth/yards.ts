/**
 * What the Earth town's families left in their yards (#2912): picket fences with
 * slats out, down or gone, taller ones between the back yards, a leaning mailbox
 * by the way in, a swing set, a trampoline, a child's bike on its side.
 *
 * Laid last, off everything else in the town (a garage, a truck, a Flower of
 * Life, a tree and every doorway keep their room), on a random stream of its
 * own, so nothing else moves. The street's own rules break it: a fence or a
 * mailbox goes over as a pole does (core/city/breakables), so a Cyclone rides
 * through, and what is down already is no wall to anybody.
 *
 * Engine-free. Every number is a guess (taste:materials), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { doorwayAt } from '../city/doorways';
import type { Placement } from '../city/dressing';
import { SIDEWALK, type CityLayout, type Rect } from '../city/layout';
import { streetDoorsOf } from '../city/interior';
import { builtOn } from '../city/ruin';
import { atFlowers } from './flowers';
import { atHangar } from './alphaHangar';
import { atGarage, moundRect, toRect } from './garage';
import type { HomePlot } from './homeBlocks';
import type { YardId } from './homePlans';
import { atTruck } from './trucks';

export const YARDS = {
	/** One panel of fence (m), and how far in from the pavement a fence stands. */
	panel: 3,
	in: 0.35,
	/** The way in left open before a front door (m, each way of its middle). */
	gate: 2,
	/** The share of a yard's panels gone altogether, from yard to yard. */
	gone: [0.15, 0.5],
	/** ...and of those left, how many have slats out, and how many are down. */
	slats: 0.25,
	down: 0.22,
	/** The furthest a standing panel leans (radians), and a mailbox. */
	lean: 0.05,
	post: [0.12, 0.35],
	/** How far a fence runs back from the street down a corner yard's side (m). */
	side: 12,
	/** What is left out in the back yards: of all the homes, this many of each. */
	toys: { swings: 5, trampoline: 4, bike: 6 },
	/** Clear of a wall, a tree or anything else that stands (m). */
	clear: 1,
	/** ...and of a thing that is come up to: a garage's door, a truck's back, a Flower of Life. */
	kept: 2.5
} as const;

type Toy = keyof typeof YARDS.toys;
/** How far each reaches from its middle (m). */
const REACH: Readonly<Record<Toy, number>> = { swings: 3.8, trampoline: 2.7, bike: 0.9 };

/** What is left in the yards of `plots`, in the town as `layout` has it. */
export function layYards(layout: CityLayout, plots: readonly HomePlot[]): Placement[] {
	const rnd = seeded((layout.seed ^ 0x2912_b1) >>> 0);
	const between = ([a, b]: readonly [number, number]) => a + (b - a) * rnd();
	const out: Placement[] = [];
	const homes = layout.buildings.map((b) => builtOn(b));
	// The lots a tree fallen on the house reaches out over (#3495).
	const felled = layout.buildings.filter((b) => b.parts.some((p) => p.outlying)).map((b) => b.lot);
	const underTree = (x: number, z: number, r: number) =>
		felled.some((q) => toRect(q, x, z) < r * 0.8);
	const mounds = (layout.land ?? []).filter((m) => m.kind !== 'dune').map(moundRect);
	const props = layout.props.filter((p) => p.y <= 0);
	const roads = layout.streets.map((s): Rect => {
		const half = s.width / 2 + SIDEWALK;
		return s.axis === 'x'
			? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
			: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
	});
	/** Whether a thing reaching `r` round (x, z) has its room there. */
	const free = (x: number, z: number, r: number) =>
		[...homes, ...mounds].every((q) => toRect(q, x, z) >= r * 0.8) &&
		roads.every((q) => toRect(q, x, z) > 0) &&
		props.every((p) => Math.hypot(p.x - x, p.z - z) >= r + YARDS.clear) &&
		!atGarage(layout.garages, x, z, r + YARDS.kept) &&
		!atTruck(layout.trucks, x, z, r + YARDS.kept) &&
		!atHangar(layout.hangar, x, z, r) &&
		!atFlowers(layout.flowers, x, z, r + YARDS.kept) &&
		!doorwayAt(layout, x, z, r);
	const put = (id: YardId, x: number, z: number, yaw: number, more: Partial<Placement> = {}) =>
		out.push({ item: `yards/${id}`, x, y: 0, z, yaw, scale: 1, prop: -1, ...more });

	/** A run of fence from (x, z), `long` m along x or z, `gone` of its panels missing; `open` keeps a way through. */
	const fence = (
		kind: 'picket' | 'privacy',
		[x, z]: readonly [number, number],
		axis: 'x' | 'z',
		long: number,
		gone: number,
		open: (x: number, z: number) => boolean = () => false
	) => {
		const { panel } = YARDS;
		const n = Math.floor(long / panel);
		const from = (long - n * panel) / 2 + panel / 2;
		for (let i = 0; i < n; i++) {
			// Every draw is made whatever comes of it, so one panel never moves another.
			const [there, state, lean, turn] = [rnd() >= gone, rnd(), rnd() * 2 - 1, rnd() < 0.5];
			const [px, pz] = axis === 'x' ? [x + from + i * panel, z] : [x, z + from + i * panel];
			if (!there || open(px, pz) || !free(px, pz, panel / 2) || underTree(px, pz, panel / 2))
				continue;
			const yaw = (axis === 'x' ? 0 : Math.PI / 2) + (turn ? Math.PI : 0);
			if (state < YARDS.down) put(`${kind}-down`, px, pz, yaw + lean * 0.12);
			else if (kind === 'picket' && state < YARDS.down + YARDS.slats)
				put('picket-gap', px, pz, yaw, { roll: lean * YARDS.lean });
			else put(kind, px, pz, yaw, { roll: lean * YARDS.lean * 0.5 });
		}
	};

	// Who left what, dealt out so that every town has some of each.
	const toys: (Toy | null)[] = plots.map(() => null);
	const hands = plots.map((_, i) => i);
	for (const toy of Object.keys(YARDS.toys) as Toy[])
		for (let n = YARDS.toys[toy]; n > 0 && hands.length; n--)
			toys[hands.splice(Math.floor(rnd() * hands.length), 1)[0]!] = toy;

	plots.forEach(({ building, yard, front, corner }, k) => {
		const id = layout.buildings.indexOf(building);
		// Measured from the house, not a tree fallen out behind it (#3495): that only keeps its own ground.
		const house = builtOn(building);
		const door = streetDoorsOf(layout, id).find((d) => !d.back)!;
		const way = (door.a[0] + door.b[0]) / 2;
		// Into the yard from the street.
		const inward = front === 'z0' ? 1 : -1;
		const street = yard[front] + inward * YARDS.in;
		const gone = between(YARDS.gone);
		const [x0, x1] = [yard.x0 + YARDS.in, yard.x1 - YARDS.in];
		fence(
			'picket',
			[x0, street],
			'x',
			x1 - x0,
			gone,
			(x) => Math.abs(x - way) < YARDS.gate + YARDS.panel / 2
		);
		corner.forEach((is, end) => {
			if (!is) return;
			const z = Math.min(street, street + inward * YARDS.side);
			fence('picket', [end ? x1 : x0, z], 'z', YARDS.side, gone);
		});
		// The back line is two yards' own: the row nearer the main street has it.
		const back = front === 'z0' ? yard.z1 : yard.z0;
		if (Math.abs(back) > Math.abs(yard[front]))
			fence('privacy', [x0, back], 'x', x1 - x0, between(YARDS.gone));
		// ...and one runs down from it between this home and the next.
		if (!corner[1]) {
			const wall = front === 'z0' ? house.z1 : house.z0;
			fence(
				'privacy',
				[yard.x1, Math.min(wall, back)],
				'z',
				Math.abs(back - wall),
				between(YARDS.gone)
			);
		}
		// The mailbox, at the way in, on the side it fell to.
		const side = rnd() < 0.5 ? -1 : 1;
		const [lean, twist] = [between(YARDS.post) * (rnd() < 0.5 ? -1 : 1), rnd() - 0.5];
		const post = way + side * (YARDS.gate - 0.5);
		if (free(post, street + inward * 0.2, 0.3))
			put('mailbox', post, street + inward * 0.2, (inward > 0 ? Math.PI : 0) + twist, {
				roll: lean
			});

		const toy = toys[k];
		if (!toy) return;
		const r = REACH[toy];
		const wall = front === 'z0' ? house.z1 : house.z0;
		// A swing set and a trampoline are out the back, a bike dropped anywhere on the front grass.
		const [a, b] = toy === 'bike' ? [street + inward, building.lot[front]] : [wall, back];
		// Put out of a tree's way it is dealt again off a stream of its own, so nothing after it moves.
		let deal = rnd;
		const spot = (lo: number, hi: number) => lo + (hi - lo) * deal();
		for (let n = 0; n < 60; n++) {
			const x = spot(yard.x0 + r, yard.x1 - r);
			const z = spot(Math.min(a, b), Math.max(a, b));
			const yaw = toy === 'swings' ? (deal() - 0.5) * 0.5 : deal() * Math.PI * 2;
			const deep = toy === 'swings' ? 1.6 : r;
			if (Math.min(Math.abs(z - a), Math.abs(z - b)) < Math.min(deep, Math.abs(a - b) / 2 - 0.1))
				continue;
			if (!free(x, z, toy === 'swings' ? 3 : r) || doorwayAt(layout, x, z, r + 1)) continue;
			if (out.some((p) => Math.hypot(p.x - x, p.z - z) < r + (toy === 'bike' ? 0.6 : 1.7)))
				continue;
			if (underTree(x, z, r)) {
				if (deal === rnd) deal = seeded((layout.seed ^ 0x3495) >>> 0);
				continue;
			}
			// The bike is already baked lying on its side (tools/assets/homes.ts), so no extra roll or rise (#3779).
			put(toy, x, z, yaw, toy === 'bike' ? { still: true, left: true } : {});
			break;
		}
	});
	return out;
}
