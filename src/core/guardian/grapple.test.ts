/**
 * Battloid grapples a battle pod (#703, slice 4 of #689): close in front, the
 * context button grabs it, shoves it, and knocks its legs out; moving or
 * firing lets go; held, down or getting up, the pod can't act.
 */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { EXPERIMENTS } from '../experiments';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { PODS } from '../foes/pods';
import type { Lead } from '../guide/lead';
import type { Roam, RoamRules, RoamStep } from '../guide/roam';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import type { Path } from '../mission/path';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	createRun,
	grappleFirst,
	grappleNow,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import {
	defaultGrappleTuning,
	fellGrip,
	grappleArm,
	grappleKick,
	grappleMs,
	grappleOffer,
	gripBody,
	gripLegs,
	gripPose,
	heldPose,
	holdGrip,
	pickGrapple,
	releaseGrip,
	startGrip,
	stepGrapple,
	stepGripped
} from './grapple';
import {
	createMode,
	defaultBattloidTuning,
	defaultGuardianTuning,
	pickGuardian,
	stepGuardian,
	tapForm,
	type ModeState
} from './guardian';
import type { ReachTarget } from './reach';

const t = defaultGrappleTuning;
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const walking: InputIntent = { ...still, pitch: -1 };
const battloid = (over: Partial<ModeState> = {}): ModeState => ({
	...tapForm(createMode()),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true,
	...over
});
const STAND = 13;
/** A Regult on its legs on the street (soles at `soles`), its body at (x, z). */
const pod = (x: number, z: number, soles = 0, over: Partial<Lead> = {}): Lead => {
	const position = { x, y: soles + STAND, z };
	return {
		travelled: 0,
		position,
		before: position,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: true,
		health: createHealth('grunt'),
		role: 'tactical',
		walker: { stand: STAND, grounded: true, stride: 0, hopMs: 0 },
		...over
	};
};
/** A machine's pivot over the origin, soles on the street, nose down +z. */
const at = { x: 0, y: defaultBattloidTuning.footHeight, z: 0 };
const nose = { x: 0, y: 0, z: 1 };
const any = () => true;
const offer = (foes: (Lead | null)[], boxes: Box[] = [], mode = battloid()) =>
	grappleOffer(mode, at, 0, nose, foes, any, boxes, t);

describe('pickGrapple (#703): behind Options > Experimental', () => {
	it('is off unless the link says on', () => {
		expect(pickGrapple('')).toBe(false);
		expect(pickGrapple('?grapple=off')).toBe(false);
		expect(pickGrapple('?grapple=on')).toBe(true);
		expect(pickGuardian('', 'city')?.grapple).toBeUndefined();
		expect(pickGuardian('?grapple=on', 'city')?.grapple).toEqual(t);
	});
	it('has its switch in the Experimental section', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'grapple');
		expect(entry).toMatchObject({ issue: 703, kind: 'switch' });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'on']);
	});
});

