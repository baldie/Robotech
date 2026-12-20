import { describe, expect, it } from 'vitest';
import {
	arrivalCover,
	createArrival,
	stepArrival,
	type CeilingBreach
} from '../../arrival/arrival';
import { looseDebris } from '../../arrival/debris';
import { DOORS } from '../../arrival/doors';
import { breachTorn } from '../../audio/film';
import { createManualClock } from './clock';
import { createMpClient } from './client';
import { createRoomHost } from './host';
import type { Pose, RoomDown, RoomUp } from './messages';
import { createRoom } from './room';
import { createSimTransport } from './sim';
import {
	ARRIVAL_GAP_MS,
	dropArrival,
	enqueueArrival,
	stepArrivalQueue,
	type QueuedArrival
} from './arrival';

const DT_MS = 1000 / 60;

const WALL_BREACH: CeilingBreach = {
	kind: 'wall',
	hole: { x: -400, y: 180, z: 0 },
	half: { x: 0, y: 24, z: 32 },
	heading: { x: 1, y: 0, z: 0 }
};

function poseAt(x: number, y: number, z: number, tick = 1): Pose {
	return {
		tick,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x,
		y,
		z,
		qx: 0,
		qy: 0,
		qz: 0,
		qw: 1
	};
}

describe('multiplayer city arrival (#2215)', () => {
	it('a joiner craft follows the rails with no debris, no black cover, and no explosion event', () => {
		const started = createArrival(WALL_BREACH, 150, { noCover: true });
		expect(arrivalCover(started.arrival)).toBe(0);
		expect(looseDebris(WALL_BREACH)).toHaveLength(0);
		expect(breachTorn({ mission: { opened: false } }, { mission: { opened: false } })).toBe(false);

		let { arrival, craft } = started;
		const startX = craft.position.x;
		for (let i = 0; i < 240; i++) {
			({ arrival, craft } = stepArrival(arrival, craft, DT_MS));
		}
		expect(craft.position.x).toBeGreaterThan(startX + 200);
		expect(arrival.phase).not.toBe('descent');
	});

	it('doors openness stepped on the tick opens before the craft reaches them and shuts after', () => {
		let queue: readonly QueuedArrival[] = [];
		const enq = enqueueArrival(queue, 1, 0);
		queue = enq.queue;
		expect(queue).toHaveLength(1);

		let doorsOpen = 0;
		const poses = new Map<number, Pose>();
		// Craft starts outside the wall (-510 < -400)
		poses.set(1, poseAt(-510, 180, 0, 1));

		// Step for DOORS.openMs while craft is outside
		const openTicks = Math.ceil(DOORS.openMs / DT_MS);
		for (let t = 1; t <= openTicks; t++) {
			const res = stepArrivalQueue(queue, poses, WALL_BREACH, doorsOpen, t, DT_MS);
			queue = res.queue;
			doorsOpen = res.doorsOpen;
		}
		expect(doorsOpen).toBeCloseTo(1, 3);

		// Craft flies past DOORS.clear (hole.x + DOORS.clear = -355)
		poses.set(1, poseAt(WALL_BREACH.hole.x + DOORS.clear + 5, 180, 0, openTicks + 1));
		const closeTicks = Math.ceil(DOORS.closeMs / DT_MS) + 2;
		for (let t = openTicks + 1; t <= openTicks + closeTicks; t++) {
			const res = stepArrivalQueue(queue, poses, WALL_BREACH, doorsOpen, t, DT_MS);
			queue = res.queue;
			doorsOpen = res.doorsOpen;
		}
		expect(queue).toHaveLength(0);
		expect(doorsOpen).toBe(0);
	});

	it('two joiners 2 s apart share one opening', () => {
		let queue: readonly QueuedArrival[] = [];
		const first = enqueueArrival(queue, 1, 0);
		queue = first.queue;
		const second = enqueueArrival(queue, 2, 10);
		queue = second.queue;

		// Second joiner is queued at least ARRIVAL_GAP_MS after the first
		expect(second.startTick - first.startTick).toBeGreaterThanOrEqual(
			Math.round(ARRIVAL_GAP_MS / DT_MS)
		);

		let doorsOpen = 0;
		const poses = new Map<number, Pose>();
		poses.set(1, poseAt(-510, 180, 0, 1));
		poses.set(2, poseAt(-510, 180, 0, 1));

		// Open doors
		const openTicks = Math.ceil(DOORS.openMs / DT_MS);
		for (let t = 1; t <= openTicks; t++) {
			const res = stepArrivalQueue(queue, poses, WALL_BREACH, doorsOpen, t, DT_MS);
			queue = res.queue;
			doorsOpen = res.doorsOpen;
		}
		expect(doorsOpen).toBeCloseTo(1, 3);

		// First joiner clears the doors while second is still queued
		poses.set(1, poseAt(WALL_BREACH.hole.x + DOORS.clear + 10, 180, 0, openTicks + 1));
		let minDoorsWhileSecondQueued = 1;
		for (let t = openTicks + 1; t <= second.startTick + 60; t++) {
			const res = stepArrivalQueue(queue, poses, WALL_BREACH, doorsOpen, t, DT_MS);
			queue = res.queue;
			doorsOpen = res.doorsOpen;
			minDoorsWhileSecondQueued = Math.min(minDoorsWhileSecondQueued, doorsOpen);
		}
		// Doors stayed fully open across the queue
		expect(minDoorsWhileSecondQueued).toBeCloseTo(1, 3);

		// Second joiner clears the doors; now they shut
		poses.set(2, poseAt(WALL_BREACH.hole.x + DOORS.clear + 10, 180, 0, second.startTick + 61));
		const closeTicks = Math.ceil(DOORS.closeMs / DT_MS) + 2;
		for (let t = second.startTick + 61; t <= second.startTick + 61 + closeTicks; t++) {
			const res = stepArrivalQueue(queue, poses, WALL_BREACH, doorsOpen, t, DT_MS);
			queue = res.queue;
			doorsOpen = res.doorsOpen;
		}
		expect(doorsOpen).toBe(0);
	});

	it('the alarm event fires once per arrival with the breach position', () => {
		let queue: readonly QueuedArrival[] = [];
		const first = enqueueArrival(queue, 1, 0);
		queue = first.queue;
		const second = enqueueArrival(queue, 2, 0);
		queue = second.queue;

		let doorsOpen = 0;
		const poses = new Map<number, Pose>();
		const alarms: { seat: number; at: { x: number; y: number; z: number } }[] = [];

		for (let t = 0; t <= second.startTick + 20; t++) {
			const res = stepArrivalQueue(queue, poses, WALL_BREACH, doorsOpen, t, DT_MS);
			queue = res.queue;
			doorsOpen = res.doorsOpen;
			alarms.push(...res.alarms);
		}

		expect(alarms).toHaveLength(2);
		expect(alarms[0]).toEqual({ seat: 1, at: WALL_BREACH.hole });
		expect(alarms[1]).toEqual({ seat: 2, at: WALL_BREACH.hole });
	});

	it('over a 300 ms simulated pipe: a join opens the doors and delivers the alarm', () => {
		const clock = createManualClock();
		const room = createRoom({ breach: WALL_BREACH });
		const host = createRoomHost(room);
		const pipeA = createSimTransport<RoomUp, RoomDown>(clock, { delay: 300, seed: 11 });
		const pipeB = createSimTransport<RoomUp, RoomDown>(clock, { delay: 300, seed: 22 });
		host.connect(pipeA.server);
		host.connect(pipeB.server);

		const alarmsA: { seat: number; at: { x: number; y: number; z: number } }[] = [];
		const clientA = createMpClient(pipeA.client, {
			name: 'Rick',
			onAlarm: (a) => alarmsA.push(a)
		});
		const clientB = createMpClient(pipeB.client, { name: 'Roy' });

		let frame = 0;
		const step = () => {
			host.tick();
			frame++;
			clock.at((frame + 1) * DT_MS, step);
		};
		clock.at(DT_MS, step);

		clock.advance(2500);
		expect(clientA.you).not.toBeNull();
		expect(clientB.you).not.toBeNull();
		expect(clientA.doorsOpen ?? 0).toBeGreaterThan(0.5);
		expect(alarmsA.length).toBeGreaterThanOrEqual(1);
	});

	it('over a simulated pipe: a drop during arrival then a reconnect cleans up and re-arrives', () => {
		const clock = createManualClock();
		const room = createRoom({ breach: WALL_BREACH });
		const host = createRoomHost(room);
		const pipe1 = createSimTransport<RoomUp, RoomDown>(clock, { delay: 50, seed: 33 });
		host.connect(pipe1.server);

		const client1 = createMpClient(pipe1.client, { name: 'Max' });
		let frame = 0;
		const step = () => {
			host.tick();
			frame++;
			clock.at((frame + 1) * DT_MS, step);
		};
		clock.at(DT_MS, step);

		clock.advance(500);
		expect(client1.you).toBe(1);
		expect(room.doorsOpen ?? 0).toBeGreaterThan(0);

		// Drop mid-arrival
		pipe1.client.close();
		clock.advance(3000);
		expect(room.doorsOpen).toBe(0);

		// Reconnect
		const pipe2 = createSimTransport<RoomUp, RoomDown>(clock, { delay: 50, seed: 44 });
		host.connect(pipe2.server);
		const client2 = createMpClient(pipe2.client, { name: 'Max' });
		clock.advance(1000);
		expect(client2.you).toBe(2);
		expect(room.doorsOpen ?? 0).toBeGreaterThan(0);
	});

	it('dropArrival removes a departed seat from the queue', () => {
		const q1 = enqueueArrival([], 1, 0).queue;
		const q2 = enqueueArrival(q1, 2, 0).queue;
		expect(dropArrival(q2, 1)).toHaveLength(1);
		expect(dropArrival(q2, 1)[0]?.id).toBe(2);
	});
});
