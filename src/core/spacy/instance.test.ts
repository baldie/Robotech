/**
 * The player's own hangar at every depot (#1771). One lift record per player:
 * the lift of the hangar they are at (`hangar`, its index in the city's
 * hangars), which follows their machine from depot to depot while it stands
 * idle at the street, and never leaves its hangar mid-ride or while they are
 * below. `inside` is the instance (Scout's review, item 1): set on the tick a
 * ride down starts, cleared on the tick the ride up stops at the street, a
 * field and not a position test. #1773's door sets and clears the same field.
 * Each hangar's lamps go red for a Zentradi near that one, the shared world's.
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import type { Vec3 } from '../math';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import { placeAt, SOLO_PILOT } from '../place/place';
import { stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildingDownAt, type FallenBox } from '../worldStep';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import {
	createLift,
	deckTop,
	LIFT,
	spacyInstance,
	stepLifts,
	type LiftSees,
	type SpacyLift
} from './lift';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);
const hangars = rules.spacy!.hangars;
const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const foot = rules.guardian!.tuning.footHeight;
/** Several hangars to choose between: asserted first, so a city of one fails on it. */
const several = () => expect(hangars.length).toBeGreaterThanOrEqual(3);

/** Standing still in Guardian on hangar `i`'s deck, `deck` of the way down, the Use `held`. */
function sees(i: number, deck = 0, held = false, foes: readonly Vec3[] = []): LiftSees {
	const h = hangars[i]!;
	const soles = deckTop(h, deck);
	return {
		craft: { x: h.at.x, y: soles + foot, z: h.at.z },
		soles,
		speed: 0,
		form: true,
		held,
		foes
	};
}
const tick = (lift: SpacyLift, s: LiftSees) => stepLifts(hangars, lift, s, STEP_MS, LIFT);
function ticks(lift: SpacyLift, s: LiftSees, n: number, each?: (l: SpacyLift) => void) {
	for (let k = 0; k < n; k++) {
		lift = tick(lift, s);
		each?.(lift);
	}
	return lift;
}

function step(run: Run, act: { held?: boolean; exit?: boolean; tap?: boolean } = {}, t = 0): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => level,
		exit: () => !!act.exit,
		exitTap: () => !!act.tap,
		exitHeld: () => !!act.held,
		foot: () => onFoot.STAND_STILL
	};
	const record = sampleInput(device, t, stepReads(run, rules));
	const held = createLatch();
	latch(held, record);
	return stepRun(run, replayInput(held, record), rules).run;
}
function play(run: Run, act: { held?: boolean } = {}, n: number): Run {
	for (let k = 0; k < n; k++) run = step(run, act, k);
	return run;
}

