/**
 * What another player's pilot holds (#3037): it was drawn on their own page
 * and on no other, for neither room said it. Played by core's own step in both:
 * the relay, and one stepped world.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createBeacon } from '../../beacon/beacon';
import { heldOf, type ItemKind } from '../../hand/hand';
import { HOLDS } from '../../hold/hold';
import { STEP_MS } from '../../loop';
import { STAND_STILL } from '../../onfoot';
import { afoot, calm, start } from '../../players/stepWorld.checks';
import { stepRun, type Run } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import type { InputRecord } from '../messages';
import { createMpClient, type MpClient } from './client';
import { createManualClock } from './clock';
import { createRoomHost } from './host';
import type { CarRide, Pose, RoomDown, RoomUp } from './messages';
import { createRoom } from './room';
import { record } from './script.checks';
import { seatPose } from './seat';
import { createSharedRoom } from './sharedRoom.checks';
import { createSimTransport, type SimOptions } from './sim';
import { decodeSnap, encodeSnap } from './snap';
import { isPose } from './wire';

const quiet = { lead: null, waves: null } as const;
const bare: Run = { ...afoot(calm), ...quiet };

/** On foot with `kind` in the hand. */
function holding(kind: ItemKind): Run {
	if (kind === 'kit') return { ...bare, repair: { ...bare.repair!, toolkit: true } };
	if (kind === 'tape') return { ...bare, cassette: { ...bare.cassette!, phase: 'carried' } };
	return { ...bare, beacon: { ...createBeacon(), phase: 'carried' } };
}
/** Somebody else in the world `run`'s player is in: their own hand empty. */
const beside = (run: Run): Run => ({
	...bare,
	...(run.cassette?.phase === 'carried' && { cassette: { ...run.cassette, heldBy: 'other' } }),
	...(run.beacon?.phase === 'carried' && { beacon: { ...run.beacon, heldBy: 'other' } })
});
const inHand = (run: Pick<Run, 'repair' | 'cassette' | 'beacon'>) =>
	heldOf(run.repair, run.cassette, run.beacon)?.kind;

type Hands = (tick: number) => InputRecord;
/** The holder walks and turns with it, stops, and puts it down. */
const DROP = 110;
const carries: Hands = (tick) =>
	record(tick, {
		presses: tick === DROP ? ['drop'] : [],
		foot: tick >= 10 && tick < 90 ? { ...STAND_STILL, forward: 1, turn: 0.02 } : STAND_STILL
	});
/** The Use held beside the damaged Veritech till the kit is spent. */
const USED = 20 + Math.ceil(HOLDS.repair / STEP_MS);
const mends: Hands = (tick) => {
	const r = record(tick, { foot: STAND_STILL, presses: tick === 20 ? ['exit'] : [] });
	return { ...r, held: { ...r.held, exitDown: tick >= 20 } };
};
const still: Hands = (tick) => record(tick, { foot: STAND_STILL });

/** One frame of a watcher's: the holder's pose as drawn, and what they held from its moment to `EARLY` on. */
interface Frame {
	readonly pose: Pose;
	readonly own: readonly (ItemKind | undefined)[];
}
/** Ticks before its time a change may show: a drawn pose between two has the newer one's item, as its stance (#2348). */
const EARLY = 6;
interface Played {
	/** The one there all along, and one who comes in with the item already in the hand. */
	readonly watcher: readonly Frame[];
	readonly joiner: readonly Frame[];
	/** What the watcher's own hand had, ever. */
	readonly mine: ReadonlySet<ItemKind | undefined>;
}
const LATE = 60;

type Room = 'relay' | 'shared world';
interface Play {
	readonly run: Run;
	readonly hands: Hands;
	readonly ticks: number;
	/** Which of the first two seats holds it. */
	readonly seat: 0 | 1;
	readonly pipe: SimOptions;
}

function played(room: Room, { run: first, hands, ticks, seat, pipe }: Play): Played {
	const own = new Map<number, ItemKind | undefined>();
	const watcher: Frame[] = [];
	const joiner: Frame[] = [];
	const mine = new Set<ItemKind | undefined>();
	const draw = (mp: MpClient, id: number | null | undefined, nowMs: number, into: Frame[]) => {
		const pose = mp.remotes(nowMs).find((r) => r.id === id)?.pose;
		if (!pose) return;
		const from = Math.floor(pose.tick);
		const ticks = Array.from({ length: Math.ceil(pose.tick) + EARLY - from }, (_, k) => from + k);
		if (own.has(from))
			into.push({ pose, own: ticks.filter((t) => own.has(t)).map((t) => own.get(t)) });
	};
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
				if (i !== seat) return mp.send(still(t), seatPose(bare, t));
				latch(device, hands(t));
				run = stepRun(run, replayInput(device, hands(t)), calm).run;
				own.set(t, inHand(run));
				mp.send(hands(t), seatPose(run, t));
			});
			host.tick();
			const id = pages[seat]!.you;
			draw(pages[1 - seat]!, id, clock.now, watcher);
			if (pages[2]) draw(pages[2], id, clock.now, joiner);
		}
		return { watcher, joiner, mine };
	}
	let seated = 0;
	const other = beside(first);
	const h = createSharedRoom({
		rules: calm,
		pipe,
		players: 3,
		late: { 2: LATE },
		world: { start: () => (seated++ === seat ? first : other) },
		alive: false,
		script: (i, tick) => (i === seat ? hands : still)(tick)
	});
	for (let t = 0; t < ticks; t++) {
		h.run(1);
		const id = h.pages[seat]!.mp.you!;
		const truth = h.inside.world && h.inside.truth(id);
		if (!truth) continue;
		own.set(h.room.ticks, inHand(truth));
		draw(h.pages[1 - seat]!.mp, id, h.clock.now, watcher);
		draw(h.pages[2]!.mp, id, h.clock.now, joiner);
		const page = h.pages[1 - seat]!.run;
		if (page) mine.add(inHand(page));
	}
	expect(h.pages.map((p) => p.wrong)).toEqual([0, 0, 0]);
	return { watcher, joiner, mine };
}

