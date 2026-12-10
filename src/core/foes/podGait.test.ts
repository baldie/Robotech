import { describe, expect, it } from 'vitest';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { EXPERIMENTS } from '../experiments';
import type { Lead } from '../guide/lead';
import { SLOTS } from '../waves/waves';
import {
	ankleOf,
	boneOf,
	BONES,
	createPodPose,
	footAt,
	gaitWeight,
	legPhase,
	pickPodWalk,
	POD_WALK,
	podPose,
	REGULT_RIG,
	solveLeg,
	strideAt
} from './podGait';
import { asWalker, FOE_LOOKS, foeLook, GAIT, PODS } from './pods';
import { cityProxies } from '../city/biome';
import { cityLayout } from '../city/layout';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { createBody, move, type RegultBody } from '../mind/regult';
import { mindWorld } from '../mind/world';

const step = GAIT.stride;
const leg = REGULT_RIG.leg;

/** Where side `s`'s ankle is on the street at `walked` metres, the body moving +z at `speed`. */
function ankleOnStreet(walked: number, s: 0 | 1, speed = 20) {
	const pose = podPose(REGULT_RIG, POD_WALK, true, walked, speed, step, createPodPose());
	const a = ankleOf(leg, pose.turns[s * 3]!, pose.turns[s * 3 + 1]!);
	return { y: a.y + pose.lift, z: a.z + walked, pose };
}

