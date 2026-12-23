import { describe, expect, it } from 'vitest';
import { add, length, sub, type Vec3 } from '../math';
import { createWorld, SOLO, stepWorld, type World } from '../players/world';
import type { Run } from '../run';
import { createLatches, handsOnly, latch, replayInput } from './input';
import type { InputRecord } from './messages';
import { createWorldHarness, type WorldHarness, type WorldHarnessOptions } from './mp/worldHarness';
import { ownHash } from './own';
import { createPredictor, EASE_MOST, EASE_STEPS, REPLAY_PER_STEP } from './predict';
import { flyer, OPEN_AIR, PIPES, wander } from './predict.checks';
import { viewOf, type View } from './view';

/**
 * The client that does not wait (#2432; multiplayer spec section 4.7, phase 4b
 * item 2): it steps its own player at once, and is corrected by what the
 * server says, on every pipe of the table and in both clock modes.
 */
const PLAY = 300;
const two = (over: Partial<WorldHarnessOptions> = {}): WorldHarness =>
	createWorldHarness({
		starts: [flyer(0), flyer(1)],
		rules: OPEN_AIR,
		clock: 'host',
		script: (i, tick) => (tick < PLAY ? wander(i, tick) : null),
		...over
	});
const own = (run: Run, i = 0) => ownHash(run, `p${i}`);

describe('two clients of one world (#2432)', () => {
	it('each is ahead of the server by what the pipe holds, on its own hands', () => {
		const h = two({ pipe: { delay: 150 } });
		h.run(120);
		for (const [i, c] of h.clients.entries()) {
			expect(c.unacked).toBeGreaterThan(12);
			expect(c.run.clock).toBeGreaterThan(h.truth(i).clock);
			expect(own(c.run, i)).not.toBe(own(h.truth(i), i));
		}
	});

	it.each(PIPES)(
		'on $name, the hands off and the pipe dry, each has the server’s own record exactly',
		({ pipe }) => {
			const h = two({ pipe });
			h.run(PLAY + 60);
			h.drain(60);
			for (const [i, c] of h.clients.entries()) {
				expect(h.ticks).toBeGreaterThan(PLAY - 10);
				expect(c.drift.snaps).toBeGreaterThan(50);
				expect(own(c.run, i)).toBe(own(h.truth(i), i));
				expect(c.unacked).toBe(0);
			}
		}
	);

	it.each(PIPES)('on $name, in play the prediction stays within $bound m', ({ pipe, bound }) => {
		const h = two({ pipe });
		h.run(PLAY);
		for (const c of h.clients) {
			expect(c.drift.snaps).toBeGreaterThan(50);
			expect(c.drift.worst.metres).toBeLessThanOrEqual(bound);
			if (!bound) expect(c.drift.desyncs).toBe(0);
		}
	});

	it.each<['host' | 'client', number]>([
		['host', 2],
		['client', 1]
	])(
		'clocked by the %s, every snapshot leaves each client the server’s world, and no exact hash differs',
		(clock, players) => {
			const h = two({
				clock,
				starts: Array.from({ length: players }, (_, i) => flyer(i)),
				hashEvery: 60,
				script: wander
			});
			h.run(900);
			expect(h.applied.length).toBeGreaterThan(250);
			expect(h.applied.every((a) => a.same)).toBe(true);
			for (const c of h.clients) {
				expect(c.drift.hashes).toBeGreaterThanOrEqual(14);
				expect(c.drift.hashMisses).toBe(0);
				expect(c.drift.corrections).toBe(0);
			}
		}
	);
});

/** One predictor and the server it is told by, stepped by hand. */
function pair() {
	const latches = createLatches();
	const client = createPredictor();
	let world: World = createWorld(flyer(0));
	const view = (): View => viewOf(world, SOLO, OPEN_AIR);
	client.begin(view(), OPEN_AIR);
	client.take({ through: { seq: 0 }, view: view() });
	return {
		client,
		view,
		/** The client's tick alone. */
		ahead: (r: InputRecord) => client.step(r, OPEN_AIR),
		/** The server's, and what it would say of it. */
		serve(r: InputRecord) {
			const pending = latches.of(SOLO);
			latch(pending, r);
			world = stepWorld(world, { [SOLO]: replayInput(pending, handsOnly(r)) }, OPEN_AIR).world;
			return { through: { tick: r.tick }, view: view() };
		},
		/** Something the client could not know: the craft is shoved. */
		shove(by: Vec3) {
			const m = Object.values(world.machines)[0]!;
			const craft = { ...m.craft, position: add(m.craft.position, by) };
			world = { ...world, machines: { [m.id]: { ...m, craft } } };
		}
	};
}
const at = (run: Run) => run.craft.position;

