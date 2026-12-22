/**
 * The U.N. Spacy hangar (#1258). David, 2026-12-13: "from the outside it looks
 * very similar to the current depot, but there are 4 yellow lights at the
 * corner of the logo. When the player is near the UN Spacy logo in their
 * veritech, it slides open revealing a lift. [...] hold to lower the lift to
 * an underground hangar. [...] inside the hangar the player can find a row of
 * 3 Destroids against the wall, powered off. And other veritech fighters that
 * are 'hooked up' to machines and not ready to fly."
 *
 * Every bunker depot whose lot takes one (core/city/bunker, #1771) has a hangar: the same
 * blockhouse, stair and rack, and on its apron, clear of the bunker's room, a
 * square lift door painted with the U.N. Spacy roundel, a light at each of its
 * corners (`SpacyHangar.lights`). Under it a shaft drops past the bunker's
 * room to a hall dug out of the hold's floor slab, the tunnel's way (#671):
 * the slab is carved where the shaft's and the hall's air is (`spacyHoles`),
 * the bounds know that air (`spacyAir`), and a machine standing in the hall
 * stands on its floor (`spacyFloor`). A thin deck box closes the shaft's head
 * at the street (`spacySolids`), so a machine on the street stands on the lift
 * when it is up; riding it, the machine is held on the deck (core/spacy/lift),
 * as the spare is on its bay's lift (#451).
 *
 * The hall's dressing: three Destroid Monsters (Canon.md, the only Destroid
 * model in the repo) against its far wall, powered off; two Veritech fighters
 * on service rigs beside the lift; the store's console (#2176) against its
 * front wall, off the passage's exit. Solid to a machine (`spacySolids`). Its
 * walls' pipes, trays, boxes, vents and lamps are relief, never solid
 * (core/city/spacyDress, #1489).
 *
 * Shipped (#1258, decided): `?unhangar=off` is the debug kill switch, and the
 * city is then laid out exactly as before. Engine-free and seeded: every depot
 * whose apron takes the lift has its hangar (#1771), each player's own: the
 * static hangar is shared data, its lift's state lives on the player's run
 * (core/spacy/lift).
 *
 * Sizes are pacing and silhouette guesses (Taste.md), not yet seen by David.
 */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import { bunkersOf, rectBox, type Bunker, type Volume } from './bunker';
import { CITY, type CityLayout, type Rect } from './layout';
import { tunnelPlan } from './tunnel';
import type { XZ } from './stairFrame';
import type { PlaceDef } from '../place/kinds';
import { consoleBox, CONSOLE, type ConsoleSpot } from './storeConsole';
import { inPassage, passagePlan, type SpacyPassage } from './spacyPassage';

/** The hangar's sizes, metres. Taste guesses (silhouettes, pacing), not yet seen by David. */
export const SPACY = {
	/** The lift door's side: a Guardian (9 m tall, Canon.md) stands on it with room round its feet. Tried from the first down to the last. */
	pad: [14, 13, 12] as readonly number[],
	/** Kept between the lift and the lot's edges, and between it and the bunker's blockhouse and room. */
	margin: 1.5,
	gap: 1.5,
	/** The hall: along the front, and in from the lift's near edge. */
	hallLength: 116,
	hallDepth: 64,
	/** The hall's floor and ceiling under the street: under the bunker's room (4.5 m down, BUNKER.depth). */
	floor: 32,
	ceiling: 6,
	/** The hall starts this far nearer the street than the lift's near edge. */
	hallFront: 6,
	/** Kept between the hall and the hold's walls, and the tunnel's trench. */
	clear: 8,
	/** The deck box closing the shaft's head, its top at the street. */
	deck: 0.3,
	/** The lights at the door's corners: this far out from each corner, diagonally. */
	lightOut: 0.9,
	/** The Destroids: this far apart along the far wall, their backs this far off it. */
	destroidPitch: 36,
	destroidBack: 17,
	/** A Destroid Monster's box, on plan and up (Canon.md: 24 m wide, 22.5 m tall; the kit's SD body is about 31 m deep with its barrels). */
	destroidBox: { width: 24, depth: 22, height: 22.5 },
	/** The two Veritechs on their rigs: this far either side of the lift's middle, along the front. */
	veritechOff: 34,
	/** A fighter's box on its rig (Canon.md VF-1: about 14 m long and wide). */
	veritechBox: { width: 15, depth: 15, height: 5 },
	/** The store's console (#2176): off the front wall's face, and along it from the lift's middle, away from the passage's exit. */
	console: { gap: 0.1, along: 5 }
} as const;

export type SpacyTuning = typeof SPACY;

/** A thing standing in the hall: where, and which way it faces (+z turned by `yaw`, so facing (sin yaw, cos yaw)). */
export interface HallPiece {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
}

