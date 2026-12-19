/**
 * Air conditioners on the walls (#1060, standard, `?acunits=off` the kill
 * switch): the boxy outdoor units bolted under the windows of Macross City's
 * short, squarish blocks (#1083), and how they come loose under fire.
 *
 * Where they hang: up to AC_UNITS.perFace on each flat wall of a short,
 * squarish building (`buildingHoldsUnits`), each under a real pane of its facade (core/city/
 * facade windowRects, the table the shader paints the windows from), on its
 * own seeded stream, so nothing else in the city moves. Only where the sky
 * over it is clear down to what it would land on (core/collision/floor, the
 * floor loose glass lands on, #1039), and never over a story place: a poster,
 * a billboard, a sign, a door onto a footbridge.
 *
 * How they fall: when a building is badly hurt (core/city/ruin's `wounded`),
 * the units on the wall nearest the hit that did it let go one by one over
 * `spreadS`, nearest first, drop under gravity with a tumble, and land on the
 * floor under them, crumpled flat, where they stay for the run. When it comes
 * down (`fall`), the units still on its walls, and any lying on it, go with
 * it into the rubble. #10's model A, as the breakable props (core/city/
 * breakables): nothing is simulated, a unit's pose is a function of the
 * clock, and it is the same instance with another matrix.
 *
 * They hurt nobody and stop nothing (the idea's risk: nothing may hurt the
 * pilot unseen): no collision, no damage, so no body in core/world/contact.
 * Weapons are the one exception (#1124, core/city/acUnitHits): a round stops
 * at a unit, and a few, a missile or a heavy foot shake it loose (`release`).
 *
 * Engine-free: render/city/acUnitView draws them and their dust.
 */
import { seeded } from '../breach/random';
import type { FloorIndex } from '../collision/floor';
import type { Vec3 } from '../math';
import { Attachments } from './attachments';
import { squash } from './breakables';
import { missMacross, type WallBoard } from './billboard';
import type { Placement } from './dressing';
import { windowRects } from './facade';
import { itemSize, type ItemRef } from './kits';
import { CITY, type CityLayout, type Facade, type Part, type Shape } from './layout';
import { storeyOpenings, openingSides } from './openings';
import { facetsOf, wallTopAt, type Facet } from './stairFrame';

/** The tuning, one place. Silhouettes and pacing guesses, not yet seen by David (Taste.md). */
export const AC_UNITS = {
	item: 'acunit/unit' as const satisfies ItemRef,
	/** Units at most on one wall: 0 to this many, seeded. A phone hangs half. */
	perFace: { desktop: 6, lowPower: 3 },
	/**
	 * Only on buildings this tall or lower over their own ground (m): five of
	 * the city's 4 m storeys (CITY.floor), the low-rise blocks, no high rise (#1083).
	 */
	maxHeight: 20,
	/** Only on a squarish plan: the footprint's long side at most this many times its short side (#1083). */
	maxAspect: 2.5,
	/** Only on buildings whose every part stands on a rectangle: no drum, no cut corners (#1083). */
	shapes: ['box', 'wedge'] as readonly Shape[],
	/** The punched-window facades: a curtain wall, fins or a blank wall take none. */
	facades: ['grid', 'ribbon', 'banded', 'panel'] as readonly Facade[],
	/** A unit's foot is at least this high over its building's street (m): over every shopfront, sign and lobby. */
	minFoot: 7,
	/** Its top this far under its pane's sill (m). */
	gap: 0.15,
	/** Standing this far off the wall (m). */
	off: 0.03,
	/** Its pane at least this much wider than it (m). */
	paneSpare: 0.2,
	/** It falls at least this far (m), or it is not hung there. */
	minDrop: 2.5,
	/** The face's units let go over this long (s) after the hit, the first after `firstS`. */
	spreadS: 4,
	firstS: 0.35,
	jitterS: 0.3,
	/** m/s². */
	gravity: 9.8,
	/** How far out from the wall it lands (m), by how hard it was pushed off. */
	drift: [0.4, 1.6] as const,
	/** It lands on its back or its face, crushed to this share of its depth, spread this much. */
	flat: [0.45, 0.6] as const,
	spread: [1.04, 1.12] as const,
	/** Off square as it lies (rad, either sign), and turned on the ground. */
	tilt: [0.06, 0.2] as const,
	turn: 0.35,
	/** The crush as it lands (s). */
	crushS: 0.22
} as const;

