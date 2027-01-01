/** The armour sending its missiles (#4088), drawn from the run as it is played: braced, open, rocked back, shut. */
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { armoured, go, play, rulesOf, STILL } from '../../core/earth/armourJump.checks';
import { length, sub, type Vec3 } from '../../core/math';
import type { RunInput, RunStep } from '../../core/run';
import { createArmourPanels, PANEL, panelFaces } from './armourPanels';
import { createRiderRig, RAND, type RiderRig } from './armouredRiderMoves';
import { pickArmourSalvo } from './armourSalvo';
import { createArmourLook } from './cycloneArmour';
import type { StancePose } from './cycloneStance';
import { createRandModel, loadRand, RAND_URL } from './randModel';

const rules = rulesOf(5);
const start = () => armoured(rules, 270, 0, 0, 0);
const JOINTS = [
	'hips',
	'chest',
	'foot_L',
	'foot_R',
	'lower_leg_L',
	'lower_leg_R',
	'hand_L',
	'hand_R'
];
const press = (over: Partial<RunInput> = {}): RunInput => ({
	...STILL,
	...over,
	missile: () => true
});

describe('the armour sending its missiles (#4088)', () => {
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
	const seen = (steps: readonly RunStep[], salvo = true): StancePose[] => {
		const look = createArmourLook({ salvo });
		return steps.map(({ run }) => look(run.drive!, run.foot!, run.clock)!.stance!);
	};
	/** Stood 60 steps, then the press and what follows; and the step the first missile left. */
	const sent = (held: RunInput = STILL, after = 90) => {
		const steps = play(rules, start(), 60, held);
		for (const [n, input] of [
			[1, press(held)],
			[after, held]
		] as const)
			steps.push(...play(rules, steps.at(-1)!.run, n, input));
		return { steps, away: steps.findIndex((s) => s.armour?.away) };
	};

	it('is on unless the link says off, which draws none of it', () => {
		expect(['', '?armoursalvo=on', '?armoursalvo=off'].map(pickArmourSalvo)).toEqual([
			true,
			true,
			false
		]);
		expect(seen(sent().steps, false).every((p) => !p.salvo)).toBe(true);
	});

	it('braces and opens before the first leaves, is rocked back by them, and shuts', () => {
		const { steps, away } = sent();
		const poses = seen(steps);
		const [rest, ready, rocked, end] = [59, away - 1, away + 8, poses.length - 1].map(
			(k) => poses[k]!
		) as [StancePose, StancePose, StancePose, StancePose];
		expect(rest.salvo).toMatchObject({ square: 0, rock: 0, open: 0 });
		expect(ready.salvo!.open).toBeGreaterThan(0.9);
		expect(ready.salvo!.rock).toBe(0);
		expect(at('hips', rest).y - at('hips', ready).y).toBeGreaterThan(0.15);
		const back = (p: StancePose) =>
			at('chest', p).z - at('foot_L', p).z / 2 - at('foot_R', p).z / 2;
		expect(back(ready) - back(rocked)).toBeGreaterThan(0.12);
		expect(end.salvo).toMatchObject({ square: 0, rock: 0, open: 0, left: 0 });
		for (const n of JOINTS) expect(length(sub(at(n, end), at(n, rest))), n).toBeLessThan(0.02);
		// Its boots stay on the ground, and nothing of it jumps.
		for (const p of poses.slice(60)) expect(at('foot_L', p).y).toBeCloseTo(at('foot_L', rest).y, 2);
		for (let i = 1; i < poses.length; i++)
			for (const n of JOINTS)
				expect(length(sub(at(n, poses[i]!), at(n, poses[i - 1]!))), `${n} ${i}`).toBeLessThan(0.3);
	});

	it('on the run or in the air, its legs do what they did', () => {
		for (const held of [go({ forward: 1 }), go({ jump: true })]) {
			const { steps, away } = sent(held);
			const [on, off] = [seen(steps), seen(steps, false)];
			for (const k of [away - 1, away + 8])
				for (const side of ['L', 'R']) {
					const foot = `foot_${side}`;
					expect(length(sub(at(foot, on[k]!), at(foot, off[k]!))), foot).toBeLessThan(0.03);
				}
			expect(length(sub(at('chest', on[away - 1]!), at('chest', off[away - 1]!)))).toBeGreaterThan(
				0
			);
			expect(on[away - 1]!.salvo!.open).toBeGreaterThan(0.9);
		}
	});

	it('shuts its panels folded part way through a salvo', () => {
		const { steps, away } = sent(STILL, 8);
		expect(away).toBeGreaterThan(0);
		const fold = { ...STILL, transform: () => true } as RunInput;
		steps.push(...play(rules, steps.at(-1)!.run, 1, fold));
		steps.push(...play(rules, steps.at(-1)!.run, 60, STILL));
		const look = createArmourLook();
		const poses = steps.map(({ run }) => look(run.drive!, run.foot!, run.clock));
		expect(steps.at(-1)!.run.drive!.armour!.up).toBe(false);
		expect(poses.at(-1)?.stance?.salvo?.open ?? 0).toBe(0);
	});

	it('draws nothing shut, and both lids standing with what is still in them open', () => {
		const pack = new TransformNode('pack', scene);
		const panels = createArmourPanels(scene, pack, { x: 0, y: 1.45, z: 0 });
		const pose = { square: 1, rock: 0, left: 4 };
		panels.frame(undefined);
		expect(panels.mesh.isEnabled()).toBe(false);
		panels.frame({ ...pose, open: 1 });
		expect(panels.mesh.isEnabled()).toBe(true);
		panels.frame({ ...pose, open: 0 });
		expect(panels.mesh.isEnabled()).toBe(false);
		panels.dispose();
		const top = (open: number, left: number) =>
			Math.max(...panelFaces(open, left).flatMap((f) => f.at.map((p) => p.y)));
		expect(top(1, 4)).toBeGreaterThan(PANEL.y[1] + 0.2);
		expect(top(0, 0)).toBeLessThan(PANEL.y[1]);
		for (const left of [0, 1, 4]) expect(panelFaces(0.5, left)).toHaveLength(70);
	});
});
