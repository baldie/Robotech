/**
 * A damaged Veritech smokes on every page (#3038): its owner saw the smoke and
 * nobody else did, for neither room said its hull was hit. Played by core's own
 * step in both: the relay, and one stepped world.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { DEATH, hullStruck, hullWarning } from '../../death/death';
import { HOLDS } from '../../hold/hold';
import { STEP_MS } from '../../loop';
import { STAND_STILL } from '../../onfoot';
import { afoot, calm, start, two } from '../../players/stepWorld.checks';
import { stepRun, type Run } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import type { InputRecord } from '../messages';
import { viewOf } from '../view';
import { createMpClient, type MpClient } from './client';
import { createManualClock } from './clock';
import { createRoomHost } from './host';
import type { Pose, RoomDown, RoomUp } from './messages';
import { packParked, sameParked } from './parked';
import { createRoom } from './room';
import { record } from './script.checks';
import { seatPose } from './seat';
import { createSharedRoom } from './sharedRoom.checks';
import { createSimTransport, type SimOptions } from './sim';
import { decodeSnap, encodeSnap } from './snap';
import { isPose } from './wire';

const quiet = { lead: null, waves: null } as const;
const sound: Run = { ...afoot(calm), ...quiet };
const HIT = { hits: 1, hitAt: null, mia: null } as const;
/** Out beside their damaged Veritech, with a repair kit; or with nothing in the hand. */
const kitted: Run = { ...start(calm, { kind: 'repair', pose: 'craft', out: null }), ...quiet };
const damaged: Run = { ...sound, death: HIT };

/** Whether the owner's own page draws the smoke (main.ts reads the same). */
const smoking = (run: Pick<Run, 'death'>) => hullWarning(run.death, DEATH) > 0;
/** Whether a pose says its Veritech smokes: the one flown, or the one left. */
const shown = (pose: Pose) => !!(pose.body === 'craft' ? pose.smokes : pose.parked?.smokes);

type Hands = (tick: number) => InputRecord;
const still: Hands = (tick) => record(tick, { foot: STAND_STILL });
/** The hold starts a moment after the press, and is done by here. */
const REPAIRED = 40 + Math.ceil(HOLDS.repair / STEP_MS);
/** The kit used on the Veritech: the Use held till it is spent. */
const mends: Hands = (tick) => {
	const r = record(tick, { foot: STAND_STILL, presses: tick === 20 ? ['exit'] : [] });
	return { ...r, held: { ...r.held, exitDown: tick >= 20 && tick < REPAIRED + 5 } };
};
/** Back into the seat. */
const boards: Hands = (tick) =>
	record(tick, { foot: STAND_STILL, presses: tick === 90 ? ['exit'] : [] });

/** One frame of a watcher's: the owner's pose as drawn, and whether they saw smoke round its moment. */
interface Frame {
	readonly pose: Pose;
	readonly own: boolean;
}
interface Played {
	/** The one there all along, and one who comes in later. */
	readonly watcher: readonly Frame[];
	readonly joiner: readonly Frame[];
	/** Every pose of the watcher's own, on the owner's page. */
	readonly back: readonly Pose[];
}
const LATE = 60;
/** Ticks either side of a change that a frame says nothing about: it is on its way, a snapshot or two. */
const ROUND = 6;

type Room = 'relay' | 'shared world';
interface Play {
	readonly run: Run;
	readonly hands: Hands;
	readonly ticks: number;
	/** Which of the first two seats owns it. */
	readonly seat: 0 | 1;
	readonly pipe: SimOptions;
	/** The relay's owner takes a hull hit on this tick. */
	readonly hitAt?: number;
}

