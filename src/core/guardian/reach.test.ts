/**
 * Battloid reaches in (#701, slice 2 of #689): the context button facing a
 * window, a door or rubble with a pickup behind it reaches in for it; the hand
 * closes on it and pulls it out; moving or firing cuts it short.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { controlRows, keyOf, padOf } from '../input/bindings';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { createRun, reachNow, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { defaultCoverTuning, kneelWanted } from './cover';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	pickGuardian,
	stepGuardian,
	tapForm,
	type ModeState
} from './guardian';
import {
	defaultReachTuning,
	pickReach,
	reachArm,
	reachLean,
	reachMs,
	REACH_AT,
	reachOffer,
	stepReach,
	type ReachTarget
} from './reach';

const t = defaultReachTuning;
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const battloid = (over: Partial<ModeState> = {}): ModeState => ({
	...tapForm(createMode()),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true,
	...over
});
/** A machine's pivot over the origin, soles on the street, nose down +z. */
const at = { x: 0, y: defaultBattloidTuning.footHeight, z: 0 };
const nose = { x: 0, y: 0, z: 1 };
const target = (x: number, y: number, z: number, id = 'p'): ReachTarget => ({
	id,
	kind: 'protoculture',
	through: 'window',
	hand: { x, y, z },
	building: 1
});

describe('the reach offer (#701)', () => {
	it('offers what is in front, within the arm and the height', () => {
		expect(reachOffer(battloid(), at, 0, nose, [target(0, 5, 7)], t)?.id).toBe('p');
	});

	it('not behind, too far, too high, or off to the side', () => {
		const offer = (p: ReachTarget) => reachOffer(battloid(), at, 0, nose, [p], t);
		expect(offer(target(0, 5, -7))).toBeNull();
		expect(offer(target(0, 5, t.arm + 1))).toBeNull();
		expect(offer(target(0, t.high + 1, 7))).toBeNull();
		expect(offer(target(7, 5, 2))).toBeNull();
	});

	it('facing wins over distance: the straighter of two, the nearer far off to one side', () => {
		const ahead = target(0, 5, 9, 'ahead');
		const aside = target(4, 5, 4, 'aside');
		expect(reachOffer(battloid(), at, 0, nose, [aside, ahead], t)?.id).toBe('ahead');
		// Turned toward the near one, it is the one.
		const toward = { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 };
		expect(reachOffer(battloid(), at, 0, toward, [ahead, aside], t)?.id).toBe('aside');
	});

	it('only a Battloid on its feet, out of cover and not already reaching', () => {
		const p = [target(0, 5, 7)];
		expect(reachOffer(battloid({ form: 'guardian', stand: 0 }), at, 0, nose, p, t)).toBeNull();
		expect(reachOffer(battloid({ grounded: false }), at, 0, nose, p, t)).toBeNull();
		expect(reachOffer(battloid({ cover: true }), at, 0, nose, p, t)).toBeNull();
		const reaching = battloid({ reach: { target: p[0]!, ms: 10, got: false, low: false } });
		expect(reachOffer(reaching, at, 0, nose, p, t)).toBeNull();
		expect(reachOffer(battloid(), at, 0, nose, p, null)).toBeNull();
	});
});

describe('the reach, step by step (#701)', () => {
	const go = (
		mode: ModeState,
		ms: number,
		input: Partial<Parameters<typeof stepReach>[1]> = {}
	) => {
		const got: ReachTarget[] = [];
		for (let k = 0; k < ms; k += STEP_MS) {
			const r = stepReach(
				mode,
				{ press: null, firing: false, intent: still, soles: 0, ...input },
				STEP_MS,
				t
			);
			mode = r.mode;
			if (r.grabbed) got.push(r.grabbed);
			input = { ...input, press: null };
		}
		return { mode, got };
	};
	const p = target(0, 5, 7);

	it('the press starts it; the hand closes on it once, and it is over', () => {
		const half = go(battloid(), t.extendMs, { press: p });
		expect(half.mode.reach?.target.id).toBe('p');
		expect(half.got).toHaveLength(0);
		expect(reachArm(half.mode.reach, t)).toBeGreaterThan(0.9);
		const done = go(half.mode, reachMs(t));
		expect(done.got.map((g) => g.id)).toEqual(['p']);
		expect(done.mode.reach).toBeUndefined();
	});

	it('takes a beat: weight over speed', () => {
		expect(t.extendMs + t.gripMs).toBeGreaterThanOrEqual(800);
		expect(reachMs(t)).toBeGreaterThanOrEqual(1400);
	});

	it('moving or firing before the hand closes cuts it short, and nothing is taken', () => {
		const started = go(battloid(), 300, { press: p }).mode;
		const walked = go(started, 2000, { intent: { ...still, pitch: -1 } });
		expect(walked.mode.reach).toBeUndefined();
		expect(walked.got).toHaveLength(0);
		const fired = go(started, 2000, { firing: true });
		expect(fired.mode.reach).toBeUndefined();
		expect(fired.got).toHaveLength(0);
	});

	it('turning does not cut it short', () => {
		const started = go(battloid(), 300, { press: p }).mode;
		const turned = go(started, 300, { intent: { ...still, yaw: 1 } });
		expect(turned.mode.reach).toBeDefined();
	});

	it('kneels for a low opening, not a high one', () => {
		const low = go(battloid(), 50, { press: target(0, 1.2, 7) }).mode;
		expect(low.reach?.low).toBe(true);
		expect(kneelWanted(low)).toBe(true);
		const high = go(battloid(), 50, { press: target(0, 9, 7) }).mode;
		expect(high.reach?.low).toBe(false);
		expect(kneelWanted(high)).toBe(false);
	});

	it('the arm goes out, holds through the grip, and comes back', () => {
		const at = (ms: number) => reachArm({ target: p, ms, got: false, low: false }, t);
		expect(at(0)).toBe(0);
		expect(at(t.extendMs)).toBe(1);
		expect(at(t.extendMs + t.gripMs / 2)).toBe(1);
		expect(at(reachMs(t))).toBe(0);
		expect(reachArm(null, t)).toBe(0);
	});
});

