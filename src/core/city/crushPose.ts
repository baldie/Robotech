/**
 * `?shotcrush=<where>` (#1335, capture and test only; `sim`): a stomp landed
 * on the street on the run's first step, for `npm run shot`, by the same hit a
 * Battloid's foot lands (core/city/breakables `Breakables.hit`, 'stomp'): the
 * cars in its reach are wrecked, their glass broken, wheels gone and bodies
 * charcoal, and from there they settle on the steps' clock as ever.
 *
 * - `<where>`: `near`, at the pilot's feet, else the craft; or `<x>:<z>` on plan.
 *
 * Engine-free.
 */
import type { Vec3 } from '../math';

export type ShotCrush = 'near' | { readonly x: number; readonly z: number };

export function pickShotCrush(search: string): ShotCrush | null {
	const raw = new URLSearchParams(search).get('shotcrush')?.trim().toLowerCase();
	if (!raw) return null;
	if (raw === 'near') return 'near';
	const [x, z, ...rest] = raw.split(':').map(Number);
	if (rest.length || !Number.isFinite(x) || !Number.isFinite(z)) return null;
	return { x: x!, z: z! };
}

/** Where the stomp lands: on the street (y 0) under the spot asked, or under `near`. */
export function crushAt(crush: ShotCrush, near: Vec3): Vec3 {
	return crush === 'near' ? { x: near.x, y: 0, z: near.z } : { x: crush.x, y: 0, z: crush.z };
}
