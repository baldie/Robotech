/**
 * Barricades left across the Earth town's streets and between its ruins
 * (#3270): lumps of wall and stacked crates in the way of whoever rides, for the
 * Cyclone's saddle gun (drive/saddleGun) to clear.
 *
 * David: "You can shoot from the saddle to destroy debris in front of you but
 * that's about it".
 *
 * Each is a row of the city's own breaking props (#1210), every piece on its own
 * (#4291) after a shot or two (city/breakables `Placement.barricade`), or one
 * bolt of the saddle gun: one
 * shot out leaves a gap the Cyclone threads. Too tall to
 * ride over and too heavy to ride through; low enough that an Invid climbs over
 * it (./openGround `climb`). There is always a way round, so clearing one is
 * only ever the shorter way.
 *
 * Laid last of all, on a random stream of their own, so nothing else in the town
 * moves. Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by riding at them.
 */
import { seeded } from '../breach/random';
import type { Placement } from '../city/dressing';
import { isTreeItem, itemSize, type ItemRef } from '../city/kits';
import type { CityLayout, Street } from '../city/layout';
import { isLampItem } from '../city/streetProps';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { atFlowers } from './flowers';
import { atHive, HIVE } from './hive';
import { atHangar } from './alphaHangar';
import { atGarage } from './garage';
import { outwards, RINGS, type Mound } from './land';
import { atMesa } from './mesa';
import { isNatureOpen } from './naturePlans';
import { atTruck } from './trucks';

export const DEBRIS = {
	/** How many lie across the streets, no more than `aStreet` to each, and how many in the ruins. */
	streets: 4,
	aStreet: 2,
	ruins: 4,
	/** None nearer another than this (m). */
	apart: 45,
	/** None this near where a pilot starts in the town, nor on the way in from the west (m either side of it). */
	start: 75,
	way: 22,
	/** Off a crossing by this (m): there is room to turn before one. */
	crossing: 16,
	/** One lies across a gap between two fallen lots this wide (m), hard by one of them. */
	gap: [11, 40],
	/** Its row's length there (m). */
	span: 6.5,
	/** What is kept clear: `lane` m beside one end of it, for `run` m before and behind, and `room` m round itself. */
	lane: 3.6,
	run: 12,
	room: 0.4
} as const;

type Rnd = () => number;
type Spot = { readonly x: number; readonly z: number };

const WALL: ItemRef = 'breakprops/barrier';
const BIG: ItemRef = 'breakprops/crate-large';
const SMALL: ItemRef = 'breakprops/crate';
const LONG: ItemRef = 'breakprops/crate-long';
/** Bigger than the kit's: a lump of wall no motorcycle gets over. */
const SCALE: Partial<Record<ItemRef, number>> = { [WALL]: 1.35, [BIG]: 1.05 };
const scaleOf = (item: ItemRef) => SCALE[item] ?? 1;
const longOf = (item: ItemRef) => itemSize(item)[0] * scaleOf(item);

/** Shots a piece stands, on its own (#4291): wood goes at one, concrete at two, or at one bolt of the saddle gun (city/street). */
const shotsOf = (item: ItemRef) => (item === WALL ? 2 : 1);

/** What one is made of, along its row. */
const KINDS: readonly (readonly ItemRef[])[] = [[BIG], [BIG, WALL, BIG], [WALL]];

/** Where one lies: the middle of its row, the way across it, and how long it is. */
interface Site extends Spot {
	readonly yaw: number;
	readonly span: number;
}

/** What stands in the town, as a rect turned to its heading. */
interface Thing extends Spot {
	readonly cos: number;
	readonly sin: number;
	readonly hx: number;
	readonly hz: number;
	/** An old foundation, under a kerb's height: ridden over, but none is laid on one. */
	readonly flat?: true;
}

/** (u along the row, v across it) of a site, in the town. A kit item's own x runs (cos, -sin) of its yaw. */
const spotOn = ({ x, z, yaw }: Site, u: number, v: number): Spot => ({
	x: x + u * Math.cos(yaw) + v * Math.sin(yaw),
	z: z - u * Math.sin(yaw) + v * Math.cos(yaw)
});

const turned = (at: Spot, yaw: number, hx: number, hz: number): Thing => ({
	x: at.x,
	z: at.z,
	cos: Math.cos(yaw),
	sin: Math.sin(yaw),
	hx,
	hz
});