function played(room: Room, { run: first, hands, ticks, seat, pipe, hitAt }: Play): Played {
	const own = new Map<number, boolean>();
	const seen: { [K in 'watcher' | 'joiner']: Pose[] } = { watcher: [], joiner: [] };
	const back: Pose[] = [];
	const draw = (mp: MpClient, id: number | null | undefined, nowMs: number, into: Pose[]) => {
		const pose = mp.remotes(nowMs).find((r) => r.id === id)?.pose;
		if (pose) into.push(pose);
	};
	const told = (poses: readonly Pose[]): Frame[] =>
		poses.flatMap((pose) => {
			const round: (boolean | undefined)[] = [];
			for (let t = Math.floor(pose.tick) - ROUND; t <= Math.ceil(pose.tick) + ROUND; t++)
				round.push(own.get(t));
			return round.every((o) => o === round[0]) && round[0] !== undefined
				? [{ pose, own: round[0] }]
				: [];
		});
	if (room === 'relay') {
		const clock = createManualClock();
		const host = createRoomHost(createRoom());
		const join = (i: number) => {
			const link = createSimTransport<RoomUp, RoomDown>(clock, { ...pipe, seed: 7919 + i });
			host.connect(link.server);
			return createMpClient(link.client, { name: `Pilot ${i + 1}` });
		};
		const pages = [join(0), join(1)];
		let run = first;
		const device = createLatch();
		for (let t = 0; t < ticks; t++) {
			if (t === LATE) pages.push(join(2));
			clock.advance(STEP_MS);
			pages.forEach((mp, i) => {
				if (i !== seat) return mp.send(still(t), seatPose(sound, t));
				latch(device, hands(t));
				run = stepRun(run, replayInput(device, hands(t)), calm).run;
				if (t === hitAt)
					run = { ...run, death: hullStruck(run.death, run.clock, run.craft.position, DEATH) };
				own.set(t, smoking(run));
				mp.send(hands(t), seatPose(run, t));
			});
			host.tick();
			const id = pages[seat]!.you;
			draw(pages[1 - seat]!, id, clock.now, seen.watcher);
			if (pages[2]) draw(pages[2], id, clock.now, seen.joiner);
			draw(pages[seat]!, pages[1 - seat]!.you, clock.now, back);
		}
		return { watcher: told(seen.watcher), joiner: told(seen.joiner), back };
	}
	let seated = 0;
	const h = createSharedRoom({
		rules: calm,
		pipe,
		players: 3,
		late: { 2: LATE },
		world: { start: () => (seated++ === seat ? first : sound) },
		alive: false,
		script: (i, tick) => (i === seat ? hands : still)(tick)
	});
	for (let t = 0; t < ticks; t++) {
		h.run(1);
		const id = h.pages[seat]!.mp.you!;
		const truth = h.inside.world && h.inside.truth(id);
		if (!truth) continue;
		own.set(h.room.ticks, smoking(truth));
		draw(h.pages[1 - seat]!.mp, id, h.clock.now, seen.watcher);
		draw(h.pages[2]!.mp, id, h.clock.now, seen.joiner);
		draw(h.pages[seat]!.mp, h.pages[1 - seat]!.mp.you, h.clock.now, back);
	}
	expect(h.pages.map((p) => p.wrong)).toEqual([0, 0, 0]);
	return { watcher: told(seen.watcher), joiner: told(seen.joiner), back };
}

const during = (frames: readonly Frame[], own: boolean) =>
	frames.filter((f) => f.own === own).map((f) => f.pose);
const said = (poses: readonly Pose[]) => [...new Set(poses.map(shown))];

const ROOMS: readonly (readonly [Room, string, SimOptions])[] = [
	['relay', 'a perfect pipe', {}],
	['relay', 'a slow, jittered pipe', { delay: 80, jitter: 20 }],
	['shared world', 'a perfect pipe', {}],
	['shared world', 'a slow, jittered pipe', { delay: 80, jitter: 20 }]
];

