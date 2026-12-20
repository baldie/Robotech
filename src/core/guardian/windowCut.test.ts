/**
 * The punch-in cut (#1483): a Battloid reaching in for a window doll breaks
 * its glass and takes it, in a cut of about two seconds from inside the room
 * that any press skips; where a world plays no cut scenes (#1599), the same
 * reach plays out in the player's own camera.
 */
import { describe, expect, it } from 'vitest';
import type { WindowDoll } from '../city/windowDolls';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	createRun,
	reachNow,
	stepReads,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from './guardian';
import { defaultReachTuning, reachMs } from './reach';
import { windowTarget } from './reachTargets';
import { playsCutScenes, WINDOW_CUT, windowCutOn, windowCutView } from './windowCut';

const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });

function rulesFor(dolls: () => readonly WindowDoll[], over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		reach: { targets: () => dolls().map((d) => windowTarget(d)), windows: dolls },
		...over
	};
}

type Presses = {
	g?: readonly number[];
	skip?: readonly number[];
	transform?: readonly number[];
	fire?: readonly number[];
	/** The store's presses (#1616): latched as a device latches them, consumed when read. */
	buy?: readonly number[];
	ready?: readonly number[];
};
function player(script: Presses & { readonly stand?: boolean }, latched = new Set<string>()) {
	let step = -1;
	let held = 0;
	return {
		launch: () => false,
		intent: () => {
			step++;
			if (script.buy?.includes(step)) latched.add('buy');
			if (script.ready?.includes(step)) latched.add('ready');
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		},
		transform: () => script.transform?.includes(step) ?? false,
		hold: () => !!script.stand && held++ === 0,
		exit: () => script.g?.includes(step) ?? false,
		fire: () => script.fire?.includes(step) ?? false,
		skip: () => script.skip?.includes(step) ?? false,
		buy: () => latched.delete('buy'),
		ready: () => latched.delete('ready'),
		foot: () => onFootCode.STAND_STILL
	} satisfies RunInput;
}

function go(run: Run, input: RunInput, n: number, r: RunRules) {
	const reached: string[] = [];
	const punched: string[] = [];
	let cutSteps = 0;
	for (let i = 0; i < n; i++) {
		const s = stepRun(run, input, r);
		run = s.run;
		if (s.reached) reached.push(s.reached.id);
		if (s.punched) punched.push(s.punched.pane);
		if (windowCutOn(run.windowCut, run.clock)) cutSteps++;
	}
	return { run, reached, punched, cutSteps };
}

/** A Battloid stood on the street; a window doll 7 m in front of its nose, behind a pane 6 m up. */
function stood(over: Partial<RunRules> = {}) {
	const bare = rulesFor(() => []);
	const up = go(createRun(bare, 'deck'), player({ stand: true }), 60 * 8, bare).run;
	expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	const p = up.craft.position;
	const soles = p.y - defaultBattloidTuning.footHeight;
	const doll: WindowDoll = {
		id: '9.w',
		kind: 'crystal',
		building: 9,
		floor: 1,
		x: p.x,
		y: soles + 4,
		z: p.z + 8.6,
		window: {
			pane: '9.0.2.40.84',
			x: p.x,
			y: soles + 6,
			z: p.z + 7.5,
			out: [0, -1],
			width: 1.8,
			height: 2.2
		},
		eye: { x: p.x, y: soles + 5.25, z: p.z + 10.3 }
	};
	const taken = new Set<string>();
	const r = rulesFor(() => (taken.has(doll.id) ? [] : [doll]), over);
	return { run: up, r, doll, taken };
}

const reachSteps = Math.ceil(reachMs(defaultReachTuning) / STEP_MS);
const cutSteps = Math.ceil(WINDOW_CUT.ms / STEP_MS);

