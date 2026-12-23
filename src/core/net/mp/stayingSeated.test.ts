import { describe, expect, it } from 'vitest';
import type { CeilingBreach } from '../../arrival/arrival';
import { createManualClock } from './clock';
import { createMpClient } from './client';
import { SEAT_COLOURS } from './colour';
import { createRoomHost } from './host';
import { MP_VERSION, type Pose, type RoomDown, type RoomUp } from './messages';
import { createRoom } from './room';
import { createSimTransport } from './sim';
import { isRoomDown, isRoomUp } from './wire';
import { isEmptyWorld, reconcileDirectory, type DirectoryWorld } from './worlds';

const red = SEAT_COLOURS[0]!.hex;
const blue = SEAT_COLOURS[1]!.hex;

const BREACH: CeilingBreach = {
	kind: 'wall',
	hole: { x: -400, y: 180, z: 0 },
	half: { x: 0, y: 24, z: 32 },
	heading: { x: 1, y: 0, z: 0 }
};

function hello(name: string, extra: Record<string, unknown> = {}): RoomUp {
	return { kind: 'hello', v: MP_VERSION, name, ...extra } as RoomUp;
}

function poseAt(tick: number, x: number): Pose {
	return {
		tick,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x,
		y: 50,
		z: 0,
		qx: 0,
		qy: 0,
		qz: 0,
		qw: 1
	};
}

