/**
 * Scrap (#3438): Earth's money. It is found, never dropped: in the dead cars, on
 * the walls of the houses and in what was left in the streets, each spot shining
 * now and then on the part worth having. A hold on foot takes it, the pieces fly
 * to the pilot, and that spot is empty for good. The trucks take it (./trucks).
 *
 * David: "This was common in mospeada as they were salvagers. This is not
 * dropped, it's found in wreckage and buildings."
 *
 * New spots come from beating a wave, never from waiting. What is carried is the
 * pilot's, not the Cyclone's, has no limit, and goes when the run ends (but for
 * what ./lastWreck, an Experimental switch, leaves of it).
 *
 * What is here is what there is, how much and which shine; ./scrapPlaces is where
 * they can be, ./scrapStep what a run does with them. Engine-free. Every number is
 * Scout's pick or the builder's guess (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import type { Rect } from '../city/layout';
import type { Vec3 } from '../math';

export const SCRAP = {
	/** About this much shines as a run starts, and this much more for each wave beaten. */
	start: 20,
	wave: 12,
	/** Never more spots than this shining at once. */
	most: 16,
	/** How near the pilot stands to one (m), and how far under and over their feet it may be. */
	reach: 1.7,
	under: 0.6,
	over: 2.2,
	/** Half as wide as one is to whoever has to face it (m). */
	half: 0.3,
	/** A wave's new ones are no nearer the pilot than this (m). */
	away: 35,
	/** No two of a kind shine nearer each other than this (m). */
	alike: 12,
	/** A piece jumps out for `popMs`, each `gapMs` after the last, and is with the pilot `flyMs` later. */
	popMs: 320,
	gapMs: 60,
	flyMs: 340,
	/** A house is thought about once the pilot is this near it (m), and its spots are certain this near. */
	warm: 90,
	by: 3
} as const;

export type ScrapTuning = typeof SCRAP;

/** What each kind is worth: small things 2, big ones 4. */
export const SCRAP_WORTH = {
	// In the houses and corporate office.
	pipes: 2,
	panel: 2,
	floorpipes: 2,
	fridge: 2,
	stove: 2,
	tv: 2,
	sink: 2,
	server: 4,
	// In the streets, yards, roof and ruins.
	copier: 2,
	dumpster: 2,
	rubble: 2,
	mower: 2,
	airstation: 2,
	scooter: 2,
	car: 4,
	pump: 4,
	generator: 4,
	transformer: 4,
	ac: 4,
	alpha: 4,
	radio: 4,
	forklift: 4,
	// The last run's Cyclone (#4018, ./lastWreck): what is in it is the run's (`Scrap.wreck`).
	cyclone: 0
} as const;
export type ScrapKind = keyof typeof SCRAP_WORTH;

/** The part itself: its middle, the way it faces (radians, 0 = +z), or `up` lying on its back. */
export interface ScrapPart extends Vec3 {
	readonly kind: ScrapKind;
	readonly yaw: number;
	readonly up?: true;
	/** The floor somebody taking it stands on. */
	readonly floor: number;
}

/** Somewhere scrap can be: a part out in the town, or one of a house's, worked out only once somebody is near it. */
export type ScrapPlace =
	| {
			readonly part: ScrapPart;
			/** The dead car it is in, wherever that is shoved, and how far ahead of its middle. */
			readonly car?: { readonly id: number; readonly ahead: number };
			/** The ruin it is in: down, it is at the edge of what is left. */
			readonly building?: number;
			/** The last run's Cyclone (#4018, ./lastWreck): `car` is it, and nothing new is ever laid in it. */
			readonly wreck?: true;
	  }
	| { readonly house: number; readonly nth: number; readonly lot: Rect };

/** One that has shone: by its place in the town's list. */
export interface ScrapSpot {
	readonly place: number;
	/** How long it has been worked at (ms): gone once let go (#4332). */
	readonly heldMs?: number;
	/** The run's clock (ms) as it was emptied. Absent: it shines. */
	readonly emptiedAt?: number;
}

/** A piece on its way to the pilot. */
export interface ScrapPiece {
	readonly from: Vec3;
	/** The way it jumps out (radians). */
	readonly yaw: number;
	readonly worth: number;
	/** The run's clock (ms) as it left. */
	readonly since: number;
}

export interface Scrap {
	/** What the pilot has on them. */
	readonly have: number;
	readonly spots: readonly ScrapSpot[];
	/** How many have been laid, each one's place in the run's random stream; and the run's own seed for them. */
	readonly laid: number;
	readonly seed: number;
	/** The place being worked at now. */
	readonly at?: number;
	readonly loose?: readonly ScrapPiece[];
	/** What the last run left in its Cyclone (#4018, ./lastWreck). Absent: there is none, or nothing in it. */
	readonly wreck?: number;
}

export const shining = (s: ScrapSpot): boolean => s.emptiedAt === undefined;

/** What the place is worth. A house's are all small. */
export const worthOf = (p: ScrapPlace): number => ('part' in p ? SCRAP_WORTH[p.part.kind] : 2);

/** What laying reads of the town. */
export interface ScrapTown {
	readonly places: readonly ScrapPlace[];
	readonly pilot: Vec3;
	/** A building that has come down: nothing new shines in it. */
	readonly fallen: (building: number) => boolean;
}

/** How far (x, z) is from place `p` on plan: a house's from its walls. */
function off(p: ScrapPlace, at: { readonly x: number; readonly z: number }): number {
	if ('part' in p) return Math.hypot(p.part.x - at.x, p.part.z - at.z);
	const { x0, x1, z0, z1 } = p.lot;
	return Math.hypot(Math.max(x0 - at.x, 0, at.x - x1), Math.max(z0 - at.z, 0, at.z - z1));
}