/** One unit on a wall. */
export interface AcUnit {
	/** As it hangs: the prop instance. */
	readonly placement: Placement;
	readonly building: number;
	readonly part: number;
	/** The wall it hangs on, its index in `facetsOf(part)`. */
	readonly face: number;
	/** Out of the wall, unit, on plan. */
	readonly out: readonly [number, number];
	/** Where it comes to rest if it falls: the floor under it, `drift` out from the wall. */
	readonly rest: Vec3;
}

/** Its seeded stream: the city's and the building's own, apart from every other draw (#1060). */
const unitSeed = (citySeed: number, id: number): number =>
	((citySeed * 7919 + id * 104729 + 1060) >>> 0) % 2147483647;

const lerp = (r: readonly [number, number], k: number) => r[0] + (r[1] - r[0]) * k;

/** A box on plan and in height. */
export interface Extent {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

const overlaps = (a: Extent, b: Extent, pad = 0) =>
	a.x0 < b.x1 + pad &&
	a.x1 > b.x0 - pad &&
	a.y0 < b.y1 + pad &&
	a.y1 > b.y0 - pad &&
	a.z0 < b.z1 + pad &&
	a.z1 > b.z0 - pad;

/** A board on a wall (a poster, a sign) as a box: its face, `depth` deep out of the wall. */
function boardExtent(
	b: Pick<WallBoard, 'x' | 'y' | 'z' | 'yaw' | 'width' | 'height'>,
	depth = 0.6
) {
	const ax = Math.abs(Math.cos(b.yaw)) * (b.width / 2) + Math.abs(Math.sin(b.yaw)) * depth;
	const az = Math.abs(Math.sin(b.yaw)) * (b.width / 2) + Math.abs(Math.cos(b.yaw)) * depth;
	return {
		x0: b.x - ax,
		x1: b.x + ax,
		y0: b.y - b.height / 2,
		y1: b.y + b.height / 2,
		z0: b.z - az,
		z1: b.z + az
	};
}

/** The unit's four corners on plan, centre (x, z), turned to face `out`. */
function corners(x: number, z: number, out: readonly [number, number], w: number, d: number) {
	const t: [number, number] = [-out[1], out[0]];
	const out4: [number, number][] = [];
	for (const a of [-1, 1])
		for (const b of [-1, 1])
			out4.push([
				x + t[0] * (w / 2) * a + out[0] * (d / 2) * b,
				z + t[1] * (w / 2) * a + out[1] * (d / 2) * b
			]);
	return out4;
}

/**
 * The highest thing over the unit's footprint, from the sky down: what it
 * would land on, if nothing stands between. Its centre and its four corners.
 */
function highestUnder(
	floor: FloorIndex,
	x: number,
	z: number,
	out: readonly [number, number],
	w: number,
	d: number
): number {
	let top = floor.below(x, SKY, z);
	for (const [cx, cz] of corners(x, z, out, w, d)) top = Math.max(top, floor.below(cx, SKY, cz));
	return top;
}
/** Just under the hold's ceiling girders (core/city/layout CITY): everything in the hold is under it. */
const SKY = CITY.ceiling - CITY.girderDepth - 1;

/** What a unit may never stand in front of: the story places on the walls, and doors up a storey. */
export function keepOuts(layout: CityLayout): Extent[] {
	const out: Extent[] = [];
	const mm = missMacross(layout);
	for (const b of [...(mm.billboard ? [mm.billboard] : []), ...mm.posters])
		out.push(boardExtent(b));
	// A sign's y is its board's foot (render/city/build board): its keep-out runs to its top (#1386).
	for (const s of layout.signs) {
		const e = boardExtent(s);
		out.push({ ...e, y1: Math.max(e.y1, s.y + s.height) });
	}
	for (const o of storeyOpenings(layout)) {
		const [a, b] = openingSides(o);
		out.push({
			x0: Math.min(a[0], b[0]) - 1,
			x1: Math.max(a[0], b[0]) + 1,
			y0: o.y0 - 1,
			y1: o.y1 + 1,
			z0: Math.min(a[1], b[1]) - 1,
			z1: Math.max(a[1], b[1]) + 1
		});
	}
	return out;
}

/**
 * Whether a building can hold units at all (#1083): short and squarish. Every
 * part stands on a rectangle (no cylinder, no chamfered corners), it is no
 * taller than `maxHeight` over its ground, and its footprint is no slender
 * slab. Decided for the whole building, so a round tower's boxy podium holds none.
 */
export function buildingHoldsUnits(layout: CityLayout, building: number): boolean {
	const b = layout.buildings[building]!;
	// A depot or a prefab (#1295) is its own model, walls and all.
	if (b.depot || b.prefab) return false;
	if (!b.parts.every((p) => AC_UNITS.shapes.includes(p.shape))) return false;
	const ground = Math.min(...b.parts.map((q) => q.y0));
	const top = Math.max(...b.parts.map((q) => q.y1));
	if (top - ground > AC_UNITS.maxHeight) return false;
	return footprintAspect(b.parts) <= AC_UNITS.maxAspect;
}

/** The long side of the parts' footprint over its short side. */
export function footprintAspect(parts: readonly Part[]): number {
	const w = Math.max(...parts.map((q) => q.x1)) - Math.min(...parts.map((q) => q.x0));
	const d = Math.max(...parts.map((q) => q.z1)) - Math.min(...parts.map((q) => q.z0));
	return Math.max(w, d) / Math.min(w, d);
}

/** Whether a part can hold units: a punched-window wall of a building that can hold them. */
export function holdsUnits(layout: CityLayout, building: number, part: number): boolean {
	const p = layout.buildings[building]!.parts[part]!;
	return AC_UNITS.facades.includes(p.facade) && buildingHoldsUnits(layout, building);
}

/** Every pane a unit could hang under on one wall: whole, wide enough, high enough, under the roof. */
function panesOf(p: Part, f: Facet, ground: number, w: number, h: number) {
	const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
	const lowest = AC_UNITS.minFoot + h + AC_UNITS.gap;
	const top = f.faceTop - ground;
	if (top <= lowest || length < w + AC_UNITS.paneSpare) return [];
	const along: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
	return windowRects(
		p.facade,
		p.shops,
		f.u0,
		f.u0 + length * f.uScale,
		// From the street: a pane cut at `lowest` would put a unit under the middle of its glass.
		0,
		top,
		top,
		false,
		f.uEnd
	).filter((r) => {
		const a = (r.u0 - f.u0) / f.uScale,
			b = (r.u1 - f.u0) / f.uScale;
		if (r.y0 < lowest - 1e-6 || b - a < w + AC_UNITS.paneSpare) return false;
		// Whole panes under the wall's real top (#437: a gable's slant).
		const end = (s: number) => wallTopAt(p, f.a[0] + along[0] * s, f.a[1] + along[1] * s);
		return ground + r.y1 <= Math.min(end(a), end(b)) + 1e-6;
	});
}

/**
 * The city's air conditioners: where each hangs and where it would land.
 * `floor`: what loose things land on (core/world/city landBoxes, indexed).
 * Deterministic for a layout and tier.
 */
export function acUnits(
	layout: CityLayout,
	floor: FloorIndex,
	{ lowPower }: { lowPower: boolean }
): AcUnit[] {
	const [w, h, d] = itemSize(AC_UNITS.item);
	const most = lowPower ? AC_UNITS.perFace.lowPower : AC_UNITS.perFace.desktop;
	const avoid = keepOuts(layout);
	const units: AcUnit[] = [];
	layout.buildings.forEach((b, building) => {
		if (!b.parts.some((_, k) => holdsUnits(layout, building, k))) return;
		const rnd = seeded(unitSeed(layout.seed, building));
		const ground = Math.min(...b.parts.map((q) => q.y0));
		// The building's units so far: a stepped block's parts share a wall plane, and two never overlap (#1124).
		const hung: Extent[] = [];
		// Only what stands near its walls can be in a unit's way.
		const near = avoid.filter(
			(e) =>
				e.x1 > Math.min(...b.parts.map((q) => q.x0)) - 3 &&
				e.x0 < Math.max(...b.parts.map((q) => q.x1)) + 3 &&
				e.z1 > Math.min(...b.parts.map((q) => q.z0)) - 3 &&
				e.z0 < Math.max(...b.parts.map((q) => q.z1)) + 3
		);
		b.parts.forEach((p, part) => {
			if (!holdsUnits(layout, building, part)) return;
			facetsOf(p, () => false).forEach((f, face) => {
				// The draws for this wall come first, so a wall's units never shift another's.
				const want = Math.floor(rnd() * (most + 1));
				const order = rnd();
				const spots = rnd();
				if (want === 0) return;
				const length = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
				const along: [number, number] = [(f.b[0] - f.a[0]) / length, (f.b[1] - f.a[1]) / length];
				const panes = panesOf(p, f, ground, w, h);
				if (!panes.length) return;
				// A seeded walk through the panes, from a seeded start, every `step`-th: spread up and along.
				const n = panes.length;
				const step = n > 1 ? 1 + Math.floor(order * (n - 1)) : 1;
				const first = Math.floor(spots * n);
				const pick = new Rand(unitSeed(layout.seed, building) ^ (face * 977 + part * 131));
				const taken = new Set<number>();
				let placed = 0;
				for (let k = 0; k < n && placed < want; k++) {
					let i = (first + k * step) % n;
					while (taken.has(i)) i = (i + 1) % n;
					taken.add(i);
					const r = panes[i]!;
					const a = (r.u0 - f.u0) / f.uScale,
						bb = (r.u1 - f.u0) / f.uScale;
					// Anywhere along its pane, clear of its jambs.
					const room = bb - a - w - AC_UNITS.paneSpare;
					const s = a + AC_UNITS.paneSpare / 2 + w / 2 + room * pick.next();
					const y = ground + r.y0 - AC_UNITS.gap - h;
					const off = AC_UNITS.off + d / 2;
					const x = f.a[0] + along[0] * s + f.out[0] * off;
					const z = f.a[1] + along[1] * s + f.out[1] * off;
					const c4 = corners(x, z, f.out, w, d);
					const unit: Extent = {
						x0: Math.min(...c4.map((c) => c[0])),
						x1: Math.max(...c4.map((c) => c[0])),
						y0: y,
						y1: y + h,
						z0: Math.min(...c4.map((c) => c[1])),
						z1: Math.max(...c4.map((c) => c[1]))
					};
					if (near.some((e) => overlaps(unit, e)) || hung.some((e) => overlaps(unit, e))) continue;
					// Clear sky over it down to where it lands, a real fall below.
					const under = highestUnder(floor, x, z, f.out, w, d);
					if (!(under > -Infinity) || under > y - AC_UNITS.minDrop) continue;
					// Pushed off the wall as it lets go: lands a little way out, if that is clear too.
					const push = lerp(AC_UNITS.drift, pick.next());
					const rx = x + f.out[0] * push,
						rz = z + f.out[1] * push;
					const there = highestUnder(floor, rx, rz, f.out, w, d);
					const out = there > -Infinity && there <= y - AC_UNITS.minDrop;
					const rest = out ? { x: rx, y: there, z: rz } : { x, y: under, z };
					units.push({
						placement: {
							item: AC_UNITS.item,
							x,
							y,
							z,
							yaw: Math.atan2(f.out[0], f.out[1]),
							scale: 1,
							prop: -1
						},
						building,
						part,
						face,
						out: f.out,
						rest
					});
					hung.push(unit);
					placed++;
				}
			});
		});
	});
	return units;
}

/** A small seeded stream of its own, so a placement's own draws never shift the wall's. */
class Rand {
	private readonly r: () => number;
	constructor(seed: number) {
		this.r = seeded(seed >>> 0);
	}
	next(): number {
		return this.r();
	}
}

/** A unit let go: when, how its fall goes, and how it lies at rest. */
export interface FallState {
	/** Seconds on the ruins' clock it lets go, and lands. */
	readonly at: number;
	readonly lands: number;
	/** Its whole tumble over the fall (rad, about the wall's line): ends lying on its back or its face. */
	readonly tumble: number;
	readonly flat: number;
	readonly spread: number;
	/** Off square about its own z as it lies, and its turn about +y on the ground (rad). */
	readonly tilt: number;
	readonly turn: number;
}

/**
 * The run's air conditioners: which have let go and when, and how each is
 * posed now. Seconds are the ruins' clock (render/city/ruinView).
 */
export class AcUnits {
	private readonly falls = new Map<AcUnit, FallState>();
	/** Each unit's attachment id (#1762): gone with its building, or with the one it lies on. */
	private readonly ids = new Map<AcUnit, string>();
	private readonly byBuilding = new Map<number, AcUnit[]>();
	private readonly byPlacement = new Map<Placement, AcUnit>();
	/** Let go and not yet heard landing. */
	private unheard: AcUnit[] = [];
	/** Let go, still falling or crushing: what the view writes again. */
	private live: AcUnit[] = [];
	private fallsVersion = 0;
	private cachedCount = 0;
	private cachedAttachmentsVersion = -1;
	private cachedFallsVersion = -1;

