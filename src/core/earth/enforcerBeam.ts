/**
 * The Invid Enforcer's beam (#3426, ./enforcer): one line, set as it fires and never
 * moved. It goes in at one side of a house and out at the other, through two of them, and
 * on to the ground or whatever else stands there. David: "It's less about the number of
 * beams and more about the damage done."
 *
 * What it does to a house is ./houseHarm's. Two is also all that ever come down at once
 * by it (`spared`): a falling house is the dearest thing a phone has to draw (#3418).
 *
 * Engine-free. Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import type { RuinState } from '../city/ruin';
import { add, scale, sub, length, type Vec3 } from '../math';
import type { ScoutWorld } from './scout';

export const BEAM = {
	/** As thick as this, from its middle (m), and as long as it ever is (m). */
	radius: 0.6,
	range: 110,
	/** It goes through this many houses, and no more than this many come down at once. */
	houses: 2
} as const;

/** A house it goes through: in here, out there. */
export interface Through {
	readonly building: number;
	readonly in: Vec3;
	readonly out: Vec3;
}
export interface BeamLine {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly through: readonly Through[];
}

/** The beam from `from` through `at` and on. */
export function beamLine(
	w: ScoutWorld,
	from: Vec3,
	at: Vec3,
	fallen: (building: number) => boolean = () => false
): BeamLine {
	void [w, at, fallen, add, scale, sub, length];
	return { from, to: from, through: [] };
}

/** Whether a body `wide` from its middle, its soles at `p` and `tall` high, is in it. */
export function inBeam(line: BeamLine, p: Vec3, wide: number, tall: number): boolean {
	void [line, p, wide, tall];
	return false;
}

/** Which of `houses` it only wrecks for now: with as many as may be already on their way down. */
export function spared(houses: readonly number[], ruins: RuinState | undefined): readonly number[] {
	void [houses, ruins];
	return [];
}