function activeRecord(tick: number) {
	return {
		tick,
		presses: [] as const,
		stick: {
			intent: {
				pitch: 0.5,
				yaw: 0,
				roll: 0,
				throttle: 0.8,
				boost: false,
				ground: null,
				hop: false,
				crouch: false
			},
			foot: null
		},
		held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

function neutralRecord(tick: number) {
	return {
		tick,
		presses: [] as const,
		stick: {
			intent: {
				pitch: 0,
				yaw: 0,
				roll: 0,
				throttle: 0,
				boost: false,
				ground: null,
				hop: false,
				crouch: false
			},
			foot: null
		},
		held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

function welcomeOf(out: readonly { to: number; message: RoomDown }[]) {
	const found = out.find((o) => o.message.kind === 'welcome');
	return found?.message.kind === 'welcome' ? found.message : null;
}

describe('staying seated: reconnect, held seats, idle, leaving (#2216)', () => {
	it('reconnects inside 30 s with the same seat, name and colour by token; frees after 30 s', () => {
		const room = createRoom({ seed: 101 });
		const w1 = welcomeOf(room.receive(1, hello('Rick')));
		expect(w1).not.toBeNull();
		const token = (w1 as { token?: string }).token;
		expect(typeof token).toBe('string');
		expect(token!.length).toBeGreaterThan(0);

		// Active input, then drop connection 1
		room.receive(1, { kind: 'input', records: [activeRecord(1)], pose: poseAt(1, 10) });
		room.tick();
		room.leave(1);

		// Holds last input for 2 s (120 ticks)
		for (let i = 0; i < 120; i++) {
			const step = room.tick();
			expect(step.reads.has(1)).toBe(true);
		}

		// After 2 s coast, seat is held (not stepped) for 30 s (1800 ticks)
		const afterCoast = room.tick();
		expect(afterCoast.reads.has(1)).toBe(false);
		expect((room.roster[0] as { held?: boolean } | undefined)?.held).toBe(true);

		// Someone else joining with the same name without the token does NOT get the held seat
		const wOther = welcomeOf(room.receive(2, hello('Rick')));
		expect(wOther?.you).toBe(2);
		expect(room.roster.find((r) => r.id === 2)?.colour).toBe(blue);

		// Reconnect with the token inside 30 s (even with a different name — token decides, never name)
		for (let i = 0; i < 600; i++) room.tick();
		const wRe = welcomeOf(room.receive(3, hello('DifferentName', { token })));
		expect(wRe?.you).toBe(1);
		expect(room.roster.find((r) => r.id === 1)?.name).toBe('Rick');
		expect(room.roster.find((r) => r.id === 1)?.colour).toBe(red);
		expect((room.roster.find((r) => r.id === 1) as { held?: boolean })?.held).toBeFalsy();

		// Drop again and let the 2 s coast + 30 s hold expire
		room.leave(3);
		for (let i = 0; i < 120 + 1800 + 5; i++) room.tick();
		expect(room.roster.find((r) => r.id === 1)).toBeUndefined();

		// Colour red is now reusable
		const wNew = welcomeOf(room.receive(4, hello('Max')));
		expect(wNew?.you).toBe(3);
		expect(room.roster.find((r) => r.id === 3)?.colour).toBe(red);
	});

	it('holds a seat for 120 s when the page went hidden (suspend) before dropping', () => {
		const room = createRoom({ seed: 102 });
		const w1 = welcomeOf(room.receive(1, hello('Lisa')));
		const token = (w1 as { token?: string }).token!;

		room.receive(1, { kind: 'input', records: [activeRecord(1)], pose: poseAt(1, 20) });
		room.tick();

		// Page goes hidden -> sends suspend (stick lets go)
		expect(isRoomUp({ kind: 'suspend' })).toBe(true);
		room.receive(1, { kind: 'suspend' as never });
		const suspendedTick = room.tick();
		const read = suspendedTick.reads.get(1);
		if (read?.record.stick) {
			expect(read.record.stick.intent.pitch).toBe(0);
			expect(read.record.stick.intent.throttle).toBe(0);
		}

		// Socket drops
		room.leave(1);

		// Advance 60 s (3600 ticks): past 30 s, still inside 120 s
		for (let i = 0; i < 3600; i++) room.tick();
		expect(room.roster.find((r) => r.id === 1)).toBeDefined();

		// Reconnect at 60 s succeeds with same seat, name and colour
		const wRe = welcomeOf(room.receive(2, hello('Lisa', { token })));
		expect(wRe?.you).toBe(1);
		expect(room.roster.find((r) => r.id === 1)?.colour).toBe(red);
	});

	it('marks a held seat so clients draw it faded and its pose no longer moves', () => {
		const room = createRoom({ seed: 103 });
		room.receive(1, hello('Rick'));
		room.receive(2, hello('Lisa'));
		room.receive(1, { kind: 'input', records: [activeRecord(1)], pose: poseAt(1, 42) });
		for (let i = 0; i < 3; i++) room.tick();

		room.leave(1);
		// Finish 2 s coast
		for (let i = 0; i < 125; i++) room.tick();

		const entry = room.roster.find((r) => r.id === 1) as { held?: boolean } | undefined;
		expect(entry?.held).toBe(true);

		// Pose no longer moves while held
		const step = room.tick();
		expect(step.reads.has(1)).toBe(false);
	});

	it('keeps a world with only held seats non-empty so it does not close', () => {
		const room = createRoom({ seed: 104 });
		room.receive(1, hello('Rick'));
		room.leave(1);
		for (let i = 0; i < 125; i++) room.tick();

		const active = room.roster.filter((r) => !(r as { held?: boolean }).held).length;
		const held = room.roster.filter((r) => (r as { held?: boolean }).held).length;
		expect(active).toBe(0);
		expect(held).toBe(1);

		const w: DirectoryWorld = {
			id: 'world-1',
			biome: 'City',
			wave: 1,
			playing: active,
			held,
			seats: 8,
			createdAt: 0,
			emptySince: null
		};
		expect(isEmptyWorld(w)).toBe(false);
		expect(reconcileDirectory([w], 120_000).close).toEqual([]);
	});

	it('warns at 2:30 of idle and kicks at 3:00', () => {
		const room = createRoom({ seed: 105 });
		room.receive(1, hello('Rick'));
		room.receive(1, { kind: 'input', records: [neutralRecord(1)], pose: poseAt(1, 0) });

		let warned = false;
		let kicked = false;
		// Tick 2:30 (9000 ticks) with periodic keep-alives (no active input)
		for (let t = 1; t <= 10_805; t++) {
			if (t % 60 === 0 && !kicked) {
				room.receive(1, { kind: 'input', records: [], pose: null });
			}
			const { out } = room.tick();
			for (const o of out) {
				if (o.to === 1 && (o.message as { kind: string }).kind === 'idleWarning') {
					expect(t).toBe(9000);
					warned = true;
				}
				if (o.to === 1 && (o.message as { kind: string }).kind === 'bye') {
					expect(t).toBe(10_800);
					kicked = true;
				}
			}
		}
		expect(warned).toBe(true);
		expect(kicked).toBe(true);
		expect(room.roster).toEqual([]);
	});

	it('parks a driven car driverless where it stopped when its driver leaves or is freed', () => {
		const room = createRoom({ seed: 106 });
		room.receive(1, hello('Rick'));
		room.receive(2, hello('Lisa'));
		const car = {
			key: 7,
			seat: 'driver',
			pitch: 0,
			roll: 0,
			lift: 0,
			health: 3,
			dead: false,
			blown: false
		} as const;
		const half = 1.2 / 2;
		room.receive(1, {
			kind: 'input',
			records: [],
			pose: {
				...{ tick: 1, body: 'pilot', form: 'fighter', progress: 0, stand: 0, park: 0 },
				...{ x: 120, y: 0, z: -45, qx: 0, qy: Math.sin(half), qz: 0, qw: Math.cos(half) },
				car
			}
		});
		/** The parked cars Lisa's next snapshot tells of. */
		const told = () => {
			for (let i = 0; i < 3; i++)
				for (const { to, message } of room.tick().out)
					if (to === 2 && message.kind === 'snap') return message.cars ?? [];
			return [];
		};
		// Driven, it rides its driver's pose.
		expect(told()).toEqual([]);
		room.receive(1, { kind: 'bye' });
		expect(told()).toMatchObject([{ key: 7, x: 120, y: 0, z: -45, heading: 1.2, by: 1 }]);
	});

	it('over the simulated pipe: hides mid-arrival (suspend + socket close), then reconnects a minute later', () => {
		const clock = createManualClock();
		const room = createRoom({ seed: 107, breach: BREACH });
		const host = createRoomHost(room);

		const pair1 = createSimTransport<RoomUp, RoomDown>(clock, { seed: 42, delay: 50 });
		host.connect(pair1.server);
		const client1 = createMpClient(pair1.client, { name: 'Rick' });

		// Advance 200 ms so hello/welcome completes
		for (let i = 0; i < 12; i++) {
			clock.advance(1000 / 60);
			host.tick();
		}
		expect(client1.you).toBe(1);
		const token = (client1 as { token?: string | null }).token;
		expect(typeof token).toBe('string');

		// Page goes hidden mid-arrival: sends suspend, then socket closes
		(client1 as { suspend?: () => void }).suspend!();
		for (let i = 0; i < 10; i++) {
			clock.advance(1000 / 60);
			host.tick();
		}
		pair1.client.close();

		// Advance 60 s (3600 ticks) on the simulated pipe
		for (let i = 0; i < 3600; i++) {
			clock.advance(1000 / 60);
			host.tick();
		}

		// Reconnect a minute later with the saved token
		const pair2 = createSimTransport<RoomUp, RoomDown>(clock, { seed: 43, delay: 50 });
		host.connect(pair2.server);
		const client2 = createMpClient(pair2.client, {
			name: 'Rick',
			...(token ? { token } : {})
		} as Parameters<typeof createMpClient>[1]);

		for (let i = 0; i < 12; i++) {
			clock.advance(1000 / 60);
			host.tick();
		}
		expect(client2.you).toBe(1);
		expect(client2.roster.find((r) => r.id === 1)?.name).toBe('Rick');
		expect(client2.roster.find((r) => r.id === 1)?.colour).toBe(red);
	});

	it('refuses a version mismatch with version', () => {
		const room = createRoom({ seed: 108 });
		const out = room.receive(1, { kind: 'hello', v: MP_VERSION - 1, name: 'OldClient' });
		expect(out).toEqual([{ to: 1, message: { kind: 'refused', why: 'version' } }]);
		expect(isRoomDown({ kind: 'refused', why: 'version' })).toBe(true);
	});
});
