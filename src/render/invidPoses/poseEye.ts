// Where the pose viewer looks from (#4054): by how high the bodies stand, so a Scout and an
// Enforcer fill the same share of the picture close to, and are both a street away from it.
import { shotView } from '../../core/camera/shotCam';
import type { ChaseView } from '../../core/camera/chase';
import type { Vec3 } from '../../core/math';
import type { PoseMoment } from './poseTape';
import type { PoseView } from './poseLink';

/** `off`: times their height, or `far` metres if that is more. `round`: from dead ahead of them, radians. */
const EYES: Readonly<Record<PoseView, { off: number; far: number; round: number; down: number }>> =
	{
		close: { off: 2.6, far: 0, round: 0.65, down: -0.14 },
		front: { off: 2.6, far: 0, round: 0, down: -0.08 },
		side: { off: 2.8, far: 0, round: Math.PI / 2, down: -0.06 },
		// A person's look down a street at them.
		street: { off: 0, far: 36, round: 0.3, down: -0.03 }
	};

/** Round the one it keeps to (m): what is near it is in the picture too. */
const ROUND = 3;

/** The middle of those there are, and how far the furthest is from it on plan; or the one it keeps to. */
function middle({ invid, follow }: PoseMoment): { at: Vec3; wide: number } | null {
	if (!invid.length) return null;
	const one = invid.find((s) => s.id === follow);
	if (one) return { at: one.position, wide: ROUND };
	const mean = (of: (p: Vec3) => number) =>
		invid.reduce((sum, s) => sum + of(s.position), 0) / invid.length;
	const at = { x: mean((p) => p.x), y: mean((p) => p.y), z: mean((p) => p.z) };
	const wide = Math.max(...invid.map(({ position: p }) => Math.hypot(p.x - at.x, p.z - at.z)));
	return { at, wide };
}

/** The eye for `now`, its bodies `high` and facing `heading` as they began; null with nobody there. */
export function poseEye(
	now: PoseMoment,
	view: PoseView,
	high: number,
	heading: number
): ChaseView | null {
	const mid = middle(now);
	if (!mid) return null;
	const { off, far, round, down } = EYES[view];
	const dist = Math.max(off * high, far) + mid.wide * (far ? 0.5 : 1.7);
	const at = { ...mid.at, y: mid.at.y + high * 0.5 };
	return shotView({ yaw: heading + Math.PI + round, pitch: down, dist }, at);
}
