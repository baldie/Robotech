/**
 * Going down, and coming back after the wave (#3032; multiplayer spec sections
 * 8.2 and 10, phase 5): the room holds a player who is missing in action, whatever
 * their page or their connection does, and ends the world when nobody is left up.
 */
import { describe, expect, it } from 'vitest';
import { ARRIVAL_GAP_MS, onRoute } from '../../arrival/arrival';
import { STEP_MS } from '../../loop';
import { playerIdOf } from '../../players/world';
import type { Run } from '../../run';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { gunner, SMALL } from './coop.checks';
import { createRoomHost } from './host';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom } from './room';
import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld } from './roomWorld';
import { record } from './script.checks';
import { createSharedClient } from './sharedClient';
import { createSharedRoom, type SharedOptions } from './sharedRoom.checks';
import { createSimTransport, type SimOptions } from './sim';

/** `run`'s Veritech lost with them in it in the first wave, `ago` ms back. */
const lost = (run: Run, ago = 0): Run => {
	const at = run.craft.position;
	const mia = { atMs: run.clock - ago, afoot: false, at, from: null, wave: 0 };
	return { ...run, death: { hits: 3, hitAt: run.clock - ago, mia } };
};
/** Seat 0 has the first wave's last foe before their gun; `down` of the others are lost. */
const starts = (down: readonly number[]) => {
	let seated = 0;
	return () => {
		const i = seated++;
		return down.includes(i) ? lost(gunner(i)) : gunner(i);
	};
};
/** Pages in one small world, seat 0 shooting from tick `from` on. */
function room(
	players: number,
	down: readonly number[],
	from: number,
	over: Partial<SharedOptions> = {}
) {
	const h = createSharedRoom({
		players,
		rules: SMALL,
		world: { start: starts(down) },
		script: (i, t) => record(t, { fire: i === 0 && t > from }),
		...over
	});
	const id = (i: number) => playerIdOf(h.pages[i]!.mp.token!);
	return { ...h, id, mia: (i: number) => h.inside.world!.players[id(i)]!.mia };
}

describe('one player goes down (#3032)', () => {
	it('the wave goes on without them at full rate, no press brings them back, and its end does: by the doors, the alarm heard by all', () => {
		const h = room(2, [1], 150, { pipe: { delay: 50 } });
		h.run(30);
		const clock = h.inside.world!.clock;
		h.run(100);
		expect(h.inside.world!.clock - clock).toBeCloseTo(100 * STEP_MS, 3);
		expect(h.inside.world!.waves).toMatchObject({ phase: 'fighting', index: 0 });
		h.again(1);
		h.run(15);
		expect(h.mia(1), 'a press is no way out of it').not.toBeNull();
		expect(h.pages[1]!.run!.death.mia).not.toBeNull();
		expect(h.pages[1]!.client.entries).toBe(1);
		for (let t = 0; t < 300 && h.mia(1); t++) h.run(1);
		expect(h.inside.world!.waves!.phase).toBe('quiet');
		expect(h.mia(1)).toBeNull();
		expect(onRoute(h.inside.world!.players[h.id(1)]!.arrival)).toBe(true);
		h.run(20);
		const back = h.pages[1]!;
		expect(back.run!.death.mia).toBeNull();
		expect(back.run!.arrival!.phase).toBe('descent');
		expect(back.client.entries).toBe(1);
		expect(back.wrong).toBe(0);
		expect(h.pages.map((p) => p.heard.filter((s) => s.siren).length)).toEqual([1, 1]);
		expect(h.pages.flatMap((p) => p.heard.filter((s) => s.breach || s.waves?.newHole))).toEqual([]);
	});

	it('two down together, both pressing to go again, come back one after the other', () => {
		const h = room(3, [1, 2], 60);
		h.run(20);
		h.again(1);
		h.again(2);
		h.run(20);
		expect([h.mia(1), h.mia(2)]).not.toContain(null);
		const back: (number | null)[] = [null, null];
		for (let t = 0; t < 500 && back.includes(null); t++) {
			h.run(1);
			[1, 2].forEach((seat, i) => {
				if (back[i] === null && !h.mia(seat)) back[i] = t;
			});
		}
		expect(back).not.toContain(null);
		expect(Math.abs(back[0]! - back[1]!) * STEP_MS).toBeGreaterThanOrEqual(
			ARRIVAL_GAP_MS - STEP_MS
		);
		h.run(5);
		expect(h.pages.map((p) => p.client.entries)).toEqual([1, 1, 1]);
	});

	it('lost in the last wave, they are back once the boss is down: nothing ends there', () => {
		let seated = 0;
		const last = (): Run => {
			const run = gunner(seated);
			const waves = { ...run.waves!, index: 2 };
			const own = seated++ ? lost(run) : run;
			const { mia } = own.death;
			return { ...own, waves, death: { ...own.death, mia: mia && { ...mia, wave: 2 } } };
		};
		const h = room(2, [], 30, { world: { start: last } });
		h.run(20);
		expect(h.mia(1)).not.toBeNull();
		h.run(300);
		expect(h.inside.world!.waves).toMatchObject({ index: 2, phase: 'quiet' });
		expect(h.mia(1)).toBeNull();
		expect(h.pages[1]!.run!.death.mia).toBeNull();
	});

	it('their Veritech is gone with them: the others see it no more', () => {
		const h = room(2, [1], 1e9, { pipe: { delay: 50 } });
		h.run(60);
		const [ada, ben] = h.pages;
		expect(ada!.mp.remotes(h.clock.now)).toEqual([]);
		// Whoever is up is still drawn to whoever is down.
		expect(ben!.mp.remotes(h.clock.now).map((r) => r.name)).toEqual(['Pilot 1']);
	});
});

