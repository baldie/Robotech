import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../loop';
import { pickDeath } from '../../death/death';
import type { RunRules } from '../../run';
import { OPEN_AIR, PIPES, wander } from '../predict.checks';
import { record } from './script.checks';
import { createSharedRoom, deck, type SharedOptions } from './sharedRoom.checks';

/**
 * Pages in a hosted room that steps one world (#2434; multiplayer spec section
 * 10, phase 4b item 4): the server is the only truth about every player, and no
 * page waits for it. `sharedClient.sweep.test.ts` plays it for longer.
 */
const PLAY = 240;
/** What the room lets queue up before it begins on a page's records (room `BEGIN_AFTER`), at 120 m/s and a boost (m). */
const BEHIND = 6;
/** Half a second flown on the last hands heard, turning and boosting, before the burst puts it right (m). */
const STALLED = 50;
const two = (over: Partial<SharedOptions> = {}) => createSharedRoom({ script: wander, ...over });
const apart = (a: { x: number; y: number; z: number }, b: typeof a) =>
	Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('two pages in one shared world (#2434)', () => {
	it.each(PIPES)(
		'on $name: every view taken is the server’s, and the page is where its hands have put it',
		({ pipe, bound }) => {
			const h = two({ pipe });
			h.run(PLAY);
			for (const p of h.pages) {
				expect(p.client.entries).toBe(1);
				expect(p.snaps).toBeGreaterThan(40);
				expect(p.wrong).toBe(0);
				// Whole only until the first word comes back.
				expect(p.keyframes).toBeLessThan(20);
				expect(p.client.drift!.snaps).toBeGreaterThan(20);
				expect(p.client.drift!.worst.metres).toBeLessThanOrEqual(
					bound && (pipe.stalls ? STALLED : bound + BEHIND)
				);
				if (!bound) expect(p.client.drift!.desyncs).toBe(0);
			}
		}
	);

	it('the exact hash of each player’s record never differs on one engine', () => {
		const h = two({ pipe: { delay: 50 }, world: { hashEvery: 30 } });
		h.run(PLAY);
		for (const p of h.pages) {
			expect(p.client.drift!.hashes).toBeGreaterThan(4);
			expect(p.client.drift!.hashMisses).toBe(0);
		}
	});

	it('each draws the other where the server has them, held once they drop', () => {
		const h = two({ pipe: { delay: 50 } });
		h.run(PLAY);
		const [a, b] = h.pages;
		const seen = a!.mp.remotes(h.clock.now);
		expect(seen.map((r) => r.name)).toEqual(['Pilot 2']);
		const at = h.inside.truth(b!.mp.you!)!.craft;
		// 100 ms back, and a trip.
		expect(apart(seen[0]!.pose, at.position)).toBeLessThan(at.speed * 0.4);
		expect(a!.mp.latest(b!.mp.you!)!.form).toBe(h.inside.truth(b!.mp.you!)!.mode!.form);
	});

	it('what a page does is heard there once, and never as the other’s', () => {
		const h = two({ pipe: { delay: 50 } });
		h.run(PLAY);
		// `wander` presses Transform at 40, then every 150: twice for the first, once for the other.
		const forms = h.pages.map((p) => p.heard.filter((s) => s.form).length);
		expect(forms).toEqual([2, 1]);
	});
});

