/**
 * Another player's spent brass (#3007): the rounds their gun pod fires reach
 * the other page, through both kinds of room, and each leaves one casing that
 * lies as long as this player's own do, however many players are firing.
 */
import { describe, expect, it } from 'vitest';
import { seeded } from '../../breach/random';
import {
	CASING,
	createCasingPool,
	ejectCasing,
	podPort,
	standing,
	stepCasings
} from '../../gun/casings';
import { STEP_MS } from '../../loop';
import { stepRun, type Run, type RunInput } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import { OPEN_AIR, flyer } from '../predict.checks';
import { createOthersBrass, createRoundsHeard, OTHERS_BRASS, type SpentRounds } from './brass';
import type { MpClient } from './client';
import { createHarness } from './harness';
import type { Pose } from './messages';
import { HANDS, line, record } from './script.checks';
import { seatPose } from './seat';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

type Form = 'guardian' | 'battloid';

/** A Veritech in `form`, stood on the street. */
function inForm(form: Form): Run {
	let run = flyer(0);
	const device = createLatch();
	for (let tick = 0; tick < 480; tick++) {
		// A tap for Guardian; the button held for Battloid.
		const hands = record(tick, {
			presses: tick === 5 && form === 'guardian' ? ['transform', 'transformUp'] : []
		});
		latch(device, hands);
		const input = replayInput(device, hands);
		const held: RunInput = {
			launch: () => false,
			intent: () => HANDS,
			hold: () => tick === 0
		};
		run = stepRun(run, form === 'battloid' ? held : input, OPEN_AIR).run;
	}
	expect(run.mode).toMatchObject({ form, grounded: true });
	return run;
}

/** Fires a burst, lets go, then another. */
const firing = (tick: number) => (tick >= 60 && tick < 120) || (tick >= 200 && tick < 215);
const END = 320;
const handsAt = (tick: number) => record(tick, { fire: firing(tick) });

interface Watched {
	/** The rounds the shooter's own page fired. */
	readonly fired: number;
	/** What the watcher heard, frame by frame. */
	readonly frames: readonly number[];
}

function watched(room: 'relay' | 'shared world', form: Form, pipe: SimOptions): Watched {
	const start = inForm(form);
	const heard = createRoundsHeard();
	const frames: number[] = [];
	const draw = (mp: MpClient, nowMs: number) =>
		frames.push(heard.step(mp.remotes(nowMs)).reduce((n, r) => n + r.rounds, 0));
	const before = start.gun?.fired ?? 0;
	if (room === 'relay') {
		let run = start;
		const h = createHarness({
			players: 2,
			clock: 'host',
			pipes: pipe,
			script(i, tick) {
				if (i === 1) return { record: record(tick), pose: line(9, tick) };
				const device = createLatch();
				latch(device, handsAt(tick));
				run = stepRun(run, replayInput(device, handsAt(tick)), OPEN_AIR).run;
				return { record: handsAt(tick), pose: seatPose(run, tick) };
			}
		});
		for (let t = 1; t < END; t++) {
			h.run(STEP_MS);
			draw(h.clients[1]!, t * STEP_MS);
		}
		return { fired: run.gun!.fired - before, frames };
	}
	let seated = 0;
	const h = createSharedRoom({
		rules: OPEN_AIR,
		pipe,
		world: {
			start: () => {
				const { position } = start.craft;
				const craft = { ...start.craft, position: { ...position, x: position.x + seated++ * 60 } };
				return { ...start, craft, craftBefore: craft };
			}
		},
		alive: false,
		script: (i, tick) => (i === 0 ? handsAt(tick) : record(tick))
	});
	for (let t = 1; t < END; t++) {
		h.run(1);
		if (h.pages[1]!.run) draw(h.pages[1]!.mp, t * STEP_MS);
	}
	const { you } = h.pages[0]!.mp;
	return { fired: h.inside.truth(you!)!.gun!.fired - before, frames };
}

const total = (frames: readonly number[]) => frames.reduce((a, b) => a + b, 0);

describe.each([
	['relay', 'a perfect pipe', {}],
	['relay', 'a slow, jittered pipe', { delay: 80, jitter: 20 }],
	['shared world', 'a perfect pipe', {}],
	['shared world', 'a slow, jittered pipe', { delay: 80, jitter: 20 }]
] as const)("another player's rounds, %s on %s (#3007)", (room, _, pipe) => {
	it.each(['guardian', 'battloid'] as const)('%s: each round is heard once', (form) => {
		const { fired, frames } = watched(room, form, pipe);
		expect(fired).toBeGreaterThan(20);
		expect(total(frames)).toBe(fired);
		// As they were fired, not a snapshot's worth in a lump.
		expect(Math.max(...frames)).toBeLessThanOrEqual(2);
	});
});

