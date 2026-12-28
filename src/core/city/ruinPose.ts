/**
 * `?shotruin=<building>:<stage>` (#1315, capture and test only; `sim`): a
 * building brought to a ruin stage (#454) on the run's first step, for
 * `npm run shot`, by the same hits a gun lands (core/city/ruin `Ruins.hit`):
 * rounds on its wall, as many as the stage takes. From there the ruins step
 * as ever: `rumbling` falls RUIN.rumbleS later, and sinks into rubble.
 *
 * - `<building>`: an id, or `near`: the building nearest the pilot, else the craft.
 * - `<stage>`: a damage stage (#1632): `light`, `medium`, `heavy` or
 *   `lastleg`; `wounded` (glass gone, smoke from the windows), `rumbling`,
 *   `falling` or `rubble` (all three finished off now; the shot's frames are
 *   what bring it to its sink or its pile).
 *
 * Engine-free.
 */
import type { Vec3 } from '../math';
import type { CityLayout } from './layout';
import { RUIN, RUIN_STAGES, type DamageStage, type RuinHealth } from './ruin';

export const SHOT_RUIN_STAGES = [
	'light',
	'medium',
	'heavy',
	'lastleg',
	'wounded',
	'rumbling',
	'falling',
	'rubble'
] as const;

/** The damage stage (#1632) each shot word names. */
const DAMAGE_WORDS: Partial<Record<ShotRuinStage, DamageStage>> = {
	light: 'light',
	medium: 'medium',
	heavy: 'heavy',
	lastleg: 'lastLeg'
};
export type ShotRuinStage = (typeof SHOT_RUIN_STAGES)[number];

export interface ShotRuin {
	readonly building: number | 'near';
	readonly stage: ShotRuinStage;
}

export function pickShotRuin(search: string): ShotRuin | null {
	const raw = new URLSearchParams(search).get('shotruin')?.trim().toLowerCase();
	if (!raw) return null;
	const [who, stage] = raw.split(':');
	const s = SHOT_RUIN_STAGES.find((k) => k === stage);
	if (!s) return null;
	if (who === 'near') return { building: 'near', stage: s };
	const id = Number(who);
	return Number.isInteger(id) && id >= 0 ? { building: id, stage: s } : null;
}

/** The building whose lot's middle is nearest `at` on plan, or -1. */
export function nearestBuilding(layout: CityLayout, at: { x: number; z: number }): number {
	let best = Infinity,
		id = -1;
	layout.buildings.forEach((b, k) => {
		if (!b.parts.length) return;
		const d = Math.hypot((b.lot.x0 + b.lot.x1) / 2 - at.x, (b.lot.z0 + b.lot.z1) / 2 - at.z);
		if (d < best) [best, id] = [d, k];
	});
	return id;
}

/** Rounds (1 each at full weight) that bring a building at `h` to `stage`: none if it is there or past. */
export function roundsTo(h: RuinHealth, stage: ShotRuinStage): number {
	if (h.stage === 'rumbling' || h.stage === 'fallen') return 0;
	const each = RUIN.damage.round;
	const down = (share: number) =>
		h.hp <= h.max * share ? 0 : Math.max(1, Math.floor((h.hp - h.max * share) / each) + 1);
	const damage = DAMAGE_WORDS[stage];
	if (damage) return down(RUIN_STAGES.share[damage]);
	if (stage === 'wounded') {
		if (h.stage === 'wounded') return 0;
		return down(h.wounded ?? RUIN.wounded);
	}
	return Math.max(1, Math.ceil(h.hp / each) + 1);
}

/**
 * A point just inside the building's first part's wall, a third of the way
 * up: where its rounds land. Inside, so a neighbour sharing that wall is
 * never the nearer (#1619).
 */
export function wallPoint(layout: CityLayout, id: number): Vec3 | null {
	const b = layout.buildings[id];
	// A pre-built one's walls are its last part (core/city/prefabs): its first may be a porch's step.
	const p = b?.prefab ? b.parts.at(-1) : b?.parts[0];
	if (!p) return null;
	const x = p.x0 + Math.min(0.5, (p.x1 - p.x0) / 2);
	return { x, y: p.y0 + (p.y1 - p.y0) / 3, z: (p.z0 + p.z1) / 2 };
}
