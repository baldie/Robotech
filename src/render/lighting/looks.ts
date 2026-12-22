// Lighting looks (#77), kept free of Babylon so they can be tested in node;
// index.ts turns one into lights, shadows and image processing.
//
// A is the baseline David chose (#87, Decisions/0013). `?light=b` and
// `?light=off` (the setup before #77: one hemispheric light over a grey
// gradient) stay reachable for comparison, as that record says. Anything
// else, or nothing, gets A.

import { CAMERA_NEAR, shipLength } from '../../core/sdf1';
import { normalize, type Vec3 } from '../vec3';

/**
 * Unit vector from the scene toward the sun, in world space. The one place the
 * sun's direction is written down: the key light shines along its negative,
 * and anything lit in the backdrop (the battle's explosion crescents, #74)
 * should face it.
 *
 * Up, to the right of and behind the spawn heading (+Z), so the side of the
 * SDF-1 the player sees first is lit, and the light rakes across it from above.
 */
export const SUN_DIRECTION: Vec3 = normalize([0.7, 1, -0.45]);

export type LightingId = 'off' | 'a' | 'b';

export interface LightSpec {
	readonly intensity: number;
	/** Linear RGB. */
	readonly color: Vec3;
}

export interface LightingLook {
	readonly id: LightingId;
	readonly name: string;
	/** Directional key along -SUN_DIRECTION; null keeps the old hemispheric key. */
	readonly sun: LightSpec | null;
	/** Hemispheric fill lighting the side away from the sun; null for none. */
	readonly fill: LightSpec | null;
	/** Directional rim from the far side of the battle, no shadows; null for none. */
	readonly rim: LightSpec | null;
	/**
	 * Reflection and ambient map. 'grey' is the old neutral gradient; 'sky'
	 * is the painted space backdrop itself, brightened by `gain`.
	 */
	readonly environment: {
		readonly source: 'grey' | 'sky';
		readonly gain: number;
		readonly intensity: number;
	};
	/** How dark a shadowed surface gets, 0 (black) to 1 (no shadow); null for no shadows. */
	readonly shadows: { readonly darkness: number } | null;
	readonly toneMapping: boolean;
	readonly exposure: number;
	readonly contrast: number;
}

export const LIGHTINGS: Readonly<Record<LightingId, LightingLook>> = {
	off: {
		id: 'off',
		name: 'Before #77',
		sun: null,
		fill: null,
		rim: null,
		environment: { source: 'grey', gain: 1, intensity: 0.85 },
		shadows: null,
		toneMapping: false,
		exposure: 1,
		contrast: 1
	},
	a: {
		id: 'a',
		name: 'Sun with sky fill',
		sun: { intensity: 2.6, color: [1, 0.96, 0.9] },
		fill: { intensity: 0.5, color: [0.42, 0.5, 0.85] },
		rim: { intensity: 1, color: [0.75, 0.62, 1] },
		environment: { source: 'sky', gain: 5, intensity: 1 },
		shadows: { darkness: 0.25 },
		toneMapping: true,
		exposure: 1,
		contrast: 1.1
	},
	b: {
		id: 'b',
		name: 'Hard sun, black shadow',
		sun: { intensity: 3.4, color: [1, 0.97, 0.93] },
		fill: null,
		rim: null,
		environment: { source: 'sky', gain: 1.5, intensity: 1 },
		shadows: { darkness: 0 },
		toneMapping: true,
		exposure: 1,
		contrast: 1.25
	}
};

/** David's verdict on #87 (Decisions/0013). */
export const DEFAULT_LIGHTING: LightingId = 'a';

/** Reads `light=` from a URL query string; unknown or missing values fall back to the default. */
export function pickLighting(search: string): LightingLook {
	const value = new URLSearchParams(search).get('light')?.trim().toLowerCase();
	return value && Object.hasOwn(LIGHTINGS, value)
		? LIGHTINGS[value as LightingId]
		: LIGHTINGS[DEFAULT_LIGHTING];
}

export interface ShadowBudget {
	readonly mapSize: number;
	readonly cascades: number;
}

/**
 * How much shadow a device gets. Cascaded shadows need WebGL 2; without it the
 * game draws none rather than a single map stretched over 1.2 km of hull, and
 * low-power devices (devices/phone.ts isLowPower) get smaller maps and fewer cascades.
 */
export function shadowBudget(
	device: { readonly cascades: boolean; readonly lowPower: boolean },
	override: ShadowLevel | null = null
): ShadowBudget | null {
	if (!device.cascades || override === 'off') return null;
	const low = override ? override === 'low' : device.lowPower;
	return low ? { mapSize: 1024, cascades: 2 } : { mapSize: 2048, cascades: 3 };
}

export type ShadowLevel = 'off' | 'low' | 'high';

/**
 * `shadows=off|low|high` overrides the device guess. Nobody has timed shadows
 * on a real phone yet (#86 review), so this lets one be checked without a
 * rebuild. Missing or unknown values leave it to the device.
 */
export function pickShadows(search: string): ShadowLevel | null {
	const value = new URLSearchParams(search).get('shadows')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return value === 'off' || value === 'low' || value === 'high' ? value : null;
}

/**
 * Far edge of cascade `index` (0-based), in view depth, as Babylon's
 * CascadedShadowGenerator splits the range `near..far` (its `_splitFrustum`):
 * `lambda` blends a logarithmic split (1) with a uniform one (0).
 */
export function cascadeSplit(
	near: number,
	far: number,
	cascades: number,
	lambda: number,
	index: number
): number {
	const p = (index + 1) / cascades;
	const log = near * (far / near) ** p;
	const uniform = near + (far - near) * p;
	return lambda * (log - uniform) + uniform;
}

/** The split at canon size (#77, before #79): camera near 0.5 m, shadows to 2,600 m. */
const CANON_SPLIT = { near: 0.5, range: 2600, lambda: 0.9 } as const;

/**
 * The shadow range and split for the game's camera. The range and the near
 * plane both grew 5x with the SDF-1 (#79), and at the old lambda the first
 * cascade, the one the fighter sits in, grew with them: ~95 m to ~470 m on
 * desktop, a 5x coarser fighter shadow (#125 review). So lambda is solved for
 * the first cascade to end where it did at canon size, as near as a split can
 * get it: on two cascades even a pure log split (lambda 1) ends at ~180 m
 * against the canon ~162 m.
 */
export function shadowSplits(cascades: number): { near: number; range: number; lambda: number } {
	const near = CAMERA_NEAR;
	const range = shipLength(CANON_SPLIT.range);
	const target = cascadeSplit(CANON_SPLIT.near, CANON_SPLIT.range, cascades, CANON_SPLIT.lambda, 0);
	const log = cascadeSplit(near, range, cascades, 1, 0);
	const uniform = cascadeSplit(near, range, cascades, 0, 0);
	const lambda = Math.min(1, Math.max(0, (uniform - target) / (uniform - log)));
	return { near, range, lambda };
}