describe('grappleOffer (#703)', () => {
	it('offers a pod close in front', () => {
		expect(offer([pod(0, 11)])).toEqual({ foe: 0, gap: 11 - t.radius });
	});
	it('not one too far, beside, behind, or on another street', () => {
		expect(offer([pod(0, t.range + 1)])).toBeNull();
		expect(offer([pod(11, 0)])).toBeNull();
		expect(offer([pod(0, -11)])).toBeNull();
		expect(offer([pod(0, 11, 8)])).toBeNull();
	});
	it('not one in a jump, down, already gripped, or not a pod that can be grabbed', () => {
		expect(
			offer([pod(0, 11, 0, { walker: { stand: STAND, grounded: false, stride: 0, hopMs: 0 } })])
		).toBeNull();
		expect(offer([pod(0, 11, 0, { health: { max: 6, left: 0 } })])).toBeNull();
		expect(offer([startGrip(pod(0, 11), at)])).toBeNull();
		expect(offer([pod(0, 11, 0, { walker: null })])).toBeNull();
		expect(grappleOffer(battloid(), at, 0, nose, [pod(0, 11)], () => false, [], t)).toBeNull();
	});
	it('only a Battloid on its feet, out of cover, not reaching or grappling', () => {
		const p = [pod(0, 11)];
		expect(offer(p, [], battloid({ stand: 0.5 }))).toBeNull();
		expect(offer(p, [], battloid({ form: 'guardian', stand: 0 }))).toBeNull();
		expect(offer(p, [], battloid({ cover: true }))).toBeNull();
		expect(offer(p, [], battloid({ grapple: { foe: 0, ms: 10 } }))).toBeNull();
		expect(grappleOffer(battloid(), at, 0, nose, p, any, [], null)).toBeNull();
	});
	it('not through a wall', () => {
		const wall = box({ x: 0, y: 10, z: 6 }, { x: 20, y: 10, z: 0.5 });
		expect(offer([pod(0, 11)], [wall])).toBeNull();
		// A kerb under the hands is no wall.
		const kerb = box({ x: 0, y: 0.5, z: 6 }, { x: 20, y: 0.5, z: 0.5 });
		expect(offer([pod(0, 11)], [kerb])?.foe).toBe(0);
	});
	it('the one most nearly in front; the nearer of two as nearly in front', () => {
		expect(offer([pod(5, 10), pod(0, 13)])?.foe).toBe(1);
		expect(offer([pod(0, 13), pod(0.1, 9)])?.foe).toBe(1);
		expect(offer([null, pod(0, 11)])?.foe).toBe(1);
	});
});

describe('stepGrapple (#703)', () => {
	const press = { foe: 0, gap: 7 };
	const holdable = () => true;
	const run = (mode: ModeState, steps: number, intent = still, firing = false) => {
		let m = mode;
		const events = { felled: 0, released: 0 };
		for (let i = 0; i < steps; i++) {
			const s = stepGrapple(m, { press: null, firing, intent, holdable }, STEP_MS, t);
			if (s.felled !== null) events.felled++;
			if (s.released !== null) events.released++;
			m = s.mode;
		}
		return { mode: m, ...events };
	};
	it('a press takes hold; the whole wrestle later it is over, the pod felled once', () => {
		const s = stepGrapple(
			battloid(),
			{ press, firing: false, intent: still, holdable },
			STEP_MS,
			t
		);
		expect(s.grabbed).toBe(0);
		expect(s.mode.grapple).toEqual({ foe: 0, ms: 0 });
		const out = run(s.mode, Math.ceil(grappleMs(t) / STEP_MS) + 5);
		expect(out.felled).toBe(1);
		expect(out.released).toBe(0);
		expect(out.mode.grapple).toBeUndefined();
	});
	it('moving lets go cleanly', () => {
		const s = stepGrapple(
			battloid(),
			{ press, firing: false, intent: still, holdable },
			STEP_MS,
			t
		);
		const out = run(s.mode, 3, walking);
		expect(out.released).toBe(1);
		expect(out.felled).toBe(0);
		expect(out.mode.grapple).toBeUndefined();
	});
	it('firing lets go cleanly', () => {
		const s = stepGrapple(
			battloid(),
			{ press, firing: false, intent: still, holdable },
			STEP_MS,
			t
		);
		const out = run(s.mode, 3, still, true);
		expect(out.released).toBe(1);
		expect(out.mode.grapple).toBeUndefined();
	});
	it('a foe that can no longer be held (shot down) ends it, with nothing to let go', () => {
		const m = battloid({ grapple: { foe: 0, ms: 100 } });
		const s = stepGrapple(
			m,
			{ press: null, firing: false, intent: still, holdable: () => false },
			STEP_MS,
			t
		);
		expect(s.mode.grapple).toBeUndefined();
		expect(s.released).toBeNull();
	});
	it('no press, nothing under way: nothing changes', () => {
		const m = battloid();
		expect(
			stepGrapple(m, { press: null, firing: false, intent: still, holdable }, STEP_MS, t).mode
		).toBe(m);
	});
});