export interface SpacyHangar {
	/** The depot building whose apron it is. */
	readonly building: number;
	/** The street's level: the lift's top. */
	readonly ground: number;
	/** The lift door on plan: the shaft. */
	readonly pad: Rect;
	/** Its middle, on the street. */
	readonly at: Vec3;
	readonly side: number;
	/** Unit out of the depot's front, onto the street. */
	readonly out: XZ;
	/** The hall on plan. */
	readonly hall: Rect;
	/** The hall's floor top: where the lift stops at the bottom. */
	readonly floor: number;
	/** The hall's ceiling (the slab's underside over it). */
	readonly ceiling: number;
	/** The four lights, at the door's corners, on the street. */
	readonly lights: readonly Vec3[];
	/** The three Destroids against the far wall, facing into the hall. */
	readonly destroids: readonly HallPiece[];
	/** The Veritechs on their rigs, noses into the hall. */
	readonly veritechs: readonly HallPiece[];
	/** The store's console (#2176), against the front wall, its screens to the lift. */
	readonly console: ConsoleSpot;
	/**
	 * The passage on foot from the depot's room down to the hall (#1773,
	 * core/city/spacyPassage), or null where none keeps the hangar's clearances.
	 */
	readonly passage: SpacyPassage | null;
}

/** The hangar (#1258, decided: on). `?unhangar=off` is the debug kill switch. A `sim` switch: the hall is dug out of the floor. */
export function pickSpacyHangar(search: string): boolean {
	const word = new URLSearchParams(search).get('unhangar')?.trim().toLowerCase();
	return !(word === 'off' || word === '0' || word === 'false');
}

const overlaps = (a: Rect, b: Rect, pad = 0) =>
	a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.z0 - pad < b.z1 && b.z0 - pad < a.z1;
const inside = (a: Rect, b: Rect, pad = 0) =>
	a.x0 >= b.x0 + pad && a.x1 <= b.x1 - pad && a.z0 >= b.z0 + pad && a.z1 <= b.z1 - pad;

/**
 * The hangar on a bunker's lot, or null if its apron has no room for the
 * lift clear of the blockhouse and the room, or the hall would meet the
 * hold's walls or the tunnel.
 */
export function hangarPlan(
	layout: CityLayout,
	building: number,
	b: Bunker,
	t: SpacyTuning = SPACY
): SpacyHangar | null {
	const p = planOn(layout, building, b, t);
	return typeof p === 'string' ? null : p;
}

/** The hangar on a bunker's lot, or why not: 'apron' with no room for the lift, 'hall' with its hall blocked. */
function planOn(
	layout: CityLayout,
	building: number,
	b: Bunker,
	t: SpacyTuning
): SpacyHangar | 'apron' | 'hall' {
	const o = b.out;
	const s: XZ = [o[1], -o[0]];
	const f = b.foot;
	const onZ = o[0] === 0;
	const mid: XZ = onZ
		? [(f.x0 + f.x1) / 2, o[1] < 0 ? f.z0 : f.z1]
		: [o[0] < 0 ? f.x0 : f.x1, (f.z0 + f.z1) / 2];
	const P = (u: number, v: number): XZ => [
		mid[0] + s[0] * u - o[0] * v,
		mid[1] + s[1] * u - o[1] * v
	];
	const rect = (u0: number, u1: number, v0: number, v1: number): Rect => {
		const a = P(u0, v0),
			c = P(u1, v1);
		return {
			x0: Math.min(a[0], c[0]),
			x1: Math.max(a[0], c[0]),
			z0: Math.min(a[1], c[1]),
			z1: Math.max(a[1], c[1])
		};
	};
	const depth = onZ ? f.z1 - f.z0 : f.x1 - f.x0;
	const hw = (onZ ? b.house.x1 - b.house.x0 : b.house.z1 - b.house.z0) / 2;
	const tunnel = layout.tunnel ? tunnelPlan(layout.tunnel) : null;
	const hold: Rect = { x0: CITY.x0, x1: CITY.x1, z0: CITY.z0, z1: CITY.z1 };
	let padFits = false;
	for (const side of t.pad) {
		const h = side / 2;
		// Behind the room, on the lot's middle line; then beside the blockhouse, either side.
		const spots: [number, number][] = [
			[0, depth - t.margin - h],
			[hw + t.gap + h, t.margin + h + 2],
			[-(hw + t.gap + h), t.margin + h + 2]
		];
		for (const [uc, vc] of spots) {
			const pad = rect(uc - h, uc + h, vc - h, vc + h);
			if (!inside(pad, f, t.margin - 1e-6)) continue;
			if (overlaps(pad, b.house, t.gap - 1e-6) || overlaps(pad, b.room, t.gap - 1e-6)) continue;
			padFits = true;
			const v0 = vc - h - t.hallFront;
			const hall = rect(uc - t.hallLength / 2, uc + t.hallLength / 2, v0, v0 + t.hallDepth);
			if (!inside(hall, hold, t.clear)) continue;
			if (tunnel && overlaps(hall, tunnel, t.clear)) continue;
			const c = P(uc, vc);
			const ground = b.ground;
			const floor = ground - t.floor;
			const corner = h + t.lightOut;
			const lights = (
				[
					[-1, -1],
					[1, -1],
					[1, 1],
					[-1, 1]
				] as const
			).map(([a, d]) => {
				const q = P(uc + a * corner, vc + d * corner);
				return { x: q[0], y: ground, z: q[1] };
			});
			// Facing -v (toward the street) is facing `o`: yaw with (sin, cos) = o.
			const toStreet = Math.atan2(o[0], o[1]);
			const inward = Math.atan2(-o[0], -o[1]);
			const back = v0 + t.hallDepth - t.destroidBack;
			const destroids = [-1, 0, 1].map((k) => {
				const q = P(uc + k * t.destroidPitch, back);
				return { x: q[0], y: floor, z: q[1], yaw: toStreet };
			});
			const veritechs = [-1, 1].map((k) => {
				const q = P(uc + k * t.veritechOff, vc + 4);
				return { x: q[0], y: floor, z: q[1], yaw: inward };
			});
			const passage = passagePlan(layout, building, b, { pad, hall, floor }, t.clear);
			// The console on the lift's other side from the way out of the passage (#2176).
			const exit = passage?.exit;
			const exitU = exit
				? ((exit.x0 + exit.x1) / 2 - c[0]) * s[0] + ((exit.z0 + exit.z1) / 2 - c[1]) * s[1]
				: 0;
			const screen = P(
				uc + (exitU > 0 ? -1 : 1) * t.console.along,
				v0 + t.console.gap + CONSOLE.back
			);
			return {
				building,
				ground,
				pad,
				at: { x: c[0], y: ground, z: c[1] },
				side,
				out: o,
				hall,
				floor,
				ceiling: ground - t.ceiling,
				lights,
				destroids,
				veritechs,
				console: { x: screen[0], y: floor, z: screen[1], yaw: inward },
				passage
			};
		}
	}
	return padFits ? 'hall' : 'apron';
}

