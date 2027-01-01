// Another player's pilot on foot slid across the ground (#2348): the remote
// pilot was drawn with `stride: 0, gait: 0` on every frame, so its legs stood
// still whatever it did. Its legs now come from the motion the snapshots
// already carry, and its crouch and jumps from the pose's `stance`.
import { describe, expect, it } from 'vitest';
import { createPoseTrack } from '../../core/net/mp/interp';
import type { Pose } from '../../core/net/mp/messages';
import { PILOT, POSE_JUMP } from '../../core/onfoot/pilot';
import { createRemoteGait } from './remoteGait';

/** A pilot pose at tick `tick`, at (x, y, z), facing `facing`. */
function at(tick: number, x: number, z: number, facing = 0, more: Partial<Pose> = {}): Pose {
	return {
		tick,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x,
		y: 0,
		z,
		qx: 0,
		qy: Math.sin(facing / 2),
		qz: 0,
		qw: Math.cos(facing / 2),
		...more
	};
}

/** Steps a gait over `ticks` sender ticks, one a frame, moving at (vx, vz) m/s from `from`. */
function walk(
	gait: ReturnType<typeof createRemoteGait>,
	from: { tick: number; x: number; z: number },
	ticks: number,
	vx: number,
	vz: number,
	facing = 0,
	more: Partial<Pose> = {}
) {
	let last = gait.step(at(from.tick, from.x, from.z, facing, more));
	for (let i = 1; i <= ticks; i++)
		last = gait.step(
			at(from.tick + i, from.x + (vx * i) / 60, from.z + (vz * i) / 60, facing, more)
		);
	return {
		pose: last,
		end: { tick: from.tick + ticks, x: from.x + (vx * ticks) / 60, z: from.z + (vz * ticks) / 60 }
	};
}