/** A room on a clock that pages join and drop out of, each on its own pipe. */
function bare(start: () => Run) {
	const clock = createManualClock();
	const inside = createRoomWorld({ rules: SMALL, start });
	const hosted = createRoom({ seed: 1, world: inside });
	const host = createRoomHost(hosted);
	const pages: (() => void)[] = [];
	const step = () => {
		for (const p of pages) p();
		host.tick();
		clock.at(clock.now + STEP_MS, step);
	};
	clock.at(STEP_MS, step);
	const join = (pipe: SimOptions, fire: (t: number) => boolean, token?: string) => {
		const { client: near, server } = createSimTransport<RoomUp, RoomDown>(clock, pipe);
		host.connect(server);
		const mp = createMpClient(near, { name: 'Pilot', ...(token ? { token } : {}) });
		const client = createSharedClient(mp, { rules: SMALL, screen: () => PLAIN_SCREEN });
		const page = { mp, client, link: near, run: null as ReturnType<typeof client.start> | null };
		let t = 0;
		pages.push(() => {
			if (!near.open) return;
			if (!client.entries) return void (t % 10 || mp.keepAlive());
			page.run ??= client.start({ from: 'deck', speed: 0, stages: [] }, SMALL);
			const r = record(t, { fire: fire(t) });
			const hands = {
				launch: () => false,
				intent: () => r.stick!.intent,
				fire: () => r.held.fire
			};
			page.run = client.step(page.run, hands, SMALL).run;
			t++;
		});
		return page;
	};
	return {
		clock,
		inside,
		room: hosted,
		join,
		run: (ticks: number) => clock.advance(ticks * STEP_MS)
	};
}

