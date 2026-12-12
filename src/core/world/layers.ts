/**
 * The world's layers (#971 S1): what each box in a biome's one box set is.
 * A box carries one or more of these bits, and every system that used to keep
 * its own copy of the world reads the boxes whose bits it wants (`view`).
 *
 * The bits name what a thing is, never who reads it: who reads what is a
 * mask, written once below or beside the view that uses it.
 */
export const LAYER = {
	/** A building's part, as its shell stands (core/world/city partBox). */
	BUILDING: 1 << 0,
	/** Glazed: a part with windows that sight passes and rounds break (every part today). */
	GLASS: 1 << 1,
	/** A deck over the street (#934): fire and sight stop on it from either side. */
	DECK: 1 << 2,
	/** Built over the street: bridges, the highway's barriers and pylons, gantries, terraces, ramps, the tram, the pilasters. */
	STRUCTURE: 1 << 3,
	/** An abandoned car, parked or in a jam (#322, #336). */
	CAR: 1 << 4,
	/** A lamp post or a tree's trunk (#412): only the pilot on foot meets these. */
	POST: 1 << 5,
	/** The hold's dressing (#670): what stands out of its walls and hangs below its girders. */
	HOLD_DRESS: 1 << 6,
	/** The hold's six slabs: street, ceiling at the girders' underside, and the walls. */
	HOLD: 1 << 7,
	/** The raised ground the pilot stands on (#592): sidewalks, lawns, the median. */
	GROUND: 1 << 8,
	/** The SDF-1's hull, sealed (#282). */
	HULL: 1 << 9,
	/** The SDF-1's hull with the breach's notch cut open (#589). */
	HULL_OPEN: 1 << 10,
	/**
	 * Air a body stands in (#971 S2): a footbridge's craft box up over its
	 * rails, which the Veritech grazes as one block (#721). It carries
	 * STRUCTURE too, so every old view keeps it; fire and sight pass it
	 * (core/world/occlusion MASKS), or a pilot on the bridge would be inside a wall.
	 */
	RAILS: 1 << 11,
	/**
	 * Street dressing the pilot on foot cannot walk through (#1012, core/city/solids):
	 * planters, benches, bus shelters, cafe tables, boxes. Only the pilot meets
	 * these: a machine steps over them as over a kerb, and fire passes, as it
	 * passes a post.
	 */
	DRESSING: 1 << 12,
	/**
	 * A footbridge as the pilot on foot meets it (#996): its deck to walk on
	 * and the rail along each edge. Only the pilot's view (`WALK`) reads it,
	 * in place of the RAILS block the machines graze.
	 */
	FOOTWAY: 1 << 13,
	/**
	 * A moving solid (#1016, core/world/movers): a tram car's floor, walls,
	 * ends, roof and doors, placed each step from the run's clock, never in
	 * the world's own box set. It carries STRUCTURE too (DECK for a floor), so
	 * whatever meets the street's solids meets it.
	 */
	MOVING: 1 << 14
} as const;

export type LayerName = keyof typeof LAYER;

/** Every layer's name, in bit order. */
export const LAYER_NAMES = Object.keys(LAYER) as LayerName[];

/**
 * What stops a machine in the city (`cityProxies`): every building, structure,
 * car, the hold's dressing and its slabs. Not a deck on its own (a footbridge's
 * deck is inside its craft box), a post or the raised ground.
 */
export const SOLID = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.HOLD_DRESS | LAYER.HOLD;

/** What the pilot on foot walks into and on: the solids, the posts, the street dressing and the raised ground. */
export const FOOT = SOLID | LAYER.POST | LAYER.DRESSING | LAYER.GROUND;

/**
 * The solids as the pilot on foot meets them (#996): the footbridges walkable,
 * their decks and rails (FOOTWAY) in place of the machines' RAILS block. Read
 * with RAILS left out: `view(world, WALK, LAYER.RAILS)`.
 */
export const WALK = SOLID | LAYER.FOOTWAY;