describe('the pod in the hands (#703)', () => {
	const by = { x: 0, y: at.y, z: 0 };
	it('grabbed, it stops dead and turns to face the machine', () => {
		const held = startGrip(pod(0, 11), by);
		expect(held.moving).toBe(false);
		expect(held.grip).toMatchObject({ phase: 'held', street: 0, toward: { x: 0, z: 1 } });
		// Facing -z, back at the machine.
		const q = held.orientation;
		expect(2 * (q.x * q.z + q.w * q.y)).toBeCloseTo(0, 6);
		expect(1 - 2 * (q.x * q.x + q.y * q.y)).toBeCloseTo(-1, 6);
	});
	it('is shoved back and rocks, then goes over onto its back, legs knocked out', () => {
		const sweep = t.gripMs + t.shoveMs + t.holdMs;
		expect(heldPose(0, t)).toEqual({ push: 0, drop: 0, tilt: 0, out: 0 });
		const shoved = heldPose(sweep - 1, t);
		expect(shoved.push).toBeCloseTo(t.push, 3);
		expect(shoved.tilt).toBeGreaterThan(t.rock * 0.8);
		expect(shoved.out).toBe(0);
		const fallen = heldPose(grappleMs(t), t);
		expect(fallen.tilt).toBeCloseTo(t.lie, 6);
		expect(fallen.out).toBe(1);
		expect(fallen.push).toBeCloseTo(t.push + t.fallBack, 6);
	});
	it('its body goes back from where it was grabbed and down onto the street', () => {
		let foe = startGrip(pod(0, 11), by);
		foe = holdGrip(foe, t.gripMs + t.shoveMs, t);
		expect(foe.position.z).toBeCloseTo(11 + t.push, 3);
		foe = fellGrip(holdGrip(foe, grappleMs(t), t), t);
		expect(foe.grip?.phase).toBe('down');
		expect(foe.position.y).toBeCloseTo(t.rest, 3);
		expect(foe.position.z).toBeCloseTo(11 + t.push + t.fallBack, 3);
	});
	it('the fall costs it, never the last of it', () => {
		const fell = (left: number) =>
			fellGrip(startGrip(pod(0, 11, 0, { health: { max: 6, left } }), by), t).health.left;
		expect(fell(6)).toBe(6 - t.fall);
		expect(fell(1)).toBe(1);
		expect(fell(2)).toBe(1);
	});
	it('down, it lies there kicking, then gets up and is itself again, on its legs where it fell', () => {
		let foe = fellGrip(holdGrip(startGrip(pod(0, 11), by), grappleMs(t), t), t);
		const kicks = new Set<number>();
		let risen = false;
		let steps = 0;
		while (!risen && steps < 1000) {
			const s = stepGripped(foe, STEP_MS, t);
			foe = s.lead;
			risen = s.risen;
			steps++;
			if (foe.grip?.phase === 'down') {
				const turns = [0, 0, 0, 0, 0, 0];
				gripLegs(turns, foe.grip, t);
				kicks.add(Math.round(turns[0]! * 100));
			}
		}
		expect(risen).toBe(true);
		expect(steps * STEP_MS).toBeGreaterThanOrEqual(t.downMs + t.upMs - STEP_MS);
		expect(steps * STEP_MS).toBeLessThan(t.downMs + t.upMs + 4 * STEP_MS);
		expect(kicks.size).toBeGreaterThan(5);
		expect(foe.grip).toBeUndefined();
		expect(foe.position.y).toBeCloseTo(STAND, 6);
		expect(foe.position.z).toBeCloseTo(11 + t.push + t.fallBack, 3);
	});
	it('let go before it went down, it settles back onto its legs where the shove left it', () => {
		let foe = holdGrip(startGrip(pod(0, 11), by), t.gripMs + t.shoveMs + 100, t);
		foe = releaseGrip(foe, t);
		expect(foe.grip?.phase).toBe('up');
		const tilt = gripPose(foe.grip!, t).tilt;
		expect(tilt).toBeGreaterThan(0.2);
		let n = 0;
		while (foe.grip && n++ < 200) foe = stepGripped(foe, STEP_MS, t).lead;
		expect(foe.grip).toBeUndefined();
		expect(foe.position.y).toBeCloseTo(STAND, 6);
		expect(foe.position.z).toBeCloseTo(11 + t.push, 2);
		expect(n * STEP_MS).toBeLessThanOrEqual(t.upMs + STEP_MS);
	});
	it('its body moves without a jump from the sweep to lying down', () => {
		const foe = startGrip(pod(0, 11), by);
		const last = holdGrip(foe, grappleMs(t) - STEP_MS, t);
		const down = fellGrip(holdGrip(last, grappleMs(t), t), t);
		const step = Math.hypot(down.position.y - last.position.y, down.position.z - last.position.z);
		expect(step).toBeLessThan(1.5);
		expect(gripBody(down.grip!, gripPose(down.grip!, t))).toEqual(down.position);
	});
});