describe('no way out of it (#3032, spec section 8.2)', () => {
	const slow: SimOptions = { delay: 300, jitter: 60 };

	it('over a slow pipe, a drop and a reconnect do not bring them back early; the wave’s end does', () => {
		let shoot = false;
		const h = bare(starts([1]));
		const ben = h.join(slow, () => shoot);
		h.run(120);
		const ada = h.join(slow, () => false);
		h.run(120);
		const token = ada.mp.token!;
		const mia = () => h.inside.world!.players[playerIdOf(token)]!.mia;
		const was = mia();
		expect(was).not.toBeNull();
		ada.link.close();
		h.run(200);
		const again = h.join(slow, () => false, token);
		h.run(200);
		expect(again.mp.token).toBe(token);
		expect(again.client.entries).toBe(1);
		expect(mia()).toEqual(was);
		expect(again.run!.death.mia).toEqual(was);
		shoot = true;
		for (let t = 0; t < 400 && mia(); t++) h.run(1);
		expect(h.inside.world!.waves!.phase).toBe('quiet');
		expect(mia()).toBeNull();
		h.run(60);
		expect(again.run!.death.mia).toBeNull();
		expect(ben.run!.death.mia).toBeNull();
	});

	/** Ben (seat 1, who shoots) and Ada (seat 2, down) straight on the room, no pipe. */
	const seated = () => {
		const inside = createRoomWorld({ rules: SMALL, start: starts([1]) });
		const r = createRoom({ seed: 1, world: inside });
		const hello = (conn: number, token?: string) => {
			const said: RoomUp = { kind: 'hello', v: MP_VERSION, name: 'P', ...(token ? { token } : {}) };
			return r.receive(conn, said)[0]!.message as Extract<RoomDown, { kind: 'welcome' }>;
		};
		const enter = (conn: number) =>
			r.receive(conn, { kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		hello(1);
		enter(1);
		const { token } = hello(2);
		enter(2);
		const player = playerIdOf(token!);
		const mia = () => inside.world!.players[player]?.mia;
		return { inside, r, hello, enter, token: token!, player, mia };
	};

	it('leaving gives up the seat and the machine; back in the same wave they are missing still', () => {
		const s = seated();
		const was = s.mia();
		expect(was).not.toBeNull();
		s.r.receive(2, { kind: 'bye' });
		expect(Object.keys(s.inside.world!.players)).toHaveLength(1);
		expect(Object.keys(s.inside.world!.machines), 'a freed seat leaves no machine').toHaveLength(1);
		expect(s.hello(3, s.token).token).toBe(s.token);
		s.enter(3);
		expect(s.mia()).toEqual(was);
		expect(Object.keys(s.inside.world!.machines)).toHaveLength(2);
	});

	it('a token goes with one seat at a time, and is worth nothing once that wave is over', () => {
		const s = seated();
		s.r.receive(2, { kind: 'bye' });
		expect(s.hello(3, s.token).token).toBe(s.token);
		// Another window with the same one is somebody new.
		expect(s.hello(4, s.token).token).not.toBe(s.token);
		s.r.receive(3, { kind: 'bye' });
		s.r.receive(4, { kind: 'bye' });
		// Never entered since: still remembered.
		expect(s.hello(5, s.token).token).toBe(s.token);
		s.r.receive(5, { kind: 'bye' });
		const fire = (tick: number): RoomUp => ({
			kind: 'input',
			records: [
				{
					tick,
					presses: [],
					stick: null,
					held: { fire: true, transformDown: false, exitDown: false, look: 0, aim: null }
				}
			],
			pose: null,
			world: { entry: 1, snap: null }
		});
		for (let t = 0; t < 200 && s.inside.world!.waves!.phase === 'fighting'; t++) {
			s.r.receive(1, fire(t));
			s.r.tick();
		}
		expect(s.inside.world!.waves!.phase).toBe('quiet');
		s.r.tick();
		expect(s.hello(6, s.token).token).not.toBe(s.token);
	});
});

describe('the last one up is gone, not down (#3648)', () => {
	it('they leave: both who wait are back in the same wave, with no refresh and no new entry', () => {
		const h = room(3, [1, 2], 1e9, { pipe: { delay: 50 } });
		h.run(300);
		expect([h.mia(1), h.mia(2)], 'one is still up').not.toContain(null);
		h.pages[0]!.mp.close();
		h.run(200);
		expect([h.mia(1), h.mia(2)]).toEqual([null, null]);
		for (const page of h.pages.slice(1)) {
			expect(page.run!.death.mia).toBeNull();
			expect(page.run!.waves!.over).toBeUndefined();
			expect(page.client.entries).toBe(1);
			expect(page.wrong).toBe(0);
		}
		expect(h.inside.world!.waves).toMatchObject({ phase: 'fighting', index: 0 });
		expect(h.room.lost).toBe(false);
	});

	it('they drop: a blip changes nothing, a held seat lets whoever waits back in', () => {
		const h = bare(starts([1]));
		const ben = h.join({}, () => false);
		h.run(30);
		const ada = h.join({}, () => false);
		h.run(300);
		const mia = () => h.inside.world!.players[playerIdOf(ada.mp.token!)]!.mia;
		ben.link.close();
		h.run(60);
		const again = h.join({}, () => false, ben.mp.token!);
		h.run(300);
		expect(again.client.entries).toBe(1);
		expect(mia(), 'back within the coast').not.toBeNull();
		again.link.close();
		h.run(60);
		expect(mia(), 'not held yet').not.toBeNull();
		h.run(80);
		expect(mia()).toBeNull();
		expect(ada.run!.death.mia).toBeNull();
		expect(h.room.roster.map((r) => !!r.held)).toEqual([true, false]);
	});

	it('they leave after one who was down did: coming back, that one is let in', () => {
		const h = bare(starts([1]));
		const ben = h.join({}, () => false);
		h.run(30);
		const ada = h.join({}, () => false);
		h.run(300);
		const token = ada.mp.token!;
		ada.mp.close();
		h.run(10);
		ben.mp.close();
		h.run(10);
		expect(h.room.roster).toEqual([]);
		const again = h.join({}, () => false, token);
		h.run(60);
		expect(again.mp.token).toBe(token);
		expect(h.inside.world!.players[playerIdOf(token)]!.mia).toBeNull();
		expect(again.run!.death.mia).toBeNull();
		expect(h.room.lost).toBe(false);
	});
});

describe('somebody new is up before one who was down and gone is back (#3648)', () => {
	/** Ben up and Ada down, both long in; Ada's page is gone first, by `how`, then Ben leaves. */
	const emptied = (how: 'drops' | 'leaves', newcomer = true) => {
		const h = bare(starts([1]));
		const ben = h.join({}, () => false);
		h.run(30);
		const ada = h.join({}, () => false);
		h.run(300);
		const token = ada.mp.token!;
		ada.link.close();
		h.run(150);
		ben.mp.close();
		// Held for 30 s, then freed.
		h.run(how === 'drops' ? 10 : 2000);
		expect(h.room.roster).toHaveLength(how === 'drops' ? 1 : 0);
		if (newcomer) h.join({}, () => false);
		h.run(60);
		const again = h.join({}, () => false, token);
		h.run(300);
		expect(again.mp.token).toBe(token);
		expect(h.inside.world!.waves!.phase).toBe('fighting');
		return h.inside.world!.players[playerIdOf(token)]!.mia;
	};

	it('back in their held seat, they wait for the wave as ever', () => {
		expect(emptied('drops')).not.toBeNull();
		// With nobody new there, they are let in.
		expect(emptied('drops', false)).toBeNull();
	});

	it('back after their seat was freed, they wait for the wave as ever', () => {
		expect(emptied('leaves')).not.toBeNull();
		expect(emptied('leaves', false)).toBeNull();
	});
});

describe('the last one standing goes down (#3032, #1549)', () => {
	it('the world ends for everybody: each page is told, and the room lets nobody else in', () => {
		const h = room(2, [0, 1], 1e9, { pipe: { delay: 50 } });
		h.run(60);
		expect(h.pages.map((p) => p.run!.waves!.over)).toEqual(['mia', 'mia']);
		expect(h.room.lost).toBe(true);
		h.again(0);
		h.run(30);
		expect(h.inside.world!.waves!.over, 'no press starts it again').toBe('mia');
		const hello: RoomUp = { kind: 'hello', v: MP_VERSION, name: 'Late' };
		expect(h.room.receive(99, hello)).toEqual([
			{ to: 99, message: { kind: 'refused', why: 'busy' } }
		]);
		expect(h.room.roster).toHaveLength(2);
	});

	it('it stays up long enough to be read, then it is over', () => {
		const h = room(2, [0, 1], 1e9);
		h.run(60);
		expect([h.room.lost, h.room.ended]).toEqual([true, false]);
		h.run(400);
		expect(h.room.ended).toBe(true);
		// One still up, and it is neither.
		const on = room(2, [1], 1e9);
		on.run(500);
		expect([on.room.lost, on.room.ended]).toEqual([false, false]);
	});
});
