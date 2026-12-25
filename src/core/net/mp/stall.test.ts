/**
 * A player whose page or connection stalls (#3011; multiplayer spec section 10,
 * phase 4b item 4): the room holds them where their page last had them, in the
 * world and still to be hit, and gives their late records the time they missed.
 * Nobody is flown on blind, and nobody else's world waits.
 */
import { describe, expect, it } from 'vitest';
import type { Run } from '../../run';
import { calm, rules as fought, start } from '../../players/stepWorld.checks';
import { bodyAt } from '../../playerMode';
import { STAND_STILL } from '../../onfoot';
import { STEP_MS } from '../../loop';
import { OPEN_AIR } from '../predict.checks';
import type { InputRecord } from '../messages';
import { MP_VERSION } from './messages';
import { createRoom } from './room';
import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld, type RoomWorld } from './roomWorld';
import { record } from './script.checks';
import { createSharedRoom, deck, type SharedOptions } from './sharedRoom.checks';
import { toWire } from './wire';

type Point = { readonly x: number; readonly y: number; readonly z: number };
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const DELAY = { delay: 30 };
/** The tick the first page stops on. */
const FROM = 90;
/** A step at 120 m/s is 2 m; what is eased in on top is under `EASE_MOST` (core/net/predict). */
const SMOOTH = 5;

const forward = (_: number, tick: number) => record(tick);

/** Two pages, the first of them stopped dead for `ticks` from `FROM`, hearing and saying nothing. */
function stalled(ticks: number, over: Partial<SharedOptions> = {}) {
	const { script = forward, ...rest } = over;
	const h = createSharedRoom({
		pipe: DELAY,
		alive: false,
		...rest,
		script: (i, t) => (i === 0 && t >= FROM && t < FROM + ticks ? null : script(i, t))
	});
	const [me, mate] = h.pages;
	const seen = () => bodyAt(me!.run! as Run);
	const truth = () => bodyAt(h.inside.truth(me!.mp.you!)!);
	while (me!.heard.length < FROM) h.run(1);
	const last = seen();
	// What was on its way has come, and been stepped.
	h.run(10);
	const held = truth();
	const clock = h.inside.world!.clock;
	const mates = mate!.heard.length;
	const ticks0 = h.room.ticks;
	h.run(ticks - 10);
	expect(h.room.roster, 'the seat is still theirs').toHaveLength(2);
	const waited = {
		moved: apart(truth(), held),
		off: apart(truth(), last),
		clock: h.inside.world!.clock - clock,
		mates: mate!.heard.length - mates,
		ticks: h.room.ticks - ticks0
	};
	let [jump, was] = [0, last];
	for (let t = 0; t < 120; t++) {
		h.run(1);
		jump = Math.max(jump, apart(seen(), was));
		was = seen();
	}
	expect(me!.heard.length, 'it steps again').toBeGreaterThan(FROM + 100);
	return { h, me: me!, mate: mate!, waited, jump };
}

describe('a page that stalls (#3011)', () => {
	it.each([
		['0.25 s', 15],
		['1 s', 60],
		['2 s', 120],
		['7 s', 420]
	])('in Fighter for %s: it carries on from where it last saw itself', (_, ticks) => {
		const s = stalled(ticks);
		expect(s.jump).toBeLessThan(SMOOTH);
		expect(s.me.client.drift!.cuts).toBe(0);
		expect(s.waited.moved).toBeLessThan(1e-6);
		expect(s.waited.off).toBeLessThan(1e-3);
		// The same craft, in the same seat.
		expect(s.me.client.entries).toBe(1);
		expect(s.h.room.roster).toHaveLength(2);
		// The world, and the other page in it, never waited.
		expect(s.waited.ticks).toBeGreaterThanOrEqual(ticks - 11);
		expect(s.waited.clock).toBeCloseTo(s.waited.ticks * STEP_MS, 3);
		expect(s.waited.mates).toBe(s.waited.ticks);
		expect(s.mate.client.drift!.desyncs).toBe(0);
	});

	it('flying in among real buildings: it is not flown into one meanwhile', () => {
		const s = stalled(180, {
			rules: calm,
			world: { start: () => start(calm) },
			players: 2
		});
		expect(s.waited.moved).toBeLessThan(1e-6);
		expect(s.jump).toBeLessThan(SMOOTH);
	});

	it('in Guardian: it waits in the air where it was', () => {
		const s = stalled(120, {
			script: (_, t) =>
				record(t, {
					presses: t === 5 ? ['transform', 'transformUp'] : [],
					intent: { pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false }
				})
		});
		expect(s.me.run!.mode!.form).toBe('guardian');
		expect(s.waited.moved).toBeLessThan(1e-6);
		expect(s.jump).toBeLessThan(SMOOTH);
	});

	it.each([
		['on foot', { kind: 'repair', pose: 'craft', out: null }],
		['at the wheel', { kind: 'drive', dying: false }]
	] as const)('%s: they wait where they were', (_, stage) => {
		const s = stalled(120, {
			rules: calm,
			world: { start: () => start(calm, stage) },
			script: (_, t) => record(t, { foot: { ...STAND_STILL, forward: 1, sprint: true } })
		});
		expect(s.waited.moved).toBeLessThan(1e-6);
		expect(s.jump).toBeLessThan(2);
	});
});