describe("another player's pilot on foot walks and runs, never slides (#2348)", () => {
	it('stands still: no stride, no gait, and it breathes as the local pilot does (#1001)', () => {
		const gait = createRemoteGait();
		const { pose } = walk(gait, { tick: 0, x: 3, z: 4 }, 120, 0, 0);
		expect(pose.stride).toBe(0);
		expect(pose.gait).toBe(0);
		expect(pose.moving).toBeCloseTo(0, 6);
		expect(pose.idle).toBeGreaterThan(0);
		expect([pose.x, pose.z]).toEqual([3, 4]);
	});

	it('jogging, its legs run at the cadence of the ground it covers', () => {
		const gait = createRemoteGait();
		const first = walk(gait, { tick: 0, x: 0, z: 0 }, 60, 0, PILOT.jog);
		expect(first.pose.gait).toBeGreaterThan(0.95);
		expect(first.pose.moving).toBeGreaterThan(0.99);
		expect(first.pose.pace).toBeCloseTo(PILOT.jog, 1);
		expect(first.pose.travel).toBeCloseTo(0, 6);
		// Settled: a second covers jog / strideLength footfalls, as the local pilot's (core/onfoot/pilot).
		const before = first.pose.stride;
		const second = walk(gait, first.end, 60, 0, PILOT.jog);
		expect(second.pose.stride - before).toBeCloseTo(PILOT.jog / PILOT.strideLength, 1);
	});

	it('walking slowly, a walk: a low gait and short steps', () => {
		const gait = createRemoteGait();
		const { pose } = walk(gait, { tick: 0, x: 0, z: 0 }, 90, 0, 1.3);
		expect(pose.gait).toBeGreaterThan(0.15);
		expect(pose.gait).toBeLessThan(0.35);
		expect(pose.stride).toBeGreaterThan(1);
	});

	it('stops: the legs come to rest and the stride holds', () => {
		const gait = createRemoteGait();
		const ran = walk(gait, { tick: 0, x: 0, z: 0 }, 60, 0, PILOT.sprint);
		expect(ran.pose.gait).toBeGreaterThan(0.95);
		const stopped = walk(gait, ran.end, 60, 0, 0);
		expect(stopped.pose.gait).toBeLessThan(0.05);
		expect(stopped.pose.pace).toBeLessThan(0.1);
		const still = walk(gait, { ...ran.end, tick: ran.end.tick + 60 }, 30, 0, 0);
		expect(still.pose.stride).toBeCloseTo(stopped.pose.stride, 3);
	});

	it('strafing, it steps the way it moves, not the way it faces (#521 travel)', () => {
		const gait = createRemoteGait();
		// Facing +z, moving +x: a quarter turn to the right of ahead.
		const { pose } = walk(gait, { tick: 0, x: 0, z: 0 }, 60, PILOT.jog, 0, 0);
		expect(Math.abs(pose.travel!)).toBeCloseTo(Math.PI / 2, 1);
		expect(pose.facing).toBeCloseTo(0, 9);
		// And it faces the way its pose turns it.
		expect(gait.step(at(61, 1, 0, 1.2)).facing).toBeCloseTo(1.2, 9);
		expect(gait.step(at(62, 1, 0, -2.5)).facing).toBeCloseTo(-2.5, 9);
	});

	it('crouched, it kneels still and crouch-walks moving (#416, #521)', () => {
		const gait = createRemoteGait();
		const kneel = walk(gait, { tick: 0, x: 0, z: 0 }, 30, 0, 0, 0, { stance: 'crouch' });
		expect(kneel.pose.crouch).toBeGreaterThan(0.99);
		expect(kneel.pose.moving).toBeLessThan(0.01);
		const sneak = walk(gait, kneel.end, 60, 0, PILOT.crouchSpeed, 0, { stance: 'crouch' });
		expect(sneak.pose.crouch).toBeGreaterThan(0.99);
		expect(sneak.pose.moving).toBeGreaterThan(0.99);
		expect(sneak.pose.stride).toBeGreaterThan(2);
		// Stood up again.
		const up = walk(gait, sneak.end, 30, 0, 0);
		expect(up.pose.crouch).toBeLessThan(0.01);
	});

	it('jumping, it is in the air, rising then falling, and lands (#416)', () => {
		const gait = createRemoteGait();
		gait.step(at(0, 0, 0));
		let rising = gait.step(at(1, 0, 0, 0, { y: 0.1, stance: 'air' }));
		for (let i = 2; i <= 12; i++) rising = gait.step(at(i, 0, 0, 0, { y: 0.1 * i, stance: 'air' }));
		expect(rising.air).toBeGreaterThan(0.9);
		// 0.1 m a tick is 6 m/s up, read on the scale the air pose was drawn for.
		expect(rising.vy).toBeCloseTo((6 * POSE_JUMP) / PILOT.jumpSpeed, 3);
		let falling = rising;
		for (let i = 13; i <= 20; i++)
			falling = gait.step(at(i, 0, 0, 0, { y: 1.2 - 0.1 * (i - 12), stance: 'air' }));
		expect(falling.vy).toBeLessThan(0);
		// Landed: the stance is gone, and the body comes out of the air.
		let landed = falling;
		for (let i = 21; i <= 50; i++) landed = gait.step(at(i, 0, 0));
		expect(landed.air).toBeLessThan(0.01);
	});

	it('a jump across the map (a respawn, a lift) is a cut, never a frantic stride', () => {
		const gait = createRemoteGait();
		const ran = walk(gait, { tick: 0, x: 0, z: 0 }, 30, 0, PILOT.jog);
		expect(ran.pose.stride).toBeGreaterThan(1);
		const cut = gait.step(at(ran.end.tick + 1, 400, -300));
		expect(cut.stride - ran.pose.stride).toBeLessThan(0.2);
		expect(cut.pace).toBeLessThan(PILOT.sprint);
		expect([cut.x, cut.z]).toEqual([400, -300]);
	});

	it('a pose with no time since the last (a held stall) changes nothing and draws no NaN', () => {
		const gait = createRemoteGait();
		const ran = walk(gait, { tick: 0, x: 0, z: 0 }, 30, 0, PILOT.jog);
		expect(ran.pose.gait).toBeGreaterThan(0.5);
		const again = gait.step(at(ran.end.tick, ran.end.x, ran.end.z));
		expect(again.stride).toBe(ran.pose.stride);
		expect(again.gait).toBe(ran.pose.gait);
		for (const v of Object.values(again)) if (typeof v === 'number') expect(v).not.toBeNaN();
	});
});