describe('a correction (#2432)', () => {
	it('a shove of 2 cm counts one desync, is worst by its size, and is put right within the snapshot', () => {
		const p = pair();
		const said = [];
		for (let t = 0; t < 4; t++) {
			p.ahead(wander(0, t));
			if (t === 1) p.shove({ x: 0.02, y: 0, z: 0 });
			said.push(p.serve(wander(0, t)));
		}
		for (const s of said) p.client.take(s);
		p.client.settle();
		expect(p.client.drift.desyncs).toBe(1);
		expect(p.client.drift.worst.metres).toBeCloseTo(0.02, 3);
		expect(ownHash(p.client.run)).toBe(ownHash(p.view()));
	});

	it('is replayed at most six records a tick, and is whole when the last is in', () => {
		const p = pair();
		for (let t = 0; t < 20; t++) p.ahead(wander(0, t));
		p.shove({ x: 1, y: 0, z: 0 });
		p.client.take(p.serve(wander(0, 0)));
		const before = p.client.drift.replayed;
		let most = 0;
		let ticks = 0;
		for (let t = 20; t < 30 && !p.client.drift.corrections; t++) {
			const was = p.client.drift.replayed;
			p.ahead(wander(0, t));
			most = Math.max(most, p.client.drift.replayed - was);
			ticks++;
		}
		expect(before).toBe(0);
		expect(most).toBe(REPLAY_PER_STEP);
		expect(ticks).toBeGreaterThan(3);
		expect(p.client.drift.corrections).toBe(1);
		// The server, brought up to the same record, is where the client is.
		for (let t = 1; t < 20 + ticks; t++) p.serve(wander(0, t));
		expect(ownHash(p.client.run)).toBe(ownHash(p.view()));
	});

	it('a press replayed is still one press', () => {
		const p = pair();
		for (let t = 0; t < 5; t++)
			p.ahead({ ...wander(0, t), presses: t === 3 ? ['transform', 'transformUp'] : [] });
		p.shove({ x: 1, y: 0, z: 0 });
		p.client.take(p.serve({ ...wander(0, 0), presses: [] }));
		p.client.settle();
		for (let t = 1; t < 5; t++)
			p.serve({ ...wander(0, t), presses: t === 3 ? ['transform', 'transformUp'] : [] });
		expect(p.client.drift.corrections).toBe(1);
		expect(ownHash(p.client.run)).toBe(ownHash(p.view()));
	});

	it('is drawn eased over 100 ms: no frame moves the craft more than its share', () => {
		const p = pair();
		for (let t = 0; t < 3; t++) p.ahead(wander(0, t));
		p.shove({ x: 3, y: 0, z: 0 });
		p.client.take(p.serve(wander(0, 0)));
		const drawn: number[] = [at(p.client.run).x];
		for (let t = 3; t < 14; t++) {
			p.ahead(wander(0, t));
			// The frame on the step: where the step began, and what is left of the correction.
			drawn.push(p.client.run.craftBefore.position.x + (p.client.ease(0)?.offset.x ?? 0));
		}
		expect(p.client.drift.corrections).toBe(1);
		const jumps = drawn.slice(1).map((x, i) => Math.abs(x - drawn[i]!));
		expect(Math.max(...jumps)).toBeLessThan(3 / EASE_STEPS + 0.5);
		expect(p.client.ease(0)).toBeNull();
	});

	it.each([
		[8, 1],
		[18, 3],
		[30, 1]
	])('lands while the truths go on disagreeing, %i ticks late, one every %i', (late, every) => {
		const p = pair();
		const said: ReturnType<typeof p.serve>[] = [];
		const line: number[] = [];
		for (let t = 0; t < 180; t++) {
			p.ahead(wander(0, t));
			p.shove({ x: 0.05, y: 0, z: 0 });
			said.push(p.serve(wander(0, t)));
			// The server has stepped this far too: where the page should be, and is.
			line.push(Math.abs(at(p.client.run).x - at(p.view()).x));
			if (t >= late && t % every === 0) p.client.take(said[t - late]!);
		}
		expect(p.client.drift.corrections).toBeGreaterThan(5);
		// What is pushed while a truth is on its way and replayed, not what is pushed in all (9 m).
		expect(Math.max(...line)).toBeLessThan(0.05 * (late * 2.5 + 10));
		// ...and the count says so: more than the one push a truth it was measured by before.
		expect(p.client.drift.desyncs).toBeGreaterThan(5);
		expect(p.client.drift.worst.metres).toBeGreaterThan(0.1);
	});

	it('past 5 m it is a cut, not a slide', () => {
		const p = pair();
		for (let t = 0; t < 3; t++) p.ahead(wander(0, t));
		p.shove({ x: EASE_MOST + 1, y: 0, z: 0 });
		p.client.take(p.serve(wander(0, 0)));
		p.ahead(wander(0, 3));
		expect(p.client.drift.corrections).toBe(1);
		expect(p.client.drift.cuts).toBe(1);
		expect(p.client.ease(0)).toBeNull();
	});

	it('over a real pipe, every correction short of a cut is within its share a frame', () => {
		const drawn: Vec3[] = [];
		const steps: Vec3[] = [];
		const cuts: number[] = [];
		const h = two({
			pipe: { delay: 150, jitter: 45 },
			watch(i, _, c) {
				if (i) return;
				const { craft, craftBefore } = c.run;
				drawn.push(add(craftBefore.position, c.ease(0)?.offset ?? { x: 0, y: 0, z: 0 }));
				steps.push(sub(craft.position, craftBefore.position));
				cuts.push(c.drift.cuts);
			}
		});
		h.run(PLAY);
		expect(h.clients[0]!.drift.corrections).toBeGreaterThan(0);
		for (let t = 2; t < drawn.length; t++) {
			if (cuts[t] !== cuts[t - 1]) continue;
			const slide = length(sub(sub(drawn[t]!, drawn[t - 1]!), steps[t - 1]!));
			expect(slide, `frame ${t}`).toBeLessThan(EASE_MOST / EASE_STEPS + 0.6);
		}
	});
});