	constructor(
		readonly layout: CityLayout,
		readonly units: readonly AcUnit[],
		/** Where each unit hangs (#1762): the game's shared record, else one of its own. */
		readonly attachments: Attachments = new Attachments(layout)
	) {
		units.forEach((u, i) => {
			const id = `ac-unit:${i}`;
			this.ids.set(u, id);
			const p = u.placement;
			attachments.attach({
				id,
				kind: 'ac-unit',
				host: u.building,
				surface: 'wall',
				anchor: { x: p.x, y: p.y, z: p.z }
			});
		});
		for (const u of units) {
			const list = this.byBuilding.get(u.building);
			if (list) list.push(u);
			else this.byBuilding.set(u.building, [u]);
			this.byPlacement.set(u.placement, u);
		}
	}

	/** The units a building holds. */
	of(building: number): readonly AcUnit[] {
		return this.byBuilding.get(building) ?? [];
	}

	unitOf(p: Placement): AcUnit | undefined {
		return this.byPlacement.get(p);
	}

	stateOf(u: AcUnit): FallState | undefined {
		return this.falls.get(u);
	}

	isGone(u: AcUnit): boolean {
		return this.attachments.isGone(this.ids.get(u)!);
	}

	/** Units let go, and gone, so far: for the view to know whether to pose at all. */
	get count(): number {
		const av = this.attachments.version;
		if (this.cachedAttachmentsVersion === av && this.cachedFallsVersion === this.fallsVersion)
			return this.cachedCount;
		let gone = 0;
		if (this.attachments.hasAnyFallen) {
			for (const u of this.units) if (!this.falls.has(u) && this.isGone(u)) gone++;
		}
		this.cachedAttachmentsVersion = av;
		this.cachedFallsVersion = this.fallsVersion;
		this.cachedCount = this.falls.size + gone;
		return this.cachedCount;
	}

