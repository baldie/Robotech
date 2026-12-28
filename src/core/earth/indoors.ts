/**
 * Getting about inside the town's houses (#3424): the shapes alone, so its tests can
 * be written. Nothing is worked out yet: no house is ever found, and none is walked.
 */
import type { Interior } from '../city/interior';
import type { CityLayout } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { RoamWorld } from '../guide/roam';
import type { Vec3 } from '../math';
import type { World } from '../world/world';
import type { OpenGround, Spot } from './openGround';

export const INDOORS = {
	/** A cell of a floor (m). */
	cell: 0.2,
	/** Half its width gone sideways, and square on (m): it goes sideways only where it must. */
	body: 0.41,
	square: 0.66,
	/** It steps over what is lower than this, and goes under what is higher than that (m). */
	step: 0.32,
	head: 1.95,
	/** A metre where it has to go sideways is worth this many. */
	narrow: 2.5,
	/** A look takes in this far round it (m), and the spots it looks from are this far apart, at the least. */
	look: 8,
	spots: 1.4,
	/** What it looks for from them is this fine (m), and fewer of those than this left unseen are not worth a stop. */
	fine: 0.9,
	few: 4,
	/** A doorway narrower or lower than this it cannot go through square (m), from this far either side. */
	door: { wide: 1.5, high: 2.4, near: 0.7 },
	/** Out of a street door it keeps straight on for no further than this (m). */
	porch: 7,
	/** Last seen this near a street door (m), somebody has gone in by it. */
	by: 2.5
} as const;

/** A street door of a house: the spot out in the open it is come at from, and the one just inside it. */
export interface HouseDoor {
	readonly at: Vec3;
	readonly out: Spot;
	readonly gate: Spot;
	readonly inside: Vec3;
}

/** A spot to look round from, and the way most of what it shows lies. */
export interface Lookout extends Vec3 {
	readonly yaw: number;
}

export interface HouseWays {
	readonly house: number;
	readonly inside: Interior;
	/** Those of its street doors that can be got to and through. */
	readonly doors: readonly HouseDoor[];
	/** Between them these see every spot in it that can be walked to. */
	readonly lookouts: readonly Lookout[];
	/** The spots from `a` to `b`, `a` left out, `b` as near as can be stood; null where there is no way. */
	way(a: Vec3, b: Vec3): Vec3[] | null;
	/** Whether it must go sideways, its head down, at `p`. */
	tight(p: Vec3): boolean;
	/** All that stops an eye, or a body, in there. */
	readonly solids: readonly Box[];
}

export interface Indoors {
	/** The house `p` is in; undefined for none. */
	at(p: Vec3): number | undefined;
	/** The house somebody last seen at `p` is in, or has just gone in at the door of. */
	near(p: Vec3): number | undefined;
	/** House `id`, its furniture thrown about or not, come at over `ground`. */
	house(id: number, wrecked: boolean, ground: OpenGround): HouseWays;
}

type Things = (inside: Interior, k: number, wrecked: boolean) => readonly Box[];
export const houseIndoors: (
	layout: CityLayout,
	world: World,
	inside: (id: number) => Interior,
	things: Things
) => Indoors = (_layout, _world, inside) => {
	return {
		at: () => undefined,
		near: () => undefined,
		house(id): HouseWays {
			const own = inside(id);
			const doors = own.doors.map((d): HouseDoor => {
				const [x, z] = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
				const [ox, oz] = d.out;
				return {
					at: { x, y: d.y0, z },
					out: { x: ox, z: oz },
					gate: { x: x + ox, z: z + oz },
					inside: { x: x - ox, y: d.y0, z: z - oz }
				};
			});
			const lookouts = own.floors.flatMap(({ y }) =>
				doors.map(({ inside: p }) => ({ ...p, y, yaw: 0 }))
			);
			return {
				house: id,
				inside: own,
				doors,
				lookouts,
				way: () => null,
				tight: () => false,
				solids: []
			};
		}
	};
};

export const seesFrom: (ways: HouseWays, w: RoamWorld, eye: Vec3, to: Vec3) => boolean = () =>
	false;