const pose = (tick: number, over: Partial<Pose> = {}): Pose => ({
	tick,
	body: 'craft',
	form: 'battloid',
	progress: 1,
	stand: 1,
	park: 0,
	x: 0,
	y: 8,
	z: 0,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1,
	arms: { idle: false, fired: 0 },
	...over
});
const shots = (fired: number) => ({ arms: { idle: false, fired } });

describe('the rounds heard (#3007)', () => {
	it('leaves out what was fired before they were seen, or in a Fighter, or by the craft before', () => {
		const heard = createRoundsHeard();
		const rounds = (p: Pose) => heard.step([{ id: 2, pose: p }]).reduce((n, r) => n + r.rounds, 0);
		expect(rounds(pose(1, shots(500)))).toBe(0);
		expect(rounds(pose(2, shots(501)))).toBe(1);
		// A new craft counts from nothing.
		expect(rounds(pose(3, shots(0)))).toBe(0);
		expect(rounds(pose(4, shots(2)))).toBe(2);
		// Off to a Fighter, which drops no brass, and back.
		expect(rounds(pose(5, { form: 'fighter', stand: 0, progress: 0, ...shots(9) }))).toBe(0);
		expect(rounds(pose(6, shots(20)))).toBe(0);
		expect(rounds(pose(7, shots(21)))).toBe(1);
		// Out of sight and back.
		heard.step([]);
		expect(rounds(pose(9, shots(60)))).toBe(0);
	});

	it("carries the pod's own drift, never a jump's", () => {
		const heard = createRoundsHeard();
		heard.step([{ id: 2, pose: pose(0) }]);
		const walking = heard.step([{ id: 2, pose: pose(6, { x: 1, ...shots(1) }) }]);
		expect(walking[0]?.carry.x).toBeCloseTo(10);
		const jumped = heard.step([{ id: 2, pose: pose(12, { x: 900, ...shots(2) }) }]);
		expect(jumped[0]?.carry.x).toBeCloseTo(CASING.carryMax);
	});
});

const street = () => 0;
const at = (id: number, rounds: number, x = 0): SpentRounds => ({
	id,
	rounds,
	carry: { x: 0, y: 0, z: 0 },
	pod: { muzzle: { x, y: 8, z: 0 }, barrel: { x: 0, y: 0, z: 1 } }
});
const EYE = { x: 0, y: 10, z: 0 };
const lying = (pools: readonly { casings: readonly { live: boolean }[] }[]) =>
	pools.reduce((n, p) => n + p.casings.filter((c) => c.live).length, 0);

describe("the others' brass (#3007)", () => {
	it("lies on the street as long as this page's own from the same burst, then clears", () => {
		const own = createCasingPool(CASING.cap.desktop);
		const others = createOthersBrass(CASING.cap.desktop);
		const { port, right } = podPort(at(2, 1).pod);
		const random = seeded(1);
		const gone = { own: 0, others: 0 };
		for (let t = 0; t < 60 * 32; t++) {
			if (t < 60 && t % 3 === 0) {
				ejectCasing(own, port, right, 0, random);
				others.fire([at(2, 1)], street, EYE);
			}
			stepCasings(own, 1 / 60, [], street);
			others.step(1 / 60, street);
			if (t === 60 * 10) {
				expect(lying(others.pools)).toBe(20);
				for (const c of others.pools.flatMap((p) => p.casings.filter((k) => k.live))) {
					expect(c.resting).toBe(true);
					expect(c.y).toBeCloseTo(CASING.radius);
				}
			}
			if (standing(own)) gone.own = t;
			if (lying(others.pools)) gone.others = t;
		}
		expect(lying(others.pools)).toBe(0);
		expect(Math.abs(gone.others - gone.own)).toBeLessThan(0.5 * 60);
	});

	it('stays bounded with seven others holding the trigger, each keeping their own', () => {
		const cap = CASING.cap.lowPower;
		const others = createOthersBrass(cap);
		for (let t = 0; t < 60 * 8; t++) {
			if (t % 3 === 0)
				others.fire(
					Array.from({ length: 7 }, (_, i) => at(i + 2, 1, i * 20)),
					street,
					EYE
				);
			others.step(1 / 60, street);
		}
		expect(others.pools).toHaveLength(OTHERS_BRASS.piles);
		for (const p of others.pools) expect(standing(p)).toBe(cap);
		// Someone new after one of them left: never one pile more.
		others.fire([at(99, 1)], street, EYE);
		expect(others.pools).toHaveLength(OTHERS_BRASS.piles);
		expect(others.pools.some((p) => standing(p) === 1)).toBe(true);
		others.clear();
		expect(lying(others.pools)).toBe(0);
	});

	it('makes none for a gun too far off to see it', () => {
		const others = createOthersBrass(8);
		others.fire([at(2, 1), at(3, 1, OTHERS_BRASS.range + 50)], street, EYE);
		expect(lying(others.pools)).toBe(1);
	});
});
