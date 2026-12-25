/**
 * Who is drawn faded because they stalled (#3049): a player nothing has come
 * from for about a second. The room says so in its roster, and only the look
 * changes: they wait where they are, still to be hit (#3011, ./stall.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { rules as fought, start } from '../../players/stepWorld.checks';
import type { Run } from '../../run';
import { OPEN_AIR } from '../predict.checks';
import { drawnFaded, MP_VERSION, type RoomDown } from './messages';
import { createRoom } from './room';
import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld } from './roomWorld';
import { record } from './script.checks';
import { createSharedRoom, deck } from './sharedRoom.checks';
import { toWire } from './wire';

const FROM = 90;

/** Two pages, 30 ms away; the first makes no record on the ticks `stopped` names. */
function pair(stopped: (tick: number) => boolean) {
	const h = createSharedRoom({
		pipe: { delay: 30 },
		script: (i, t) => (i === 0 && stopped(t) ? null : record(t))
	});
	const [me, mate] = h.pages;
	/** The first player, as the second page draws them. */
	const seen = () => mate!.mp.remotes(h.clock.now).find((r) => r.id === me!.mp.you)!;
	/** Runs `n` ticks: on which of them the second page drew the first faded. */
	const watch = (n: number) => {
		const on: number[] = [];
		for (let t = 0; t < n; t++) {
			h.run(1);
			if (drawnFaded(seen())) on.push(t);
		}
		return on;
	};
	while (me!.heard.length < FROM) h.run(1);
	return { h, me: me!, mate: mate!, seen, watch };
}

describe('a teammate whose page stalls, on another page (#3049)', () => {
	it('fades after about a second, and is back to normal as soon as they move again', () => {
		const s = pair((t) => t >= FROM && t < FROM + 240);
		const on = s.watch(240);
		expect(on[0] ?? 0).toBeGreaterThan(55);
		expect(on[0] ?? 0).toBeLessThan(75);
		// From then on, until they are back.
		expect(on).toHaveLength(240 - on[0]!);
		expect(s.seen().held, 'a stall is no dropped connection').toBeFalsy();
		// Its first records, over both trips.
		const after = s.watch(120);
		expect(after.length).toBeLessThan(12);
		expect(s.me.client.entries).toBe(1);
	});

	it('shows nothing of a stall under a second, however many there are', () => {
		// 0.75 s of every 1.5 s, five times; then for good.
		const s = pair((t) => t >= FROM && (t >= FROM + 450 || (t - FROM) % 90 < 45));
		expect(s.watch(450)).toEqual([]);
		expect(s.watch(120).length).toBeGreaterThan(30);
	});

	it('does not fade one with their menu open, whose page steps on (#3029)', () => {
		let gone = false;
		const s = pair(() => gone);
		s.h.letGo(0);
		s.me.client.away(true);
		expect(s.watch(600)).toEqual([]);
		// The same page then really stops.
		gone = true;
		expect(s.watch(120).length).toBeGreaterThan(30);
	});

	it('fades one whose page is hidden after the same second, not at once', () => {
		const s = pair((t) => t >= FROM);
		// As a browser hides it: the stick let go, and no record after.
		s.h.letGo(0);
		const on = s.watch(180);
		expect(on[0] ?? 0).toBeGreaterThan(55);
		expect(on[0] ?? 0).toBeLessThan(75);
	});
});

