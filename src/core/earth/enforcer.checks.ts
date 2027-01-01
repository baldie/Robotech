// What the Enforcer's tests share (#3426): a way to run one, and what it may not walk through.
import { footprintOf } from '../city/ruin';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { stepEnforcer, type EnforcerSenses, type EnforcerStep } from './enforcer';
import { toldOn } from './invidOrders';
import { grown } from './openGround';
import type { Scout, ScoutWorld } from './scout';

export type Watched = EnforcerStep & { readonly ms: number };

/** `s` for `seconds`, its quarry where `where` says (null: nobody it could see), feeling what `senses` has; `until` ends it. */
export function watch(
	s: Scout,
	w: ScoutWorld,
	seconds: number,
	where: (ms: number, s: Scout) => Vec3 | null,
	senses: (ms: number, s: Scout) => EnforcerSenses = () => ({}),
	until: (step: EnforcerStep) => boolean = () => false
): { s: Scout; steps: Watched[] } {
	const steps: Watched[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		const ms = t * STEP_MS;
		const position = where(ms, s);
		const quarry = position && { position, afoot: true };
		const step = stepEnforcer(toldOn(s, STEP_MS), quarry, w, STEP_MS, senses(ms, s));
		steps.push({ ...step, ms });
		s = step.scout;
		if (until(step)) break;
	}
	return { s, steps };
}

/** The house it stands in the walls of at `p`, its legs `by` either way: undefined for none. */
export const housed = ({ layout }: ScoutWorld, { x, z }: Vec3, by = 3): number | undefined => {
	const k = layout.buildings.findIndex((b) => {
		const r = grown(footprintOf(b), by);
		return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
	});
	return k < 0 ? undefined : k;
};

/** What is wrong with how it went about in `steps`, if anything: a house walked into, a leap, a turn as it fired, or a beam nobody was warned of. */
export function wrongs(w: ScoutWorld, steps: readonly Watched[]): string[] {
	const wrong: string[] = [];
	let lights: number[] = [];
	for (const { scout, lit, begins, ms } of steps) {
		const { position: p, before, heading, enforcer } = scout;
		// Flying (#4163), it is over them, and quicker.
		const flies = scout.flight?.phase === 'air';
		const house = housed(w, p, flies ? 0 : 3);
		const top = (k: number) => Math.max(...w.layout.buildings[k]!.parts.map((b) => b.y1));
		if (house !== undefined && !(flies && p.y > top(house)))
			wrong.push(`in house ${house} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
		if (Math.hypot(p.x - before.position.x, p.z - before.position.z) > (flies ? 0.16 : 0.12))
			wrong.push(`a leap at ${ms}`);
		if (lit) lights = lit === 1 ? [ms] : [...lights, ms];
		if (begins) {
			if (lights.length !== 3 || ms - lights[0]! < 1900) wrong.push(`no warning at ${ms}`);
			lights = [];
		}
		if (enforcer?.phase === 'beam' && heading !== before.heading) wrong.push(`turns at ${ms}`);
	}
	return [...new Set(wrong)].slice(0, 8);
}