describe('a connection that stalls while the page flies on (#3011)', () => {
	it.each([500, 1000, 2000])(
		'for %d ms: the late records are all flown, and nothing jumps',
		(ms) => {
			const h = createSharedRoom({
				script: (_, t) =>
					record(t, {
						intent: { pitch: 0, yaw: Math.sin(t / 40) * 0.4, roll: 0, throttle: 0.6, boost: false }
					}),
				pipe: { ...DELAY, stalls: [{ at: 1500, ms }] }
			});
			h.run(90 + (2 * ms) / STEP_MS + 60);
			for (const p of h.pages) {
				expect(p.client.drift!.worst.metres).toBeLessThan(1);
				expect(p.client.drift!.cuts).toBe(0);
				expect(p.wrong).toBe(0);
			}
		}
	);
});

/** One seat in a real room's world, by hand. */
function byHand(options: { rules?: typeof OPEN_AIR; begin?: () => Run } = {}) {
	const rules = options.rules ?? OPEN_AIR;
	const inside = createRoomWorld({ rules, start: options.begin ?? deck });
	const room = createRoom({ seed: 1, world: inside });
	room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'Rick' });
	room.receive(1, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
	const send = (records: readonly InputRecord[]) => {
		for (let i = 0; i < records.length; i += 3)
			room.receive(1, {
				kind: 'input',
				records: records.slice(i, i + 3).map(toWire),
				pose: null,
				world: { entry: 1, snap: null }
			});
	};
	const tick = (n: number) => {
		for (let i = 0; i < n; i++) room.tick();
	};
	return { room, inside, send, tick, at: () => inside.truth(1)!.craft.position };
}
const records = (from: number, n: number) => Array.from({ length: n }, (_, i) => record(from + i));