describe("a battle pod's walk (#653)", () => {
	it('ships standard, ?podwalk=off the kill switch, no Experimental toggle', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'podwalk')).toBe(false);
		expect(pickPodWalk('')).toBe(POD_WALK);
		expect(pickPodWalk('?podwalk=off')).toBeNull();
		expect(pickPodWalk('?podwalk=0')).toBeNull();
	});

	it('advances its phase with distance walked, never time', () => {
		for (const s of [0, 1] as const)
			for (const at of [0, 3.3, 17, 250.5]) {
				const a = legPhase(at, step, s);
				const b = legPhase(at + 4, step, s);
				expect((b - a + 1) % 1).toBeCloseTo(4 / (2 * step), 9);
				// Standing still, the phase holds.
				expect(legPhase(at, step, s)).toBe(a);
			}
	});

	it('lands a foot on every footfall the sound counts: one each `step` metres, sides alternating', () => {
		// guide/roam and mind/regult sound a step when floor(stride / step) ticks over.
		for (let k = 0; k < 6; k++) {
			const landing = (k % 2) as 0 | 1;
			expect(legPhase(k * step, step, landing)).toBeCloseTo(0, 9);
			// The other foot is in the air then.
			expect(
				footAt(legPhase(k * step, step, (1 - landing) as 0 | 1), step, POD_WALK, {
					dy: 0,
					dz: 0,
					pitch: 0
				}).dy
			).toBeGreaterThan(0);
		}
	});

	it('reaches where it is told: the leg solves to its ankle target, knee bent back', () => {
		const turns = [0, 0, 0, 0, 0, 0];
		for (const [dy, dz] of [
			[0, 0],
			[0, 3],
			[0, -2.9],
			[1.5, 1],
			[-0.4, 2]
		] as const) {
			solveLeg(leg, leg.ankle.y + dy, leg.ankle.z + dz, 0.2, turns, 0);
			const a = ankleOf(leg, turns[0]!, turns[1]!);
			expect(a.y).toBeCloseTo(leg.ankle.y + dy, 6);
			expect(a.z).toBeCloseTo(leg.ankle.z + dz, 6);
			// The foot's own pitch is what was asked, whatever the leg did.
			expect(turns[0]! + turns[1]! + turns[2]!).toBeCloseTo(0.2, 6);
		}
		// At rest the solve is the figure as modelled.
		solveLeg(leg, leg.ankle.y, leg.ankle.z, 0, turns, 3);
		for (const t of turns.slice(3)) expect(Math.abs(t)).toBeLessThan(1e-6);
	});

	it('never slides a planted foot: it holds its place on the street while the pod walks over it', () => {
		for (const s of [0, 1] as const) {
			// From its landing to just before it lifts.
			const landed = s * step + 2 * step * 3;
			const first = ankleOnStreet(landed, s);
			const span = POD_WALK.duty * 2 * step;
			for (let d = 0; d < span - 1e-3; d += span / 12) {
				const now = ankleOnStreet(landed + d, s);
				expect(now.z).toBeCloseTo(first.z, 3);
				expect(now.y).toBeCloseTo(leg.ankle.y, 3);
			}
		}
	});

	it('lifts a swinging foot clear and brings it forward for the next landing', () => {
		const landed = 0;
		const lifted = ankleOnStreet(
			landed + POD_WALK.duty * 2 * step + 0.5 * (1 - POD_WALK.duty) * 2 * step,
			0
		);
		expect(lifted.y).toBeGreaterThan(leg.ankle.y + POD_WALK.lift * 0.9);
		const next = ankleOnStreet(2 * step, 0);
		expect(next.z - ankleOnStreet(landed, 0).z).toBeCloseTo(2 * step, 3);
	});

	it('stands idle when still: both feet planted level under it, the body settled', () => {
		for (const at of [0, 4, 11.2, 13.5]) {
			const pose = podPose(REGULT_RIG, POD_WALK, true, at, 0, step, createPodPose());
			expect(Math.abs(pose.lift)).toBe(0);
			expect(Math.abs(pose.roll)).toBe(0);
			for (const t of pose.turns) expect(Math.abs(t)).toBeLessThan(1e-6);
		}
		expect(gaitWeight(0, POD_WALK)).toBe(0);
		expect(gaitWeight(POD_WALK.idle, POD_WALK)).toBe(1);
		expect(gaitWeight(POD_WALK.idle / 2, POD_WALK)).toBeCloseTo(0.5, 9);
	});

	it('bobs: the body sinks onto each landing and rises in the float between', () => {
		const lifts = Array.from({ length: 36 }, (_, i) => ankleOnStreet((i / 36) * step, 0).pose.lift);
		const low = Math.min(...lifts);
		const high = Math.max(...lifts);
		expect(high - low).toBeCloseTo(POD_WALK.bob, 1);
		// Lowest while a foot holds the ground, highest when none does.
		expect(lifts.indexOf(low) / 36).toBeLessThan(POD_WALK.duty * 2);
		expect(lifts.indexOf(high) / 36).toBeGreaterThan(POD_WALK.duty * 2);
	});

	it('tucks its feet in a jump', () => {
		const pose = podPose(REGULT_RIG, POD_WALK, false, 7, 30, step, createPodPose());
		const a = ankleOf(leg, pose.turns[0]!, pose.turns[1]!);
		expect(a.y).toBeCloseTo(leg.ankle.y + POD_WALK.tuck.y, 3);
		expect(pose.lift).toBe(0);
	});

	it('draws the stride between sim steps, so a planted foot holds at any frame rate', () => {
		const walker = { stand: 13, grounded: true, stride: 30, hopMs: 0 };
		const before = { x: 0, y: 13, z: 0 };
		const now = { x: 0, y: 13, z: 0.4 };
		expect(strideAt(walker, before, now, 1)).toBe(30);
		expect(strideAt(walker, before, now, 0)).toBeCloseTo(29.6, 9);
		expect(strideAt({ ...walker, grounded: false }, before, now, 0)).toBe(30);
	});

	it("cuts the Regult's figure into a body and, each side, a thigh, shank and foot", () => {
		const at = (x: number, y: number, z: number) => BONES[boneOf(REGULT_RIG, x, y, z)];
		expect(at(0, 12, 0)).toBe('body');
		expect(at(2, 14, 1)).toBe('body');
		expect(at(0.3, 2, 0)).toBe('body');
		expect(at(1.7, 7, -1)).toBe('thighA');
		expect(at(2.2, 5, -1.4)).toBe('shankA');
		expect(at(2.5, 0.5, -1.5)).toBe('footA');
		expect(at(2.5, 1, 2.4)).toBe('footA');
		expect(at(-1.7, 7, -1)).toBe('thighB');
		expect(at(-2.2, 5, -1.4)).toBe('shankB');
		expect(at(-2.5, 0.5, 2)).toBe('footB');
		// The guns under its front stay with the body.
		expect(at(1, 7.6, 3)).toBe('body');
	});

	it('only the Regult walks on its legs; it is drawn through foeLook, the walk off leaving the old bob', () => {
		expect(FOE_LOOKS.regult.rig).toBe(REGULT_RIG);
		expect(FOE_LOOKS.glaug.rig).toBeNull();
		const at = { x: 0, y: 13, z: 0 };
		const pod: Lead = {
			travelled: 0,
			position: { x: 0, y: 13, z: 0.4 },
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: false,
			health: createHealth('grunt'),
			role: SLOTS.tactical.role,
			walker: { stand: 13, grounded: true, stride: 3, hopMs: 0 },
			roam: { velocity: { x: 0, y: 0, z: (0.4 / STEP_MS) * 1000 } } as NonNullable<Lead['roam']>
		};
		const walking = foeLook(pod, PODS, POD_WALK, 0.5);
		expect(walking.legs).toBeDefined();
		expect(walking.legs!.turns.some((t) => Math.abs(t) > 0.01)).toBe(true);
		expect(foeLook(pod, PODS, null).legs).toBeUndefined();
		expect(foeLook({ ...pod, role: 'officer' }, PODS, POD_WALK).legs).toBeUndefined();
		expect(foeLook(pod, null, POD_WALK).legs).toBeUndefined();
	});

	it('lands a foot on each footfall the roaming pod and the learned pod sound', () => {
		/** A foot just came down at `stride`: its phase is within this step's ground of 0. */
		const landed = (stride: number, ground: number) =>
			([0, 1] as const).some((s) => legPhase(stride, step, s) * 2 * step <= ground + 1e-6);
		// guide/roam's walker.
		const layout = cityLayout(7);
		const world = roamWorld(layout, cityProxies(layout));
		const rules = roamRules(world);
		const far: Quarry = { position: { x: 5000, y: 4, z: 5000 }, afoot: true, forward: null };
		const at = { x: world.xs[3]!, y: 52, z: world.zs[3]! };
		let l = asWalker(
			startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: { x: 0, y: 0, z: 0, w: 1 },
					moving: true,
					health: createHealth('grunt'),
					role: SLOTS.tactical.role
				},
				rules
			),
			PODS
		);
		let steps = 0;
		for (let k = 0; k < Math.round(20000 / STEP_MS); k++) {
			const was = l.walker!.stride;
			const out = stepRoam(l, rules, far, STEP_MS);
			l = out.lead;
			if (out.stepped !== 'step') continue;
			steps++;
			expect(landed(l.walker!.stride, l.walker!.stride - was)).toBe(true);
		}
		expect(steps).toBeGreaterThan(5);
		// mind/regult's body (`?learned=on`), walking flat out down a street.
		const mw = mindWorld(layout);
		let body: RegultBody = {
			...createBody(world.xs[3]!, 13, world.zs[3]!, 0),
			motor: [0, 0, 1, 0, 0]
		};
		let mindSteps = 0;
		for (let k = 0; k < Math.round(3000 / STEP_MS); k++) {
			const was = body.stride;
			const moved = move(body, mw, STEP_MS);
			body = moved.body;
			if (moved.stepped !== 'step') continue;
			mindSteps++;
			expect(landed(body.stride, body.stride - was)).toBe(true);
		}
		expect(mindSteps).toBeGreaterThan(2);
	});
});
