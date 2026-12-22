/**
 * The learned minds in a city (#627, #835 slice 7, the plan's 2e-2): made
 * once a city from its layout, the query's window sight (#731), and the
 * street's alarm list, where the car alarms sound now (#430). The page's
 * city (render/city/biome) and a server's rules (core/net/cityRules) make
 * them here, so the two read the same alarms the same way.
 *
 * Type-only imports of the mind: its code and weights are a chunk loaded
 * late, and only with `?regultai=off` (core/mind/enabled `learnedDrives`),
 * so whoever loaded it hands it in as `LearnedCode`. Engine-free.
 */
import type { CitySim } from '../city/simCity';
import { windowSightEnabled } from '../city/windowSight';
import type { LearnedRules } from '../guide/roam';
import type { Vec3 } from '../math';
import { learnedDrives } from './enabled';
import type { createLearned } from './learned';
import type { Net } from './net';

/** The learned minds' code (#627): their net and how to make them, as their chunk loads it. */
export interface LearnedCode {
	readonly net: Net;
	readonly create: typeof createLearned;
}

/** Where the street's car alarms sound now: the learned minds' ears hear them (core/mind/learned). */
export type AlarmList = () => readonly { readonly at: Vec3 }[];

/** The city unbroken: no car dented, so no alarm sounds. */
export const NO_ALARMS: AlarmList = () => [];

const made = new WeakMap<CitySim, { code: LearnedCode; rules: LearnedRules }>();

/**
 * The learned minds for `sim`, once their code is in: one set a city, kept,
 * hearing `alarms`. Null without the code, or unless the mind drives a foe
 * (`?regultai=off`, and not `?learned=off`).
 */
export function cityLearned(
	sim: CitySim,
	code: LearnedCode | null,
	search: string,
	alarms: AlarmList = NO_ALARMS
): LearnedRules | null {
	if (!code || !learnedDrives(search)) return null;
	const had = made.get(sim);
	if (had?.code === code) return had.rules;
	const rules = code.create(code.net, sim.layout, alarms, windowSightEnabled(search));
	made.set(sim, { code, rules });
	return rules;
}