	/**
	 * Building `id` badly hurt at `now` (s), by a hit at `hit` (its last, or
	 * null: its middle): the units on the wall nearest the hit that still
	 * hang let go, nearest the hit first, over AC_UNITS.spreadS. Returns how many.
	 */
	wound(id: number, hit: Vec3 | null, now: number): number {
		const hanging = this.of(id).filter((u) => !this.falls.has(u) && !this.isGone(u));
		if (!hanging.length) return 0;
		const at = hit ?? centreOf(this.layout, id);
		// The wall nearest the hit, among the walls that hold any.
		const dist = (u: AcUnit) => Math.hypot(u.placement.x - at.x, u.placement.z - at.z);
		const wallOf = (u: AcUnit) => `${u.part}.${u.face}`;
		const walls = new Map<string, number>();
		for (const u of hanging) {
			const k = wallOf(u);
			walls.set(k, Math.min(walls.get(k) ?? Infinity, wallDistance(this.layout, u, at)));
		}
		const wall = [...walls].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0]![0];
		const go = hanging
			.filter((u) => wallOf(u) === wall)
			.sort((a, b) => dist(a) - dist(b) || a.placement.y - b.placement.y);
		const rnd = seeded(unitSeed(this.layout.seed, id) + 7);
		const n = go.length;
		const span = AC_UNITS.spreadS - AC_UNITS.firstS;
		go.forEach((u, i) => {
			const start = now + AC_UNITS.firstS + (n > 1 ? (span * i) / n : 0) + AC_UNITS.jitterS * rnd();
			this.let(u, start, rnd);
		});
		return n;
	}

