/**
 * What the GU-11's brass lies on (#4491): the floor main.ts hands
 * core/gun/casings `stepCasings` each frame, as the city is drawn then.
 *
 * - The roofs and the ground (core/city/surface `roofOrGroundUnder`), the
 *   buildings that came down where they are now (#2721).
 * - The levels' road ramps, smooth, and their flights of stairs, tread by
 *   tread (core/city/levels `rampTopAt`): brass lies on them, not in them,
 *   and rolls down a ramp.
 * - Each U.N. Spacy hangar's lift as its view draws it
 *   (render/city/spacyHangarView `hangarPose`): the leaves' top where they
 *   cover the shaft, else the deck, wherever it rides. The player's lift
 *   (`lift`) at its hangar; every other hangar shut, its deck up, as drawn.
 *   Under the street in a hall's plan, the hall's floor (core/city/spacyHangar
 *   `spacyFloor`). The deck carries what lies on it, at its own speed
 *   (`FloorAt.deckSpeed`), whatever the frame rate.
 *
 * `moving` while a floor brass lies on may move under it: a building down, or
 * the lift's deck riding or its leaves sliding. Lying brass looks for its
 * floor only then, and goes with it.
 *
 * A look (`view`), as the brass is: nothing in the run reads it.
 */
import { levelsOf, rampTopAt } from '../core/city/levels';
import type { CityLayout } from '../core/city/layout';
import { spacyFloor, type SpacyHangar } from '../core/city/spacyHangar';
import { roofOrGroundUnder, type FallT } from '../core/city/surface';
import type { FloorAt } from '../core/gun/casings';
import { deckSpeed, liftHangar, type SpacyLift } from '../core/spacy/lift';
import { hangarPose, SPACY_LOOK } from './city/spacyHangarView';

export interface BrassGround {
	readonly layout: CityLayout;
	/** The buildings that came down, where they are now (#2721); none down, undefined. */
	readonly fallT?: FallT | undefined;
	/** The player's lift (core/spacy/lift, the run's `spacy`); null or absent, every hangar shut. */
	readonly lift?: SpacyLift | null;
}

export interface BrassFloor {
	readonly floorAt: FloorAt;
	/** A floor brass may lie on moves this frame or moved the last: lying brass must look. */
	readonly moving: boolean;
	/** The lift's deck rides or its leaves slide this frame. */
	readonly rides: boolean;
}

/** A ramp's top this far (m) over a thing still counts as under it, as a roof's does. */
const REACH = 0.5;

/** The shut leaves' top over the street (render/city/spacyHangarView `leafModel`). */
export const LEAF_TOP = SPACY_LOOK.rise + SPACY_LOOK.leafDepth;

/** A hangar's lift as drawn this frame: how far its leaves have slid, its deck's top and speed (m/s, up). */
interface PadNow {
	readonly h: SpacyHangar;
	readonly slide: number;
	readonly deckY: number;
	readonly speed: number;
	/** Across the door, along the depot's front: the way the leaves slide. */
	readonly sx: number;
	readonly sz: number;
}

const within = (h: SpacyHangar, x: number, z: number) =>
	x > h.pad.x0 && x < h.pad.x1 && z > h.pad.z0 && z < h.pad.z1;

/**
 * Over the shaft, on the leaves: where one still covers it and the thing is
 * over its middle. Brass lying on the deck at the street is under that, so the
 * leaves shut over it.
 */
function onLeaf(p: PadNow, x: number, z: number, y: number): boolean {
	const u = (x - p.h.at.x) * p.sx + (z - p.h.at.z) * p.sz;
	return Math.abs(u) >= p.slide && y >= p.h.ground + LEAF_TOP - SPACY_LOOK.leafDepth / 2;
}

/**
 * The floor for this frame. `was`, the last frame's: the lift's deck stops on
 * the tick its ride ends, so lying brass still looks the frame after.
 */
export function brassFloor(
	{ layout, fallT, lift = null }: BrassGround,
	was?: BrassFloor | null
): BrassFloor {
	const hangars = layout.spacyHangars ?? [];
	const ramps = levelsOf(layout).ramps;
	const mine = lift ? liftHangar(hangars, lift) : undefined;
	const pads: PadNow[] = hangars.map((h) => {
		const at = h === mine ? lift : null;
		const pose = hangarPose(h, at);
		const speed = at ? deckSpeed(h, at) : 0;
		return { h, slide: pose.slide, deckY: pose.deckY, speed, sx: h.out[1], sz: -h.out[0] };
	});
	const street = (x: number, z: number, y = Infinity) => {
		let floor = roofOrGroundUnder(layout, { x, y, z }, fallT);
		for (const r of ramps) {
			const top = rampTopAt(r, x, z);
			if (top !== null && top > floor && top <= y + REACH) floor = top;
		}
		return floor;
	};
	const below = spacyFloor(hangars, street);
	const rides = !!mine && !!lift && (lift.ride !== null || (lift.door > 0 && lift.door < 1));
	const padAt = (x: number, z: number) => pads.find((p) => within(p.h, x, z));
	const floorAt: FloorAt = Object.assign(
		(x: number, z: number, y: number) => {
			const p = padAt(x, z);
			if (!p) return below(x, z, y);
			return onLeaf(p, x, z, y) ? p.h.ground + LEAF_TOP : p.deckY;
		},
		{
			deckSpeed(x: number, z: number, y: number) {
				const p = padAt(x, z);
				return p && !onLeaf(p, x, z, y) ? p.speed : null;
			}
		}
	);
	return {
		floorAt,
		moving: !!fallT || rides || !!was?.rides,
		rides
	};
}