/**
 * Every depot's hangar (#1771, David 2026-12-16: "Let's make all 3 depots
 * into the depo bunker combo"), in building order: each bunker depot whose
 * apron takes the lift and whose hall clears the hold's walls and the tunnel.
 * One plan for all. The halls never meet: depots stand far enough apart
 * (core/depot/depots), and spacyHangars.test holds it on the shot seeds.
 */
export function spacyHangarsOf(layout: CityLayout, t: SpacyTuning = SPACY): SpacyHangar[] {
	const out: SpacyHangar[] = [];
	for (const { building, bunker } of bunkersOf(layout)) {
		const h = hangarPlan(layout, building, bunker, t);
		if (
			h &&
			!out.some(
				(k) => overlaps(k.hall, h.hall) || overlaps(k.pad, h.hall) || overlaps(h.pad, k.hall)
			)
		)
			out.push(h);
	}
	return out;
}

/**
 * Why a depot's lot takes no hangar (#1771), or null if it takes one: 'apron'
 * with no room on it for the smallest lift clear of the blockhouse and the
 * room, 'hall' with its hall meeting the hold's walls or the tunnel. Such a
 * depot stays a plain bunker depot.
 */
export function hangarMiss(
	layout: CityLayout,
	building: number,
	b: Bunker,
	t: SpacyTuning = SPACY
): 'apron' | 'hall' | null {
	const p = planOn(layout, building, b, t);
	return typeof p === 'string' ? p : null;
}

/** The city with its hangars (#1258, #1771): the layout as it was, every depot's hangar on it. */
export function withSpacyHangar(layout: CityLayout, t: SpacyTuning = SPACY): CityLayout {
	return { ...layout, spacyHangars: spacyHangarsOf(layout, t) };
}

/** The hangar of a depot building, among a city's (#1771); undefined if it has none. */
export function hangarOf(
	hangars: readonly SpacyHangar[] | null | undefined,
	building: number | null | undefined
): SpacyHangar | undefined {
	return building == null ? undefined : hangars?.find((h) => h.building === building);
}

/** What is dug out of the hold's floor for the hangar: the shaft from the street down, and the hall. */
export function spacyHoles(h: SpacyHangar | null | undefined): Volume[] {
	if (!h) return [];
	return [
		{ ...h.pad, y0: h.ceiling, y1: h.ground },
		{ ...h.hall, y0: h.floor, y1: h.ceiling }
	];
}