/**
 * `scrap` with about `want` more shining: as many indoors as out, a mix of kinds,
 * and in places that have never shone while there are any; then those emptied
 * longest ago. At the `start` the first is in the wreck nearest the
 * pilot, to be met early and out in the open; later ones keep off them.
 */
export function layScrap(
	scrap: Scrap,
	{ places, pilot, fallen }: ScrapTown,
	want: number,
	start = false,
	t: ScrapTuning = SCRAP
): Scrap {
	const spots = [...scrap.spots];
	let { laid } = scrap;
	const inside = (n: number) => 'house' in places[n]!;
	/** The last run's Cyclone (./lastWreck) is none of these: never laid in, nor counted among them. */
	const wreck = places.findIndex((p) => 'part' in p && p.wreck);
	const stands = (p: ScrapPlace) => {
		const building = 'house' in p ? p.house : p.building;
		return building === undefined || !fallen(building);
	};
	for (let added = 0; added < want;) {
		const lit = spots.flatMap((s) => (shining(s) && s.place !== wreck ? [s.place] : []));
		if (lit.length >= t.most) break;
		const wants = lit.filter(inside).length * 2 <= lit.length;
		/** The places of `from` one may go in now, by how well they do: kept off the pilot, and off their like. */
		const open = (from: readonly number[], indoors: boolean) =>
			from.filter((n) => {
				const p = places[n]!;
				if (inside(n) !== indoors || !stands(p)) return false;
				if (!start && off(p, pilot) < t.away) return false;
				return lit.every((m) => {
					const o = places[m]!;
					if ('house' in p) return !('house' in o) || o.house !== p.house;
					return !('part' in o) || o.part.kind !== p.part.kind || off(o, p.part) > t.alike;
				});
			});
		const shone = new Set(spots.map((s) => s.place));
		const fresh = places.flatMap((_, n) => (shone.has(n) || n === wreck ? [] : [n]));
		const old = [...spots]
			.filter((s) => !shining(s) && s.place !== wreck)
			.sort((a, b) => a.emptiedAt! - b.emptiedAt!)
			.map((s) => s.place);
		const never = [open(fresh, wants), open(fresh, !wants)].find((l) => l.length);
		const again = never ? null : [open(old, wants), open(old, !wants)].find((l) => l.length);
		if (!never && !again) break;
		const rnd = seeded((scrap.seed ^ Math.imul(laid + 1, 0x9e37_79b1)) >>> 0);
		const pick = () => {
			if (again) return again[0]!;
			if (start && !laid) {
				const early = fresh.filter((n) => isCarPlace(places[n]!));
				if (!early.length) return fresh.find(inside)!;
				return early.reduce((a, b) => (off(places[b]!, pilot) < off(places[a]!, pilot) ? b : a));
			}
			// Out of doors, of the kind there is least of.
			const kindOf = (n: number) => {
				const p = places[n]!;
				return 'part' in p ? p.part.kind : null;
			};
			const many = (n: number) => lit.filter((m) => kindOf(m) === kindOf(n)).length;
			const least = inside(never![0]!) ? 0 : Math.min(...never!.map(many));
			const kinds = [...new Set(never!.map(kindOf))].filter(
				(k) => k === null || lit.filter((m) => kindOf(m) === k).length === least
			);
			const kind = kinds[Math.floor(rnd() * kinds.length)];
			const some = never!.filter((n) => kindOf(n) === kind);
			return some[Math.floor(rnd() * some.length)]!;
		};
		const place = pick();
		const was = spots.findIndex((s) => s.place === place);
		if (was >= 0) spots.splice(was, 1);
		spots.push({ place });
		laid++;
		added += worthOf(places[place]!);
	}
	return { ...scrap, spots, laid };
}

const isCarPlace = (p: ScrapPlace): boolean => 'part' in p && p.part.kind === 'car';

/** The pieces worth `worth` that jump out of `part`, one apiece. */
export const piecesOf = ({ x, y, z, yaw }: ScrapPart, worth: number, clock: number): ScrapPiece[] =>
	Array.from({ length: worth }, (_, k) => ({
		from: { x, y, z },
		yaw: yaw + ((k + 0.5) / worth - 0.5) * 1.8,
		worth: 1,
		since: clock + k * SCRAP.gapMs
	}));

/** Whether a piece has got to the pilot. */
export const landed = (p: ScrapPiece, clock: number): boolean =>
	clock - p.since >= SCRAP.popMs + SCRAP.flyMs;

/** Where a piece is at `clock`, on its way to `to`: out and up, and then in. */
export function pieceAt({ from, yaw, since }: ScrapPiece, to: Vec3, clock: number): Vec3 {
	const ms = Math.max(0, clock - since);
	const pop = Math.min(1, ms / SCRAP.popMs);
	const out = {
		x: from.x + Math.sin(yaw) * 0.55 * pop,
		y: from.y + 0.45 * Math.sin((pop * Math.PI) / 1.6),
		z: from.z + Math.cos(yaw) * 0.55 * pop
	};
	const k = Math.min(1, Math.max(0, ms - SCRAP.popMs) / SCRAP.flyMs) ** 2;
	const mid = (a: 'x' | 'y' | 'z') => out[a] + (to[a] - out[a]) * k;
	return { x: mid('x'), y: mid('y'), z: mid('z') };
}