describe('the Battloid in the grapple (#703)', () => {
	it('its arm goes out to the pod, holds, and comes back as the pod falls', () => {
		const sweep = t.gripMs + t.shoveMs + t.holdMs;
		expect(grappleArm(0, t)).toBe(0);
		expect(grappleArm(t.gripMs, t)).toBe(1);
		expect(grappleArm(sweep, t)).toBe(1);
		expect(grappleArm(grappleMs(t), t)).toBe(0);
	});
	it('its right leg kicks out the pod’s legs in the sweep, and only then', () => {
		const sweep = t.gripMs + t.shoveMs + t.holdMs;
		expect(grappleKick(t.gripMs, t)).toBe(0);
		const peak = Math.max(...Array.from({ length: 60 }, (_, i) => grappleKick(sweep + i * 10, t)));
		expect(peak).toBeGreaterThan(t.sweepKick * 0.5);
		expect(grappleKick(grappleMs(t) + 50, t)).toBe(0);
	});
});

describe('grappling in the run (#703)', () => {
	const street = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
	const ground: readonly Box[] = [street];
	const passThrough: Graze = (_prev, next) => ({ state: next, contact: null });
	/** Calls to the pod's mind: a stand-in that walks it 1 m each step it is asked. */
	let thought = 0;
	const mind = {
		step: (lead: Lead): RoamStep => {
			thought++;
			const p = { ...lead.position, x: lead.position.x + 1 };
			return {
				lead: { ...lead, before: lead.position, position: p, moving: true },
				shots: [],
				blasts: []
			};
		}
	};
	const rules = (
		grapple = true,
		targets: (p: Vec3) => readonly ReachTarget[] = () => []
	): RunRules => ({
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning, ...(grapple ? { grapple: t } : {}) },
			ground,
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => ground }, code: onFootCode },
		reach: { targets },
		pods: PODS,
		lead: { total: 0 } as unknown as Path,
		roam: { learned: mind } as unknown as RoamRules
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
		const felled: Vec3[] = [];
		const gripped: Vec3[] = [];
		for (let i = 0; i < n; i++) {
			const s = stepRun(run, input, r);
			run = s.run;
			if (s.foot?.exited) exited++;
			if (s.grapple?.felled) felled.push(s.grapple.felled);
			if (s.grapple?.gripped) gripped.push(s.grapple.gripped);
		}
		return { run, exited, felled, gripped };
	};
	/** A Battloid stood on the street, a roaming Regult 11 m in front of its nose. */
	function stood(r = rules()) {
		const up = go(createRun({ ...r, lead: null }, 'deck'), player({ stand: true }), 60 * 8, {
			...r,
			lead: null
		}).run;
		expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
		const p = up.craft.position;
		const soles = p.y - defaultBattloidTuning.footHeight;
		const lead = pod(p.x, p.z + 11, soles, { roam: { velocity: { x: 0, y: 0, z: 0 } } as Roam });
		thought = 0;
		return { run: { ...up, lead }, r };
	}

	it('close in front, the button reads Grapple; G grabs it, shoves it and puts it on its back: no getting out', () => {
		const { run, r } = stood();
		expect(grappleNow(run, r)?.foe).toBe(0);
		expect(grappleFirst(run, r)?.foe).toBe(0);
		const out = go(run, player({ g: [0] }), Math.ceil(grappleMs(t) / STEP_MS) + 5, r);
		expect(out.exited).toBe(0);
		expect(out.gripped).toHaveLength(1);
		expect(out.felled).toHaveLength(1);
		expect(out.run.mode?.grapple).toBeUndefined();
		expect(out.run.lead?.grip?.phase).toBe('down');
		expect(out.run.lead!.health.left).toBe(6 - t.fall);
		expect(out.run.lead!.position.y).toBeLessThan(run.lead!.position.y - 5);
	});

	it('held, down and getting up, the pod never acts: its mind is not asked till it is back on its legs', () => {
		const { run, r } = stood();
		const n = Math.ceil((grappleMs(t) + t.downMs + t.upMs) / STEP_MS);
		const out = go(run, player({ g: [0] }), n - 2, r);
		expect(thought).toBe(0);
		expect(out.run.lead?.grip).toBeTruthy();
		const after = go(out.run, player({}), 10, r);
		expect(after.run.lead?.grip).toBeUndefined();
		expect(thought).toBeGreaterThan(0);
	});

	it('without a grapple, the same pod is its mind’s every step', () => {
		const { run, r } = stood();
		go(run, player({}), 10, r);
		expect(thought).toBe(10);
	});

	it('walking off mid-grapple lets it go: it settles back on its legs, not down', () => {
		const { run, r } = stood();
		const out = go(run, player({ g: [0], walk: [30, 31, 32] }), 33, r);
		expect(out.felled).toHaveLength(0);
		expect(out.run.mode?.grapple).toBeUndefined();
		expect(out.run.lead?.grip?.phase).toBe('up');
		const after = go(out.run, player({}), Math.ceil(t.upMs / STEP_MS) + 2, r);
		expect(after.run.lead?.grip).toBeUndefined();
		expect(after.run.lead!.health.left).toBe(6);
	});

	it('firing mid-grapple lets it go', () => {
		const { run, r } = stood();
		const out = go(run, player({ g: [0], fire: [20] }), 25, r);
		expect(out.felled).toHaveLength(0);
		expect(out.run.mode?.grapple).toBeUndefined();
		expect(out.run.lead?.grip?.phase).toBe('up');
	});

	it('while the hands are on it, G again does nothing: no getting out, no second grab', () => {
		const { run, r } = stood();
		const out = go(run, player({ g: [0, 10, 20, 40] }), Math.ceil(grappleMs(t) / STEP_MS) + 2, r);
		expect(out.exited).toBe(0);
		expect(out.gripped).toHaveLength(1);
	});

	it('a pickup nearer than the pod wins the button; a pod nearer than the pickup wins it', () => {
		const near = rules(true, (p) => [
			{
				id: 'n',
				kind: 'protoculture',
				through: 'window',
				hand: { x: p.x, y: p.y, z: p.z + 5 },
				building: 1
			}
		]);
		const { run } = stood(near);
		expect(grappleNow(run, near)).not.toBeNull();
		expect(grappleFirst(run, near)).toBeNull();
		const far = rules(true, (p) => [
			{
				id: 'f',
				kind: 'protoculture',
				through: 'window',
				hand: { x: p.x, y: p.y, z: p.z + 9 },
				building: 1
			}
		]);
		expect(grappleFirst(run, far)?.foe).toBe(0);
		expect(go(run, player({ g: [0] }), 3, far).run.mode?.grapple).toBeDefined();
	});

	it('with the switch off, G gets out even facing a pod', () => {
		const off = rules(false);
		const { run } = stood(off);
		expect(grappleNow(run, off)).toBeNull();
		expect(go(run, player({ g: [0] }), 30, off).exited).toBe(1);
	});
});