function thingsOf(layout: CityLayout, standing: readonly Placement[]): Thing[] {
	// A device that draws every other street light finds the same barricades: each is kept off
	// by where it was put, and by all it may lie along of its kerb (./leftStreets).
	const lights = layout.props
		.filter((p) => p.kind === 'lamp' && p.y === 0)
		.map((p) => turned(p, p.yaw, p.height + 0.5, 2.2));
	const props = standing
		.filter((p) => !isLampItem(p.item) && !isNatureOpen(p.item))
		.map((p) => {
			const [w, h, d] = itemSize(p.item).map((v) => v * p.scale) as [number, number, number];
			// Lying down, it reaches its own height some way or other.
			if (p.tip || Math.abs(p.roll ?? 0) > 1) return turned(p, 0, h, h);
			return isTreeItem(p.item) ? turned(p, 0, 0.6, 0.6) : turned(p, p.yaw, w / 2, d / 2);
		});
	const houses = layout.buildings.map(({ lot: r }) =>
		turned({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }, 0, (r.x1 - r.x0) / 2, (r.z1 - r.z0) / 2)
	);
	// A dune is only ground.
	const land = (layout.land ?? []).filter((m) => m.kind !== 'dune');
	const mounds = land.map(({ kind, box: b }) => {
		const { cos, sin } = reachOf(b).yaw!;
		const flat = kind === 'plinth' ? { flat: true as const } : {};
		return { x: b.center.x, z: b.center.z, cos, sin, hx: b.half.x, hz: b.half.z, ...flat };
	});
	return [...lights, ...props, ...houses, ...mounds];
}

/** Whether a site has room for its row, and beside one end of it a way round. */
function roomIn(layout: CityLayout, things: readonly Thing[]): (s: Site) => boolean {
	const { lane, run, room } = DEBRIS;
	// The hive's flowers (#4365) are all within its own ground, which the whole site keeps off.
	const flowers = layout.flowers?.filter((p) => p.kind !== 'hive');
	return (s) => {
		const far = Math.hypot(s.span / 2 + lane, run) + 1;
		if (atHive(layout.hive, s.x, s.z, far + HIVE.strewnOut)) return false;
		const near = things.filter(
			(t) => Math.hypot(t.x - s.x, t.z - s.z) < far + Math.hypot(t.hx, t.hz)
		);
		const clear = (u: number, v: number, by: number, row: boolean) => {
			const { x, z } = spotOn(s, u, v);
			return (
				!near.some((t) => {
					if (t.flat && !row) return false;
					const [dx, dz] = [x - t.x, z - t.z];
					return (
						Math.abs(dx * t.cos - dz * t.sin) < t.hx + by &&
						Math.abs(dx * t.sin + dz * t.cos) < t.hz + by
					);
				}) &&
				!atTruck(layout.trucks, x, z, by) &&
				!atGarage(layout.garages, x, z, by) &&
				!atHangar(layout.hangar, x, z, by) &&
				!atFlowers(flowers, x, z, by) &&
				!atMesa(x, z, by)
			);
		};
		/** Every spot of [u0, u1] by [-v1, v1], half a metre apart. */
		const open = (u0: number, u1: number, v1: number, by: number, row = false) => {
			for (let u = u0; u <= u1; u += 0.5)
				for (let v = -v1; v <= v1; v += 0.5) if (!clear(u, v, by, row)) return false;
			return true;
		};
		const end = s.span / 2;
		return (
			open(-end, end, 0.5, room, true) &&
			(open(-end, end + lane, run, 0.25) || open(-end - lane, end, run, 0.25))
		);
	};
}

const gapOf = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** `list` in an order of its own. */
function shuffled<T>(list: readonly T[], rnd: Rnd): T[] {
	const out = [...list];
	for (let i = out.length - 1; i > 0; i--) {
		const k = Math.floor(rnd() * (i + 1));
		[out[i], out[k]] = [out[k]!, out[i]!];
	}
	return out;
}

/** Places across `s` from kerb to kerb, off its ends and its crossings. */
function acrossStreet(s: Street, streets: readonly Street[]): Site[] {
	const out: Site[] = [];
	const ends = 14;
	for (let a = s.from + ends; a <= s.to - ends; a += 3) {
		const crossed = streets.some((o) => o.axis !== s.axis && Math.abs(o.at - a) < DEBRIS.crossing);
		if (crossed) continue;
		const span = s.width - 0.4;
		out.push(
			s.axis === 'x' ? { x: a, z: s.at, yaw: Math.PI / 2, span } : { x: s.at, z: a, yaw: 0, span }
		);
	}
	return out;
}

/** How far `b` reaches from its middle along (x, z), a unit vector on plan (m). */
function reachAlong(b: Box, x: number, z: number): number {
	const { cos, sin } = reachOf(b).yaw!;
	const [u, v] = [Math.abs(x * cos - z * sin), Math.abs(x * sin + z * cos)];
	return Math.min(b.half.x / Math.max(u, 1e-6), b.half.z / Math.max(v, 1e-6));
}

