/**
 * Every blow that hurts an Invid, and where on it (#4333): what the debris off it is thrown
 * from. `applyHit` is the one place they are hurt, whatever by, so it marks the blow on whom
 * it lands (`Scout.chips`); the end of the step takes the marks off and tells them. A miss,
 * or a blow its shields or its shell stop whole, marks nothing.
 *
 * Engine-free. Nothing in the rules reads any of it.
 */
import { nearestOn } from '../collision/proxy';
import { length, scale, sub, type Vec3 } from '../math';
import type { RunStep } from '../run';
import { scoutBody, type Scout } from './scout';
import type { InvidKind } from './tremors';

/** Where on its body a blow landed, and the way out from there (a unit vector). */
export interface Chip {
	readonly at: Vec3;
	readonly out: Vec3;
}
export interface InvidStruck extends Chip {
	readonly who: InvidKind;
}

/** A blow on `s`: at `at` if that is known, else on the side of it nearest `from`, else its middle. */
export function chipOf(s: Scout, at: Vec3 | undefined, from: Vec3 | null | undefined): Chip {
	const body = scoutBody(s);
	const on = at ?? (from ? nearestOn(body, from) : body.center);
	const off = sub(on, body.center);
	const far = length(off);
	return { at: on, out: far > 1e-3 ? scale(off, 1 / far) : { x: 0, y: 1, z: 0 } };
}

/** `step` with the blows its Invid took in it told, and off their records. */
export function struckTold(step: RunStep): RunStep {
	const { scouts } = step.run;
	if (!scouts?.some((s) => s.chips)) return step;
	const invidStruck = scouts.flatMap((s) =>
		(s.chips ?? []).map((c): InvidStruck => ({ who: s.kind ?? 'scout', ...c }))
	);
	const bare = scouts.map((s) => {
		if (!s.chips) return s;
		const { chips: _, ...rest } = s;
		void _;
		return rest;
	});
	return { ...step, run: { ...step.run, scouts: bare }, invidStruck };
}
