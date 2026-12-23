/**
 * Parked on the U.N. Spacy hangar's lift in the hall (#1490). David
 * (2026-12-14): "don't allow the veritech to move around in the bunker. but do
 * allow the player to get out". On a real city's run with the hangar on,
 * stepped by `stepRun` through the input record (core/net), as the game is:
 *
 * - at the bottom, movement and transform input leave the machine where it is;
 * - a tap of the Use gets out, the pilot on the hall's floor;
 * - walking back in works, and then holding the Use raises the lift.
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { HOLD_MS } from '../input/tapHold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import {
	activeHold,
	stepReads,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { TAKEOFF } from '../spare/takeoff';
import { inSpacyHangar } from '../city/spacyHangar';
import { HOLDS } from '../hold/hold';
import { LIFT } from './lift';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5&death=off&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);
const hangar = rules.spacy?.hangars[0] ?? null;

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

/** What the player does on one step. */
interface Act {
	readonly intent?: InputIntent;
	readonly foot?: onFoot.FootIntent;
	readonly exit?: boolean;
	readonly tap?: boolean;
	readonly held?: boolean;
	readonly transform?: boolean;
	readonly hold?: boolean;
	readonly battloid?: boolean;
}

/** One step, through the input record as the local server reads it (#835). */
function step(run: Run, act: Act, tick = 0): Run {
	const device: RunInput = {
		launch: () => false,
		intent: () => act.intent ?? level,
		exit: () => !!act.exit,
		exitUp: () => !!act.tap,
		exitDown: () => !!act.held,
		transform: () => !!act.transform,
		hold: () => !!act.hold,
		battloid: () => !!act.battloid,
		foot: () => act.foot ?? onFoot.STAND_STILL
	};
	const record = sampleInput(device, tick, stepReads(run, rules));
	const held = createLatch();
	latch(held, record);
	return stepRun(run, replayInput(held, record), rules).run;
}

function play(run: Run, act: Act, n: number): Run {
	for (let i = 0; i < n; i++) run = step(run, act, i);
	return run;
}

/** A tap of the Use: down, then let go short of a hold. */
const tap = (run: Run): Run => step(step(run, { exit: true }), { tap: true });

/** In Guardian on the lift's deck, down on the hall's floor, the ride over. */
function parked(): Run {
	const run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'lift', deck: 1 }]
	});
	// Settle: the door, the lights, the legs.
	return play({ ...run, lead: null }, {}, 60);
}

const flat = (a: Run, b: Run) =>
	Math.hypot(a.craft.position.x - b.craft.position.x, a.craft.position.z - b.craft.position.z);

