// What spaceWreck.test.ts and spaceWreck.sweep.test.ts share (#2713).
import { add, cross, dot, length, scale, sub, type Vec3 } from './math';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { wreckPieces, wreckPose, type WreckPiece } from './spaceWreck';

export const { breach, wayIn } = NEW_SDF1_LAYOUT;
export const { center: C, normal: N, up: U } = breach;
export const SIDE = cross(N, U);
/** Half the VF-1's 14.8 m wingspan (Canon.md), and a metre to spare. */
export const FIGHTER = 8.5;
export const SETTLED = 30_000;

export const at = (p: WreckPiece, ms: number) => wreckPose(p, ms)!.position;
export const speed = (p: WreckPiece, ms: number) => length(sub(at(p, ms + 10), at(p, ms))) / 0.01;
export function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
	const d = sub(b, a);
	const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1)));
	return length(sub(p, add(a, scale(d, t))));
}
export const pieces = wreckPieces();