describe('leaning in after the hand (#701)', () => {
	const s = t.shoulder;
	/** An opening at the shoulder's own height stood: the arm reaches straight out, its full length. */
	const level = s.stand;
	const full = s.ahead + t.armLength;
	const r = (z: number, ms: number, y = level) => ({
		target: target(0, y, z),
		ms,
		got: false,
		low: false,
		soles: 0
	});
	it('leans what the arm falls short by, eased with the arm, never past its most', () => {
		expect(reachLean(r(full - 1, t.extendMs), at, nose, t)).toBe(0);
		expect(reachLean(r(full + 2, t.extendMs), at, nose, t)).toBeCloseTo(2, 5);
		expect(reachLean(r(full + 2, 0), at, nose, t)).toBe(0);
		expect(reachLean(r(full + 50, t.extendMs), at, nose, t)).toBe(t.lean);
		expect(reachLean(null, at, nose, t)).toBe(0);
	});

	it('leans further for an opening well under the shoulder: the arm reaches down, not out', () => {
		expect(reachLean(r(full, t.extendMs, level - 3), at, nose, t)).toBeGreaterThan(0.5);
	});

	it('kneeling, arm and lean together reach a doorway past the graze', () => {
		// The graze keeps the pivot 7 m off a wall; the hand goes 0.8 m in past it.
		const drop = s.kneel - REACH_AT.head;
		const out = s.ahead + Math.sqrt(t.armLength ** 2 - drop ** 2);
		// The fist (about 1.2 m) is in the opening once its middle is half a metre past the facade.
		expect(out + t.lean).toBeGreaterThanOrEqual(7.5);
		expect(REACH_AT.head).toBeLessThan(t.kneelBelow);
	});
});

describe('the reach switch and the button (#701)', () => {
	it('ships standard; ?reach=off is the kill switch', () => {
		expect(pickReach('')).toBe(true);
		expect(pickReach('?reach=off')).toBe(false);
		expect(pickGuardian('', 'city')?.reach).toEqual(defaultReachTuning);
		expect(pickGuardian('?reach=off', 'city')?.reach).toBeNull();
		// Cover stays on with reach off, and the other way about.
		expect(pickGuardian('?reach=off', 'city')?.cover).toEqual(defaultCoverTuning);
	});

	it('is the one context button, listed in the controls', () => {
		const row = controlRows('drag', false, true).find((r) =>
			r.action.startsWith('Battloid: reach in')
		);
		expect(row).toBeDefined();
		expect(row!.keys).toContain(keyOf('exit'));
		expect(row!.pad).toContain(padOf('exit'));
		expect(row!.touch).toBe('Tap the prompt in the centre');
	});
});