// The contact shadow rose with a jumping pilot's boots (#3003): the gait gave
// the soles' height as the floor whatever the stance.
describe("another player's contact shadow stays off a jumping pilot's boots (#3003)", () => {
	/** A sender's jump by its fixed ticks: up at tick 30 from `from`, down onto `to`, walking at `vz` m/s. */
	function jump(tick: number, from: number, to: number, vz: number): Pose {
		const t = (tick - 30) / 60;
		const y = from + PILOT.jumpSpeed * t - (PILOT.gravity * t * t) / 2;
		const up = t > 0 && (PILOT.jumpSpeed - PILOT.gravity * t > 0 || y > to);
		return at(tick, 0, (vz * tick) / 60, 0, {
			y: up ? y : t > 0 ? to : from,
			...(up ? { stance: 'air' as const } : {})
		});
	}

	/** Every frame drawn, at 60 Hz, of 20 Hz snapshots of `pose` through the track the page draws by. */
	function drawn(pose: (tick: number) => Pose) {
		const track = createPoseTrack();
		const gait = createRemoteGait();
		const out: { tick: number; y: number; floor: number | null | undefined }[] = [];
		for (let tick = 0; tick <= 150; tick++) {
			// Off the jump's own beat, so take-off and landing both fall between two snapshots.
			if (tick % 3 === 1 || tick === 0) track.push(pose(tick));
			const p = track.sample((tick * 1000) / 60);
			if (!p) continue;
			const { y, floor } = gait.step(p);
			out.push({ tick: p.tick, y, floor });
		}
		return out;
	}

	it.each([
		['in place', 0, 0, 0],
		['running', 0, 0, PILOT.jog],
		['up onto a ledge', 0, 0.6, PILOT.jog],
		['down off a roof', 6, 0, PILOT.jog]
	])(
		'a jump %s: no floor while the boots are off it, and one again once landed',
		(_, from, to, vz) => {
			const frames = drawn((tick) => jump(tick, from, to, vz));
			const aloft = frames.filter(
				(f) => f.tick > 30 && Math.abs(f.y - from) > 0.02 && Math.abs(f.y - to) > 0.02
			);
			expect(aloft.length).toBeGreaterThan(15);
			expect(aloft.filter((f) => f.floor !== null)).toEqual([]);
			// Standing before it, and again after it, the shadow is under the feet.
			for (const f of frames.filter((f) => f.tick < 27)) expect(f.floor).toBe(from);
			for (const f of frames.slice(-20)) expect(f.floor).toBe(to);
		}
	);

	it('slides with the gun hand up and no steps, then stands again (#4042)', () => {
		const gait = createRemoteGait();
		const from = walk(gait, { tick: 0, x: 0, z: 0 }, 60, 0, 5).end;
		const { pose, end } = walk(gait, from, 40, 0, 18, 0, { stance: 'slide' });
		expect(pose.slide ?? 0).toBeGreaterThan(0.95);
		expect(pose).toMatchObject({ blaster: 'R' });
		expect(pose.aim ?? 0).toBeGreaterThan(0.95);
		const stride = pose.stride;
		const on = walk(gait, end, 20, 0, 18, 0, { stance: 'slide' });
		expect(on.pose.stride, 'no steps').toBe(stride);
		// Something in the right hand: the gun is in the left, as the local pilot's.
		const full = walk(gait, on.end, 5, 0, 18, 0, { stance: 'slide', held: 'kit' });
		expect(full.pose.blaster).toBe('L');
		const up = walk(gait, full.end, 90, 0, 0).pose;
		expect(up.slide ?? 0).toBeLessThan(0.01);
		expect(up).not.toHaveProperty('blaster');
	});

	it('tucks in the air and goes once over along the ground, forward or back, then stands (#4093)', () => {
		for (const [facing, way] of [
			[0, 1],
			[Math.PI, -1]
		] as const) {
			const gait = createRemoteGait();
			const from = walk(gait, { tick: 0, x: 0, z: 0 }, 30, 0, 5).end;
			const air = walk(gait, from, 20, 0, 7, facing, { stance: 'thrown' });
			expect(air.pose.tumble, 'in a ball').toBeDefined();
			expect(air.pose.tumble!.k, 'tucked').toBeGreaterThan(0.8);
			let { end } = air;
			let last = air.pose.tumble!.turn;
			for (let t = 0; t < 36; t += 4) {
				const on = walk(gait, end, 4, 0, 5, facing, { stance: 'roll' });
				end = on.end;
				const { turn } = on.pose.tumble!;
				expect(turn * way, `tick ${t}: over`).toBeGreaterThan(last * way);
				last = turn;
			}
			expect(Math.abs(last)).toBeGreaterThan(5.5);
			const up = walk(gait, end, 60, 0, 0, facing).pose;
			expect(up).not.toHaveProperty('tumble');
		}
	});

	it('is already down when first seen mid-slide (#4042)', () => {
		expect(createRemoteGait().step(at(9, 0, 0, 0, { stance: 'slide' })).slide).toBe(1);
	});

	it.each(['back', 'front'] as const)(
		'lies on its %s where it was thrown, then stands again (#4073)',
		(stance) => {
			const gait = createRemoteGait();
			const from = walk(gait, { tick: 0, x: 0, z: 0 }, 30, 0, 5).end;
			const down = walk(gait, from, 40, 0, 0, 0, { stance });
			expect(down.pose.lying?.side).toBe(stance);
			expect(down.pose.lying?.k ?? 0).toBeGreaterThan(0.95);
			const up = walk(gait, down.end, 90, 0, 0).pose;
			expect(up.lying?.k ?? 0).toBeLessThan(0.02);
			expect(createRemoteGait().step(at(9, 0, 0, 0, { stance })).lying).toEqual({
				k: 1,
				side: stance
			});
		}
	);

	it('leans the way they go, looks round and brakes as the local pilot does, by the pose alone (#4080)', () => {
		const gait = createRemoteGait();
		// Strafing to their right (+x, facing +z), then stood looking left, then braking.
		const side = walk(gait, { tick: 0, x: 0, z: 0 }, 60, PILOT.jog, 0);
		expect(side.pose.poses?.left ?? 0).toBeLessThan(-4);
		expect(Math.abs(side.pose.poses?.ahead ?? 9)).toBeLessThan(0.1);
		const stood = walk(gait, side.end, 60, 0, 0, 0, { look: -0.7 });
		expect(stood.pose.poses?.look ?? 0, 'left is positive in the model').toBeCloseTo(0.7, 1);
		const brake = walk(gait, stood.end, 12, 0, 6, 0, { stance: 'brake' });
		expect(brake.pose.poses?.brake.k ?? 0).toBeGreaterThan(0.9);
		// `?footpose=off`: none of it.
		expect(createRemoteGait(false).step(at(0, 0, 0)).poses).toBeUndefined();
	});
});