	/**
	 * One unit shot loose (#1124, core/city/acUnitHits) at `at` (s): the same
	 * fall as `wound`'s. False, and nothing, if it is already down or gone.
	 */
	release(u: AcUnit, at: number): boolean {
		if (this.falls.has(u) || this.isGone(u)) return false;
		const i = this.units.indexOf(u);
		this.let(u, at, seeded(unitSeed(this.layout.seed, u.building) + 1124 + i));
		return true;
	}

	private let(u: AcUnit, at: number, rnd: () => number): void {
		const [, h, d] = itemSize(AC_UNITS.item);
		const s = u.placement.scale;
		// Its middle's drop, to lying on its back on the floor, under gravity.
		const from = u.placement.y + (h * s) / 2;
		const to = u.rest.y + (d * s) / 2;
		const t = Math.sqrt((2 * Math.max(0.05, from - to)) / AC_UNITS.gravity);
		const side = rnd() < 0.5 ? -1 : 1;
		// A long fall turns it over once more on the way down.
		const turns = t > 1.6 ? 1 : 0;
		const state: FallState = {
			at,
			lands: at + t,
			tumble: side * (Math.PI / 2 + turns * Math.PI * 2),
			flat: lerp(AC_UNITS.flat, rnd()),
			spread: lerp(AC_UNITS.spread, rnd()),
			tilt: lerp(AC_UNITS.tilt, rnd()) * (rnd() < 0.5 ? -1 : 1),
			turn: (rnd() * 2 - 1) * AC_UNITS.turn
		};
		this.falls.set(u, state);
		this.fallsVersion++;
		// Off its wall: from now on it goes with whatever it lands on (a podium's roof), or stays (the street).
		const lies = { x: u.rest.x, y: u.rest.y + 0.1, z: u.rest.z };
		const on = this.attachments.restingOn(lies);
		this.attachments.move(this.ids.get(u)!, on, on === null ? 'ground' : 'roof', lies);
		this.unheard.push(u);
		this.live.push(u);
	}