describe('the punch-in cut (#1483)', () => {
	it('reaching in breaks the window and takes the doll', () => {
		const { run, r, doll } = stood();
		expect(reachNow(run, r)?.id).toBe(doll.id);
		const out = go(run, player({ g: [0] }), cutSteps + 10, r);
		expect(out.reached).toEqual([doll.id]);
		expect(out.punched).toEqual([doll.window.pane]);
		expect(out.run.broken).toContain(doll.window.pane);
		expect(out.run.mode?.reach).toBeUndefined();
	});

	it('runs about two seconds from inside the room, then control comes back', () => {
		const { run, r } = stood();
		const out = go(run, player({ g: [0] }), cutSteps + 30, r);
		expect(out.cutSteps * STEP_MS).toBeGreaterThanOrEqual(1700);
		expect(out.cutSteps * STEP_MS).toBeLessThanOrEqual(2300);
		expect(out.run.windowCut ?? null).toBeNull();
		// Longer than the reach itself: the doll comes out before the cut ends.
		expect(WINDOW_CUT.ms).toBeGreaterThanOrEqual(reachMs(defaultReachTuning));
	});

	it('its eye is inside, behind the doll, looking out at the window', () => {
		const { run, r, doll } = stood();
		const s = go(run, player({ g: [0] }), 2, r).run;
		const v = windowCutView(s.windowCut, s.clock)!;
		expect(v).not.toBeNull();
		const w = doll.window;
		// Behind the doll from the glass: further in than it.
		const depth = (q: { x: number; z: number }) => (w.x - q.x) * w.out[0] + (w.z - q.z) * w.out[1];
		expect(depth(v.eye)).toBeGreaterThan(depth(doll));
		// Looking out toward the glass.
		const look = { x: v.target.x - v.eye.x, z: v.target.z - v.eye.z };
		expect(look.x * w.out[0] + look.z * w.out[1]).toBeGreaterThan(0);
	});

	it('holds the player as the other cuts do: the stick read, the skip read', () => {
		const { run, r } = stood();
		const s = go(run, player({ g: [0] }), 3, r).run;
		expect(stepReads(s, r)).toEqual({ stick: true, skip: true });
	});

	for (const [label, press] of [
		['a tap on the scene', { skip: [12] }],
		['the Use', { g: [0, 12] }],
		['the transform', { transform: [12] }],
		['the trigger', { fire: [12] }]
	] as const)
		it(`${label} skips it: over at once, the glass broken and the doll taken`, () => {
			const { run, r, doll } = stood();
			const script: Presses = { g: [0], ...press };
			const out = go(run, player(script), 14, r);
			expect(out.cutSteps).toBeLessThan(14);
			expect(out.run.windowCut ?? null).toBeNull();
			expect(out.reached).toEqual([doll.id]);
			expect(out.punched).toEqual([doll.window.pane]);
			expect(out.run.mode?.reach).toBeUndefined();
			// Still the Battloid it was: the press that skipped did nothing else.
			expect(out.run.mode?.form).toBe('battloid');
		});

	for (const [label, press] of [
		['a buy at the store', { buy: [12] }],
		['Ready', { ready: [12] }]
	] as const)
		it(`${label} (#1704) skips it too, and is spent there: nothing banks for after the cut`, () => {
			const { run, r, doll } = stood();
			const latched = new Set<string>();
			const out = go(run, player({ g: [0], ...press }, latched), 14, r);
			expect(out.cutSteps).toBeLessThan(14);
			expect(out.run.windowCut ?? null).toBeNull();
			expect(out.reached).toEqual([doll.id]);
			// Read by the cut's step, so no later step sees it.
			expect([...latched]).toEqual([]);
		});

	it('a world that plays no cut scenes (#1599) has the same reach, no cut; an ordinary window none either', () => {
		const { run, r, doll } = stood({ cutScenes: false });
		expect(playsCutScenes(r)).toBe(false);
		const out = go(run, player({ g: [0] }), reachSteps + 10, r);
		expect(out.cutSteps).toBe(0);
		expect(out.reached).toEqual([doll.id]);
		expect(out.punched).toEqual([doll.window.pane]);
		// A reach through an ordinary window, in a world that plays cuts: no cut, no glass broken.
		const plain = { ...windowTarget(doll) };
		delete (plain as { window?: unknown }).window;
		const ordinary = rulesFor(() => [], { reach: { targets: () => [plain] } });
		const after = go(run, player({ g: [0] }), reachSteps + 10, ordinary);
		expect(after.cutSteps).toBe(0);
		expect(after.reached).toEqual([doll.id]);
		expect(after.punched).toEqual([]);
	});

	it('lines up the Battloid left shoulder with the window regardless of approach angle (#2174)', () => {
		const { run, r, doll } = stood();
		const w = doll.window;
		const yawQuat = (deg: number) => {
			const rad = (deg * Math.PI) / 180;
			return { x: 0, y: Math.sin(rad / 2), z: 0, w: Math.cos(rad / 2) };
		};
		// Approach from both sides of the window, turned toward it within the facing cone.
		const fromLeft: Run = {
			...run,
			craft: {
				...run.craft,
				position: { x: w.x - 3, y: run.craft.position.y, z: w.z - 7.5 },
				orientation: yawQuat(22)
			}
		};
		const fromRight: Run = {
			...run,
			craft: {
				...run.craft,
				position: { x: w.x + 3, y: run.craft.position.y, z: w.z - 7.5 },
				orientation: yawQuat(-22)
			}
		};
		const leftCut = go(fromLeft, player({ g: [0] }), 2, r).run;
		const rightCut = go(fromRight, player({ g: [0] }), 2, r).run;
		for (const s of [leftCut, rightCut]) {
			expect(s.windowCut).toBeTruthy();
			const fwd = rotateVector(s.craft.orientation, { x: 0, y: 0, z: 1 });
			// Facing straight into the window (-out).
			expect(fwd.x * -w.out[0] + fwd.z * -w.out[1]).toBeGreaterThan(0.999);
			// Craft is shifted to its right of the window center so the left shoulder lines up
			// with the opening and the right gun arm stays outside and clear of the shot.
			const right = rotateVector(s.craft.orientation, { x: 1, y: 0, z: 0 });
			const lateral = (s.craft.position.x - w.x) * right.x + (s.craft.position.z - w.z) * right.z;
			expect(lateral).toBeGreaterThan(1.0);
			expect(lateral).toBeLessThan(3.5);
		}
		// Both approach angles produce the same aligned pose.
		expect(leftCut.craft.position.x).toBeCloseTo(rightCut.craft.position.x, 3);
		expect(leftCut.craft.position.z).toBeCloseTo(rightCut.craft.position.z, 3);
	});
});
