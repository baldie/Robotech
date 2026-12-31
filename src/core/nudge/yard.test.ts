import { describe, expect, it } from 'vitest';
import { hands, use } from '../players/hands.checks';
import { stepRun, tankNow, type Run, type RunInput, type RunRules } from '../run';
import { openingBike, openingCell } from '../earth/opening';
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
import { LINES, type LineId } from './lines';
import { YARD_NUDGE } from './yard';

// Mission text in the yard on Earth (#3830), on whole runs: the player walks, fills and gets on as they do in play.

const every = rulesAt('opening', '&missiontext=every');
const first: RunRules = { ...every, nudge: 'first' };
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

const yardOf = (rules: RunRules, told?: readonly LineId[]): Run =>
	until(begin(rules, told ? { told } : {}), (r) => openingOf(r).phase === 'yard', 500, rules).at(
		-1
	)!.run;
const yard = yardOf(every);
/** The canister on their belt; `up` the line that was up just before. */
const fetched = after(walked(yard, [openingCell()], every, 2), 60, STILL, every);
const atBike = facing(walked(fetched, [openingBike()], every), openingBike(), every);
const filled = after(after(atBike, 1, use, every), 45, POUR, every);

/** `run` as it was, with nothing said of what it does next. */
const fresh = (run: Run, told: readonly LineId[] = []): Run => ({
	...run,
	nudge: { ...yard.nudge!, told, line: null }
});
/** A press of the Use, let go at once. */
const press = (run: Run, rules = every) => stepRun(stepRun(run, use, rules).run, TAP, rules).run;

/** Walking straight at `spot` from where `run` has them. */
function headingTo(run: Run, spot: { x: number; z: number }): RunInput {
	const from = run.foot!;
	const off = Math.atan2(spot.x - from.position.x, spot.z - from.position.z) - from.yaw;
	let turned = false;
	return hands({
		foot: () => {
			const turn = turned ? 0 : Math.atan2(Math.sin(off), Math.cos(off));
			turned = true;
			return { ...STILL.foot!(), forward: 1, turn };
		}
	});
}

describe('mission text in the yard (#3830)', () => {
	it('asks for the canister a couple of seconds in, never while the game holds the camera', () => {
		const run = begin(every);
		const steps = until(run, (r) => openingOf(r).phase === 'yard', 500, every);
		expect(steps.map((s) => lineOf(s.run)).filter(Boolean)).toEqual([]);
		const { out } = said(yard, 10 * S);
		expect(out.map((l) => l.id)).toEqual(['fuel']);
		expect(out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.firstMs), 1);
		expect(out[0]!.to - out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.holdMs), 1);
	});

	it('comes back to whoever has done nothing, again and again', () => {
		const { out } = said(yard, 85 * S);
		expect(out.map((l) => l.id)).toEqual(['fuel', 'fuel', 'fuel']);
		for (const k of [1, 2])
			expect(out[k]!.from - out[k - 1]!.to).toBeCloseTo(secs(YARD_NUDGE.againMs), 1);
	});

	it('asks for the pour once they have the canister, in place of the first line, then marks the Cyclone', () => {
		// Up again as they come by it: gone the moment they have it, the next in its place.
		const near = walked(yard, [openingCell()], every, 5);
		const asking: Run = {
			...near,
			nudge: { ...yard.nudge!, line: { id: 'fuel', ms: 0 } }
		};
		const seen = until(
			asking,
			(r) => r.cells!.belt > 0,
			5 * S,
			every,
			headingTo(near, openingCell())
		);
		expect(seen.slice(0, -1).every((s) => lineOf(s.run) === 'fuel')).toBe(true);
		expect(lineOf(seen.at(-1)!.run)).toBe('refuel');
		expect(seen.at(-1)!.learned).toBe('fuel');
		expect(seen.at(-1)!.run.nudge).toMatchObject({ bike: null });
		const { out, run } = said(seen.at(-1)!.run, 36 * S);
		expect(out.map((l) => l.id)).toEqual(['refuel']);
		expect(out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.holdMs + YARD_NUDGE.againMs), 1);
		const { x, z } = openingBike();
		expect(run.nudge).toMatchObject({ bike: { x, z } });
	});

	it('a press on the dry Cyclone brings the right line straight back', () => {
		// Nothing to pour.
		const bare = facing(walked(yard, [openingBike()], every), openingBike(), every);
		const quiet = after(bare, 8 * S, STILL, every);
		expect([tankNow(quiet, every), lineOf(quiet)]).toEqual(['empty', null]);
		const dry = press(quiet);
		// On it as it is (#4095), what there is to do is the same.
		expect(dry.drive?.dry).toBeTruthy();
		expect(lineOf(dry)).toBe('fuel');
		expect(dry.nudge).toMatchObject({ bike: null });
		// The canister on them.
		const carrying = after(fresh(atBike), 8 * S, STILL, every);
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
		expect(pour.at(-1)!.learned).toBe('refuel');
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

	it('first time only: no greeting for what this device has done, but help for the stuck', () => {
		expect(said(yardOf(first), 8 * S, first).out).toHaveLength(1);
		const known = yardOf(first, ['fuel', 'refuel']);
		const { out } = said(known, 32 * S, first);
		expect(out.map((l) => l.id)).toEqual(['fuel']);
		expect(out[0]!.from).toBeCloseTo(secs(YARD_NUDGE.againMs), 1);
		// Only what they have done: the pour is still new to one who has just fetched.
		const pours = (told: LineId[]) => said(fresh(fetched, told), 8 * S, first).out.map((l) => l.id);
		expect([pours(['fuel']), pours(['fuel', 'refuel'])]).toEqual([['refuel'], []]);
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
