// Macross City's street dressing from David's packs (#318). Engine-free: where
// each kit item stands, for render/city/props.ts to instance.
//
// Two kinds of placement. Most take the place of a prop layout.ts already
// put down: its cars, traffic lights, street trees, benches and the crates and
// canisters dropped in the evacuation. The shell (render/city/build.ts) then
// leaves those kinds out (`shellLayout`). The rest are new, hung off the
// street lamps that already line every kerb: bins, bus shelters, vending
// machines against the shopfronts, post boxes, pavement boards; crossing
// lights on the corners the signals leave empty; cafe tables in the plazas.
// Anything new that would stand within reach of something already there is
// not placed.
//
// Every placement is its own instance (props.ts), so a later change can knock
// one over or swap it (#224, #225): `prop` names the layout prop it stands in
// for, or -1 for one added here.
import { seeded } from '../breach/random';
import { CARS, itemSize, type ItemRef } from './kits';
import { SIDEWALK, type CityLayout, type Prop, type PropKind } from './layout';
import { groundAt, levelsOf } from './levels';
import { inLane, trafficLanes } from './traffic';

export interface Placement {
	readonly item: ItemRef;
	readonly x: number;
	/** The surface it stands on. */
	readonly y: number;
	readonly z: number;
	/** Radians about +y, 0 = +z: the item's front (a car's bonnet, a shelter's open side). */
	readonly yaw: number;
	readonly scale: number;
	/** The layout prop it stands in for, or -1. */
	readonly prop: number;
}

/** The layout's props the kits draw instead of the shell. */
export const MODELLED_KINDS: ReadonlySet<PropKind> = new Set<PropKind>([
	'car',
	'sedan',
	'van',
	'signal',
	'tree',
	'bench',
	'crate',
	'canister'
]);

/** The layout the shell is built from: everything but what the kits draw. */
export function shellLayout(layout: CityLayout): CityLayout {
	return { ...layout, props: layout.props.filter((p) => !MODELLED_KINDS.has(p.kind)) };
}

export interface DressingOptions {
	readonly lowPower: boolean;
}

const TREES: readonly ItemRef[] = ['trees/pine', 'trees/fir', 'trees/fir', 'trees/spruce'];
const BOXES: readonly ItemRef[] = [
	'boxes/open',
	'boxes/carton',
	'boxes/crate',
	'boxes/cube',
	'boxes/tote'
];
const pick = <T>(rnd: () => number, list: readonly T[]): T =>
	list[Math.floor(rnd() * list.length)]!;

/** Radius an item keeps clear of others: half its footprint's diagonal. */
export function footprint(item: ItemRef, scale = 1): number {
	const [w, , d] = itemSize(item);
	return (Math.hypot(w, d) / 2) * scale;
}

/** A flat grid of circles, for keeping new things off old ones. */
class Clearance {
	private readonly cells = new Map<string, { x: number; z: number; r: number }[]>();
	private static readonly CELL = 8;
	add(x: number, z: number, r: number) {
		const key = `${Math.floor(x / Clearance.CELL)},${Math.floor(z / Clearance.CELL)}`;
		const list = this.cells.get(key);
		if (list) list.push({ x, z, r });
		else this.cells.set(key, [{ x, z, r }]);
	}
	free(x: number, z: number, r: number): boolean {
		const cx = Math.floor(x / Clearance.CELL),
			cz = Math.floor(z / Clearance.CELL);
		for (let i = -1; i <= 1; i++)
			for (let k = -1; k <= 1; k++)
				for (const c of this.cells.get(`${cx + i},${cz + k}`) ?? [])
					if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
		return true;
	}
}

/** Clearance radii of the props the shell still draws, by kind. */
const SHELL_RADIUS: Partial<Record<PropKind, number>> = {
	lamp: 0.6,
	hydrant: 0.6,
	planter: 3.4
};

/**
 * The street a kerb-side prop stands beside: which way the road lies from it
 * (a unit vector in x/z), for a lamp, bench or anything set along a kerb.
 */