describe('the player’s own hangar at every depot (#1771)', () => {
	it('the city has more than one hangar, each with its own lift', () => {
		expect(hangars.length).toBeGreaterThanOrEqual(3);
		expect(new Set(hangars.map((h) => h.building)).size).toBe(hangars.length);
	});

	it('the lift follows the machine: idle at the street, it is the nearest hangar’s', () => {
		several();
		const lift = ticks(createLift(), sees(2), 3);
		expect(lift.hangar).toBe(2);
		// The door opens for the machine by hangar 2.
		expect(ticks(lift, sees(2), 200).door).toBe(1);
		expect(spacyInstance(lift)).toBeNull();
	});

	it('a ride down puts you inside that hangar from its first tick, until the ride up stops at the street', () => {
		several();
		let lift = ticks(createLift(), sees(1), Math.ceil(LIFT.doorMs / STEP_MS) + 5);
		expect(lift.hangar).toBe(1);
		expect(lift.light).toBe('green');
		expect(lift.inside).toBe(false);
		// Hold the Use: the ride starts, and on its first tick you are inside.
		for (let k = 0; k < 200 && !lift.ride; k++) lift = tick(lift, sees(1, 0, true));
		expect(lift.ride).toBe('down');
		expect(lift.deck).toBe(0);
		expect(spacyInstance(lift)).toBe(1);
		// Down to the hall, then up again: inside the whole way.
		for (let k = 0; k < 2000 && lift.ride; k++) {
			lift = tick(lift, sees(1, lift.deck, true));
			expect(spacyInstance(lift)).toBe(1);
		}
		expect(lift.deck).toBe(1);
		lift = ticks(lift, sees(1, 1, false), 2);
		for (let k = 0; k < 200 && !lift.ride; k++) lift = tick(lift, sees(1, 1, true));
		expect(lift.ride).toBe('up');
		for (let k = 0; k < 2000 && lift.ride; k++) {
			expect(spacyInstance(lift)).toBe(1);
			lift = tick(lift, sees(1, lift.deck));
		}
		// Back at the street: out on the shared side, on that same tick.
		expect(lift.deck).toBe(0);
		expect(lift.ride).toBeNull();
		expect(spacyInstance(lift)).toBeNull();
		expect(lift.hangar).toBe(1);
	});

	it('mid-ride, or below, the lift never leaves its hangar for another', () => {
		several();
		const riding: SpacyLift = {
			...createLift(),
			hangar: 1,
			door: 1,
			deck: 0.5,
			ride: 'down',
			inside: true
		};
		expect(tick(riding, sees(2)).hangar).toBe(1);
		const below: SpacyLift = { ...riding, deck: 1, ride: null };
		expect(tick(below, sees(2)).hangar).toBe(1);
		// Its door still open behind the machine: it stays until shut.
		const open: SpacyLift = { ...createLift(), hangar: 1, door: 0.5 };
		expect(tick(open, sees(2)).hangar).toBe(1);
	});

	it('each hangar’s lamps: red with a Zentradi near that one, the shared world’s, whichever lift is yours', () => {
		several();
		const h2 = hangars[2]!;
		const foe = { x: h2.at.x + 20, y: h2.ground, z: h2.at.z };
		let lift = ticks(createLift(), sees(1, 0, false, [foe]), Math.ceil(LIFT.doorMs / STEP_MS) + 5);
		expect(lift.hangar).toBe(1);
		expect(lift.light).toBe('green');
		expect(lift.lights?.[1]).toBe('green');
		expect(lift.lights?.[2]).toBe('red');
		expect(lift.lights?.[0]).toBe('yellow');
		lift = tick(lift, sees(1));
		expect(lift.lights?.[2]).toBe('yellow');
	});

	it('the run rides the second hangar’s lift, inside it from the first tick, and its place is that hangar', () => {
		several();
		let run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'lift', deck: 0, hangar: 1 }]
		});
		run = { ...run, lead: null };
		expect(run.spacy?.hangar).toBe(1);
		run = step(run);
		expect(run.spacy?.ride).toBe('down');
		expect(spacyInstance(run.spacy)).toBe(1);
		expect(run.places?.[SOLO_PILOT]).toMatchObject({
			kind: 'hangar',
			building: hangars[1]!.building
		});
		for (let k = 0; k < 2000 && run.spacy?.ride; k++) run = step(run, {}, k);
		expect(run.spacy?.deck).toBe(1);
		expect(run.places?.[SOLO_PILOT]?.building).toBe(hangars[1]!.building);
		// The hold rides it back up; at the street it is out.
		run = play(run, { held: true }, Math.ceil(HOLDS.lift / STEP_MS) + 5);
		expect(run.spacy?.ride).toBe('up');
		for (let k = 0; k < 2000 && run.spacy?.ride; k++) run = step(run, {}, k);
		expect(run.spacy?.deck).toBe(0);
		expect(spacyInstance(run.spacy)).toBeNull();
		// The place is read from where the last tick left the player: street from the next.
		expect(step(run).places?.[SOLO_PILOT]?.kind).toBe('street');
	});

	it('the shaft of a hangar whose deck is up is street, even while another’s is down', () => {
		several();
		const [a, b] = [hangars[0]!, hangars[1]!];
		const inShaft = (h: typeof a) => ({
			x: (h.pad.x0 + h.pad.x1) / 2,
			y: h.ground + 0.5,
			z: (h.pad.z0 + h.pad.z1) / 2
		});
		const live = { deckDown: true, deckAt: b.building };
		expect(placeAt(rules.places!, inShaft(b), live).kind).toBe('hangar');
		expect(placeAt(rules.places!, inShaft(a), live).kind).toBe('street');
	});

	it('a building falling over the second hangar’s hall kills nobody on its floor', () => {
		several();
		const h = hangars[1]!;
		let run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'lift', deck: 1, hangar: 1 }]
		});
		run = play({ ...run, lead: null }, {}, 60);
		run = step(step(run, { exit: true }), { tap: true });
		run = play(run, {}, 5);
		expect(run.foot).not.toBeNull();
		expect(run.places?.[SOLO_PILOT]).toMatchObject({ kind: 'hangar', building: h.building });
		const over: FallenBox = {
			x0: Math.min(h.hall.x0, h.pad.x0) - 1,
			x1: Math.max(h.hall.x1, h.pad.x1) + 1,
			z0: Math.min(h.hall.z0, h.pad.z0) - 1,
			z1: Math.max(h.hall.z1, h.pad.z1) + 1,
			top: h.ground + 60
		};
		expect(buildingDownAt(run, rules, h.building, over).death.mia).toBeNull();
	});
});