describe.each(ROOMS)('a damaged Veritech, %s on %s (#3038)', (room, _, pipe) => {
	describe.each([0, 1] as const)("seat %i's, left standing and then repaired", (seat) => {
		let seen: Played;
		beforeAll(() => {
			seen = played(room, { run: kitted, hands: mends, ticks: REPAIRED + 90, seat, pipe });
		});

		it('smokes for the others with nobody in it, and stops for them once it is repaired', () => {
			const before = during(seen.watcher, true);
			expect(before.length).toBeGreaterThan(30);
			expect(before.every((p) => p.body === 'pilot' && p.parked)).toBe(true);
			expect(said(before)).toEqual([true]);
			const after = during(seen.watcher, false);
			expect(after.length).toBeGreaterThan(20);
			expect(said(after)).toEqual([false]);
			// And the sound one beside it never does.
			expect(seen.back.length).toBeGreaterThan(30);
			expect(said(seen.back)).toEqual([false]);
		});

		it('smokes for a player who joins later, until the repair', () => {
			// Left standing, it reaches a new page within a second (./parked): undrawn till then.
			const before = during(seen.joiner, true).filter((p) => p.parked);
			expect(before.length).toBeGreaterThan(5);
			expect(said(before)).toEqual([true]);
			expect(said(during(seen.joiner, false))).toEqual([false]);
		});
	});

	it('smokes on with its pilot back in the seat', () => {
		const { watcher } = played(room, { run: damaged, hands: boards, ticks: 200, seat: 0, pipe });
		const all = during(watcher, true);
		for (const body of ['pilot', 'craft'] as const) {
			const poses = all.filter((p) => p.body === body);
			expect(poses.length, body).toBeGreaterThan(20);
			expect(said(poses), body).toEqual([true]);
		}
	});
});

it('starts to smoke for the others when it is hit (#3038)', () => {
	const run = sound;
	const { watcher } = played('relay', {
		run,
		hands: still,
		ticks: 160,
		seat: 0,
		pipe: {},
		hitAt: 80
	});
	expect(said(during(watcher, false))).toEqual([false]);
	expect(during(watcher, true).length).toBeGreaterThan(30);
	expect(said(during(watcher, true))).toEqual([true]);
});

it('a view says it of a damaged Veritech alone, and never how damaged (#3038)', () => {
	const machine = (run: Run) => Object.values(viewOf(two(run, sound), 'ben', calm).machines!)[0]!;
	expect(machine(damaged).smokes).toBe(true);
	expect(machine({ ...damaged, death: { ...HIT, hits: 2 } })).toEqual(machine(damaged));
	expect(machine(sound)).not.toHaveProperty('smokes');
});

describe('the smoke on the wire (#3038)', () => {
	const { parked, ...onFoot } = seatPose(sound, 90);
	const seated = seatPose({ ...sound, foot: null }, 90);
	const left = { ...parked!, smokes: true } as const;

	it('the door lets it in and a snapshot brings it back, at no number more', () => {
		const smoky: Pose[] = [
			{ ...seated, smokes: true },
			{ ...onFoot, parked: left },
			{ ...onFoot, parked: left, held: 'kit' },
			{ ...onFoot, parked: left, stance: 'crouch' }
		];
		for (const p of smoky) expect(isPose(p)).toBe(true);
		for (const wrong of [false, 1, 'yes', null, undefined]) {
			expect(isPose({ ...seated, smokes: wrong }), String(wrong)).toBe(false);
			expect(isPose({ ...onFoot, parked: { ...left, smokes: wrong } }), String(wrong)).toBe(false);
		}
		const players = [...smoky, seated, { ...onFoot, parked: parked! }].map((pose, i) => ({
			id: i + 1,
			pose
		}));
		expect(decodeSnap(encodeSnap({ tick: 90, players }))).toEqual({ tick: 90, players });
		const one = (pose: Pose) => encodeSnap({ tick: 90, players: [{ id: 1, pose }] });
		expect(one(smoky[0]!)).toHaveLength(one(seated).length);
		expect(one(smoky[1]!)).toHaveLength(one({ ...onFoot, parked: parked! }).length);
		// Said of no Veritech, it spoils nobody's snapshot.
		expect(decodeSnap(one({ ...onFoot, smokes: true }))?.players).toEqual([
			{ id: 1, pose: onFoot }
		]);
	});

	it('a craft left standing is sent again the moment it stops', () => {
		expect(sameParked(left, parked)).toBe(false);
		expect(packParked(left).smokes).toBe(true);
		expect(packParked(parked!)).not.toHaveProperty('smokes');
	});
});
