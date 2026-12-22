import { rotateVector } from '../math';
import type { Box } from './proxy';

/**
 * A box's reach along the world axes, and its yaw's cosine and sine when it
 * is turned about +y only (#795). The ground queries (gear heightAbove, the
 * Guardian's footWalls) asked this of every box in the city on every call,
 * three allocating rotations a box; worked out once a box now, with the very
 * same arithmetic, so every answer is bit for bit the one before. A box whose
 * size or turn changes (a building brought down, #454) is worked out again.
 */
export interface Reach {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Turned about +y only: cos and sin of its yaw, as heightAbove takes them; else null. */
	readonly yaw: { readonly cos: number; readonly sin: number } | null;
}

interface Entry extends Reach {
	readonly key: readonly number[];
}

const cache = new WeakMap<Box, Entry>();

function keyOf(b: Box): number[] {
	const { half: h, orientation: q } = b;
	return [h.x, h.y, h.z, q.x, q.y, q.z, q.w];
}

export function reachOf(b: Box): Reach {
	const hit = cache.get(b);
	if (hit) {
		const { half: h, orientation: q } = b;
		const k = hit.key;
		if (
			k[0] === h.x &&
			k[1] === h.y &&
			k[2] === h.z &&
			k[3] === q.x &&
			k[4] === q.y &&
			k[5] === q.z &&
			k[6] === q.w
		)
			return hit;
	}
	const along = (axis: { x: number; y: number; z: number }) => {
		const v = rotateVector(b.orientation, axis);
		return { x: Math.abs(v.x), y: Math.abs(v.y), z: Math.abs(v.z) };
	};
	const ax = along({ x: b.half.x, y: 0, z: 0 });
	const ay = along({ x: 0, y: b.half.y, z: 0 });
	const az = along({ x: 0, y: 0, z: b.half.z });
	const q = b.orientation;
	let yaw: Reach['yaw'] = null;
	if (Math.abs(q.x) < 1e-9 && Math.abs(q.z) < 1e-9) {
		const turn = 2 * Math.atan2(q.y, q.w);
		yaw = { cos: Math.cos(turn), sin: Math.sin(turn) };
	}
	const entry: Entry = {
		x: ax.x + ay.x + az.x,
		y: ax.y + ay.y + az.y,
		z: ax.z + ay.z + az.z,
		yaw,
		key: keyOf(b)
	};
	cache.set(b, entry);
	return entry;
}