const during = (frames: readonly Frame[], held: ItemKind | undefined) =>
	frames.filter((f) => f.own.every((o) => o === held)).map((f) => f.pose);
const heldIn = (poses: readonly Pose[]) => [...new Set(poses.map((p) => p.held))];

const ROOMS: readonly (readonly [Room, string, SimOptions])[] = [
	['relay', 'a perfect pipe', {}],
	['relay', 'a slow, jittered pipe', { delay: 80, jitter: 20 }],
	['shared world', 'a perfect pipe', {}],
	['shared world', 'a slow, jittered pipe', { delay: 80, jitter: 20 }]
];
const HOLDERS: readonly (readonly [ItemKind, 0 | 1])[] = [
	['kit', 0],
	['kit', 1],
	['tape', 0],
	['beacon', 1]
];

describe.each(ROOMS)("another pilot's hand, %s on %s (#3037)", (room, _, pipe) => {
	describe.each(HOLDERS)('the %s, held by seat %i', (kind, seat) => {
		let seen: Played;
		beforeAll(() => {
			seen = played(room, { run: holding(kind), hands: carries, ticks: 190, seat, pipe });
		});

		it('is in it all the while they walk and turn, and gone once they put it down', () => {
			const held = during(seen.watcher, kind);
			expect(held.length).toBeGreaterThan(60);
			expect(heldIn(held)).toEqual([kind]);
			const [a, b] = [held[0]!, held.at(-1)!];
			expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2);
			expect(Math.abs(a.qy - b.qy)).toBeGreaterThan(0.1);
			const after = during(seen.watcher, undefined);
			expect(after.length).toBeGreaterThan(20);
			expect(heldIn(after)).toEqual([undefined]);
			// And never in the watcher's own.
			expect([...seen.mine].filter(Boolean)).toEqual([]);
		});

		it('is in it from the first frame of a player who joins mid-carry', () => {
			const held = during(seen.joiner, kind);
			expect(held.length).toBeGreaterThan(5);
			expect(new Set(seen.joiner[0]!.own)).toEqual(new Set([kind]));
			expect(heldIn(held)).toEqual([kind]);
			expect(heldIn(during(seen.joiner, undefined))).toEqual([undefined]);
		});
	});

	it('the kit leaves it when it is used up', () => {
		const run: Run = { ...start(calm, { kind: 'repair', pose: 'craft', out: null }), ...quiet };
		expect(inHand(run)).toBe('kit');
		const { watcher } = played(room, { run, hands: mends, ticks: USED + 90, seat: 0, pipe });
		expect(heldIn(during(watcher, 'kit'))).toEqual(['kit']);
		const spent = during(watcher, undefined);
		expect(spent.length).toBeGreaterThan(20);
		expect(heldIn(spent)).toEqual([undefined]);
	});
});

describe('a held item on the wire (#3037)', () => {
	const pose = seatPose(bare, 90);
	const car: CarRide = {
		key: 500_000_123,
		seat: 'driver',
		pitch: 0,
		roll: 0,
		lift: 0,
		health: 5,
		dead: false,
		blown: false
	};
	it.each(['kit', 'tape', 'beacon'] as const)(
		'%s: the door lets it in and a snapshot brings it back, in any stance and in a car',
		(held) => {
			const poses: Pose[] = [
				{ ...pose, held },
				{ ...pose, held, stance: 'crouch' },
				{ ...pose, held, stance: 'air' },
				{ ...pose, held, car }
			];
			for (const p of poses) expect(isPose(p)).toBe(true);
			for (const wrong of ['gun', '', 1, null, undefined])
				expect(isPose({ ...pose, held: wrong }), String(wrong)).toBe(false);
			const players = [...poses, pose].map((p, i) => ({ id: i + 1, pose: p }));
			const data = encodeSnap({ tick: 90, players });
			expect(decodeSnap(data)).toEqual({ tick: 90, players });
			// It costs a snapshot no number.
			const empty = encodeSnap({ tick: 90, players: [{ id: 1, pose }] });
			expect(encodeSnap({ tick: 90, players: [{ id: 1, pose: { ...pose, held } }] })).toHaveLength(
				empty.length
			);
		}
	);
});