describe('Battloid reaches in, in the run (#701)', () => {
	const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const passThrough: Graze = (_, after) => ({ state: after, contact: null });
	const reachRules = (
		targets: () => readonly ReachTarget[],
		ground: Box[] = [street]
	): RunRules => ({
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground,
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => ground }, code: onFootCode },
		reach: { targets }
	});
	function player(script: { g?: number[]; walk?: number[]; stand?: boolean; fire?: number[] }) {
		let step = -1;
		let held = 0;
		return {
			launch: () => false,
			intent: () => {
				step++;
				const pitch = script.walk?.includes(step) ? -1 : 0;
				return { pitch, yaw: 0, roll: 0, throttle: 0.5, boost: false };
			},
			transform: () => false,
			hold: () => !!script.stand && held++ === 0,
			exit: () => script.g?.includes(step) ?? false,
			fire: () => script.fire?.includes(step) ?? false,
			foot: () => onFootCode.STAND_STILL
		} satisfies RunInput;
	}
	const go = (run: Run, input: RunInput, n: number, r: RunRules) => {
		let exited = 0;
		const reached: string[] = [];
		for (let i = 0; i < n; i++) {
			const s = stepRun(run, input, r);
			run = s.run;
			if (s.foot?.exited) exited++;
			if (s.reached) reached.push(s.reached.id);
		}
		return { run, exited, reached };
	};
	/** A Battloid stood on the street; a pickup's window 7 m in front of its nose, 5 m up. */
	function stood(where?: (p: Vec3) => ReachTarget[]) {
		const bare = reachRules(() => []);
		const up = go(createRun(bare, 'deck'), player({ stand: true }), 60 * 8, bare).run;
		expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
		const p = up.craft.position;
		const soles = p.y - defaultBattloidTuning.footHeight;
		const list = where?.(p) ?? [target(p.x, soles + 5, p.z + 7, '3.1')];
		return { run: up, r: reachRules(() => list), soles };
	}

	it('facing a window with a pickup, G reaches in and the hand takes it: no getting out', () => {
		const { run, r } = stood();
		expect(reachNow(run, r)?.id).toBe('3.1');
		const out = go(run, player({ g: [0] }), Math.ceil(reachMs(t) / STEP_MS) + 10, r);
		expect(out.exited).toBe(0);
		expect(out.run.foot).toBeNull();
		expect(out.reached).toEqual(['3.1']);
		expect(out.run.mode?.reach).toBeUndefined();
	});

	it('while the hand is out, the button rests: G again neither gets out nor reaches twice', () => {
		const { run, r } = stood();
		const n = Math.ceil(reachMs(t) / STEP_MS);
		const out = go(run, player({ g: [0, 10, 20, 30] }), n + 5, r);
		expect(out.exited).toBe(0);
		expect(out.reached).toEqual(['3.1']);
	});

	it('walking off before the hand closes takes nothing', () => {
		const { run, r } = stood();
		const out = go(run, player({ g: [0], walk: [10, 11, 12] }), 120, r);
		expect(out.reached).toEqual([]);
		expect(out.run.mode?.reach).toBeUndefined();
	});

	it('firing before the hand closes takes nothing', () => {
		const { run, r } = stood();
		const out = go(run, player({ g: [0], fire: [10] }), 120, r);
		expect(out.reached).toEqual([]);
	});

	it('a low doorway: it goes down on one knee for it, and stands again after', () => {
		const { run, r } = stood((p) => [
			{
				...target(p.x, p.y - defaultBattloidTuning.footHeight + 1.2, p.z + 6, '7.0'),
				through: 'door'
			}
		]);
		const half = go(run, player({ g: [0] }), Math.ceil(t.extendMs / STEP_MS), r).run;
		expect(half.mode?.reach?.low).toBe(true);
		expect(half.mode?.crouch ?? 0).toBeGreaterThan(0.9);
		// The soles stay on the street as it kneels.
		expect(half.craft.position.y).toBeLessThan(run.craft.position.y - 2);
		// Not cover: kneeling to reach does not hide it.
		expect(half.mode?.cover ?? false).toBe(false);
		const after = go(half, player({}), 120, r).run;
		expect(after.mode?.crouch ?? 0).toBe(0);
		expect(after.craft.position.y).toBeCloseTo(run.craft.position.y, 3);
	});

	it('a pickup in front wins over the wall it is behind; with nothing to reach, the Use gets out', () => {
		const { run, r } = stood();
		const p = run.craft.position;
		const wall = box({ x: p.x, y: 10, z: p.z + 10 }, { x: 30, y: 10, z: 2 });
		const walled = { ...r, guardian: { ...r.guardian!, ground: [street, wall] } };
		expect(reachNow(run, walled)?.id).toBe('3.1');
		expect(go(run, player({ g: [0] }), 5, walled).run.mode?.reach).toBeDefined();
		const empty = reachRules(() => []);
		expect(reachNow(run, empty)).toBeNull();
		expect(go(run, player({ g: [0] }), 30, empty).exited).toBe(1);
	});

	it('with ?reach=off, the Use gets out even facing a pickup', () => {
		const { run, r } = stood();
		const off: RunRules = {
			...r,
			guardian: { ...r.guardian!, tuning: { ...r.guardian!.tuning, reach: null } }
		};
		expect(reachNow(run, off)).toBeNull();
		expect(go(run, player({ g: [0] }), 30, off).exited).toBe(1);
	});
});
