/**
 * What the Scouts did in a step, one by one, for whoever listens (#3433): worked
 * out from their records before and after it, so whatever moved them (their own
 * minds, the opening's ride, a round, a pair of boots) is told the same way. It
 * changes nothing. The bigger Invid tell of themselves in `RunStep.scouts`.
 */
import { isDown } from '../combat/damage';
import type { Vec3 } from '../math';
import type { RunStep } from '../run';
import { SCOUT, type Scout } from './scout';

/**
 * `step`: a foot came down. `notice`: it has its quarry. `raise`: its claw starts
 * up; `swipe`: it starts down. `hurt`: hit, and still up. `down`: it went down.
 * `lift`: its thrust begins to swell. `land`: down out of the air, on its feet.
 * `lost`: it had its quarry, and now looks for it.
 */
export type InvidDeed =
	'step' | 'notice' | 'raise' | 'swipe' | 'hurt' | 'down' | 'lift' | 'land' | 'lost';

export interface InvidAct {
	readonly id: number;
	readonly what: InvidDeed;
	readonly at: Vec3;
}

const strides = (s: Scout) => Math.floor(s.walked / SCOUT.stride);

function deeds(was: Scout, now: Scout): InvidDeed[] {
	// It says so once, as `RunStep.scouts.down` does.
	if (isDown(now.health)) return now.fell && !was.fell ? ['down'] : [];
	const out: InvidDeed[] = [];
	const phase = now.claw?.phase;
	const began = was.claw?.phase !== phase;
	if (began && phase === 'raise') out.push('raise');
	if (began && phase === 'swipe') out.push('swipe');
	if (now.health.left < was.health.left) out.push('hurt');
	const [had, has] = [was.alert.state, now.alert.state];
	if (has === 'spotted' && had !== 'spotted') out.push('notice');
	if (had === 'spotted' && has !== 'spotted') out.push('lost');
	if (now.flight?.phase === 'swell' && !was.flight) out.push('lift');
	const aloft = now.flight?.phase === 'air';
	if (was.flight?.phase === 'air' && !aloft) out.push('land');
	else if (!aloft && strides(now) > strides(was)) out.push('step');
	return out;
}

export function invidActs(
	was: readonly Scout[] | undefined,
	now: readonly Scout[] | undefined
): InvidAct[] {
	if (!was || !now || was === now) return [];
	return now.flatMap((s, k) => {
		if (s.kind) return [];
		// They keep their places in the list but for those that come or go.
		const before = was[k]?.id === s.id ? was[k] : was.find((o) => o.id === s.id);
		if (!before || before === s) return [];
		return deeds(before, s).map((what) => ({
			id: s.id,
			what,
			at: what === 'down' ? before.position : s.position
		}));
	});
}

/** `step`, from `was`, with what the Scouts did in it. */
export function acted(was: readonly Scout[] | undefined, step: RunStep): RunStep {
	const acts = invidActs(was, step.run.scouts);
	return acts.length ? { ...step, invidActs: acts } : step;
}