	/**
	 * Building `id` coming down (#581): the record (#1762) takes its units
	 * still on its walls with it, and any lying on it (a podium's roof). Those
	 * falling onto the street finish.
	 */
	fell(id: number): void {
		this.attachments.fell(id);
	}

	/** The units that landed by `now` and have not been told of, once each: for the dust and the crunch. */
	landed(now: number): AcUnit[] {
		if (!this.unheard.length) return [];
		const due: AcUnit[] = [];
		const keep: AcUnit[] = [];
		for (const u of this.unheard) (now >= this.falls.get(u)!.lands ? due : keep).push(u);
		this.unheard = keep;
		return due
			.filter((u) => !this.isGone(u))
			.sort((a, b) => this.falls.get(a)!.lands - this.falls.get(b)!.lands);
	}

	/**
	 * Whether any unit moves at `now` (letting go, falling, crushing), or did
	 * since the last call: the view writes the instances again. Once all rest,
	 * the units cost nothing per frame.
	 */
	moving(now: number): boolean {
		if (!this.live.length) return false;
		this.live = this.live.filter((u) => now < this.falls.get(u)!.lands + AC_UNITS.crushS);
		return true;
	}

	/** A new run: every unit back on its wall. */
	reset(): void {
		this.falls.clear();
		this.fallsVersion++;
		this.attachments.reset();
		this.unheard = [];
		this.live = [];
	}
}

/** A building's middle on plan, at half its height. */
function centreOf(layout: CityLayout, id: number): Vec3 {
	const parts = layout.buildings[id]!.parts;
	const x0 = Math.min(...parts.map((p) => p.x0)),
		x1 = Math.max(...parts.map((p) => p.x1));
	const z0 = Math.min(...parts.map((p) => p.z0)),
		z1 = Math.max(...parts.map((p) => p.z1));
	const y0 = Math.min(...parts.map((p) => p.y0)),
		y1 = Math.max(...parts.map((p) => p.y1));
	return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 };
}

/** How far `at` is from the wall unit `u` hangs on, on plan: to the wall's segment. */
function wallDistance(layout: CityLayout, u: AcUnit, at: Vec3): number {
	const f = facetsOf(layout.buildings[u.building]!.parts[u.part]!, () => false)[u.face]!;
	const dx = f.b[0] - f.a[0],
		dz = f.b[1] - f.a[1];
	const l2 = dx * dx + dz * dz || 1;
	const t = Math.min(1, Math.max(0, ((at.x - f.a[0]) * dx + (at.z - f.a[1]) * dz) / l2));
	return Math.hypot(at.x - (f.a[0] + dx * t), at.z - (f.a[1] + dz * t));
}

type V3 = [number, number, number];

/** `v` turned by `a` about the unit axis `k` (Rodrigues). */
function turnAbout(v: V3, k: V3, a: number): V3 {
	const c = Math.cos(a),
		s = Math.sin(a);
	const dot = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
	return [
		v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * dot * (1 - c),
		v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * dot * (1 - c),
		v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * dot * (1 - c)
	];
}

