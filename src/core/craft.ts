/**
 * Every craft in the game, one record each: which model it loads, how that
 * model turns into flight, where its nozzles are and how its exhaust looks.
 * Engine-free; src/render reads it. Adding a craft is one entry here plus its
 * processed asset under public/assets.
 */
import { rotateVector, type Quat } from './math';
import { pair, unit, type Nozzle } from './exhaust/nozzles';
import type { CraftPlume } from './exhaust/plume';

export interface Craft {
	/** The processed asset id under public/assets (render/gameAssets.ts). */
	readonly model: string;
	/**
	 * Turns the model, as Babylon loads it, into the flight frame: nose +Z,
	 * up +Y. The model hangs off a node with this rotation under the craft's pivot.
	 */
	readonly alignment: Quat;
	/** Exhaust nozzles in the flight frame; the plumes hang off the pivot itself. */
	readonly nozzles: readonly Nozzle[];
	/** How its exhaust looks (core/exhaust/plume.ts). */
	readonly plume: CraftPlume;
}

/** Turns about X by `degrees`. */
function pitch(degrees: number): Quat {
	const half = (degrees * Math.PI) / 360;
	return { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) };
}

/**
 * Takes nozzles measured on the model as loaded and turns them into the flight
 * frame by the craft's alignment. Plumes hang off the pivot, not the turned
 * model, because the plume shader keys its flicker to each nozzle's local x.
 */
function craft(measured: Craft): Craft {
	const turn = (v: Nozzle['position']) => rotateVector(measured.alignment, v);
	return {
		...measured,
		nozzles: measured.nozzles.map((n) => ({
			...n,
			position: turn(n.position),
			direction: turn(n.direction)
		}))
	};
}

/*
 * Plume colours: the soft glow with diamonds and heat shimmer, David's pick on
 * #90. Canon.md records what the sources give and what they do not: colour is
 * not documented for either craft, so both palettes are invented.
 */
/** The Veritech's flame: a white-gold core, an orange body, pale blue diamonds. */
const VERITECH_FLAME = {
	core: [1, 0.93, 0.78],
	edge: [1, 0.5, 0.18],
	diamond: [0.7, 0.85, 1]
} as const satisfies Pick<CraftPlume, 'core' | 'edge' | 'diamond'>;

const TABLE = {
	/**
	 * The Veritech flown by main.ts (`public/assets/vermillion`, a VF-1 with
	 * FAST packs). As loaded it faces -Z, so it is turned half round: exactly,
	 * as (0, 1, 0, 0), so the turn adds no rounding. Its frame as loaded is
	 * (-x, y, z) of the glTF.
	 *
	 * Nozzles measured from the processed geometry, not guessed: the rear-most
	 * ring of the `Engine_Nozzle.003` mesh sits at glTF z = 7.12 (the tail of a
	 * 14.23 m model), centred at x = -1.09 and 1.25 (the model is 0.08 m
	 * off-centre; the mean is used), y = -0.94, about 0.6 m across. The FAST
	 * pack's `FastPackBoostNozzle` exits are at glTF z = 3.1-3.2, x = +-1.23,
	 * y = 1.5-1.8, about 0.45 m across, also facing aft. Re-measure if the model
	 * changes.
	 *
	 * It burns like the jet it is: a white-gold core with pale blue diamonds.
	 */
	veritech: craft({
		model: 'vermillion',
		alignment: { x: 0, y: 1, z: 0, w: 0 },
		nozzles: [
			...pair(1.17, -0.94, 7.12, unit(0, 0, 1), 0.6, 'main'),
			...pair(1.23, 1.7, 3.2, unit(0, 0, 1), 0.42, 'boost')
		],
		plume: {
			...VERITECH_FLAME,
			diamonds: 5,
			length: 15,
			width: 1.1
		}
	}),
	/**
	 * The Female Power Armor, the Queadluun-Rau, in the model author's own grey
	 * and olive paint, which is no Zentraedi unit's (#277, Canon.md; the model
	 * is `public/assets/meltrandi`). As loaded it stands upright, facing
	 * +Z (checked by rendering it from both ends), feet at y = -8.4. Taste call:
	 * it is pitched 70 degrees forward, so it flies chest-down on its back
	 * thrusters rather than gliding along standing up.
	 *
	 * Sources give it two main thrusters in its large backpack plus verniers
	 * (Canon.md, Female Power Armor exhaust). The mesh is a single-texture scan
	 * with no named parts, so the exits come from the geometry: the backpack is
	 * the block behind the torso (rear face at z = -5.1, x = +-2.4), and its
	 * underside drops lowest (y = 0.7-1.1) at x = -0.8..0.4, z = -3.6..-4.4: the
	 * two main nozzles sit there side by side, firing down and slightly aft.
	 * Each sole has deep recesses (up to 3 m into the foot) around x = +-1.4..2.2,
	 * the leg verniers, firing straight down. Pitched into flight, both point
	 * backward. These positions are the least certain of any craft: a scan-like
	 * mesh hides its nozzles, so check them in the game. The sole nozzles are
	 * its feet (#785): they burn on their own, while it is well off the ground
	 * (core/exhaust/footJets), as long as the player's feet do (#398), in the
	 * armour's own blue (#808 B).
	 *
	 * It is not a jet (Canon.md): its thrusters are drawn as short, wide, cool
	 * flares with a single weak cell rather than a long diamond train.
	 */
	queadluun: craft({
		model: 'meltrandi',
		alignment: pitch(70),
		nozzles: [
			...pair(0.9, 1.0, -4.1, unit(0, -1, -0.35), 0.6, 'main'),
			...pair(1.8, -8.2, -0.9, unit(0, -1, 0), 0.65, 'foot')
		],
		plume: {
			core: [0.92, 0.97, 1],
			edge: [0.35, 0.6, 1],
			diamond: [0.75, 0.9, 1],
			diamonds: 1,
			length: 10,
			width: 1.4,
			// The feet (#785) burn as long as the player's do (render/exhaust/feet,
			// #398), in this same cool blue: David's pick on #808 (B), one blue
			// family true to the armour, over the Veritech's white-gold.
			footLength: 20
		}
	})
} satisfies Record<string, Craft>;

export type CraftId = keyof typeof TABLE;
export const CRAFTS: Readonly<Record<CraftId, Craft>> = TABLE;

/** The craft the player flies. */
export const PLAYER_CRAFT: CraftId = 'veritech';
/** The craft the mission's intruder flies. */
export const INTRUDER_CRAFT: CraftId = 'queadluun';