export function towardStreet(
	layout: CityLayout,
	p: Pick<Prop, 'x' | 'z' | 'yaw'>
): readonly [number, number] {
	// Kerb props are laid along their street: yaw 0 along x, pi/2 along z.
	const alongX = Math.abs(Math.sin(p.yaw)) < 0.5;
	let best = Infinity;
	let dir: [number, number] = [0, 1];
	for (const s of layout.streets) {
		if (s.axis !== (alongX ? 'x' : 'z')) continue;
		const along = alongX ? p.x : p.z;
		if (along < s.from - 1 || along > s.to + 1) continue;
		const d = s.at - (alongX ? p.z : p.x);
		const gap = Math.abs(d) - s.width / 2;
		if (gap < -0.5 || gap >= best) continue;
		best = gap;
		dir = alongX ? [0, Math.sign(d) || 1] : [Math.sign(d) || 1, 0];
	}
	return dir;
}

/** The yaw that turns an item's front (+z) to face `dir`. */
export const facing = (dir: readonly [number, number]) => Math.atan2(dir[0], dir[1]);

export function dressCity(layout: CityLayout, { lowPower }: DressingOptions): Placement[] {
	const rnd = seeded(layout.seed * 13 + 318);
	const out: Placement[] = [];
	const clear = new Clearance();
	const lanes = trafficLanes(layout);
	const ramps = levelsOf(layout).ramps;
	const tram = levelsOf(layout).tram;
	/** Ground at y, off every ramp and stair, and off the tram's pylons. */
	const standable = (x: number, z: number, y: number, r: number) =>
		groundAt(layout, x, z) === y &&
		!ramps.some((q) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r) &&
		(!tram || Math.abs(z - tram.z) > 6 + r || tram.pylons.every((px) => Math.abs(x - px) > 5 + r));
	const put = (p: Placement) => {
		out.push(p);
		clear.add(p.x, p.z, footprint(p.item, p.scale) * 0.8);
	};

	layout.props.forEach((p) => {
		const r = SHELL_RADIUS[p.kind];
		if (r) clear.add(p.x, p.z, r * p.size);
	});

	layout.props.forEach((p, i) => {
		const at = { x: p.x, y: p.y, z: p.z, prop: i };
		switch (p.kind) {
			case 'car':
			case 'sedan':
			case 'van': {
				// Left where it stopped, unless it stops a lane that still drives.
				if (lanes.some((l) => inLane(l, p.x, p.z))) return;
				put({ ...at, item: pick(rnd, CARS[p.kind]), yaw: p.yaw, scale: 1 });
				return;
			}
			case 'signal': {
				// The pack's lamps face +z; the shell's head faced across its arm (+x).
				put({ ...at, item: 'lights/signal', yaw: p.yaw + Math.PI / 2, scale: 1 });
				return;
			}
			case 'tree': {
				put({ ...at, item: pick(rnd, TREES), yaw: p.yaw, scale: p.size });
				return;
			}
			case 'bench': {
				put({ ...at, item: 'street/bench', yaw: facing(towardStreet(layout, p)), scale: 1 });
				return;
			}
			case 'crate': {
				if (lowPower && rnd() < 0.5) return;
				// A heap of cartons: one, often a second on top, sometimes one beside.
				const base = pick(rnd, BOXES);
				put({ ...at, item: base, yaw: p.yaw, scale: 1 });
				if (rnd() < 0.55) {
					const top = pick(rnd, ['boxes/cube', 'boxes/tote', 'boxes/carton'] as const);
					out.push({
						...at,
						item: top,
						y: p.y + itemSize(base)[1],
						yaw: p.yaw + (rnd() - 0.5) * 0.6,
						scale: 1,
						prop: -1
					});
				}
				if (!lowPower && rnd() < 0.45) {
					const side = pick(rnd, BOXES);
					const a = rnd() * Math.PI * 2;
					const d = footprint(base) + footprint(side) * 0.9;
					out.push({
						...at,
						item: side,
						x: p.x + Math.cos(a) * d,
						z: p.z + Math.sin(a) * d,
						yaw: rnd() * Math.PI,
						scale: 1,
						prop: -1
					});
				}
				return;
			}
			case 'canister': {
				if (lowPower && rnd() < 0.5) return;
				const roll = rnd();
				const item: ItemRef =
					roll < 0.55 ? 'street/barrel' : roll < 0.8 ? 'street/cone' : 'street/basket';
				put({ ...at, item, yaw: p.yaw, scale: 1 });
				return;
			}
			default:
				return;
		}
	});

	// Corners the signals leave empty get a crossing light.
	// Signals stand on two opposite corners of a crossing (layout.ts signals):
	// each one's mirror across the street running along z is an empty corner.
	for (const p of layout.props) {
		if (p.kind !== 'signal') continue;
		const street = layout.streets.find(
			(st) =>
				st.axis === 'z' &&
				p.z >= st.from &&
				p.z <= st.to &&
				Math.abs(Math.abs(st.at - p.x) - (st.width / 2 + 1.2)) < 0.01
		);
		if (!street) continue;
		const x = 2 * street.at - p.x;
		if (!clear.free(x, p.z, 0.8) || !standable(x, p.z, p.y, 0.8)) continue;
		// Facing across that street, at the people waiting on the far kerb.
		const yaw = facing([Math.sign(street.at - x), 0]);
		put({ item: 'lights/crossing', x, y: p.y, z: p.z, yaw, scale: 1, prop: -1 });
	}

	// New things along the kerbs, hung off the lamps.
	if (!lowPower) {
		for (const p of layout.props) {
			// Street-level and terrace lamps alike; not the roofs'.
			if (p.kind !== 'lamp' || p.y !== groundAt(layout, p.x, p.z)) continue;
			const dir = towardStreet(layout, p);
			// Along the kerb, and in from it toward the shopfronts.
			const along: [number, number] = [Math.abs(dir[1]), Math.abs(dir[0])];
			const spot = (a: number, inFromKerb: number): [number, number] => [
				p.x + along[0] * a - dir[0] * (inFromKerb - 1.2),
				p.z + along[1] * a - dir[1] * (inFromKerb - 1.2)
			];
			const roll = rnd();
			const tryPut = (item: ItemRef, a: number, inFromKerb: number, yaw: number) => {
				const [x, z] = spot(a, inFromKerb);
				const r = footprint(item) * 0.8;
				if (!clear.free(x, z, r) || !standable(x, z, p.y, r)) return;
				put({ item, x, y: p.y, z, yaw, scale: 1, prop: -1 });
			};
			if (roll < 0.2) tryPut(rnd() < 0.6 ? 'street/bin' : 'street/basket', 1.5, 1.2, facing(dir));
			else if (roll < 0.27) tryPut('street/shelter', 7, 3.2, facing(dir));
			else if (roll < 0.34) tryPut('vending/vending', 4 + rnd() * 6, SIDEWALK - 0.5, facing(dir));
			else if (roll < 0.38) tryPut('street/postbox', -2.5, 1.1, facing([-dir[0], -dir[1]]));
			else if (roll < 0.44) tryPut('street/aboard', 3 + rnd() * 6, SIDEWALK - 1.4, facing(along));
		}
	}

	// Cafe tables in the plazas.
	for (const o of layout.open) {
		if (o.kind !== 'plaza') continue;
		const n = lowPower ? 2 : 5;
		for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
			const x = o.x0 + 4 + rnd() * (o.x1 - o.x0 - 8);
			const z = o.z0 + 4 + rnd() * (o.z1 - o.z0 - 8);
			const y = groundAt(layout, x, z);
			if (!clear.free(x, z, footprint('street/cafe')) || !standable(x, z, y, 1.2)) continue;
			put({ item: 'street/cafe', x, y, z, yaw: rnd() * Math.PI, scale: 1, prop: -1 });
			k++;
		}
	}
	return out;
}
