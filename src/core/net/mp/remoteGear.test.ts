/**
 * Another player's landing gear from their poses alone (#2501): core/gear's own
 * rules at the edges the whole flight (render/mp/remoteGear.test) passes over.
 */
import { describe, expect, it } from 'vitest';
import { levelAt } from '../../spare/takeoff';
import { createPoseTrack } from './interp';
import type { Pose } from './messages';
import { createRemoteGear, parkedGear } from './remoteGear';
import { line } from './script.checks';

const street = (p: { y: number }) => p.y;
const UP = { down: false, extension: 0 };
const DOWN = { down: true, extension: 1 };

/** Poses 3 ticks apart (20 a second) moving at `v` m/s from height `y`, the nose along +z. */
function flight(
	v: { y?: number; z: number },
	y: number,
	seconds: number,
	over: Partial<Pose> = {},
	from = 0,
	z0 = 0
): Pose[] {
	const q = levelAt(0);
	return Array.from({ length: Math.round(seconds * 20) }, (_, i) => ({
		...line(0, from + i * 3),
		x: 0,
		y: y + ((v.y ?? 0) * i) / 20,
		z: z0 + (v.z * i) / 20,
		qx: q.x,
		qy: q.y,
		qz: q.z,
		qw: q.w,
		...over
	}));
}
const play = (gear: ReturnType<typeof createRemoteGear>, poses: Pose[], height = street) =>
	poses.map((p) => gear.step(p, height)).at(-1)!;

describe("another player's gear from their poses (#2501)", () => {
	it('first seen in slow, low flight, it is down already, with no swing', () => {
		const gear = createRemoteGear();
		const poses = flight({ z: 50 }, 30, 1);
		gear.step(poses[0]!, street);
		expect(gear.step(poses[1]!, street)).toEqual(DOWN);
	});

	it('a fast pass skimming the street keeps it up (#2271)', () => {
		const gear = createRemoteGear();
		play(gear, flight({ z: 150, y: -35 }, 40, 1));
		expect(play(gear, flight({ z: 150 }, 5, 2, {}, 60, 150))).toEqual(UP);
		// And when it is first seen down there.
		expect(play(createRemoteGear(), flight({ z: 150 }, 5, 2))).toEqual(UP);
	});

	it('the sink is not airspeed: gear down at 80 stays down though it falls at 45', () => {
		// 80 along the nose and 45 down is 92 m/s in all, past the retract speed; its own page reads 80.
		const gear = createRemoteGear();
		play(gear, flight({ z: 50 }, 39, 1));
		expect(play(gear, flight({ z: 80, y: -45 }, 37, 0.65, {}, 60, 50))).toEqual(DOWN);
	});

	it('stopped, it is on its wheels whatever this page has under it', () => {
		const gone = () => Infinity;
		expect(play(createRemoteGear(), flight({ z: 0 }, 30, 1), gone)).toEqual(DOWN);
	});

	it('Guardian and Battloid carry none, parked or slow (#2345)', () => {
		const guardian = { form: 'guardian', progress: 1 } as const;
		expect(play(createRemoteGear(), flight({ z: 0 }, 4, 2, guardian))).toEqual(UP);
		expect(parkedGear({ ...guardian, stand: 0 })).toEqual(UP);
		expect(parkedGear({ form: 'battloid', progress: 1, stand: 1 })).toEqual(UP);
		expect(parkedGear({ form: 'fighter', progress: 0, stand: 0 })).toEqual(DOWN);
	});

	it('a stall, or ticks from before, moves nothing', () => {
		const gear = createRemoteGear();
		const poses = flight({ z: 50 }, 30, 1);
		play(gear, poses);
		expect(gear.step(poses.at(-1)!, street)).toEqual(DOWN);
		expect(gear.step(poses[0]!, street)).toEqual(DOWN);
	});

	it('a respawn is a cut: up in the air, down on the ground, no swing between', () => {
		const gear = createRemoteGear();
		play(gear, flight({ z: 150 }, 200, 1));
		const parked = flight({ z: 0 }, 3, 1, { x: 900 }, 60);
		expect(gear.step(parked[0]!, street)).toEqual(DOWN);
		expect(gear.step(parked[1]!, street)).toEqual(DOWN);
	});

	/** Flown at `v` from height `y`, then motionless where the run froze (#2564): its poses go on. */
	const frozen = (v: { y?: number; z: number }, y: number, seconds = 1): Pose[] => {
		const flown = flight(v, y, seconds);
		const end = flown.at(-1)!;
		return [...flown, ...flight({ z: 0 }, end.y, 3, {}, end.tick + 3, end.z)];
	};
	/** As the page draws them: a frame every 2 ticks, so some frames straddle the freeze. */
	const drawn = (poses: Pose[]): Pose[] => {
		const track = createPoseTrack();
		const out: Pose[] = [];
		for (let tick = 0; tick <= poses.at(-1)!.tick; tick += 2) {
			for (const p of poses) if (p.tick <= tick) track.push(p);
			const pose = track.sample((tick * 1000) / 60);
			if (pose) out.push(pose);
		}
		return out;
	};

	it('frozen in the air, it keeps its gear stowed (#2564)', () => {
		expect(play(createRemoteGear(), frozen({ z: 140 }, 200))).toEqual(UP);
		expect(play(createRemoteGear(), drawn(frozen({ z: 140 }, 200)))).toEqual(UP);
	});

	it('frozen in a fast pass low over the street, it keeps it stowed too (#2564)', () => {
		expect(play(createRemoteGear(), frozen({ z: 140 }, 30))).toEqual(UP);
		expect(play(createRemoteGear(), drawn(frozen({ z: 140 }, 30)))).toEqual(UP);
		expect(play(createRemoteGear(), drawn(frozen({ z: 140 }, 5)))).toEqual(UP);
	});

	it('frozen while the gear swings out, it stops there, as on its own page (#2564)', () => {
		// Down through 40 m at 60 m/s: the gear starts out, and has half its swing by the end.
		const { extension } = play(createRemoteGear(), drawn(frozen({ z: 60, y: -10 }, 48, 1.55)));
		expect(extension).toBeGreaterThan(0.2);
		expect(extension).toBeLessThan(0.8);
	});

	it('first seen already frozen in the air, it is stowed (#2564)', () => {
		expect(play(createRemoteGear(), flight({ z: 0 }, 200, 2))).toEqual(UP);
		// Low down too, by its bank: on its wheels it stands level.
		const banked = { qx: 0, qy: 0, qz: Math.sin(0.2), qw: Math.cos(0.2) };
		expect(play(createRemoteGear(), flight({ z: 0 }, 25, 2, banked))).toEqual(UP);
	});

	it('landed while this page looked away, it is down, not frozen (#2564)', () => {
		const gear = createRemoteGear();
		play(gear, flight({ z: 140 }, 200, 1));
		// Five seconds on, a few hundred metres off: stopped on the street.
		expect(play(gear, flight({ z: 0 }, 3, 1, {}, 360, 500))).toEqual(DOWN);
	});

	it('first seen waiting on a lift, the shaft open under it here, it is down (#2564)', () => {
		expect(play(createRemoteGear(), flight({ z: 0 }, 16.5, 1))).toEqual(DOWN);
	});
});
