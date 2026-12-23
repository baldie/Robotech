// What tunnel.test.ts and tunnel.sweep.test.ts share (#2713).
import { defaultGrazeTuning } from '../collision/graze';
import type { Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import {
	createMode,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from '../guardian/guardian';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { cityWorld, solidBoxes } from '../world/city';
import { createCityGraze } from './biome';
import { macrossCity } from './levels';
import { tunnelFloor, type Tunnel } from './tunnel';

/**
 * The road tunnel (#671): under the boulevard end to end, open to the street
 * only at its two mouths, every form in and out of it, the hold sealed
 * everywhere else (#295). A seeded sample here; the placement is cheap, so
 * the first few hundred seeds are checked for a tunnel at all.
 */
export const SEEDS = [2, 7];
export const cities = SEEDS.map((seed) => macrossCity(seed, { tunnel: true }));
export const tunnelOf = (i: number): Tunnel => cities[i]!.tunnel!;

/** Whether `b`, axis-aligned, holds (x, y, z). */
export const holds = (b: Box, x: number, y: number, z: number) =>
	Math.abs(b.orientation.y) < 1e-9 &&
	Math.abs(x - b.center.x) < b.half.x &&
	Math.abs(y - b.center.y) < b.half.y &&
	Math.abs(z - b.center.z) < b.half.z;

// ---- Walking in: Guardian and Battloid down the west ramp onto the tunnel's road ----

export const city = cities[0]!;
export const t = tunnelOf(0);
export const proxies = solidBoxes(cityWorld(city));
export const world: GuardianWorld = {
	graze: createCityGraze(city, defaultGrazeTuning),
	grazeRadius: defaultGrazeTuning.radius,
	ground: proxies,
	minSpeed: 40,
	floor: (x, z, y) => tunnelFloor(t, x, z, y)
};
export const forward: InputIntent = { pitch: -1, yaw: 0, roll: 0, throttle: 0, boost: false };
export const guardian = (): ModeState => ({
	...tapForm(createMode()),
	progress: 1,
	grounded: true
});
export const battloid = (): ModeState => ({ ...guardian(), form: 'battloid', stand: 1 });
/** Walks `intent` until `until` or `seconds`: the worst gap between soles and floor while grounded. */
export function stroll(
	tuning: GuardianTuning,
	m: ModeState,
	craft: FlightState,
	seconds: number,
	until: (c: FlightState) => boolean
) {
	const foot = m.stand > 0 ? tuning.battloid!.footHeight : tuning.footHeight;
	let worst = 0;
	for (let ms = 0; ms < seconds * 1000 && !until(craft); ms += STEP_MS) {
		({ mode: m, craft } = stepGuardian(m, craft, forward, STEP_MS, tuning, world));
		const floor = tunnelFloor(t, craft.position.x, craft.position.z, craft.position.y);
		if (m.grounded) worst = Math.max(worst, Math.abs(craft.position.y - foot - floor));
	}
	return { m, craft, worst, foot };
}