/** Places between two fallen lots of the ruins, from hard by the one toward the other. */
function betweenRuins(land: readonly Mound[], streets: readonly Street[]): Site[] {
	const lots = land.filter((m) => m.kind === 'plinth').map(({ box: b }) => b);
	const [least, most] = DEBRIS.gap;
	const { span } = DEBRIS;
	const onRoad = (at: Spot) =>
		streets.some((s) => {
			const [along, across] = s.axis === 'x' ? [at.x, at.z] : [at.z, at.x];
			return along > s.from - 10 && along < s.to + 10 && Math.abs(across - s.at) < 14;
		});
	return lots.flatMap((a) =>
		lots.flatMap((b): Site[] => {
			const [dx, dz] = [b.center.x - a.center.x, b.center.z - a.center.z];
			const far = Math.hypot(dx, dz);
			if (a === b) return [];
			const [x, z] = [dx / far, dz / far];
			const from = reachAlong(a, x, z);
			const wide = far - from - reachAlong(b, x, z);
			if (wide < least || wide > most) return [];
			// Hard by the one, or a little further over.
			const [first, last] = [from + 0.7 + span / 2, from + wide - 0.7 - span / 2];
			return [0, 3, 6, 9].flatMap((over): Site[] => {
				const by = first + over;
				const at = { x: a.center.x + x * by, z: a.center.z + z * by };
				if (by > last || onRoad(at) || Math.abs(at.z) < DEBRIS.way) return [];
				if (outwards(at.x, at.z) > RINGS.sand[0] - 5) return [];
				return [{ ...at, yaw: Math.atan2(-dz, dx), span }];
			});
		})
	);
}

/** The pieces of one lying at `s`: a row end to end, and what is piled on it. */
function piecesAt(s: Site, id: number, kind: (typeof KINDS)[number], rnd: Rnd): Placement[] {
	const row: ItemRef[] = [];
	let long = 0;
	for (let k = 0; ; k++) {
		const item = kind[k % kind.length]!;
		if (long + longOf(item) > s.span + 0.3) break;
		row.push(item);
		long += longOf(item);
	}
	// What is over is shared out between them: never a gap the Cyclone fits through.
	const slack = Math.min(0.2, Math.max(0, s.span - long) / Math.max(1, row.length - 1));
	let u = -(long + slack * (row.length - 1)) / 2;
	const barricade = (item: ItemRef) => ({ barricade: { id, shots: shotsOf(item) } });
	return row.flatMap((item, k): Placement[] => {
		const mid = spotOn(s, u + longOf(item) / 2, (rnd() - 0.5) * 0.3);
		u += longOf(item) + slack;
		const [askew, piled, turn] = [(rnd() - 0.5) * 0.24, rnd(), rnd()];
		const foot = { ...mid, y: 0, yaw: s.yaw + askew, scale: scaleOf(item), prop: -1 };
		const top = itemSize(item)[1] * foot.scale;
		// Straight over the one under it, so they fall as one pile (city/breakables `heapStacks`).
		const on = item === WALL ? LONG : k % 2 ? SMALL : LONG;
		return [
			{ item, ...foot, ...barricade(item) },
			...(piled < 0.6
				? [
						{
							item: on,
							...foot,
							...barricade(on),
							y: top,
							yaw: s.yaw + (turn - 0.5) * 0.9,
							scale: 1
						}
					]
				: [])
		];
	});
}

/** The barricades of `layout`, piece by piece, clear of its houses and all that stands: `standing`. */
export function leftBarricades(layout: CityLayout, standing: readonly Placement[]): Placement[] {
	if (!layout.barricades) return [];
	const rnd = seeded((layout.seed ^ 0x3270_db) >>> 0);
	const { streets } = layout;
	const roomy = roomIn(layout, thingsOf(layout, standing));
	// The west end of the main street (./town `townSpawn`).
	const start = { x: streets[0]!.from + 4, z: streets[0]!.at };
	const laid: Site[] = [];
	/** Up to `most` of `sites`, the first there is room for. */
	const lay = (sites: readonly Site[], most: number) => {
		let left = most;
		for (const s of shuffled(sites, rnd)) {
			if (!left) break;
			if (gapOf(s, start) < DEBRIS.start || laid.some((o) => gapOf(s, o) < DEBRIS.apart)) continue;
			if (!roomy(s)) continue;
			laid.push(s);
			left--;
		}
		return most - left;
	};
	let street = 0;
	for (let n = 0; n < DEBRIS.aStreet; n++)
		for (const s of streets)
			if (street < DEBRIS.streets) street += lay(acrossStreet(s, streets), 1);
	lay(betweenRuins(layout.land ?? [], streets), DEBRIS.ruins);
	// One of each kind, turn about, from any of them on.
	const first = Math.floor(rnd() * KINDS.length);
	return laid.flatMap((s, id) => piecesAt(s, id, KINDS[(first + id) % KINDS.length]!, rnd));
}

/** `?saddlegun=off`: no barricades in the town, and no gun on the saddle. A `sim` switch: it changes what there is to ride at. */
export const pickSaddleGun = (search: string): boolean =>
	new URLSearchParams(search).get('saddlegun')?.trim().toLowerCase() !== 'off';
