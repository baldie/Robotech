// A session's timings as they are taken (#3864): short stretches, the worst
// freezes, and a size that does not grow with the session.
import { describe, expect, it } from 'vitest';
import { isPart, TIMINGS, type PlayLook } from '../core/timings/part';
import { part } from '../core/timings/part.fixture';
import { createSessionRecorder } from './timingsRecorder';

const SMOOTH = 1000 / 60;
const LOOK: PlayLook = {
	place: 'earth',
	body: 'foot',
	wave: 9,
	players: 1,
	near: { scout: 4 },
	shown: 3
};
const NO_GPU = Number.NaN;

function setup(look: () => PlayLook = () => LOOK) {
	const r = createSessionRecorder(look, () => '824x1830');
	/** Plays `seconds` at `ms` a frame; how many stretches closed. */
	const play = (seconds: number, ms = SMOOTH) => {
		let closed = 0;
		for (let t = 0; t < seconds * 1000; t += ms) if (r.frame(ms, 8, 6, NO_GPU)) closed++;
		return closed;
	};
	return { r, play };
}

describe('the session recorder (#3864)', () => {
	it('cuts play into stretches, each with its own numbers and not one average', () => {
		const { r, play } = setup();
		expect(play(TIMINGS.stretchS + 1)).toBe(1);
		play(TIMINGS.stretchS + 1, 40);
		const { stretches } = r.part();
		expect(stretches.length).toBeGreaterThanOrEqual(2);
		expect(stretches[0]).toMatchObject({ p50: 16.7, p95: 16.7, p99: 16.7, missed: 0, slowRun: 0 });
		expect(stretches[1]!.p95).toBeGreaterThanOrEqual(40);
		expect(stretches[1]!.p95).toBeLessThan(41);
		expect(stretches[1]!.missed).toBeGreaterThan(200);
		expect(stretches[1]).toMatchObject({ cpu: 8.1, step: 2.1, render: 6.1, gpu: 'unknown' });
	});

	it('gives the graphics time where there is some', () => {
		const { r } = setup();
		for (let i = 0; i < 200; i++) r.frame(SMOOTH, 8, 6, 4);
		expect(r.part().stretches[0]?.gpu).toBe(4.1);
	});

	it('names the worst freezes: how long, when, what had just happened and what was played', () => {
		const { r, play } = setup();
		play(2);
		r.step(31_500, { run: {}, ruins: { events: [1] }, scouts: undefined, gun: { shots: [] } });
		r.frame(SMOOTH, 90, 60, NO_GPU);
		r.frame(120, 8, 6, NO_GPU);
		play(1);
		expect(r.part().freezes).toEqual([
			{ ...LOOK, ms: 120, clock: 31.5, after: ['ruins'], since: 2 }
		]);
		for (let i = 0; i < 50; i++) r.frame(60 + i, 8, 6, NO_GPU);
		const { freezes } = r.part();
		expect(freezes).toHaveLength(TIMINGS.freezesEach);
		expect(freezes[0]!.ms).toBe(120);
		expect(Math.min(...freezes.map((f) => f.ms))).toBeGreaterThan(98);
	});

	it('keeps the worst few of each stretch, so the first seconds cannot fill the list (Mach, #3864)', () => {
		const { r, play } = setup();
		for (let i = 0; i < 20; i++) r.frame(400, 8, 6, NO_GPU);
		play(TIMINGS.stretchS + 2);
		r.frame(90, 8, 6, NO_GPU);
		const { freezes } = r.part();
		expect(freezes.map((f) => f.ms)).toContain(90);
		expect(freezes.filter((f) => f.ms === 400).length).toBeLessThanOrEqual(2 * TIMINGS.freezesEach);
	});

	it('names what happened in the second before a freeze, newest first, and no earlier (Mach, #3864)', () => {
		const { r } = setup();
		const one = (clock: number, step: object, ms = SMOOTH) => {
			r.step(clock, step);
			r.frame(ms, 8, 6, NO_GPU);
		};
		one(1000, { glass: [1] });
		one(2100, { ruins: { events: [1] } });
		one(2900, { scouts: { down: [1] } });
		one(3000, { gun: { shots: [1] } }, 200);
		for (let i = 0; i < 70; i++) r.frame(SMOOTH, 8, 6, NO_GPU);
		expect(r.part().freezes[0]?.after).toEqual(['scouts', 'ruins']);
	});

	it('shows a phone held to 30 frames a second, and a 120 Hz screen that drops, for what they are (Mach, #3864)', () => {
		const held = setup();
		held.play(5, 1000 / 30);
		expect(held.r.part().stretches[0]).toMatchObject({ p5: 33.4, p50: 33.4, dropped: 0, cpu: 8.1 });
		const fast = setup();
		fast.play(4, 1000 / 120);
		for (let i = 0; i < 10; i++) fast.r.frame(SMOOTH, 8, 6, NO_GPU);
		expect(fast.r.part().stretches[0]).toMatchObject({ p5: 8.4, dropped: 10, missed: 0 });
		expect(fast.r.part().stretches[0]!.drawn).toBe('824x1830');
	});

	it('leaves out paused time and time away', () => {
		const { r, play } = setup();
		play(5);
		r.idle = true;
		play(100);
		r.idle = false;
		r.gap();
		r.frame(60_000, 8, 6, NO_GPU);
		play(5);
		const { stretches, freezes } = r.part();
		expect(freezes).toEqual([]);
		expect(stretches).toHaveLength(1);
		expect(stretches[0]!.seconds).toBeGreaterThan(9);
		expect(stretches[0]!.seconds).toBeLessThan(10.2);
	});

	it('leaves out what runs behind the loading card, and counts the first frame seen after it (#4417)', () => {
		const { r, play } = setup();
		play(5);
		// The city is built behind the card: freezes, then seconds of frames nobody sees.
		r.covered = true;
		r.frame(3000, 900, 60, NO_GPU);
		play(10);
		// The card is gone. This frame's interval is still the last covered one's...
		r.covered = false;
		r.frame(400, 8, 6, NO_GPU);
		// ...and this one's is the first the player saw.
		r.frame(130, 8, 6, NO_GPU);
		play(4);
		const { stretches, freezes } = r.part();
		expect(freezes.map((f) => f.ms)).toEqual([130]);
		expect(stretches).toHaveLength(1);
		expect(stretches[0]).toMatchObject({ worst: 130, cpu: 8.1 });
		expect(stretches[0]!.seconds).toBeGreaterThan(9);
		expect(stretches[0]!.seconds).toBeLessThan(9.4);
	});

	it('files the first frames seen after the card under the new place, not the one before it (#4417)', () => {
		const city = { ...LOOK, place: 'city', body: 'fighter', supply: { seed: 7, draw: 0 } } as const;
		let look: PlayLook = { ...LOOK, place: 'space', body: 'fighter', supply: null };
		const { r, play } = setup(() => look);
		play(5.5);
		r.covered = true;
		look = city;
		play(10);
		r.covered = false;
		r.frame(400, 8, 6, NO_GPU);
		r.frame(130, 8, 6, NO_GPU);
		play(4);
		const { stretches, freezes } = r.part();
		expect(freezes).toMatchObject([{ ms: 130, place: 'city', supply: city.supply, since: 0 }]);
		expect(stretches.map((s) => s.place)).toEqual(['space', 'city']);
		expect(stretches[0]!.worst).toBeLessThan(17);
		expect(stretches[1]!.worst).toBe(130);
	});

	it('files a stretch under where it was played, every body, the busiest look and the nearest fall', () => {
		let look = LOOK;
		const { r, play } = setup(() => look);
		play(3);
		look = { ...LOOK, body: 'cyclone', near: { scout: 16, soldier: 1 } };
		r.fell(90);
		r.fell(38.4);
		r.fell(200);
		play(3);
		look = LOOK;
		play(3);
		expect(r.part().stretches[0]).toMatchObject({
			place: 'earth',
			bodies: ['foot', 'cyclone'],
			wave: 9,
			near: { scout: 16, soldier: 1 },
			fell: 38
		});
		look = { ...LOOK, place: 'city' };
		play(3);
		expect(r.part().stretches.map((s) => s.place)).toEqual(['earth', 'city']);
		r.fell(TIMINGS.fallM + 1);
		expect(r.part().stretches[1]!.fell).toBeNull();
	});

	it('starts a new stretch with a new run, so each says which supplies it had (Mach, #3864)', () => {
		let look: PlayLook = { ...LOOK, supply: { seed: 9, draw: 0 } };
		const { r, play } = setup(() => look);
		play(3);
		look = { ...look, supply: { seed: 9, draw: 0 } };
		play(3);
		look = { ...look, supply: { seed: 9, draw: 2 } };
		play(3);
		r.frame(200, 8, 6, NO_GPU);
		expect(r.part().stretches.map((s) => s.supply)).toEqual([
			{ seed: 9, draw: 0 },
			{ seed: 9, draw: 2 }
		]);
		expect(r.part().freezes[0]?.supply).toEqual({ seed: 9, draw: 2 });
	});

	it('fills one part and no more, however long the session, and starts the next empty', () => {
		const { r, play } = setup();
		play(TIMINGS.stretchS * (TIMINGS.stretches + 15), 25);
		expect(r.full).toBe(true);
		expect(r.part().stretches).toHaveLength(TIMINGS.stretches);
		r.next();
		expect(r.full).toBe(false);
		expect(r.seconds).toBe(0);
		expect(r.part()).toEqual({ stretches: [], freezes: [] });
		play(5);
		expect(r.part().stretches).toHaveLength(1);
	});

	it("asks for the chip's speed about once a second of play, one short run at a time (#4561)", () => {
		const { r, play } = setup();
		let runs = 0;
		const playTimed = (seconds: number) => {
			for (let t = 0; t < seconds * 1000; t += SMOOTH) {
				r.frame(SMOOTH, 8, 6, NO_GPU);
				if (!r.wantsChip) continue;
				runs++;
				r.chip(0.3);
				expect(r.wantsChip).toBe(false);
			}
		};
		playTimed(9.5);
		expect(runs).toBeGreaterThanOrEqual(9);
		expect(runs).toBeLessThanOrEqual(10);
		const before = runs;
		// Asked for, then paused before it was run: not behind the menu.
		for (let i = 0; i < 70 && !r.wantsChip; i++) r.frame(SMOOTH, 8, 6, NO_GPU);
		expect(r.wantsChip).toBe(true);
		r.idle = true;
		expect(r.wantsChip).toBe(false);
		r.idle = false;
		r.chip(0.3);
		r.idle = true;
		playTimed(5);
		r.idle = false;
		r.covered = true;
		playTimed(5);
		expect(runs).toBe(before);
		r.covered = false;
		play(TIMINGS.stretchS * (TIMINGS.stretches + 1), 25);
		expect(r.full).toBe(true);
		expect(r.wantsChip).toBe(false);
	});

	it("keeps each stretch's own chip speed, finer than the clock's 0.1 ms and deaf to an interruption (#4561)", () => {
		const { r, play } = setup();
		play(2);
		for (const ms of [0.3, 0.4, 0.3, 42, 0.4, 0.3, 0.4, 0.3]) r.chip(ms);
		play(TIMINGS.stretchS - 1);
		for (const ms of [0.5, 0.6, 0.5, 0.6]) r.chip(ms);
		play(2);
		const [cool, hot] = r.part().stretches as readonly { chip?: number }[];
		expect(cool).toHaveProperty('chip');
		expect(cool!.chip).toBeGreaterThan(0.3);
		expect(cool!.chip).toBeLessThan(0.4);
		expect(hot!.chip).toBeGreaterThanOrEqual(0.5);
		expect(hot!.chip).toBeLessThan(0.6);
		expect(isPart(part({ stretches: r.part().stretches }))).toBe(true);
	});

	it('leaves the chip out of a stretch it was never timed in (#4561)', () => {
		const { r, play } = setup();
		play(3);
		r.chip(0.3);
		expect(r.part().stretches[0]).toHaveProperty('chip', 0.3);
		r.next();
		play(3);
		expect(r.part().stretches[0]).not.toHaveProperty('chip');
		expect(isPart(part({ stretches: r.part().stretches }))).toBe(true);
	});

	it('looks at the run about once a second, not every frame', () => {
		let looks = 0;
		const { play } = setup(() => (looks++, LOOK));
		play(10);
		expect(looks).toBeGreaterThanOrEqual(9);
		expect(looks).toBeLessThanOrEqual(12);
	});
});
