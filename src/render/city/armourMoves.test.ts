/**
 * The Cyclone armour's four moves (#4087), drawn from the run as it is played: a boot drop's
 * landing, the bank in a glide, being knocked away from a blow, and the change's fighting stance.
 */
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ARMOUR } from '../../core/drive/armour';
import { armoured, CHANGE, go, play, rulesOf, STILL } from '../../core/earth/armourJump.checks';
import { scoutAt } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { length, sub, type Vec3 } from '../../core/math';
import { applyHit, stepRun, type Run, type RunInput, type RunStep } from '../../core/run';
import { pickArmourMoves } from './armourMoves';
import { createRiderRig, RAND, type RiderRig } from './armouredRiderMoves';
import { createArmourLook } from './cycloneArmour';
import type { StancePose } from './cycloneStance';
import { createRandModel, loadRand, RAND_URL } from './randModel';

const SEED = 5;
/** Open flat ground past the town's end; and facing +z there, its right is +x. */
const OPEN = { x: 270, z: 0 };
const rules = rulesOf(SEED);
const { world } = townOf(SEED, '&saddlegun=off');
const start = (y = 0) => armoured(rules, OPEN.x, OPEN.z, 0, y);
const JOINTS = ['hips', 'chest', 'foot_L', 'foot_R', 'lower_leg_L', 'lower_leg_R', 'hand_L'];

