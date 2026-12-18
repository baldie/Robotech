/**
 * The passage from a depot's bunker room down to its hangar's hall (#1773).
 * David, 2026-12-16: "include a connecting hall from the depot to the bunker.
 * This hallway is also instanced because it is attached to the bunker. It has
 * a door that behaves similar to the lift only opening for the current player."
 *
 * The back way into the base: a heavy door in the bunker room's side wall,
 * near its far end (the wall the room's pipes run along, core/city/bunkerDress),
 * then a short corridor at the room's floor, a stairwell of switchbacks down
 * through the slab, and a flat service passage that comes out through the
 * hall's front wall onto its floor. All of it is dug out of the hold's floor
 * slab, as the room and the hall are (`passageHoles`): its walls, floors and
 * ceilings are the slab itself. The well's landings and the spine between its
 * two lanes are the only boxes it adds (`passageSolids`); its flights are city
 * flights (core/world/structure cityFlights), which the pilot walks as one
 * smooth surface (core/world/flight).
 *
 * The well stands outside the hall on plan, between the room and the hall's
 * front wall (the lift behind the room) or under the street in front of the
 * depot (the lift beside the blockhouse, its hall under the room), its corridor
 * clear of the shaft. A depot whose passage cannot keep the hangar's clearance
 * from the tunnel and the hold's walls (`SPACY.clear`) gets none.
 *
 * The passage is part of its hangar as a place (core/city/spacyHangar
 * inSpacyPlace): no shooting, sealed from the world, the player's own
 * instance from the door's threshold on. Its door's state is per player, on
 * the lift's record (core/spacy/passage).
 *
 * Engine-free and pure. Sizes are pacing and silhouette guesses (Taste.md), not
 * yet seen by David.
 */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Flight } from '../world/flight';
import { BUNKER, type Bunker, type Volume } from './bunker';
import type { CityLayout, Rect } from './layout';
import type { XZ } from './stairFrame';

/** The passage's sizes, metres. Taste guesses (pacing, silhouettes), not yet seen by David. */
export const PASSAGE = {
	/** The door: the blast door's size (BUNKER.door). */
	door: BUNKER.door,
	/** Kept between the door and the room's far wall's inside face. */
	doorGap: 0.4,
	/** The door's middle never nearer the room's start than this past the blockhouse's back (the valve loop, #1214). */
	doorFrom: 4,
	/** The corridors' height and the well's headroom over its top landing. */
	height: 3,
	/** From the room's wall to the well: where the door slides, and a step. */
	vestibule: 1.6,
	/** Each of the well's two lanes, and the spine between them. */
	lane: 1.3,
	spine: 0.2,
	/** Flights down the well, risers a flight, a tread's run. */
	flights: 10,
	risers: 15,
	tread: 0.28,
	/** The landings: at the door's end (the corridor and the exit meet them), at the other end. */
	nearLanding: 2.6,
	farLanding: 1.4,
	/** A landing's slab, and each flight's (open underneath). */
	slab: 0.3,
	/** Slab kept between the well and the hall's front wall. */
	wall: 0.6,
	/** Kept between the passage and the lift's shaft. */
	shaftGap: 1.5,
	/** A lamp about this often along a corridor. */
	lampEvery: 5
} as const;

export type PassageTuning = typeof PASSAGE;

/** One passage, laid out (`passagePlan`). */
export interface SpacyPassage {
	/** The depot building whose room it leaves. */
	readonly building: number;
	/** The door's two sides on the room wall's outer plane, its foot and head. */
	readonly door: {
		readonly a: XZ;
		readonly b: XZ;
		readonly y0: number;
		readonly y1: number;
		/** Unit out of the room, into the passage. */
		readonly out: XZ;
		/** Its middle, on the wall's middle plane, at its foot. */
		readonly at: Vec3;
	};
	/** The room's floor (the top landing) and the hall's floor (the bottom). */
	readonly top: number;
	readonly bottom: number;
	/**
	 * Its air, every volume a place of the hangar: the corridor (one or two
	 * runs) from the room wall's outer face, the well, the exit into the hall.
	 */
	readonly air: readonly Volume[];
	/** The door's slot through the room's wall: the room's, not the passage's. */
	readonly slot: Volume;
	/** The well's air alone. */
	readonly well: Volume;
	/** The exit's air: from the well to the hall's front wall. */
	readonly exit: Volume;
	/** The well's flights, top first. */
	readonly flights: readonly Flight[];
	/** The landings' slabs, top first (the bottom one is the slab under the well). */
	readonly landings: readonly Volume[];
	/** The wall between the two lanes. */
	readonly spine: Volume;
	/** Lamps (ceiling or wall), and amber beacons at the turns. */
	readonly lamps: readonly Vec3[];
	readonly beacons: readonly Vec3[];
	/** The walk from the door to the hall's floor, as points: its length is the trip. */
	readonly route: readonly Vec3[];
}

/** What the plan needs of the hangar (core/city/spacyHangar): its shaft, hall and floor. */
export interface PassageHangar {
	readonly pad: Rect;
	readonly hall: Rect;
	readonly floor: number;
}

/** The passage from a depot's room down to its hangar's hall (#1773). Stub: the code commit lays it out. */
export function passagePlan(
	layout: CityLayout,
	building: number,
	b: Bunker,
	h: PassageHangar,
	clear: number,
	t: PassageTuning = PASSAGE
): SpacyPassage | null {
	void [layout, building, b, h, clear, t];
	return null;
}

/** Whether soles at `at` are in the passage. Stub. */
export function inPassage(p: SpacyPassage | null | undefined, at: Vec3): boolean {
	void [p, at];
	return false;
}

/** What is dug out of the hold's floor for the passage. Stub. */
export function passageHoles(p: SpacyPassage | null | undefined): Volume[] {
	void p;
	return [];
}

/** What the passage adds to the city's box set, solid. Stub. */
export function passageSolids(p: SpacyPassage | null | undefined): Box[] {
	void p;
	return [];
}

/** The passage's air as boxes. Stub. */
export function passageAir(p: SpacyPassage): { min: Vec3; max: Vec3 }[] {
	void p;
	return [];
}

/** The floor under (x, z) in a passage. Stub. */
export function passageFloor(
	passages: readonly SpacyPassage[],
	otherwise: (x: number, z: number, y?: number) => number
): (x: number, z: number, y?: number) => number {
	void passages;
	return otherwise;
}

/** The door's leaf, shut, as a box in its slot. Stub. */
export function doorBox(p: SpacyPassage): Box {
	return box({ x: p.door.at.x, y: p.door.at.y, z: p.door.at.z }, { x: 0, y: 0, z: 0 });
}