describe('what a stall is worth (#3011)', () => {
	it('is no way to dodge: held where they are, a player is hurt as ever', () => {
		// Low over the street, three Regults round them.
		const begin = () => {
			const run = start(fought, { kind: 'foes', count: 3, ahead: 60 });
			const craft = { ...run.craft, position: { ...run.craft.position, y: 50 } };
			return { ...run, craft, craftBefore: craft };
		};
		const s = byHand({ rules: fought, begin });
		s.send(records(0, 6));
		s.tick(10);
		const from = s.at();
		const whole = s.inside.truth(1)!;
		let [hurt, moved] = [false, 0];
		for (let t = 0; t < 1500 && !hurt; t++) {
			s.room.receive(1, {
				kind: 'input',
				records: [],
				pose: null,
				world: { entry: 1, snap: null }
			});
			s.tick(1);
			const now = s.inside.truth(1)!;
			moved = Math.max(moved, apart(now.craft.position, from));
			hurt =
				now.death.hits > whole.death.hits ||
				!!now.death.mia ||
				now.shield.hitAt !== whole.shield.hitAt;
		}
		expect(moved).toBeLessThan(1e-6);
		expect(hurt).toBe(true);
	});

	it('gives back the time missed and no more, however fast the records come', () => {
		const s = byHand();
		s.send(records(0, 3));
		s.tick(5);
		const from = s.at().z;
		s.tick(60);
		expect(s.at().z).toBeCloseTo(from, 6);
		// Ten times too many: the 60 ticks owed are flown on top of each tick's own, and no more.
		for (let t = 0; t < 120; t++) {
			s.send(records(3 + t * 9, 9));
			s.tick(1);
		}
		const caught = Math.abs(s.at().z - from) / 2;
		expect(caught).toBeGreaterThan(170);
		expect(caught).toBeLessThan(185);
	});

	it('is caught up a few steps a tick for the whole room, so it slows nobody’s world', () => {
		const ahead: number[] = [];
		const seats = new Set<number>();
		const world = {
			playerOf: (token: string) => token,
			enter: (seat: number) => void seats.add(seat),
			remembers: () => false,
			lost: false,
			wave: 1,
			has: (seat: number) => seats.has(seat),
			holds: () => true,
			leave: (seat: number) => void seats.delete(seat),
			letGo: () => {},
			screen: () => {},
			took: () => {},
			step: (_: number, __: unknown, more?: ReadonlyMap<number, unknown>) =>
				void ahead.push(more?.size ?? 0),
			snap: () => null,
			truth: () => null,
			world: null
		} satisfies RoomWorld & { holds: unknown };
		const room = createRoom({ seed: 1, world });
		const all = (from: number, n: number) => {
			for (let conn = 1; conn <= 8; conn++)
				for (let i = 0; i < n; i += 3)
					room.receive(conn, {
						kind: 'input',
						records: records(from + i, 3).map(toWire),
						pose: null,
						world: { entry: 1, snap: null }
					});
		};
		for (let conn = 1; conn <= 8; conn++) {
			room.receive(conn, { kind: 'hello', v: MP_VERSION, name: `P${conn}` });
			room.receive(conn, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		}
		all(0, 3);
		for (let t = 0; t < 65; t++) room.tick();
		all(3, 60);
		for (let t = 0; t < 300; t++) {
			if (t % 3 === 0) all(63 + t, 3);
			room.tick();
		}
		expect(Math.max(...ahead)).toBeGreaterThan(0);
		expect(Math.max(...ahead)).toBeLessThanOrEqual(2);
		// ...and everybody is caught up in the end.
		for (let seat = 1; seat <= 8; seat++) expect(room.queued(seat)).toBeLessThan(10);
	});
});

/** A seat whose world only counts: the late records it was given, and every tick it was not waiting. */
function counted() {
	const steps = { late: 0, own: 0, waited: 0 };
	let can = true;
	let inside = false;
	const world: RoomWorld = {
		playerOf: (token) => token,
		enter: () => void (inside = true),
		remembers: () => false,
		lost: false,
		wave: 1,
		has: () => inside,
		holds: () => can,
		leave: () => void (inside = false),
		letGo: () => {},
		screen: () => {},
		took: () => {},
		step: (_, reads, late) => {
			steps.late += late?.size ?? 0;
			steps[reads.get(1) === 'held' ? 'waited' : 'own']++;
		},
		snap: () => null,
		truth: () => null,
		world: null
	};
	const room = createRoom({ seed: 1, world });
	room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'Rick' });
	room.receive(1, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
	let made = 0;
	/** The page makes `n` records, and they all come at once. */
	const send = (n: number) => {
		for (let i = 0; i < n; i += 3) {
			room.receive(1, {
				kind: 'input',
				records: records(made, Math.min(3, n - i)).map(toWire),
				pose: null,
				world: { entry: 1, snap: null }
			});
			made += Math.min(3, n - i);
		}
	};
	const quiet = (n: number) => {
		for (let t = 0; t < n; t++) room.tick();
	};
	/** `n` ticks played as ever: three records every third tick. */
	const play = (n: number) => {
		for (let t = 0; t < n; t += 3) {
			send(3);
			quiet(3);
		}
	};
	send(3);
	quiet(5);
	play(30);
	return {
		steps,
		/** The page itself stops for `n` ticks: it makes no record, and none is late. */
		freeze: (n: number, waits: boolean) => {
			can = waits;
			quiet(n);
			can = true;
			play(60);
		},
		/** The connection stalls, the page playing on: the player waits through `waits` of it, then is moved on through `coasts`. */
		stall: (waits: number, coasts: number) => {
			const late = steps.late;
			quiet(waits);
			can = false;
			quiet(coasts);
			can = true;
			send(waits + coasts);
			play(300);
			return steps.late - late;
		}
	};
}

describe('late records, and what they are for (#3042)', () => {
	it('a stretch the player was moved through is not stepped again, whatever they waited before', () => {
		const s = counted();
		s.freeze(300, true);
		expect(s.steps.waited).toBeGreaterThan(290);
		// A car in a Battloid's hands: moved on through all of it.
		expect(s.stall(0, 60)).toBe(0);
	});

	it.each([
		[60, 30],
		[30, 60],
		[200, 40]
	])(
		'of a stall waited through for %d ticks, then not for %d, only the first is',
		(waits, coasts) => {
			const s = counted();
			s.freeze(300, true);
			s.freeze(60, false);
			const late = s.stall(waits, coasts);
			expect(late).toBeLessThanOrEqual(waits);
			// What is left of a queue once it is short again is no longer late.
			expect(late).toBeGreaterThanOrEqual(waits - 8);
		}
	);
});
