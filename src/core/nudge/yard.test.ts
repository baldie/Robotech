import { describe, expect, it } from 'vitest';
import { hands, use } from '../players/hands.checks';
import { stepRun, tankNow, type Run, type RunInput, type RunRules } from '../run';
import { openingBike, openingCans } from '../earth/opening';
import {
	after,
	begin,
	facing,
	openingOf,
	play,
	rulesAt,
	until,
	walked
} from '../earth/opening.checks';
import { PICKUP } from '../earth/pickups';
import { LINES, type LineId } from './lines';
import { YARD_NUDGE } from './yard';

// Mission text in the yard on Earth (#3830), on whole runs: the player walks, fills and gets on as they do in play.

const every = rulesAt('opening');
const STILL = hands();
const TAP = hands({ exitTap: () => true });
const POUR = hands({ exitHeld: () => true });
const S = 60;
const secs = (ms: number) => ms / 1000;
const lineOf = (run: Run) => run.nudge?.line?.id ?? null;

/** What said what, when (s), and for how long, over `ticks` of `input`. */
function said(run: Run, ticks: number, rules = every, input: RunInput = STILL) {
	const out: { id: LineId; from: number; to: number }[] = [];
	let was = run.nudge?.line ?? null;
	const steps = play(run, ticks, input, rules);
	steps.forEach(({ run: r }, i) => {
		const line = r.nudge?.line ?? null;
		if (line?.id !== was?.id) {
			if (was && out.length) out.at(-1)!.to = i / S;
			if (line) out.push({ id: line.id, from: i / S, to: ticks / S });
		}
		was = line;
	});
	return { run: steps.at(-1)!.run, out, steps };
}

const yardOf = (rules: RunRules): Run =>
	until(begin(rules), (r) => openingOf(r).phase === 'yard', 500, rules).at(-1)!.run;
const yard = yardOf(every);
/** With no canister lying about: whoever walks up to the Cyclone has none. */
const bare: Run = { ...yard, hand: { ...yard.hand!, dropped: [] } };
/** Both picked up (#4505). */
const fetched = after(walked(yard, openingCans(), every), 40, STILL, every);
const atBike = facing(walked(fetched, [openingBike()], every), openingBike(), every);
const filled = after(after(atBike, 1, use, every), 75, POUR, every);

/** `run` as it was, with nothing said of what it does next. */
const fresh = (run: Run): Run => ({ ...run, nudge: { ...yard.nudge!, line: null } });
/** A press of the Use, let go at once. */
const press = (run: Run, rules = every) => stepRun(stepRun(run, use, rules).run, TAP, rules).run;

describe('mission text in the yard (#3830)', () => {
	it('asks for a canister a couple of seconds in (#4505), never while the game holds the camera', () => {
		const run = begin(every);
		const steps = until(run, (r) => openingOf(r).phase === 'yard', 500, every);
		expect(steps.map((s) => lineOf(s.run)).filter(Boolean)).toEqual([]);
		const { out, run: later } = said(yard, 12 * S);
		expect(out.map((l) => l.id)).toEqual(['fuel']);
		expect(out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.firstMs), 1);
		expect(out[0]!.to - out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.howMs), 1);
		expect(later.nudge).toMatchObject({ bike: null });
	});

	it('asks for the pour the moment they have one (#4505), in place of the first line, the Cyclone marked', () => {
		const near = walked(yard, openingCans().slice(0, 1), every, PICKUP.foot + 0.5);
		const asking: Run = { ...near, nudge: { ...yard.nudge!, line: { id: 'fuel', ms: 0 } } };
		const taken = walked(asking, openingCans().slice(0, 1), every, 1);
		const seen = until(taken, (r) => r.cells!.belt > 0, S, every).at(-1)?.run ?? taken;
		expect(lineOf(seen)).toBe('refuel');
		const { x, z } = openingBike();
		expect(seen.nudge).toMatchObject({ bike: { x, z } });
		// Then again after a while, for as long as the line that says how is up.
		const { out } = said({ ...seen, nudge: { ...seen.nudge!, line: null } }, 42 * S);
		expect(out.map((l) => l.id)).toEqual(['refuel']);
		expect(out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.againMs), 1);
		expect(out[0]!.to - out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.howMs), 1);
	});

	it('comes back to whoever has done nothing, again and again', () => {
		const { out } = said(yard, 85 * S);
		expect(out.map((l) => l.id)).toEqual(['fuel', 'fuel', 'fuel']);
		for (const k of [1, 2])
			expect(out[k]!.from - out[k - 1]!.to).toBeCloseTo(secs(YARD_NUDGE.againMs), 1);
	});

	it('a press on the dry Cyclone brings the right line straight back', () => {
		// Nothing to pour.
		const there = facing(walked(bare, [openingBike()], every), openingBike(), every);
		const quiet = after(there, 8 * S, STILL, every);
		expect([tankNow(quiet, every), lineOf(quiet)]).toEqual(['empty', null]);
		const dry = press(quiet);
		// On it as it is (#4095), what there is to do is the same.
		expect(dry.drive?.dry).toBeTruthy();
		expect(lineOf(dry)).toBe('fuel');
		expect(dry.nudge).toMatchObject({ bike: null });
		// The canister on them.
		const carrying = after(fresh(atBike), 11 * S, STILL, every);
		expect([tankNow(carrying, every), lineOf(carrying)]).toEqual(['fill', null]);
		const tapped = press(carrying);
		expect(tapped.drive?.dry).toBeTruthy();
		expect(lineOf(tapped)).toBe('refuel');
		expect(tapped.nudge).toMatchObject({ bike: { x: openingBike().x } });
	});

	it('goes as the tank takes fuel, and says to get on only to whoever has not', () => {
		// On it and off it again, still to be filled.
		const up = press(press(fresh(atBike)));
		expect(up.drive ?? null).toBeNull();
		expect(lineOf(up)).toBe('refuel');
		const pour = until(
			up,
			(r) => r.tank!.level > 0,
			30,
			every,
			hands({ exit: () => true, exitHeld: () => true })
		);
		expect(lineOf(pour.at(-1)!.run)).toBeNull();
		expect(pour.at(-1)!.run.nudge).toMatchObject({ bike: null });
		const { out, run } = said(filled, 17 * S);
		expect(out.map((l) => l.id)).toEqual(['board']);
		expect(out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.boardMs), 0);
		expect(out[0]!.to - out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.holdMs), 1);
		// On it: nothing more, through the engine, the turn and the ride.
		const on = said(run, 12 * S, every, use);
		expect(openingOf(on.steps[2 * S]!.run).phase).not.toBe('yard');
		expect(on.out).toEqual([]);
	});

	it('gets out of the way the moment they are on it', () => {
		const asked = until(filled, (r) => lineOf(r) === 'board', 12 * S, every).at(-1)!.run;
		expect(lineOf(asked)).toBe('board');
		expect(lineOf(after(asked, 1, use, every))).toBeNull();
	});

	it('greets the next run as it did the first, with nothing chosen', () => {
		const one = after(filled, 12 * S, use, every);
		expect(openingOf(one).phase).not.toBe('yard');
		expect(said(yardOf(every), 8 * S).out.map((l) => l.id)).toEqual(['fuel']);
	});

	it('says only what is next, and gives nothing away', () => {
		const { fuel, refuel, board } = LINES;
		expect([fuel, refuel, board]).toEqual([
			'Find fuel: a protoculture canister',
			'Refuel the Cyclone',
			'Get on the Cyclone'
		]);
	});
});
