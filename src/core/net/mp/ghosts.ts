/**
 * The scripted remote seats' poses (#1808): pure, a function of the tick, so
 * two measuring runs draw the same craft. Each flies a Fighter in its own
 * circle round the player, always in view, at the speed `script.checks` flies.
 */
import { rotateVector, type Vec3 } from '../../math';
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

/** `n` seats in join order, coloured as a room colours them, each at `poseOf` its place. */
function seats(n: number, poseOf: (i: number) => Pose): RemotePlayer[] {
	const taken: string[] = [];
	const out: RemotePlayer[] = [];
	for (let i = 0; i < n; i++) {
		const colour = pickColour(taken);
		taken.push(colour);
		out.push({ id: i + 1, name: `Ghost ${i + 1}`, colour, pose: poseOf(i) });
	}
	return out;
}

/** `seats` with the first of them stalled (#3049, `?mpghoststall=on`, debug). */
export function firstStalled(seats: readonly RemotePlayer[]): readonly RemotePlayer[] {
	return seats.map((s, i) => (i ? s : { ...s, stalled: true }));
}

/** `n` scripted seats flying round `around` at `tick`. */
export function ghostRemotes(n: number, around: Vec3, tick: number): RemotePlayer[] {
	return seats(n, (i) => ghostPose(i, around, tick));
}

/** Metres between two parked craft's middles: a Fighter's span (14.8 m with its wings out) and a gap. */
const BESIDE = 17;

/**
 * `n` scripted seats parked beside `own`, your own seat's pose (#2839): in its
 * form, partway through a transform too, facing its way; off the right wing,
 * then the left, then further out.
 */
export function parkedGhosts(n: number, own: Pose): RemotePlayer[] {
	const facing = { x: own.qx, y: own.qy, z: own.qz, w: own.qw };
	const right = rotateVector(facing, { x: 1, y: 0, z: 0 });
	return seats(n, (i) => {
		const off = BESIDE * (Math.floor(i / 2) + 1) * (i % 2 ? -1 : 1);
		const beside = (at: Vec3) => ({
			x: at.x + right.x * off,
			y: at.y + right.y * off,
			z: at.z + right.z * off
		});
		// The Veritech they left stands as far from yours (#3038).
		const parked = own.parked && { ...own.parked, ...beside(own.parked) };
		return { ...own, ...beside(own), ...(parked && { parked }) };
	});
}
