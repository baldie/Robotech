import type { Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import type { Biome } from '../city/pick';
import type { Tunnel } from '../city/tunnel';
import type { WorldBounds } from './bounds';

/**
 * One world per biome (#971 S1). Every system used to keep its own copy of
 * "the world" (nine, by the audits #962, #964, #965 and #967), so a new
 * obstacle had to be added to each by hand and one always got missed (#934:
 * a deck in the walking copy, not the firing one). Now a biome builds one box
 * set, each box tagged with its layers (core/world/layers), and each old copy
 * is a `view` of it: the same Box objects, filtered and in the same order.
 *
 * Engine-free.
 */
export interface WorldBox {
	readonly box: Box;
	/** Its LAYER bits. */
	readonly layers: number;
	/** A building part's building and part index in the layout. */
	readonly building?: number;
	readonly part?: number;
	/** The footbridge it is of, by its place in `layout.bridges` (#4221): gone while either of its buildings is down. */
	readonly bridge?: number;
	/** The prop it stands for: a car's or a post's placement. */
	readonly placement?: Placement;
	/** A car of the evacuation's jams (#336), not the layout's own. */
	readonly jam?: boolean;
	/** The door of one of the Earth town's garages (#2902, core/earth/garage), by its place among them. */
	readonly garage?: number;
	/** One of the rocks that shut the way into the Earth town (#2905, core/earth/mesa). */
	readonly rock?: true;
	/**
	 * What of the ground it takes up, anticlockwise from above (z up the page),
	 * where that is not its rect (#3120, core/earth/openGround): the pieces of one
	 * rock share one.
	 */
	readonly plan?: readonly { readonly x: number; readonly z: number }[];
}

export interface World {
	readonly biome: Biome;
	/** Every box, in one fixed order: what each view keeps of it, it keeps in this order. */
	readonly boxes: readonly WorldBox[];
	/** Where things may be. */
	readonly bounds: WorldBounds;
	/**
	 * The road tunnel under the city (#671), if it has one: the contact step
	 * keeps every body too tall for it out (#1037, core/world/contact).
	 */
	readonly tunnel?: Tunnel | null;
	/**
	 * Props whose box has left the world this run (#1044): a River City car
	 * blown to rubble, which is nothing solid. Every ray, every contact and
	 * the foot world skip a box whose placement is here (`isGone`). The run
	 * adds to it; a new run clears it.
	 */
	readonly gone?: Set<Placement>;
	/**
	 * Buildings that have come down this run (#3634): kept in step by
	 * `RuinSim.stand` alongside `sinkBoxes`, so sight, shelter, tactics and
	 * glass rounds stop treating a collapsed building as standing. The run adds
	 * to it; a new run clears it.
	 */
	readonly fallen?: Set<number>;
}

/** Whether a box has left the world (#1044): its prop is gone, blown to rubble. */
export function isGone(world: World, e: WorldBox): boolean {
	return !!e.placement && !!world.gone?.size && world.gone.has(e.placement);
}

/** The entries with any bit of `mask` and none of `without`. */
export function entries(world: World, mask: number, without = 0): WorldBox[] {
	return world.boxes.filter((e) => (e.layers & mask) !== 0 && (e.layers & without) === 0);
}

/** The boxes with any bit of `mask` and none of `without`, in the world's order (a fresh array, the same boxes). */
export function view(world: World, mask: number, without = 0): Box[] {
	const out: Box[] = [];
	for (const e of world.boxes)
		if ((e.layers & mask) !== 0 && (e.layers & without) === 0) out.push(e.box);
	return out;
}
