/**
 * Afterburner plumes (#78): how thrust becomes plume length, brightness and
 * thrust (shock) diamonds. Engine-free; src/render/exhaust draws what this says.
 *
 * Lengths, sizes and offsets are in nozzle radii, so one rule serves a 0.42 m
 * FAST pack booster and a 0.65 m foot vernier alike.
 */
import { CRAFTS, type CraftId } from '../craft';
import { approach, clamp, smoothstep } from '../math';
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
	/**
	 * The `foot` nozzles' length at full thrust, in nozzle radii, if not
	 * `length`: a foe's feet (#785) flare as long as the player's (#398).
	 */
	readonly footLength?: number;
	/** The `foot` nozzles' colours, if not this plume's (#785). */
	readonly foot?: Pick<CraftPlume, 'core' | 'edge' | 'diamond'>;
}

/** The afterburners of every craft in the game, by craft id. */
export type BurnerLook = Readonly<Record<CraftId, CraftPlume>>;

/** Diamond billboards per nozzle the renderer allocates; a plume uses up to this many. */
export const DIAMOND_SLOTS = 6;
/** Thrust with boost held. The throttle alone tops out below it. */
export const BOOST_THRUST = 1;
const THROTTLE_THRUST = 0.75;

/** Each craft's own plume, from the craft table. */
export const BURNER = Object.fromEntries(
	Object.entries(CRAFTS).map(([id, craft]) => [id, craft.plume])
) as BurnerLook;

/** `?burner=off` draws no afterburners, a debug switch; anything else draws them. */
export function pickBurner(search: string): BurnerLook | null {
	const value = new URLSearchParams(search).get('burner')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return value === 'off' ? null : BURNER;
}

/** Engine demand, 0-1: the throttle runs up to 0.75 and boost takes it to 1. */
export function thrustTarget(throttle: number, boost: boolean): number {
	if (boost) return BOOST_THRUST;
	return clamp(throttle, 0, 1) * THROTTLE_THRUST;
}

/** Seconds for the plume (and the engine sound) to spool toward a new thrust. */
export const SPOOL_SECONDS = 0.18;

/** Eases thrust toward its target with time constant `tau` seconds, so the plume spools rather than snaps. */
export function stepThrust(current: number, target: number, dtMs: number, tau: number): number {
	return approach(current, target, dtMs, tau);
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

/**
 * How hard the boost-only nozzles burn at craft thrust `thrust`, 0-1: dark on
 * the throttle alone, lit as boost takes thrust past it. The afterburner sound
 * (#92) follows this too, so what you see and what you hear agree.
 */
export function afterburnerLevel(thrust: number): number {
	const t = clamp(thrust, 0, 1);
	return t * smoothstep(THROTTLE_THRUST + 0.03, BOOST_THRUST, t);
}

/** How hard a nozzle in `group` burns at craft thrust `thrust`. */
function groupThrust(thrust: number, group: NozzleGroup): number {
	if (group === 'boost') return afterburnerLevel(thrust);
	if (group === 'vernier') return thrust * 0.55;
	if (group === 'foot') return thrust;
	return thrust;
}

/** The plume a nozzle in `group` shows at craft thrust `thrust` (0-1). */
export function plumeShape(thrust: number, group: NozzleGroup, plume: CraftPlume): PlumeShape {
	const e = clamp(groupThrust(thrust, group), 0, 1);
	// Plumes grow out of nothing from zero thrust (#398, #2097), so at 0% throttle
	// (a landed Fighter, a parked Guardian, or an idle craft) no flame or glow shows.
	const idle = group === 'boost' || group === 'foot' ? 0 : 0.15;
	const fade = group === 'boost' ? 1 : smoothstep(0.001, 0.12, e);
	const lit = e > 0 && fade > 0;
	const full = group === 'foot' ? (plume.footLength ?? plume.length) : plume.length;
	const length = lit ? full * (0.25 + 0.75 * e) * fade : 0;
	const brightness = lit ? (idle + (1 - idle) * e) * fade : 0;
	const glow = lit ? (0.3 + 0.7 * e) * fade : 0;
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
