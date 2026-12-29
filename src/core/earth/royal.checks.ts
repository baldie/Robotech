// What the Royal Command Battloid's tests share (#3432): a way to run one, and what is wrong with how it got about.
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { toldOn } from './invidOrders';
import { openGroundOf } from './openGround';
import {
	HUES,
	ROYAL,
	royalAt,
	stepRoyal,
	type RoyalHue,
	type RoyalSenses,
	type RoyalStep
} from './royal';
import type { Scout, ScoutQuarry, ScoutWorld } from './scout';
import { apart, at, townOf } from './scout.checks';
import { skyOf } from './scoutFly';

export type Watched = RoyalStep & { readonly ms: number; readonly quarry: Vec3 | null };

/** `s` for `seconds`, its quarry where `where` says (null: nobody); `until` ends it. */
export function watch(
	s: Scout,
	w: ScoutWorld,
	seconds: number,
	where: (ms: number, s: Scout) => Vec3 | null,
	senses: (ms: number, s: Scout) => RoyalSenses = () => ({}),
	until: (step: Watched) => boolean = () => false
): { s: Scout; steps: Watched[] } {
	const steps: Watched[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		const ms = t * STEP_MS;
		const quarry = where(ms, s);
		const q: ScoutQuarry | null = quarry && { position: quarry, afoot: true, facing: 0 };
		const step = { ...stepRoyal(toldOn(s, STEP_MS), q, w, STEP_MS, senses(ms, s)), ms, quarry };
		steps.push(step);
		s = step.scout;
		if (until(step)) break;
	}
	return { s, steps };
}

/** Whether it let anything go, or began to. */
export const attacks = (s: Pick<Watched, 'fires' | 'launches' | 'scout'>): boolean =>
	!!s.fires || !!s.launches || (!!s.scout.royal?.act && s.scout.royal.act.kind !== 'guard');

/** What is wrong with where it was in `steps`, if anything: in something, under the ground, or a leap. */
export function strayed(w: ScoutWorld, steps: readonly Watched[]): string[] {
	const ground = openGroundOf(w.layout, w.world);
	// By its own middle, less a hand's breadth: whatever it says it keeps clear of.
	const sky = skyOf(w.layout, w.world, undefined, ROYAL.reach - 0.3);
	const wrong: string[] = [];
	for (const { scout, ms } of steps) {
		const { position: p, before } = scout;
		const say = (what: string) =>
			wrong.push(
				`${what} at ${ms.toFixed(0)}: ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`
			);
		if (p.y < ground.height(p.x, p.z) - 1e-3) say('under the ground');
		else if (sky.over(p, p) > p.y + 0.61) say('in something');
		const far = Math.hypot(apart(p, before.position), p.y - before.position.y);
		if (far > ((ROYAL.speed.hunts * HUES.green.quick + ROYAL.climb) * STEP_MS) / 1000 + 1e-3)
			say('a leap');
	}
	return wrong;
}

/** One in town `seed` for `minutes`, after somebody who shows up here and there and is gone again: what was wrong, how far it got, and how often it landed and took off. */
export function roved(seed: number, minutes: number, hue: RoyalHue = 'pink') {
	const { world } = townOf(seed);
	const rnd = seeded(seed);
	const spot = () => at((rnd() * 2 - 1) * 200, (rnd() * 2 - 1) * 120);
	let there = spot();
	let since = 0;
	const { steps } = watch(
		royalAt(world, { x: 60, z: 40 }, 0, 1, undefined, hue),
		world,
		minutes * 60,
		(ms) => {
			if (ms - since > 26_000) [there, since] = [spot(), ms];
			// Half the time there is nobody.
			return ms - since < 13_000 ? there : null;
		}
	);
	let stuck = 0;
	let still = 0;
	let hung = 0;
	let landing = 0;
	for (const { scout: s } of steps) {
		const goal = s.royal!.goal;
		// Letting anything go it hangs still, and means to.
		const lets = s.royal!.act && s.royal!.act.kind !== 'guard';
		const wants = goal && !lets && s.royal!.phase !== 'ground' && apart(goal, s.position) > 3;
		const moved =
			apart(s.position, s.before.position) + Math.abs(s.position.y - s.before.position.y);
		still = wants && moved < 0.002 ? still + STEP_MS : 0;
		stuck = Math.max(stuck, still);
		// Already over its landing spot without descending, it should not hang there (#3772).
		const overSpot =
			s.royal!.phase === 'lands' &&
			!!goal &&
			apart(goal, s.position) <= 3 &&
			s.before.position.y - s.position.y < 0.05;
		landing = overSpot ? landing + STEP_MS : 0;
		hung = Math.max(hung, landing);
	}
	const phases = steps.map(({ scout }) => scout.royal!.phase);
	const times = (what: string) => phases.filter((p, k) => p === what && phases[k - 1] !== what);
	return {
		wrong: strayed(world, steps),
		stuck,
		hung,
		landed: steps.filter((s) => s.touched).length,
		left: times('lifts').length,
		gone: steps.reduce((d, { scout: s }) => d + apart(s.position, s.before.position), 0)
	};
}