it('another player reacts as their pose says, and not with `?reactions=off` (#4082)', () => {
	const from = { tick: 0, x: 0, z: 0 };
	for (const reacts of ['glass', 'land', 'flinch', 'claw'] as const) {
		const more = { reacts, ...(reacts === 'claw' ? { shove: Math.PI / 2 } : {}) };
		const { pose } = walk(createRemoteGait(), from, 9, 0, 0, 0, more);
		expect(pose.reacts?.[reacts] ?? 0, reacts).toBeGreaterThan(0.8);
		if (reacts === 'claw') expect(pose.reacts!.left).toBeCloseTo(-1, 6);
		expect(walk(createRemoteGait(true, false), from, 9, 0, 0, 0, more).pose.reacts).toBeUndefined();
	}
});

it("another player's hands do the job their pose says, and not with `?handjobs=off` (#4083)", () => {
	const from = { tick: 0, x: 0, z: 0 };
	const { pose } = walk(createRemoteGait(), from, 9, 0, 0, 0, { job: 'beacon' });
	expect(pose.work?.map((w) => w.how)).toEqual(['beacon']);
	expect(pose.work![0]!.k).toBeGreaterThan(0.8);
	expect(pose.work![0]!.ms).toBeGreaterThan(100);
	expect(pose.work![0]!.at.z).toBeGreaterThan(0.5);
	const off = walk(createRemoteGait(true, true, false), from, 9, 0, 0, 0, { job: 'beacon' });
	expect(off.pose.work).toBeUndefined();
});
