// The rider in Cyclone armour and its moves (#3248), as the game loads them. Every moment of
// every act is `armouredRider.sweep.test.ts`'s; this takes a few of each.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { amiss, rider, wrongs, type Rider } from './armouredRider.checks';
import { RIDER_JOINTS } from './armouredRiderModel';
import { ACTS, poseAt, RIDER_ACTS, type RiderAct } from './armouredRiderMoves';
import { isCityHazed } from './hazePlugin';

let one: Rider;
beforeAll(async () => {
	one = await rider();
});
afterAll(() => one.scene.getEngine().dispose());

describe('the armoured rider’s model', () => {
	it('is one draw, two as it fires, in cel bands and haze, and casts', () => {
		const drawn = () => one.model.meshes.filter((m) => m.isVisible).length;
		one.hold('stand', 0);
		expect(drawn()).toBe(1);
		for (const mesh of one.model.meshes) {
			expect(mesh.subMeshes).toHaveLength(1);
			expect(mesh.skeleton!.bones).toHaveLength(RIDER_JOINTS.length);
			expect(isCityHazed(mesh.material!)).toBe(true);
		}
		expect(isCraftCel(one.model.meshes.find((m) => m.name.endsWith('shell'))!.material)).toBe(true);
		one.hold('fire', 0.36);
		expect(drawn()).toBe(2);
		expect(auditShadows(one.scene)).toEqual([]);
	});

	it('stands on both feet, as tall as the player’s armour does and no taller', () => {
		one.hold('stand', 0);
		const parts = one.parts();
		const top = Math.max(...[...parts.values()].map((p) => p.box[4]));
		// The player's, 2.018 m folded, sinks 0.045 m on its knees (cycloneStance STANCE.sink).
		expect(Math.abs(top - (2.018 - 0.045))).toBeLessThan(0.02);
		for (const side of ['L', 'R'])
			expect(Math.abs(parts.get(`foot_${side}`)!.box[1])).toBeLessThan(0.005);
	});
});

describe('the armoured rider’s moves', () => {
	it.each(RIDER_ACTS)('%s never passes a plate through another, or parts or sinks one', (act) =>
		expect(wrongs(one, act, 4)).toEqual([])
	);

	it('would fail that if an arm came off or went through its chest', () => {
		one.hold('stand', 0);
		expect(amiss(one)).toEqual([]);
		one.model.set('upper_arm_L', Quaternion.RotationAxis(new Vector3(0, 0, 1), -1.3));
		one.settle();
		expect(amiss(one).filter((w) => w.endsWith('through')).length).toBeGreaterThan(0);
		one.hold('stand', 0);
		one.model.slide('foot_L', new Vector3(0, -0.5, 0));
		one.settle();
		expect(amiss(one)).toContain('foot_L lower_leg_L apart');
		one.model.slide('foot_L', Vector3.Zero());
		one.settle();
	});

	it('each begin as the one before ends, and none jumps', () => {
		const holds = (act: RiderAct, k: number) => {
			one.hold(act, k);
			return RIDER_JOINTS.map((j) => one.model.joint(j).clone());
		};
		/** The most any joint is turned between two, radians. */
		const apart = (a: Quaternion[], b: Quaternion[]) =>
			Math.max(...a.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, b[i]!))))));
		RIDER_ACTS.forEach((act, n) => {
			const next = RIDER_ACTS[(n + 1) % RIDER_ACTS.length]!;
			expect(apart(holds(act, 1), holds(next, 0)), `${act} to ${next}`).toBeLessThan(0.03);
			const [end, start] = [poseAt(act, 1), poseAt(next, 0)];
			expect(Math.abs(end.ahead - start.ahead), `${act} to ${next}`).toBeLessThan(1e-6);
			expect(Math.abs(Math.sin((end.turned - start.turned) / 2))).toBeLessThan(1e-6);
			const frames = Math.round(ACTS[act] * 60);
			let was = holds(act, 0);
			for (let f = 1; f <= frames; f++) {
				const now = holds(act, f / frames);
				expect(apart(was, now), `${act} ${f}/${frames}`).toBeLessThan(0.35);
				was = now;
			}
		});
	});

	it.each(['walk', 'run', 'turn', 'home'] as const)(
		'%s keeps a planted foot still on the ground',
		(act) => {
			const was: Record<string, [number, number][] | null> = {};
			const planted: Record<string, number> = { L: 0, R: 0 };
			for (let n = 0; n <= 120; n++) {
				const { ahead, turned, feet } = one.hold(act, n / 120);
				const parts = one.parts();
				const [s, c] = [Math.sin(turned), Math.cos(turned)];
				for (const side of ['L', 'R'] as const) {
					const { at, box } = parts.get(`foot_${side}`)!;
					const before = was[side];
					was[side] = null;
					if ((feet![side].up ?? 0) >= 1e-6) continue;
					const when = `foot_${side} ${n}/120`;
					expect(Math.abs(box[1]), when).toBeLessThan(0.02);
					// What is on the ground, even with the heel up.
					const down: [number, number][] = [];
					for (let i = 0; i < at.length; i += 3) {
						const [x, y, z] = [at[i]!, at[i + 1]!, at[i + 2]!];
						if (y < box[1] + 0.004) down.push([x * c + z * s, z * c - x * s + ahead]);
					}
					was[side] = down;
					if (!before) continue;
					planted[side]!++;
					// Some of it was down there a moment ago.
					let near = Infinity;
					for (const [x, z] of down)
						for (const [bx, bz] of before) near = Math.min(near, Math.hypot(x - bx, z - bz));
					expect(near, when).toBeLessThan(0.01);
				}
			}
			expect(planted.L).toBeGreaterThan(20);
			expect(planted.R).toBeGreaterThan(20);
		}
	);

	it('points both launchers level and ahead before it fires', () => {
		one.hold('fire', 0.3);
		for (const side of ['L', 'R'] as const) {
			const way = new Vector3(side === 'L' ? 0.023 : -0.023, -0.929, 0.371);
			const chain = ['hips', 'spine', 'chest', `upper_arm_${side}`, `lower_arm_${side}`] as const;
			for (const j of [...chain].reverse()) way.applyRotationQuaternionInPlace(one.model.joint(j));
			expect(way.z, side).toBeGreaterThan(0.99);
		}
		expect(poseAt('fire', 0.3).flash).toBe(0);
		expect(poseAt('fire', 0.36).flash).toBe(1);
	});
});
