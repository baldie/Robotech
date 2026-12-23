// What passage.test.ts and passage.sweep.test.ts share (#2713).
import { defaultGrazeTuning } from '../collision/graze';
import { citySim } from '../city/simCity';
import type { SpacyHangar } from '../city/spacyHangar';
import type { SpacyPassage } from '../city/spacyPassage';
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { type SpacyLift } from './lift';
import { stepPassage } from './passage';

export let cached: readonly SpacyHangar[] | null = null;
export function hangars(): readonly SpacyHangar[] {
	cached ??=
		citySim('?cityseed=5', 5, { lowPower: false, graze: defaultGrazeTuning }).layout.spacyHangars ??
		[];
	return cached;
}
export const passageOf = (h: SpacyHangar | undefined) =>
	(h as { passage?: SpacyPassage | null } | undefined)?.passage ?? null;

/** Steps `n` ticks with the pilot at `at` (null: in the machine). */
export function run(lift: SpacyLift, at: Vec3 | null, n: number): SpacyLift {
	let l = lift;
	for (let i = 0; i < n; i++) l = stepPassage(hangars(), l, at, STEP_MS);
	return l;
}
export const ticks = (ms: number) => Math.ceil(ms / STEP_MS) + 1;

/** A point in the room before the door, `back` metres in from it. */
export function before(p: SpacyPassage, back: number): Vec3 {
	return { x: p.door.at.x - p.door.out[0] * back, y: p.top, z: p.door.at.z - p.door.out[1] * back };
}
/** A point in the corridor past the door, `on` metres out. */
export function past(p: SpacyPassage, on: number): Vec3 {
	return { x: p.door.at.x + p.door.out[0] * on, y: p.top, z: p.door.at.z + p.door.out[1] * on };
}
