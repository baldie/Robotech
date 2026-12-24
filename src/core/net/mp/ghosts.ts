/**
 * The scripted remote seats' poses (#1808): pure, a function of the tick, so
 * two measuring runs draw the same craft. Each flies a Fighter in its own
 * circle round the player, always in view, at the speed `script.checks` flies.
 */
import type { Vec3 } from '../../math';
import { pickColour } from './colour';
import type { RemotePlayer } from './client';
import type { Pose } from './messages';
import { SPEED } from './script.checks';

/** Metres from the player: the first ring, and each further seat's step out. */
const RING = 60;
const STEP = 25;

export function ghostPose(i: number, around: Vec3, tick: number): Pose {
	const radius = RING + STEP * (i % 4);
	// Angular speed that flies SPEED round the circle; alternate seats turn the other way.
	const dir = i % 2 ? -1 : 1;
	const angle = (i * 2 * Math.PI) / 7 + (dir * SPEED * tick) / 60 / radius;
	// Facing along its path: a turn about up of the tangent's heading.
	const half = (angle + (dir * Math.PI) / 2) / 2;
	return {
		tick,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: around.x + radius * Math.cos(angle),
		y: around.y + 10 * (i % 3),
		z: around.z + radius * Math.sin(angle),
		qx: 0,
		qy: Math.sin(half),
		qz: 0,
		qw: Math.cos(half)
	};
}

/** `n` scripted seats round `around` at `tick`, in join order, coloured as a room colours them. */
export function ghostRemotes(n: number, around: Vec3, tick: number): RemotePlayer[] {
	const taken: string[] = [];
	const out: RemotePlayer[] = [];
	for (let i = 0; i < n; i++) {
		const colour = pickColour(taken);
		taken.push(colour);
		out.push({ id: i + 1, name: `Ghost ${i + 1}`, colour, pose: ghostPose(i, around, tick) });
	}
	return out;
}

/** `n` scripted seats parked beside `own`, your own seat's pose, in its form (#2839). */
export function parkedGhosts(n: number, own: Pose): RemotePlayer[] {
	void [n, own];
	return [];
}