describe('the armour’s four moves (#4087)', () => {
	const scene = new Scene(new NullEngine());
	let rig: RiderRig;
	beforeAll(async () => {
		await loadInBabylon(`public${RAND_URL}`);
		const data = `data:;base64,${readFileSync(`public${RAND_URL}`).toString('base64')}`;
		const model = createRandModel(scene, await loadRand(scene, data));
		const sole = { toe: 0.44, heel: 0.24 };
		rig = createRiderRig(model, RAND, { gun: 'L', launchers: false, sole });
	});
	afterAll(() => scene.getEngine().dispose());
	const at = (name: string, pose: StancePose): Vec3 => rig.stance.place(name, pose);

	/** What each of `steps` looks like, one a frame, as main.ts tells the look. */
	const seen = (steps: readonly RunStep[], look = createArmourLook()): StancePose[] =>
		steps.flatMap(({ run, armour }) => {
			if (armour?.landed) look.landed(armour.landed);
			const s = look(run.drive!, run.foot!, run.clock)?.stance;
			return s ? [s] : [];
		});
	/** The furthest any joint goes in a frame (m). */
	const jump = (poses: readonly StancePose[]) =>
		Math.max(
			...poses
				.slice(1)
				.flatMap((p, i) => JOINTS.map((n) => length(sub(at(n, p), at(n, poses[i]!)))))
		);
	const played = (run: Run, ...parts: readonly (readonly [number, RunInput])[]): RunStep[] => {
		const steps: RunStep[] = [];
		for (const [ticks, input] of parts)
			steps.push(...play(rules, steps.at(-1)?.run ?? run, ticks, input));
		return steps;
	};

	it('is on unless the link says off, which draws none of them', () => {
		expect(['', '?armourmoves=on', '?armourmoves=off'].map(pickArmourMoves)).toEqual([
			true,
			true,
			false
		]);
		const steps = played(start(), [30, go({ forward: 1, right: 1, sprint: true })]);
		expect(seen(steps, createArmourLook({ moves: false })).every((s) => !s.moves)).toBe(true);
	});

	describe('boot drop (move 23)', () => {
		const falling = (onto: boolean, y = 10): Run => {
			const run = start(y);
			return {
				...run,
				drive: { ...run.drive!, air: true },
				foot: { ...run.foot!, grounded: false },
				scouts: onto ? [scoutAt(world, OPEN, 0, 1)] : []
			};
		};

		it('comes down on both boots and lands on one knee, only where it hits somebody', () => {
			const steps = played(falling(true), [140, STILL]);
			const landed = steps.findIndex((s) => s.armour?.landed);
			const poses = seen(steps);
			const last = poses[landed - 1]!;
			expect(Math.abs(at('foot_L', last).y - at('foot_R', last).y)).toBeLessThan(0.05);
			const low = poses[landed + 12]!;
			expect(at('hips', low).y).toBeLessThan(0.55);
			// The right knee is on the ground, the left one up, that boot flat out ahead.
			expect(at('lower_leg_R', low).y).toBeLessThan(0.25);
			expect(at('lower_leg_L', low).y).toBeGreaterThan(0.6);
			expect(at('foot_L', low).z - at('foot_R', low).z).toBeGreaterThan(0.6);
			// Up again by the time a jump is let go, and stood at the end.
			expect(poses[landed + 32]!.moves!.kneel).toBeLessThan(0.2);
			expect(poses.at(-1)!.moves!.kneel).toBe(0);

			const plain = seen(played(falling(false), [140, STILL]));
			expect(plain.every((p) => !p.moves!.kneel && !p.moves!.drop)).toBe(true);
			const air = plain[landed - 1]!;
			expect(at('foot_R', air).y - at('foot_L', air).y).toBeGreaterThan(0.1);
			expect(at('hips', plain[landed + 12]!).y - at('hips', low).y).toBeGreaterThan(0.25);
		});

		it('is up and running at once when told to, and the jump kept for its knees still goes', () => {
			const run = falling(true);
			const down = played(run, [140, STILL]).findIndex((s) => s.armour?.landed) + 1;
			const runs = seen(played(run, [down, STILL], [40, go({ forward: 1 })]));
			expect(runs[down + 22]!.moves!.kneel).toBeLessThan(0.15);
			const jumps = played(run, [down, STILL], [60, go({ jump: true })]);
			const off = jumps.findIndex((s) => s.armour?.jumped);
			const plain = played({ ...run, scouts: [] }, [down, STILL], [60, go({ jump: true })]);
			expect(off).toBeGreaterThan(0);
			expect(off).toBe(plain.findIndex((s) => s.armour?.jumped));
		});
	});

	describe('banking in a glide (move 24)', () => {
		const SPRINT = { forward: 1, sprint: true };
		const last = (...parts: readonly (readonly [number, RunInput])[]) =>
			seen(played(start(), ...parts)).at(-1)!;

		it('tips into a strafe and a bend, the outside leg trailing, and goes straight upright', () => {
			const straight = last([60, go(SPRINT)]);
			expect(straight.moves!.tip.right).toBe(0);
			for (const way of [1, -1]) {
				const strafes = last([60, go({ right: way, sprint: true })]);
				const bends = last([50, go(SPRINT)], [20, go({ ...SPRINT, turn: 0.035 * way })]);
				const [outside, inside] = way > 0 ? ['foot_L', 'foot_R'] : ['foot_R', 'foot_L'];
				for (const [what, pose] of Object.entries({ strafes, bends })) {
					const it = `${what} ${way > 0 ? 'right' : 'left'}`;
					expect(pose.moves!.tip.right * way, it).toBeGreaterThan(0.12);
					// (The file's left is +x.)
					const over = at('chest', pose).x - at('hips', pose).x;
					expect(-over * way, it).toBeGreaterThan(0.02);
					const trails = (p: StancePose) => at(inside!, p).z - at(outside!, p).z;
					expect(trails(pose) - trails(straight), it).toBeGreaterThan(0.06);
				}
			}
		});

		it('leans back to stop, and stands up straight after', () => {
			const poses = seen(played(start(), [60, go(SPRINT)], [60, STILL]));
			const back = (p: StancePose) => at('chest', p).z - at('hips', p).z;
			expect(back(poses[59]!)).toBeGreaterThan(0.03);
			expect(Math.min(...poses.slice(60, 90).map(back))).toBeLessThan(-0.05);
			expect(poses.at(-1)!.moves!.brake).toBe(0);
			expect(jump(poses.slice(55))).toBeLessThan(0.2);
		});

		it('aims as true tipped over as upright', () => {
			const pose = last([60, go({ right: 1, sprint: true })]);
			for (const pitch of [-0.4, 0, 0.5]) {
				const fires = { ...pose, aim: 1, brace: 1, pitch };
				const arm = (p: StancePose) => sub(at('hand_L', p), at('lower_arm_L', p));
				const upright = { ...fires, moves: undefined } as unknown as StancePose;
				expect(length(sub(arm(fires), arm(upright)))).toBeLessThan(1e-6);
			}
		});
	});

	describe('a blow (move 25)', () => {
		const FROM = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] } as const;
		type From = keyof typeof FROM;
		const struck = (from: From, run = start()): Run => {
			const [x, z] = FROM[from];
			const { x: dx, z: dz } = run.drive!;
			const source = { x: dx + 3 * x, y: 0, z: dz + 3 * z };
			return applyHit(run, { victim: { kind: 'pilot' }, damage: 1, source }, rules).run;
		};
		const hit = (from: From, before = 20, input = STILL, then = STILL) => {
			const first = played(start(), [before, input]);
			const after = played(struck(from, first.at(-1)!.run), [60, then]);
			return { poses: seen([...first, ...after]), before };
		};

		it('throws it four ways, a boot out on that side, and it stands again', () => {
			const WAY = {
				front: { x: 0, z: -1, boot: 'foot_R' },
				back: { x: 0, z: 1, boot: 'foot_L' },
				left: { x: -1, z: 0, boot: 'foot_R' },
				right: { x: 1, z: 0, boot: 'foot_L' }
			} as const;
			for (const from of Object.keys(FROM) as From[]) {
				const { poses, before } = hit(from);
				const { x, z, boot } = WAY[from];
				const [stood, thrown] = [poses[before - 1]!, poses[before + 9]!];
				const along = (name: string) => {
					const by = sub(at(name, thrown), at(name, stood));
					return by.x * x + by.z * z;
				};
				const other = boot === 'foot_L' ? 'foot_R' : 'foot_L';
				expect(along('head'), from).toBeGreaterThan(0.2);
				expect(along(boot), from).toBeGreaterThan(0.3);
				expect(Math.abs(along(other)), from).toBeLessThan(0.05);
				expect(length(sub(at('hips', poses.at(-1)!), at('hips', stood)))).toBeLessThan(0.02);
				expect(jump(poses.slice(before - 1)), from).toBeLessThan(0.2);
			}
		});

		it('only rocks it at a run or in a glide: no boot leaves its stride', () => {
			for (const sprint of [false, true]) {
				const on = go({ forward: 1, sprint });
				const { poses, before } = hit('left', 60, on, on);
				const after = poses.slice(before, before + 20);
				expect(after.every((p) => p.moves!.caught === 0)).toBe(true);
				expect(Math.max(...after.map((p) => p.moves!.shove.right))).toBeGreaterThan(0.8);
			}
		});

		it('gives its legs back as soon as it sets off', () => {
			const { poses, before } = hit('front', 20, STILL, go({ forward: 1 }));
			expect(poses[before + 2]!.moves!.caught).toBeGreaterThan(0.5);
			expect(poses[before + 20]!.moves!.caught).toBeLessThan(0.1);
		});
	});

	describe('the change’s end (move 26)', () => {
		/** A motorcycle there at `speed`, or `up` in the air. */
		const riding = (speed = 0, up = 0): Run => {
			const run = start(up);
			const { armour: _, ...drive } = run.drive!;
			void _;
			return { ...run, drive: { ...drive, vz: speed, ...(up ? { air: true } : {}) } };
		};
		const changed = (run: Run, then: RunInput = STILL, ticks = 90) => {
			const steps = played(run, [1, CHANGE]);
			while (steps.at(-1)!.run.drive!.armour!.k < 1)
				steps.push(stepRun(steps.at(-1)!.run, STILL, rules));
			steps.push(...played(steps.at(-1)!.run, [ticks, then]));
			return seen(steps);
		};
		const span = (p: StancePose) => at('foot_L', p).x - at('foot_R', p).x;

		it('drops into a wide stance, on the ground and into a skid, and eases out of it', () => {
			for (const speed of [0, 25]) {
				const poses = changed(riding(speed));
				const end = poses.at(-1)!;
				const wide = Math.max(...poses.map(span));
				expect(wide - span(end), `at ${speed}`).toBeGreaterThan(0.15);
				expect(jump(poses), `at ${speed}`).toBeLessThan(0.2);
				expect(end.moves!.ready).toBe(0);
			}
			const still = changed(riding());
			const low = Math.min(...still.map((p) => at('hips', p).y));
			expect(at('hips', still.at(-1)!).y - low).toBeGreaterThan(0.12);
		});

		it('spreads its legs first in the air, and lands in its stance', () => {
			const poses = changed(riding(0, 14), STILL, 60);
			const flies = poses.filter((p) => (p.air ?? 0) > 0.9);
			expect(flies.length).toBeGreaterThan(3);
			expect(Math.max(...flies.map(span))).toBeGreaterThan(0.75);
			expect(
				Math.max(...poses.filter((p) => p.air! < 0.3).map((p) => p.moves!.ready))
			).toBeGreaterThan(0.5);
		});

		it('blends into a run, and never plays for armour already stood', () => {
			const runs = changed(riding(), go({ forward: 1 }));
			expect(jump(runs)).toBeLessThan(0.35);
			expect(seen(played(start(), [30, STILL])).every((p) => p.moves!.ready === 0)).toBe(true);
		});
	});

	it('takes nothing from core but what core says, and leaves its grace alone', () => {
		const run = start();
		const from = { x: run.drive!.x - 3, y: 0, z: run.drive!.z };
		const hit = { victim: { kind: 'pilot' as const }, damage: 1 };
		const { armour } = applyHit(run, { ...hit, source: from }, rules).run.drive!;
		expect(armour!.struck).toEqual({ x: 1, z: 0 });
		expect(armour!.graceMs).toBe(ARMOUR.grace);
		// One from nowhere is not taken for the last one's way.
		const again = { ...run, drive: { ...run.drive!, armour: { ...armour!, graceMs: 0 } } };
		expect(applyHit(again, hit, rules).run.drive!.armour).not.toHaveProperty('struck');
	});
});
