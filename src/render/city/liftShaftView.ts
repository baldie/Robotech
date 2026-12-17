// A lift's shaft and deck on screen (#1747): core/spacy/shaft's faces in the
// supplies' cel look (render/city/supplyView), and the deck that rides it.
// One model for both lifts under the street: the U.N. Spacy hangar's
// (render/city/spacyHangarView) and the Destroid's floor hatch in the strike's
// cutscene (render/city/strikeView). A fix here reaches both.
//
// Taste: materials, a guess not yet seen by David.
import { SHAFT, shaftFaces, type LiftShaft, type ShaftTone } from '../../core/spacy/shaft';
import { rgb } from './geometry';
import { geometry, type Geometry } from './supplyView';

/** The shaft's and the deck's paint. */
export const SHAFT_LOOK = {
	concrete: rgb('#8d8b82'),
	concreteDark: rgb('#6c6b64'),
	hazard: rgb('#e2b42d'),
	/** A floored shaft's floor (the hatch's): the deck's grey, a shade down. */
	floor: rgb('#5c5b55'),
	/**
	 * The depth cue: the walls darken going down, by this share at `fallDepth`
	 * m under the street and no further. Colour-lighting, a guess not yet seen by David.
	 */
	fall: 0.45,
	fallDepth: 30
} as const;

/** How much of its paint a face keeps `down` m under the shaft's top: the light falling off down the shaft. */
export function shaftShade(down: number): number {
	return 1 - SHAFT_LOOK.fall * Math.min(1, Math.max(0, down / SHAFT_LOOK.fallDepth));
}

const TONE: Record<ShaftTone, readonly [number, number, number]> = {
	wall: SHAFT_LOOK.concrete,
	wallDark: SHAFT_LOOK.concreteDark,
	hazard: SHAFT_LOOK.hazard,
	floor: SHAFT_LOOK.floor
};

/** The shaft's walls, their hazard band and any floor, in world space. */
export function shaftModel(s: LiftShaft): Geometry {
	const g = geometry();
	for (const f of shaftFaces(s)) g.quad(f.at[0], f.at[1], f.at[2], f.at[3], TONE[f.tone]);
	// Each corner's paint by its depth: lit at the street, darker down the shaft.
	for (let i = 0; i < g.positions.length / 3; i++) {
		const k = shaftShade(s.top - g.positions[i * 3 + 1]!);
		for (let c = 0; c < 3; c++) g.colors[i * 4 + c]! *= k;
	}
	return g;
}

/**
 * The deck: its top at the origin, `halfX` by `halfZ` m on its own plan, the
 * hazard stripe round its rim laid on its top, stopping short of the rim: no
 * side of a stripe in a side of the deck (#1488).
 */
export function deckModel(halfX: number, halfZ: number): Geometry {
	const g = geometry();
	const t = SHAFT.deck;
	g.box([0, -t / 2, 0], [halfX, t / 2, halfZ], SHAFT_LOOK.concreteDark);
	for (const s of [-1, 1]) {
		g.box([0, 0.025, s * (halfZ - 0.4)], [halfX - 0.05, 0.025, 0.25], SHAFT_LOOK.hazard);
		g.box([s * (halfX - 0.4), 0.025, 0], [0.25, 0.025, halfZ - 0.7], SHAFT_LOOK.hazard);
	}
	return g;
}
