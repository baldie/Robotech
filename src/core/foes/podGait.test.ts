import { describe, expect, it } from 'vitest';
import { strideFall } from '../body/gait';
import { cityWorld } from '../world/city';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { EXPERIMENTS } from '../experiments';
import type { Lead } from '../guide/lead';
import { SLOTS } from '../waves/waves';
import {
	ankleOf,
	boneOf,
	BONES,
	bonesOf,
	createPodPose,
	footAt,
	gaitWeight,
	GLAUG_RIG,
	GLAUG_WALK,
	legOf,
	legPhase,
	MIRIYA_RIG,
	MIRIYA_WALK,
	pickPodWalk,
	POD_WALK,
	podPose,
	REGULT_RIG,
	solveLeg,
	strideAt,
	TORRAK_RIG,
	TORRAK_WALK,
	type PodRig,
	type PodWalk
} from './podGait';
import { asWalker, FOE_LOOKS, FOE_MODELS, foeLook, GAIT, PODS } from './pods';
import { BOSS_GAIT } from './bossGait';
import { createBoss } from './bossMoves';
import { cityLayout } from '../city/layout';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry } from '../guide/roam';
import { createBody, move, type RegultBody } from '../mind/regult';
import { mindWorld } from '../mind/world';

const step = GAIT.stride;
const leg = REGULT_RIG.leg;

/** Where side `s`'s ankle is on the street at `walked` metres, the body moving +z at `speed`. */
function ankleOnStreet(
	walked: number,
	s: 0 | 1,
	speed = 20,
	rig: PodRig = REGULT_RIG,
	walk: PodWalk = POD_WALK,
	stride: number = step
) {
	const pose = podPose(rig, walk, true, walked, speed, stride, createPodPose());
	const a = ankleOf(legOf(rig, s), pose.turns[s * 3]!, pose.turns[s * 3 + 1]!);
	return { y: a.y + pose.lift, z: a.z + walked, pose };
}