describe('one page’s trouble is its own (#2434)', () => {
	const still = (i: number, t: number) => (i === 0 && t >= 60 ? null : wander(i, t));

	it('a page that stops, hidden or held by its own screen, leaves the world at 60 Hz', () => {
		const h = two({ script: still });
		h.run(60);
		const from = h.inside.world!.clock;
		h.run(300);
		expect(h.inside.world!.clock - from).toBeCloseTo(300 * STEP_MS, 3);
		expect(h.pages[1]!.client.drift!.desyncs).toBe(0);
		expect(h.pages[1]!.snaps).toBeGreaterThan(100);
	});

	it('back after a pause it is put right within a second, and stays right', () => {
		const pause = (i: number, t: number) => (i === 0 && t >= 60 && t < 300 ? null : wander(i, t));
		const h = two({ script: pause, pipe: { delay: 50 } });
		h.run(380);
		const { drift } = h.pages[0]!.client;
		const then = drift!.desyncs;
		expect(drift!.snaps).toBeGreaterThan(20);
		h.run(120);
		expect(drift!.desyncs).toBe(then);
		// Kept in touch while it was away, it was never sent the world whole again.
		expect(h.pages[0]!.keyframes).toBeLessThan(20);
	});

	it('the stick let go is let go in the world, after everything before it, and the craft waits there (#3011)', () => {
		const h = two({ script: (i, t) => (t < 60 ? wander(i, t) : null) });
		h.run(61);
		const p = h.pages[0]!;
		h.letGo(0);
		h.run(20);
		const { roll, yaw } = h.inside.truth(p.mp.you!)!;
		expect(Math.abs(roll) + Math.abs(yaw)).toBeLessThan(0.2);
		expect(h.inside.truth(h.pages[1]!.mp.you!)!.clock).toBeGreaterThan(0);
		const at = h.inside.truth(p.mp.you!)!.craft.position;
		h.run(60);
		// Their craft stays in the world, where they left it.
		expect(apart(h.inside.truth(p.mp.you!)!.craft.position, at)).toBeLessThan(1e-6);
	});

	it('a page the room let go while it built its city still gets in', () => {
		const h = two({ slow: 400 });
		h.run(60);
		expect(h.pages.map((p) => p.client.entries)).toEqual([1, 1]);
		expect(h.room.roster).toHaveLength(2);
	});

	it('let go by the room after a long silence, it comes back in by itself', () => {
		const quiet = (i: number, t: number) => (i === 0 && t >= 60 && t < 460 ? null : wander(i, t));
		const h = two({ script: quiet, alive: false, room: { silentTicks: 300 } });
		h.run(440);
		expect(h.room.roster.map((r) => r.name)).toEqual(['Pilot 2']);
		h.run(120);
		expect(h.pages[0]!.client.entries).toBe(2);
		expect(h.room.roster).toHaveLength(2);
		expect(h.inside.truth(h.pages[0]!.mp.you!)).not.toBeNull();
	});
});

describe('missing in action in a shared world (#2434)', () => {
	it('starting again is a new craft in the same world; a player still up keeps theirs', () => {
		let starts = 0;
		const lost = (rules: RunRules) => {
			const run = deck(rules);
			const mia = { atMs: 0, afoot: false, at: run.craft.position, from: null };
			return starts++ === 0 ? { ...run, death: { ...run.death, mia } } : run;
		};
		const h = two({
			rules: { ...OPEN_AIR, death: pickDeath('') },
			world: { start: lost },
			script: wander
		});
		h.run(60);
		const [a, b] = h.pages;
		expect(a!.run?.death.mia ?? null).not.toBeNull();
		const clock = h.inside.world!.clock;
		h.again(0);
		h.again(1);
		const cuts = a!.client.entries;
		h.run(30);
		expect([cuts, a!.client.entries, b!.client.entries]).toEqual([1, 2, 1]);
		expect(a!.run!.death.mia).toBeNull();
		expect(h.inside.world!.clock).toBeGreaterThan(clock);
		expect(Object.keys(h.inside.world!.players)).toHaveLength(2);
		expect(Object.keys(h.inside.world!.machines)).toHaveLength(2);
	});

	it('an act that is the server’s alone changes nothing', () => {
		const h = two({ script: (_, t) => record(t) });
		h.run(30);
		const p = h.pages[0]!;
		expect(p.run).not.toBeNull();
		const same = p.client.act(p.run!, { kind: 'strand' }, h.rules);
		expect(same).toBe(p.run);
		expect(p.client.act(p.run!, { kind: 'quit' }, h.rules)).toBe(p.run);
	});
});