/** The hangar's air as boxes (#295's bounds, the camera's volume): the shaft, up past the street, and the hall. */
export function spacyAir(h: SpacyHangar): { min: Vec3; max: Vec3 }[] {
	const p = h.pad,
		r = h.hall;
	return [
		{ min: { x: p.x0, y: h.ceiling, z: p.z0 }, max: { x: p.x1, y: h.ground, z: p.z1 } },
		{ min: { x: r.x0, y: h.floor, z: r.z0 }, max: { x: r.x1, y: h.ceiling, z: r.z1 } }
	];
}

const within = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/**
 * Is (x, z, y) in the hangar's hall or shaft, under the street? The shaft's
 * column from a metre under the street down; the hall only between its floor
 * and its ceiling (#1771), since a depot's room can lie over it on plan, and
 * the room, its rack and its store are not the hangar.
 */
export function inSpacyHangar(h: SpacyHangar | null | undefined, p: Vec3): boolean {
	if (!h || p.y > h.ground - 1 || p.y < h.floor - 1) return false;
	return within(h.pad, p.x, p.z) || (within(h.hall, p.x, p.z) && p.y < h.ceiling);
}

/**
 * The hangar as a place (#1763). No weapon fires in it (#1731, David
 * 2026-12-16: "do not allow shooting in bunker"). Its floor is the slab's
 * concrete, as footsteps have always heard it.
 */
export const HANGAR_PLACE: PlaceDef<'hangar'> = {
	kind: 'hangar',
	within: ['street'],
	rules: { canShoot: false, indoors: true, floor: null }
};

/** Over the street, this far (m), soles over the lift's deck still count as on it (core/spacy/lift LIFT.soles). */
const ON_DECK = 2;

/**
 * Whether soles at `at` are in the hangar as a place (#1731, #1763): in the
 * shaft under the street, or in the hall between its floor and its ceiling
 * (`inSpacyHangar` without its height: a depot's bunker room can lie over the
 * hall on plan, and is not the hangar). While the deck is away from the top
 * (`deckDown`: riding, or stopped below), the shaft's column counts up to the
 * deck's height at the street, so the whole ride counts, from the moment the
 * deck starts down until it is back up. With the deck up the shaft is shut
 * (its lid is the street, `spacySolids`): nobody is in it, so soles reckoned
 * under the street there (a Fighter flying low over the door, its stand
 * height taken off) are the street's, not the hangar's (#1771).
 */
export function inSpacyPlace(
	h: SpacyHangar | null | undefined,
	at: Vec3,
	deckDown: boolean
): boolean {
	if (!h) return false;
	if (inPassage(h.passage, at)) return true;
	if (at.y < h.floor - 1) return false;
	if (deckDown && within(h.pad, at.x, at.z) && at.y < h.ground + ON_DECK) return true;
	return within(h.hall, at.x, at.z) && at.y < h.ceiling;
}

/**
 * The floor under (x, z) for a thing at height y, the hangar's part of it (as
 * core/city/tunnel tunnelFloor is the tunnel's): under the street in the
 * hall's plan, the hall's floor; anywhere else `otherwise`.
 */
export function spacyFloor(
	hangars: SpacyHangar | readonly SpacyHangar[] | null | undefined,
	otherwise: (x: number, z: number, y?: number) => number
): (x: number, z: number, y?: number) => number {
	const all: readonly SpacyHangar[] = !hangars
		? []
		: Array.isArray(hangars)
			? hangars
			: [hangars as SpacyHangar];
	if (!all.length) return otherwise;
	return (x, z, y = -Infinity) => {
		for (const h of all)
			if (y < h.ground - 1 && y > h.floor - 1 && within(h.hall, x, z)) return h.floor;
		return otherwise(x, z, y);
	};
}

/** A piece's box on plan, `width` across its facing and `depth` along it, from the floor up `height`. */
function pieceBox(p: HallPiece, width: number, depth: number, height: number): Box {
	// Facing along x or z (the hangar's front is axis-aligned): its extents swap on x.
	const alongX = Math.abs(Math.sin(p.yaw)) > 0.5;
	const hx = (alongX ? depth : width) / 2,
		hz = (alongX ? width : depth) / 2;
	return box({ x: p.x, y: p.y + height / 2, z: p.z }, { x: hx, y: height / 2, z: hz });
}

/**
 * What the hangar adds to the city's box set, solid: the deck closing the
 * shaft's head at the street (the lift when up), and the Destroids, the
 * Veritechs on their rigs and the store's console in the hall.
 */
export function spacySolids(h: SpacyHangar | null | undefined, t: SpacyTuning = SPACY): Box[] {
	if (!h) return [];
	const d = t.destroidBox,
		v = t.veritechBox;
	return [
		rectBox(h.pad, h.ground - t.deck, h.ground),
		...h.destroids.map((p) => pieceBox(p, d.width, d.depth, d.height)),
		...h.veritechs.map((p) => pieceBox(p, v.width, v.depth, v.height)),
		consoleBox(h.console)
	];
}