/** Each pod that walks on its legs: its rig and its walk. */
const WALKERS = [
	{ name: 'Regult', rig: REGULT_RIG, walk: POD_WALK },
	{ name: 'Glaug', rig: GLAUG_RIG, walk: GLAUG_WALK },
	{ name: 'Torrak', rig: TORRAK_RIG, walk: TORRAK_WALK }
] as const;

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

	it("bends the Torrak's knees forward (#1836), a pod's back, reaching the same ankle", () => {
		const t = [0, 0, 0];
		const knee = (l: typeof leg) => {
			solveLeg(l, l.ankle.y + 1, l.ankle.z, 0, t, 0);
			const a = ankleOf(l, t[0]!, t[1]!);
			expect(a.y).toBeCloseTo(l.ankle.y + 1, 6);
			// The knee's place: the hip, turned by the thigh.
			const len = Math.hypot(l.knee.y - l.hip.y, l.knee.z - l.hip.z);
			const at = Math.atan2(l.knee.z - l.hip.z, l.knee.y - l.hip.y) + t[0]!;
			return l.hip.z + len * Math.sin(at) - (l.hip.z + a.z) / 2;
		};
		expect(knee(TORRAK_RIG.leg)).toBeGreaterThan(0);
		expect(knee(REGULT_RIG.leg)).toBeLessThan(0);
	});

	it.each(WALKERS)(
		'never slides a planted foot: it holds its place on the street while the $name walks over it',
		({ rig, walk }) => {
			// At a stroll, its hunting pace and its dash.
			for (const speed of [6, 16, 40])
				for (const s of [0, 1] as const) {
					// From its landing to just before it lifts.
					const landed = s * step + 2 * step * 3;
					const first = ankleOnStreet(landed, s, speed, rig, walk);
					const span = walk.duty * 2 * step;
					for (let d = 0; d < span - 1e-3; d += span / 12) {
						const now = ankleOnStreet(landed + d, s, speed, rig, walk);
						expect(now.z).toBeCloseTo(first.z, 3);
						expect(now.y).toBeCloseTo(legOf(rig, s).ankle.y, 3);
					}
				}
		}
	);

	it.each(
		Object.entries(FOE_LOOKS).flatMap(([name, { rig, walk }]) =>
			rig ? [{ name, rig, walk: walk ?? POD_WALK }] : []
		)
	)(
		'never snaps a foot as it lifts or lands: its place on the street is continuous ($name, #2691)',
		({ name, rig, walk }) => {
			const near = 0.005; // Metres walked either side of the change.
			const stride = name === 'miriya' ? BOSS_GAIT.stride : step;
			const cycle = 2 * stride;
			for (const s of [0, 1] as const)
				for (const [change, phase] of [
					['lift-off', walk.duty],
					['landing', 1]
				] as const) {
					const at = (phase + s * 0.5 + 2) * cycle;
					const a = ankleOnStreet(at - near, s, 20, rig, walk, stride);
					const b = ankleOnStreet(at + near, s, 20, rig, walk, stride);
					expect(Math.abs(b.z - a.z), `${change}, side ${s}, along`).toBeLessThan(0.05);
					expect(Math.abs(b.y - a.y), `${change}, side ${s}, up`).toBeLessThan(0.05);
				}
		}
	);

	it.each(WALKERS)(
		'lifts a swinging foot clear and brings it forward for the next landing ($name)',
		({ rig, walk }) => {
			const landed = 0;
			const lifted = ankleOnStreet(
				landed + walk.duty * 2 * step + 0.5 * (1 - walk.duty) * 2 * step,
				0,
				20,
				rig,
				walk
			);
			expect(lifted.y).toBeGreaterThan(rig.leg.ankle.y + walk.lift * 0.9);
			const next = ankleOnStreet(2 * step, 0, 20, rig, walk);
			expect(next.z - ankleOnStreet(landed, 0, 20, rig, walk).z).toBeCloseTo(2 * step, 3);
		}
	);

	it.each(WALKERS)(
		'stands idle when still: both feet planted level under it, the body settled ($name)',
		({ rig, walk }) => {
			for (const at of [0, 4, 11.2, 13.5]) {
				const pose = podPose(rig, walk, true, at, 0, step, createPodPose());
				expect(Math.abs(pose.lift)).toBe(0);
				expect(Math.abs(pose.roll)).toBe(0);
				for (const t of pose.turns) expect(Math.abs(t)).toBeLessThan(1e-6);
			}
			expect(gaitWeight(0, walk)).toBe(0);
			expect(gaitWeight(walk.idle, walk)).toBe(1);
			expect(gaitWeight(walk.idle / 2, walk)).toBeCloseTo(0.5, 9);
		}
	);

	it('bobs: the body sinks onto each landing and rises in the float between', () => {
		const lifts = Array.from({ length: 36 }, (_, i) => ankleOnStreet((i / 36) * step, 0).pose.lift);
		const low = Math.min(...lifts);
		const high = Math.max(...lifts);
		expect(high - low).toBeCloseTo(POD_WALK.bob, 1);
		// Lowest while a foot holds the ground, highest when none does.
		expect(lifts.indexOf(low) / 36).toBeLessThan(POD_WALK.duty * 2);
		expect(lifts.indexOf(high) / 36).toBeGreaterThan(POD_WALK.duty * 2);
	});

	it.each(WALKERS)('tucks its feet in a jump ($name)', ({ rig, walk }) => {
		const pose = podPose(rig, walk, false, 7, 30, step, createPodPose());
		for (const s of [0, 1] as const) {
			const leg = legOf(rig, s);
			const a = ankleOf(leg, pose.turns[s * 3]!, pose.turns[s * 3 + 1]!);
			expect(a.y).toBeCloseTo(leg.ankle.y + walk.tuck.y, 3);
			expect(a.z).toBeCloseTo(leg.ankle.z + walk.tuck.z, 3);
		}
		expect(pose.lift).toBe(0);
	});

	it('walks the Glaug heavier than the Regult: a lower step and less bob, on the same footfalls', () => {
		expect(GLAUG_WALK.bob).toBeLessThan(POD_WALK.bob);
		expect(GLAUG_WALK.lift).toBeLessThan(POD_WALK.lift);
		// Both step on the stride the footstep sounds on (GAIT.stride).
		for (const k of [0, 1, 2, 3])
			expect(legPhase(k * step, step, (k % 2) as 0 | 1)).toBeCloseTo(0, 9);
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
		expect(at(1.7, 7, -1)).toBe('thighA');
		expect(at(2.2, 5, -1.4)).toBe('shankA');
		expect(at(2.5, 0.5, -1.5)).toBe('footA');
		expect(at(2.5, 1, 2.4)).toBe('footA');
		expect(at(-1.7, 7, -1)).toBe('thighB');
		expect(at(-2.2, 5, -1.4)).toBe('shankB');
		expect(at(-2.5, 0.5, 2)).toBe('footB');
		// The guns under its front stay with the body.
		expect(at(1, 7.6, 3)).toBe('body');
		// Its left knee comes within 0.6 m of the centre line: still the leg (#1154).
		expect(at(-0.7, 6.0, -2.5)).toBe('shankB');
		expect(at(-0.75, 6.7, -2.1)).toBe('thighB');
		expect(at(-0.3, 7.4, -0.1)).toBe('thighB');
	});

	it.each(WALKERS)(
		'binds nothing under the knee to the body but what the rig keeps, so a lean leaves the legs ($name, #1154)',
		({ rig }) => {
			// Every point under the knee cut, on either leg, from heel to toe.
			for (let y = 0; y < rig.kneeCut; y += 0.25)
				for (let z = -5; z <= 8; z += 0.25)
					for (const x of [-4, -3, -2, -1, -0.6, -0.3, 0.3, 0.6, 1, 2, 3, 4]) {
						if (
							rig.keep?.some(
								(b) =>
									x >= b.x[0] &&
									x <= b.x[1] &&
									y >= b.y[0] &&
									y <= b.y[1] &&
									z >= b.z[0] &&
									z <= b.z[1]
							)
						)
							continue;
						expect(BONES[boneOf(rig, x, y, z)], `${x} ${y} ${z}`).not.toBe('body');
					}
		}
	);

	it("keeps the Glaug's left shin knob on its shank: a lean of the hull leaves it on the leg (#1154)", () => {
		// The red knob low on its left shin, a piece of its own, centred 2.06 m
		// forward (its left foot stands further forward than its right).
		const knob = [
			[-3.38, 2.61, 1.77],
			[-2.71, 2.61, 2.35],
			[-3.04, 3.17, 2.06]
		];
		const parts = bonesOf(GLAUG_RIG, knob.flat(), [0, 1, 2]);
		expect([...parts].map((b) => BONES[b])).toEqual(['shankB', 'shankB', 'shankB']);
		// The hull leans 0.2 rad about its hips while the legs hold the street:
		// only what is bound to the body moves.
		const hip = GLAUG_RIG.legB!.hip;
		const lean = (y: number, z: number, bone: number) => {
			if (bone !== 0) return { y, z };
			const [dy, dz] = [y - hip.y, z - hip.z];
			return {
				y: hip.y + dy * Math.cos(0.2) - dz * Math.sin(0.2),
				z: hip.z + dy * Math.sin(0.2) + dz * Math.cos(0.2)
			};
		};
		knob.forEach(([, y, z], i) => expect(lean(y!, z!, parts[i]!)).toEqual({ y, z }));
	});

	it("cuts the Glaug's figure piece by piece, its arms and guns kept with the body (#663)", () => {
		const at = (x: number, y: number, z: number) => BONES[boneOf(GLAUG_RIG, x, y, z)];
		// Piece centres read off #436's figure. The legs, each side:
		expect(at(0.83, 9.16, -2.59)).toBe('thighA'); // the block under the hull
		expect(at(1.09, 7.89, -2.89)).toBe('thighA');
		expect(at(1.94, 6.29, -2.87)).toBe('shankA'); // the knee discs
		expect(at(1.09, 6.16, -2.79)).toBe('shankA');
		expect(at(2.24, 4.35, -0.84)).toBe('shankA'); // the shank's wedge
		expect(at(3.1, 3.19, 1.73)).toBe('shankA'); // the knobs on its front
		expect(at(3.26, 2.34, 1.78)).toBe('footA'); // the hooks over the toes
		expect(at(3.18, 2.01, 1.38)).toBe('footA');
		expect(at(3.25, 1.55, -0.18)).toBe('footA');
		// Its left leg (-x) is not its right's mirror: it splays wider at the hip.
		expect(at(-2.2, 9.04, -2.54)).toBe('thighB');
		expect(at(-2.9, 4.14, -0.61)).toBe('shankB');
		expect(at(-3.27, 1.29, 0.18)).toBe('footB');
		// The arms, hanging beside the legs, stay with the body: shoulder to gun hand.
		expect(at(1.84, 9.57, -0.07)).toBe('body');
		expect(at(2.81, 8.59, -0.27)).toBe('body');
		expect(at(3.1, 8.13, -0.2)).toBe('body');
		expect(at(3.4, 7.41, 0.51)).toBe('body');
		expect(at(3.66, 6.77, 1.37)).toBe('body');
		expect(at(3.99, 6.1, 3.94)).toBe('body');
		expect(at(-3.99, 6.1, 3.94)).toBe('body');
		expect(at(3.95, 5.8, 3.03)).toBe('body');
		// The hull's underside, its guns and the pieces on the centre line.
		expect(at(1.42, 9.7, 4.26)).toBe('body');
		expect(at(0.08, 9.44, -2.3)).toBe('body');
		expect(at(-0.42, 9.08, 1.68)).toBe('body');
		// The pelvis and the nozzles between the thighs, 0.7 m left of the hull's centre.
		expect(at(-0.72, 9.65, -2.25)).toBe('body');
		expect(at(-1.55, 9.38, -2.24)).toBe('body');
	});

	it('binds a piece whole (whole rigs): never torn across a cut, by its centre', () => {
		// Two flat-shaded pieces: a tall strip across the knee cut, split by
		// face (its shared corners repeated), and a small triangle under the sole.
		const strip = [
			[1.5, 5, -2.8],
			[1.5, 8, -2.8],
			[2, 5, -2.8],
			[2, 5, -2.8],
			[1.5, 8, -2.8],
			[2, 8, -2.8]
		];
		const foot = [
			[3, 0.2, 0],
			[3.5, 0.2, 0],
			[3, 1, 0.5]
		];
		const positions = [...strip, ...foot].flat();
		const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8];
		const whole = bonesOf(GLAUG_RIG, positions, indices);
		// The strip's centre (6.5 m up) is under the knee cut: all of it the shank.
		expect([...whole.slice(0, 6)]).toEqual([2, 2, 2, 2, 2, 2]);
		expect([...whole.slice(6)]).toEqual([3, 3, 3]);
		// By vertex (the Regult's way), the strip would tear at the cut.
		const torn = bonesOf({ ...GLAUG_RIG, whole: false }, positions, indices);
		expect(new Set(torn.slice(0, 6)).size).toBe(2);
		// The Regult's own cut is by vertex, as #653 shipped it.
		expect([...bonesOf(REGULT_RIG, positions, indices)]).toEqual(
			[...strip, ...foot].map(([x, y, z]) => boneOf(REGULT_RIG, x!, y!, z!))
		);
	});

	it('both pods walk on their legs, drawn through foeLook, the walk off leaving the old bob', () => {
		expect(FOE_LOOKS.regult.rig).toBe(REGULT_RIG);
		expect(FOE_LOOKS.glaug.rig).toBe(GLAUG_RIG);
		expect(FOE_LOOKS.glaug.walk).toBe(GLAUG_WALK);
		expect(FOE_LOOKS.queadluun.rig).toBeNull();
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
		expect(foeLook(pod, null, POD_WALK).legs).toBeUndefined();
		// The officer's pod walks too, on its own walk: lower than the Regult.
		const officer = foeLook({ ...pod, role: 'officer' }, PODS, POD_WALK, 0.5);
		expect(officer.model).toBe('glaug');
		expect(officer.legs).toEqual(
			podPose(
				GLAUG_RIG,
				GLAUG_WALK,
				true,
				3 - 0.5 * 0.4,
				(0.4 / STEP_MS) * 1000,
				step,
				createPodPose()
			)
		);
		expect(foeLook({ ...pod, role: 'officer' }, PODS, null).legs).toBeUndefined();
		// The power armour boss flies: no legs (the power armour, `?pods=off`).
		const armour = { ...PODS, models: { ...FOE_MODELS, boss: 'queadluun' as const } };
		expect(foeLook({ ...pod, role: 'boss', walker: null }, armour, POD_WALK).legs).toBeUndefined();
	});

	it("Miriya's legs (#1289): tucked under her in the air, walked on the boss's stride afoot", () => {
		expect(FOE_LOOKS.miriya.rig).toBe(MIRIYA_RIG);
		expect(FOE_LOOKS.miriya.walk).toBe(MIRIYA_WALK);
		// A flyer, never a pod walker: she hangs by the boss's stand, her soles on the street.
		expect(FOE_LOOKS.miriya.stand).toBeNull();
		expect(FOE_LOOKS.miriya.hang).toBe(BOSS_GAIT.stand);
		const at = { x: 0, y: 60, z: 0 };
		const boss: Lead = {
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('leader'),
			role: 'boss',
			boss: createBoss(1)
		};
		const flying = foeLook(boss, PODS, POD_WALK);
		expect(flying.model).toBe('miriya');
		expect(flying.walking).toBe(false);
		expect(flying.legs).toEqual(
			podPose(MIRIYA_RIG, MIRIYA_WALK, false, 0, 0, BOSS_GAIT.stride, createPodPose())
		);
		// On her feet, 0.2 m walked this step: her stride, at 12 m/s.
		const ground = { x: 0, y: BOSS_GAIT.stand, z: 0 };
		const afoot: Lead = {
			...boss,
			position: { ...ground, z: 0.2 },
			before: ground,
			boss: { ...createBoss(1), feet: 'afoot', stride: 3, upright: 1 }
		};
		const walking = foeLook(afoot, PODS, POD_WALK);
		expect(walking.walking).toBe(true);
		expect(walking.legs).toEqual(
			podPose(
				MIRIYA_RIG,
				MIRIYA_WALK,
				true,
				3,
				(0.2 / STEP_MS) * 1000,
				BOSS_GAIT.stride,
				createPodPose()
			)
		);
		// Her feet move off the modelled pose as she walks; the walk off leaves her as modelled.
		expect(walking.legs!.turns.some((t) => Math.abs(t) > 0.05)).toBe(true);
		expect(foeLook(afoot, PODS, null).legs).toBeUndefined();
	});

	it("cuts Miriya's figure whole, piece by piece: her forearms stay with her body", () => {
		// A forearm block beside her right knee, forward: the body's, not the thigh's.
		expect(boneOf(MIRIYA_RIG, 4.6, 6.5, 2)).toBe(0);
		expect(boneOf(MIRIYA_RIG, -3.3, 5.5, 4.2)).toBe(0);
		// Her knee spheres are the thighs'; her shin blocks the shanks'; her boots the feet.
		expect(boneOf(MIRIYA_RIG, 2.4, 6.1, -0.1)).toBe(1);
		expect(boneOf(MIRIYA_RIG, -1.4, 5.9, 0.5)).toBe(4);
		expect(boneOf(MIRIYA_RIG, 2.5, 4.3, -0.4)).toBe(2);
		expect(boneOf(MIRIYA_RIG, 3.3, 1.3, -0.3)).toBe(3);
		expect(boneOf(MIRIYA_RIG, -2, 1.1, 0.6)).toBe(6);
		// Her hip balls stay with the body: the thigh turns inside.
		expect(boneOf(MIRIYA_RIG, 1.6, 7.5, 0.3)).toBe(0);
		expect(MIRIYA_RIG.whole).toBe(true);
	});

	it('lands a foot on each footfall the roaming pod and the learned pod sound', () => {
		/** A foot just came down at `stride`: its phase is within this step's ground of 0. */
		const landed = (stride: number, ground: number) =>
			([0, 1] as const).some((s) => legPhase(stride, step, s) * 2 * step <= ground + 1e-6);
		// guide/roam's walker.
		const layout = cityLayout(7);
		const world = roamWorld(layout, cityWorld(layout));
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
			const w0 = l.walker;
			const out = stepRoam(l, rules, far, STEP_MS);
			l = out.lead;
			if (strideFall(w0, l.walker) !== 'step') continue;
			steps++;
			expect(landed(l.walker!.stride, l.walker!.stride - was)).toBe(true);
		}
		expect(steps).toBeGreaterThan(5);
		// The officer's pod (the Glaug) roams on the same stride: each footstep it
		// sounds, one of its feet has just come down on the street.
		let g = asWalker(
			startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: { x: 0, y: 0, z: 0, w: 1 },
					moving: true,
					health: createHealth('heavy'),
					role: SLOTS.officer.role
				},
				rules
			),
			PODS
		);
		let glaugSteps = 0;
		for (let k = 0; k < Math.round(20000 / STEP_MS); k++) {
			const was = g.walker!.stride;
			const w0 = g.walker;
			const out = stepRoam(g, rules, far, STEP_MS);
			g = out.lead;
			if (strideFall(w0, g.walker) !== 'step') continue;
			glaugSteps++;
			const stride = g.walker!.stride;
			expect(landed(stride, stride - was)).toBe(true);
			const look = foeLook(g, PODS, POD_WALK);
			expect(look.model).toBe('glaug');
			// The foot that landed is on the street: its ankle at its rest height.
			const side = ([0, 1] as const).find(
				(s) => legPhase(stride, step, s) * 2 * step <= stride - was + 1e-6
			)!;
			const leg = legOf(GLAUG_RIG, side);
			const a = ankleOf(leg, look.legs!.turns[side * 3]!, look.legs!.turns[side * 3 + 1]!);
			expect(a.y + look.legs!.lift).toBeCloseTo(leg.ankle.y, 3);
		}
		expect(glaugSteps).toBeGreaterThan(5);
		// mind/regult's body (learned enemies), walking flat out down a street.
		const mw = mindWorld(layout);
		let body: RegultBody = {
			...createBody(world.xs[3]!, 13, world.zs[3]!, 0),
			motor: [0, 0, 1, 0, 0]
		};
		let mindSteps = 0;
		for (let k = 0; k < Math.round(3000 / STEP_MS); k++) {
			const was = body.stride;
			const moved = move(body, mw, STEP_MS);
			// Its legs, as a pod's (core/body/gait): the one footfall source.
			const fell = strideFall(
				{ stand: 13, grounded: body.grounded, stride: was, hopMs: 0 },
				{ stand: 13, grounded: moved.body.grounded, stride: moved.body.stride, hopMs: 0 }
			);
			body = moved.body;
			if (fell !== 'step') continue;
			mindSteps++;
			expect(landed(body.stride, body.stride - was)).toBe(true);
		}
		expect(mindSteps).toBeGreaterThan(2);
	});
});