describe('parked on the lift in the hall (#1490)', () => {
	it('has a hangar, and the Guardian down in its hall, green', () => {
		expect(hangar).toBeTruthy();
		const run = parked();
		expect(run.spacy?.deck).toBe(1);
		expect(run.spacy?.ride).toBeNull();
		expect(inSpacyHangar(hangar, run.craft.position)).toBe(true);
		expect(run.spacy?.light).toBe('green');
		expect(run.foot).toBeNull();
	});

	it('walk, turn, strafe, boost and the throttle leave it where it is', () => {
		const at = parked();
		const shove: InputIntent = {
			pitch: -1,
			yaw: 1,
			roll: 1,
			throttle: 1,
			boost: true,
			ground: { forward: 1, strafe: 1, turn: 1 }
		} as InputIntent;
		const after = play(at, { intent: shove }, 120);
		expect(flat(at, after)).toBeLessThan(0.05);
		expect(Math.abs(after.craft.position.y - at.craft.position.y)).toBeLessThan(0.05);
		const q = at.craft.orientation,
			r = after.craft.orientation;
		expect(Math.abs(q.x * r.x + q.y * r.y + q.z * r.z + q.w * r.w)).toBeGreaterThan(0.9999);
		expect(after.spacy?.deck).toBe(1);
	});

	it('no transform: the tap, the hold and the Battloid button leave it in Guardian', () => {
		let run = parked();
		run = step(run, { transform: true });
		run = play(run, {}, 30);
		run = step(run, { battloid: true });
		run = play(run, { hold: true }, 30);
		expect(run.mode?.form).toBe('guardian');
		expect(run.mode?.stand).toBe(0);
	});

	it('the prompt offers both: a tap gets out, a hold raises the lift', () => {
		expect(useOffer(parked(), rules)).toBe('raise');
	});

	it('a tap gets out: the pilot stands on the hall’s floor, the machine still on the deck', () => {
		const at = parked();
		const out = play(tap(at), {}, 5);
		expect(out.foot).not.toBeNull();
		const p = out.foot!.position;
		expect(inSpacyHangar(hangar, { ...p, y: p.y + 1 })).toBe(true);
		expect(Math.abs(p.y - hangar!.floor)).toBeLessThan(0.6);
		expect(out.spacy?.deck).toBe(1);
		expect(out.spacy?.ride).toBeNull();
		expect(flat(at, out)).toBeLessThan(0.05);
	});

	it('the pilot walks the hall, and the lift will not ride without the machine’s pilot', () => {
		const out = play(tap(parked()), {}, 5);
		const walked = play(
			out,
			{ foot: { ...onFoot.STAND_STILL, forward: 1 } as onFoot.FootIntent },
			60
		);
		expect(
			Math.hypot(
				walked.foot!.position.x - out.foot!.position.x,
				walked.foot!.position.z - out.foot!.position.z
			)
		).toBeGreaterThan(1);
		const held = play(out, { held: true }, Math.ceil(HOLD_MS / STEP_MS) + 30);
		expect(held.spacy?.ride).toBeNull();
		expect(held.spacy?.deck).toBe(1);
	});

	it('back in with a tap, then held: the lift rides up', () => {
		const out = play(tap(parked()), {}, 5);
		expect(useOffer(out, rules)).toBe('in');
		let run = play(tap(out), {}, 30);
		expect(run.foot).toBeNull();
		expect(useOffer(run, rules)).toBe('raise');
		// The shared hold (#1764) is the lift's, empty until held: the ring core gives the HUD.
		expect(activeHold(run, rules)).toEqual({ action: 'lift', heldMs: 0 });
		// The lift rides on the first tick the press is past a tap (#1842), never sooner.
		const press = Math.ceil(HOLDS.press / STEP_MS - 1e-6);
		expect(play(run, { held: true }, press - 1).spacy?.ride).toBeNull();
		expect(play(run, { held: true }, press).spacy?.ride).toBe('up');
		run = play(run, { held: true }, Math.ceil(HOLDS.lift / STEP_MS) + 5);
		expect(run.spacy?.ride).toBe('up');
		// Riding, no hold is on offer: the ring is gone.
		expect(activeHold(run, rules)).toBeNull();
		// The street door opens first (#1774), then the deck rides.
		run = play(run, {}, Math.ceil(LIFT.doorMs / STEP_MS) + 30);
		expect(run.spacy!.deck).toBeLessThan(1);
	});

	it('a Fighter on its wheels parked in the hall exits on a tap and boards back in (#2107)', () => {
		const at = parked();
		const craft = {
			...at.craft,
			position: { ...at.craft.position, y: hangar!.floor + TAKEOFF.rideHeight }
		};
		let fighter: Run = {
			...at,
			craft,
			craftBefore: craft,
			mode: { ...at.mode!, form: 'fighter', progress: 0, stand: 0, grounded: false, park: 0 },
			gear: { down: true, extension: 1 },
			wheels: { rolling: true, throttle: 0, taxi: true },
			spacy: { ...at.spacy!, rider: TAKEOFF.rideHeight }
		};
		fighter = play(fighter, {}, 5);
		expect(fighter.mode?.form).toBe('fighter');
		expect(fighter.wheels).toBeTruthy();
		expect(useOffer(fighter, rules)).toBe('raise');
		const out = play(tap(fighter), {}, 5);
		expect(out.foot).not.toBeNull();
		expect(Math.abs(out.foot!.position.y - hangar!.floor)).toBeLessThan(0.6);
		expect(useOffer(out, rules)).toBe('in');
		const back = play(tap(out), {}, 5);
		expect(back.foot).toBeNull();
		expect(back.wheels).toBeTruthy();
	});
});
