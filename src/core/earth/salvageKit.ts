/**
 * The Earth town's salvage props and removable parts (#3444): prepared by
 * tools/assets/salvage.ts from David's packs and the game's Alpha Fighter,
 * then baked into the sealed `salvage` kit (public/assets/sealed/salvage/).
 *
 * Engine-free, plain names.
 */

/** Every item in the sealed `salvage` kit. */
export const SALVAGE_ITEMS = [
	// Open-hood dead car overlay + Kitbash engine block.
	'car-hood',
	'engine-block',
	// Wrecked grey Alpha Fighter tail in a dirt/rock mound + removable engine bay core.
	'alpha-wreck',
	'alpha-core',
	// Exposed wiring and pipes on a wall (cut from Sci-Fi Station's wall_damaged).
	'wall-hole',
	'wall-wires',
	'wall-pipes',
	// Shallow torn-up floor patch with exposed pipes.
	'floor-hole',
	'floor-pipes',
	// Corporate office server rack + removable blade trays.
	'server-rack',
	'server-blades',
	// Gas station petrol pumps (City Mega Kit) + open-panel pump guts.
	'fuel-pump',
	'fuel-pump-open',
	'fuel-pump-guts',
	// Rooftop air conditioner cluster (Utilities & Grime) + removable fan/coil guts.
	'ac-group',
	'ac-guts',
	// Overturned rusty dumpster with spilled rubbish + removable salvage hardware.
	'dumpster-rusty',
	'dumpster-scrap',
	// Five extras: Suburb lawn mower, Checkpoint field radio table, Mega Kit forklift & air station, Japanese Street scooter.
	'lawn-mower',
	'mower-engine',
	'radio-table',
	'radio-unit',
	'forklift',
	'forklift-battery',
	'air-station',
	'air-compressor',
	'scooter',
	'scooter-motor'
] as const;

export type SalvageItem = (typeof SALVAGE_ITEMS)[number];

/** Local attachment offset `[x, y, z, yaw]` of the salvageable part on each standalone prop, in the prop's baked frame (facing +z). */
export const SALVAGE_MOUNTS = {
	'alpha-wreck': { x: 0, y: 1.15, z: 2.38, yaw: 0 },
	'server-rack': { x: 0, y: 1.15, z: 0.5, yaw: 0 },
	'fuel-pump-open': { x: 0, y: 0.68, z: 0.27, yaw: 0 },
	'ac-group': { x: 0, y: 0.56, z: 0.42, yaw: 0 },
	'dumpster-rusty': { x: 0, y: 0.28, z: 1.28, yaw: 0 },
	'lawn-mower': { x: 0, y: 0.44, z: 0.02, yaw: 0 },
	'radio-table': { x: 0, y: 0.88, z: 0.05, yaw: 0 },
	forklift: { x: 0, y: 1.05, z: -1.16, yaw: Math.PI },
	'air-station': { x: 0, y: 0.66, z: 0.19, yaw: 0 },
	scooter: { x: -0.24, y: 0.46, z: -0.35, yaw: -Math.PI / 2 }
} as const;
