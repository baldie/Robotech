/**
 * The fighter's collision shape (#721): a dozen balls that hug the VF-1, in
 * place of the 7 m sphere every form shared.
 *
 * The sphere was sized to the span (core/collision/graze GrazeTuning.radius),
 * so it reached 7 m above and below a craft whose fins stand 2.6 m over its
 * centre: flying level under a footbridge or a road bridge, the shield lit
 * with 4.4 m of air between the fins and the deck. These balls were fitted to
 * the model the fighter flies (`public/assets/vermillion/slice`, 307,444
 * vertices, turned into the flight frame as core/craft.ts turns it):
 *
 *   mesh   x -6.54..6.54  y -2.59..2.59  z -7.11..7.12
 *   balls  x -6.70..6.70  y -2.80..2.80  z -7.40..7.20
 *
 * Its vertices lie inside the balls but for 2% of them, none more than 0.4 m
 * out (the old sphere left the wingtips 0.9 m out). Re-fit if the model changes.
 *
 * Only the fighter flies in it. Guardian and Battloid keep the sphere: it
 * rides above their legs (core/guardian/guardian.ts), and nothing measured
 * there is wrong. `?fighterbox=old` puts the fighter back in the sphere.
 */
import type { Ball, Shape } from './proxy';

/** One ball, and its mirror across the fighter's centre line when it sits off it. */
function pair(x: number, y: number, z: number, radius: number): Ball[] {
	const ball = (x: number): Ball => ({ at: { x, y, z }, radius });
	return x === 0 ? [ball(0)] : [ball(x), ball(-x)];
}

export const FIGHTER_SHAPE: Shape = [
	// The nose.
	...pair(0, -0.1, 5, 2.2),
	// The fuselage, the FAST packs and the fins over it, front to back.
	...pair(0, 0, 2, 2.8),
	...pair(0, 0, -1, 2.8),
	...pair(0, 0, -3.6, 2.8),
	// The engines' nozzles.
	...pair(1.2, -0.8, -5.8, 1.6),
	// Each wing: its root, its middle, its tip.
	...pair(3.2, 0.3, -0.9, 1.6),
	...pair(4.4, 0.1, -3.3, 1.6),
	...pair(5.7, 0, -4.3, 1)
];

/** The fighter's shape, or null for the old sphere (`?fighterbox=old`, the kill switch). */
export function pickFighterShape(search: string): Shape | null {
	const raw = new URLSearchParams(search).get('fighterbox')?.trim().toLowerCase();
	return raw === 'old' ? null : FIGHTER_SHAPE;
}
