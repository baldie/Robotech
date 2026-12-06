/**
 * Afterburner plumes (#78): how thrust becomes plume length, brightness and
 * thrust (shock) diamonds. Engine-free; src/render/exhaust draws what this says.
 *
 * Lengths, sizes and offsets are in nozzle radii, so one rule serves a 0.42 m
 * FAST pack booster and a 0.65 m foot vernier alike.
 */
import type { NozzleGroup } from './nozzles';

/** Rough RGB, 0-1, for the shaders. */
export type Rgb = readonly [number, number, number];

/** How one craft's exhaust looks. */
export interface CraftPlume {
	/** The white-hot centre at the nozzle. */
	readonly core: Rgb;
	/** The plume body, away from the core. */
	readonly edge: Rgb;
	/** The diamonds' colour. */
	readonly diamond: Rgb;
	/** Diamonds at full boost; 0 for none. At most DIAMOND_SLOTS. */
	readonly diamonds: number;
	/** Plume length at full boost, in nozzle radii. */
	readonly length: number;
	/** Plume width at the nozzle, in nozzle radii. */
	readonly width: number;
}

export type BurnerId = 'a' | 'b';

export interface BurnerLook {
	readonly id: BurnerId;
	readonly name: string;
	/** Draw the screen-space heat shimmer where the device can afford it. */
	readonly shimmer: boolean;
	/** Hard-edged, flat cel shapes instead of soft additive glows. */
	readonly cel: boolean;
	readonly veritech: CraftPlume;
	readonly quadrono: CraftPlume;
}

/** Diamond billboards per nozzle the renderer allocates; looks use up to this many. */
export const DIAMOND_SLOTS = 6;
/** Thrust with boost held. The throttle alone tops out below it. */
export const BOOST_THRUST = 1;
const THROTTLE_THRUST = 0.75;

/*
 * Taste call (taste:colour-lighting, card on #78). Canon.md records what the
 * sources give and what they do not: colour is not documented for either
 * craft, so both palettes are guesses. The Veritech burns like the jet it is,
 * a white-gold core with pale blue diamonds. The Female Power Armor is not a
 * jet (Canon.md): its thrusters are drawn as short, wide, cool flares with a
 * single weak cell rather than a long diamond train.
 */
const VERITECH_SOFT: CraftPlume = {
	core: [1, 0.93, 0.78],
	edge: [1, 0.5, 0.18],
	diamond: [0.7, 0.85, 1],
	diamonds: 5,
	length: 15,
	width: 1.1
};
const QUADRONO_SOFT: CraftPlume = {
	core: [0.92, 0.97, 1],
	edge: [0.35, 0.6, 1],
	diamond: [0.75, 0.9, 1],
	diamonds: 1,
	length: 10,
	width: 1.4
};

export const BURNERS: Readonly<Record<BurnerId, BurnerLook>> = {
	a: {
		id: 'a',
		name: 'Soft glow, diamonds, shimmer',
		shimmer: true,
		cel: false,
		veritech: VERITECH_SOFT,
		quadrono: QUADRONO_SOFT
	},
	b: {
		id: 'b',
		name: 'Flat cel flame, no shimmer',
		shimmer: false,
		cel: true,
		veritech: { ...VERITECH_SOFT, diamonds: 3, length: 12, edge: [1, 0.62, 0.2] },
		quadrono: { ...QUADRONO_SOFT, length: 8 }
	}
};

/** The guess that ships until David answers the card on #78. */
export const DEFAULT_BURNER: BurnerId = 'a';

/** Reads `burner=a|b|off`; `off` draws no afterburners, anything else unknown gets the default. */
export function pickBurner(search: string): BurnerLook | null {
	const value = new URLSearchParams(search).get('burner')?.trim().toLowerCase();
	if (value === 'off') return null;
	return value && Object.hasOwn(BURNERS, value)
		? BURNERS[value as BurnerId]
		: BURNERS[DEFAULT_BURNER];
}

/** Engine demand, 0-1: the throttle runs up to 0.75 and boost takes it to 1. */
export function thrustTarget(throttle: number, boost: boolean): number {
	if (boost) return BOOST_THRUST;
	return Math.max(0, Math.min(1, throttle)) * THROTTLE_THRUST;
}

/** Seconds for the plume (and the engine sound) to spool toward a new thrust. */
export const SPOOL_SECONDS = 0.18;

/** Eases thrust toward its target with time constant `tau` seconds, so the plume spools rather than snaps. */
export function stepThrust(current: number, target: number, dtMs: number, tau: number): number {
	const blend = tau > 0 ? -Math.expm1(-dtMs / 1000 / tau) : 1;
	return current + (target - current) * blend;
}

export interface Diamond {
	/** Distance from the exit plane along the thrust axis, radii. */
	readonly offset: number;
	/** Billboard half-size, radii. */
	readonly size: number;
	/** 0 is an unused slot. */
	readonly brightness: number;
}

export interface PlumeShape {
	/** Plume body length, radii. */
	readonly length: number;
	/** Plume body half-width at the nozzle, radii. */
	readonly width: number;
	/** Plume body brightness, 0-1. */
	readonly brightness: number;
	/** The glow sprite over the exit, 0-1. */
	readonly glow: number;
	/** Always DIAMOND_SLOTS long; unused slots have brightness 0. */
	readonly diamonds: readonly Diamond[];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

/**
 * How hard the boost-only nozzles burn at craft thrust `thrust`, 0-1: dark on
 * the throttle alone, lit as boost takes thrust past it. The afterburner sound
 * (#92) follows this too, so what you see and what you hear agree.
 */
export function afterburnerLevel(thrust: number): number {
	const t = Math.max(0, Math.min(1, thrust));
	return t * smoothstep(THROTTLE_THRUST + 0.03, BOOST_THRUST, t);
}

/** How hard a nozzle in `group` burns at craft thrust `thrust`. */
function groupThrust(thrust: number, group: NozzleGroup): number {
	if (group === 'boost') return afterburnerLevel(thrust);
	if (group === 'vernier') return thrust * 0.55;
	return thrust;
}

/** The plume a nozzle in `group` shows at craft thrust `thrust` (0-1). */
export function plumeShape(thrust: number, group: NozzleGroup, plume: CraftPlume): PlumeShape {
	const e = Math.max(0, Math.min(1, groupThrust(thrust, group)));
	// Main engines and verniers keep a pilot glow at idle; boosters go dark.
	const idle = group === 'boost' ? 0 : 0.15;
	const lit = e > 0 || idle > 0;
	const length = lit ? plume.length * (0.25 + 0.75 * e) : 0;
	const brightness = lit ? idle + (1 - idle) * e : 0;
	const glow = lit ? 0.3 + 0.7 * e : 0;
	const count = Math.min(DIAMOND_SLOTS, Math.round(plume.diamonds * smoothstep(0.2, 1, e)));
	// Shock cells spread out as the exit pressure rises.
	const spacing = 1.2 + 1.3 * e;
	const diamonds: Diamond[] = [];
	for (let i = 0; i < DIAMOND_SLOTS; i++) {
		const offset = spacing * (i + 0.8);
		const on = i < count && offset < 0.9 * length;
		diamonds.push(
			on
				? {
						offset,
						size: (0.85 - 0.07 * i) * (0.7 + 0.3 * e),
						brightness: brightness * 0.9 * (1 - i / (count + 1))
					}
				: { offset: 0, size: 0, brightness: 0 }
		);
	}
	return { length, width: plume.width * (0.75 + 0.25 * e), brightness, glow, diamonds };
}