/** Babylon's yaw, as kitView instanceMatrix: x goes to (cos, 0, -sin), z to (sin, 0, cos). */
const yawed = (v: V3, yaw: number): V3 => {
	const c = Math.cos(yaw),
		s = Math.sin(yaw);
	return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
};

/** Where the unit's middle and turn are at `now`, and how crushed: null while it hangs. */
export function fallPose(
	u: AcUnit,
	s: FallState,
	now: number
): { centre: Vec3; pitch: number; tilt: number; turn: number; crush: number } | null {
	if (now < s.at) return null;
	const [, h, d] = itemSize(AC_UNITS.item);
	const k = u.placement.scale;
	const t = Math.min(now - s.at, s.lands - s.at);
	const span = Math.max(1e-6, s.lands - s.at);
	const u01 = t / span;
	const from = u.placement.y + (h * k) / 2;
	const to = u.rest.y + (d * k) / 2;
	// Down under gravity, out to its resting place as it goes.
	const y = Math.max(to, from - 0.5 * AC_UNITS.gravity * t * t);
	const centre = {
		x: u.placement.x + (u.rest.x - u.placement.x) * u01,
		y,
		z: u.placement.z + (u.rest.z - u.placement.z) * u01
	};
	const landed = now - s.lands;
	const crush = landed <= 0 ? 0 : squash(landed / AC_UNITS.crushS);
	return {
		centre,
		pitch: s.tumble * u01,
		tilt: s.tilt * Math.min(1, Math.max(0, crush)),
		turn: s.turn * Math.min(1, Math.max(0, crush)),
		crush
	};
}

/**
 * Writes unit `u`'s matrix at `now` into `out` slot `at` (row-major, as
 * kitView.instanceMatrix: a row is where a local axis goes) and returns true;
 * false while it still hangs (it is drawn as placed). A unit gone with its
 * building is written at no size.
 */
export function writeAcUnit(
	out: Float32Array,
	at: number,
	units: AcUnits,
	u: AcUnit,
	now: number
): boolean {
	if (units.isGone(u)) {
		out.fill(0, at * 16, at * 16 + 16);
		out[at * 16 + 15] = 1;
		return true;
	}
	const s = units.stateOf(u);
	if (!s) return false;
	const pose = fallPose(u, s, now);
	if (!pose) return false;
	const [, h] = itemSize(AC_UNITS.item);
	const k = u.placement.scale;
	const yaw = u.placement.yaw + pose.turn;
	// The tumble about its own x (the wall's line), then off square about its own z, then its yaw.
	const flat = 1 + (s.flat - 1) * pose.crush;
	const spread = 1 + (s.spread - 1) * pose.crush;
	const axes: V3[] = [
		[k, 0, 0],
		[0, k, 0],
		[0, 0, k]
	].map((e) => {
		let v = turnAbout(e as V3, [1, 0, 0], pose.pitch);
		v = turnAbout(v, [0, 0, 1], pose.tilt);
		v = yawed(v, yaw);
		// Crushed against the ground: down in the world's y, out on plan.
		return [v[0] * spread, v[1] * flat, v[2] * spread];
	});
	// The item's origin is its foot: half its height under its middle, along its own y.
	const half = h / 2;
	const x = pose.centre.x - axes[1]![0] * half;
	let y = pose.centre.y - axes[1]![1] * half;
	const z = pose.centre.z - axes[1]![2] * half;
	if (now >= s.lands) {
		// Down: its lowest corner on the floor, however crushed and off square it lies.
		const [w, , d] = itemSize(AC_UNITS.item);
		let low = Infinity;
		for (const cx of [-w / 2, w / 2])
			for (const cy of [0, h])
				for (const cz of [-d / 2, d / 2])
					low = Math.min(low, cx * axes[0]![1] + cy * axes[1]![1] + cz * axes[2]![1]);
		y = u.rest.y - low;
	}
	out.set([...axes[0]!, 0, ...axes[1]!, 0, ...axes[2]!, 0, x, y, z, 1], at * 16);
	return true;
}

/**
 * Air conditioners on the walls (#1060, standard; David kept them, #1176). A `sim`
 * switch (they fall, and their boxes stand in the street): `?acunits=off` is the kill switch.
 */
export function pickAcUnits(search: string): boolean {
	const raw = new URLSearchParams(search).get('acunits')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