/** Two seats in a real room's world, by hand; the second plays on. */
function byHand(options: { rules?: typeof OPEN_AIR; begin?: () => Run } = {}) {
	const inside = createRoomWorld({
		rules: options.rules ?? OPEN_AIR,
		start: options.begin ?? deck
	});
	const room = createRoom({ seed: 1, world: inside });
	const rosters: (readonly { id: number; stalled?: boolean; held?: boolean }[])[] = [];
	const hear = (out: readonly { to: number; message: RoomDown }[]) => {
		for (const { to, message } of out)
			if (to === 2 && message.kind === 'roster') rosters.push(message.roster);
		return out;
	};
	const hello = (conn: number, token?: string) =>
		hear(
			room.receive(conn, {
				kind: 'hello',
				v: MP_VERSION,
				name: `Pilot ${conn}`,
				...(token === undefined ? {} : { token })
			})
		);
	const enter = (conn: number, entry: number) =>
		room.receive(conn, { kind: 'enter', entry, screen: PLAIN_SCREEN });
	const made = new Map<number, number>();
	const send = (conn: number, n: number, entry = 1) => {
		const from = made.get(conn) ?? 0;
		made.set(conn, from + n);
		room.receive(conn, {
			kind: 'input',
			records: Array.from({ length: n }, (_, i) => toWire(record(from + i))),
			pose: null,
			world: { entry, snap: null }
		});
	};
	/** `n` ticks, three of them at a time: the second seat's page plays, and the first's as `first` says. */
	const run = (n: number, first: (() => void) | null = null) => {
		for (let t = 0; t < n; t += 3) {
			send(2, 3);
			first?.();
			for (let i = 0; i < 3; i++) hear(room.tick().out);
		}
	};
	const said = () => room.roster.find((r) => r.id === 1)!;
	const [welcome] = hello(1);
	hello(2);
	enter(1, 1);
	enter(2, 1);
	run(30, () => send(1, 3));
	rosters.length = 0;
	const token = (welcome!.message as { token: string }).token;
	return { room, inside, rosters, hello, enter, send, run, said, token };
}

describe('what the room says of a stalled seat (#3049)', () => {
	it('is told once as it stalls and once as it is back', () => {
		const s = byHand();
		s.run(300);
		s.run(300, () => s.send(1, 3));
		expect(s.rosters.map((r) => r.map((e) => !!e.stalled))).toEqual([
			[true, false],
			[false, false]
		]);
	});

	it('leaves them in the world, faded and hurt as ever', () => {
		// Low over the street, three Regults round them.
		const begin = () => {
			const run = start(fought, { kind: 'foes', count: 3, ahead: 60 });
			const craft = { ...run.craft, position: { ...run.craft.position, y: 50 } };
			return { ...run, craft, craftBefore: craft };
		};
		const s = byHand({ rules: fought, begin });
		s.run(75);
		expect(s.said().stalled).toBe(true);
		const whole = s.inside.truth(1)!;
		let hurt = false;
		for (let t = 0; t < 1500 && !hurt; t += 3) {
			s.run(3, () => s.send(1, 0));
			const now = s.inside.truth(1)!;
			hurt =
				now.death.hits > whole.death.hits ||
				!!now.death.mia ||
				now.shield.hitAt !== whole.shield.hitAt;
		}
		expect(hurt).toBe(true);
		expect(s.said()).toMatchObject({ stalled: true });
		expect(s.said().held).toBeFalsy();
	});

	it('says nothing of a dropped connection but that it is held, after 2 s; one stalled first stays faded through it', () => {
		const dropped = byHand();
		dropped.room.leave(1);
		dropped.run(117);
		expect(drawnFaded(dropped.said())).toBe(false);
		dropped.run(9);
		expect(dropped.said()).toMatchObject({ held: true });
		expect(dropped.said().stalled).toBeFalsy();
		dropped.hello(3, dropped.token);
		expect(drawnFaded(dropped.said())).toBe(false);

		const first = byHand();
		first.run(75);
		first.room.leave(1);
		for (let t = 0; t < 180; t += 3) {
			first.run(3);
			expect(drawnFaded(first.said()), `${t} ticks after the drop`).toBe(true);
		}
		expect(first.said().held).toBe(true);
	});

	it('of one back after a drop: faded until their page plays again', () => {
		const s = byHand();
		s.run(75);
		s.room.leave(1);
		s.run(30);
		s.hello(3, s.token);
		s.run(30);
		expect(drawnFaded(s.said())).toBe(true);
		s.enter(3, 1);
		s.run(30, () => s.send(3, 3));
		expect(drawnFaded(s.said())).toBe(false);
	});
});
