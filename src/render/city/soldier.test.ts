// The Invid Soldier's model and its moves (#3255), as the game loads them. Every moment of
// every act is `soldier.sweep.test.ts`'s; this takes a few of each.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { isCityHazed } from './hazePlugin';
import { amiss, soldier, wrongs, type Soldier } from './soldier.checks';
import { SOLDIER_JOINTS } from './soldierModel';
import { ACTS, BARREL, poseAt, SHOTS, SOLDIER_ACTS, type SoldierAct } from './soldierMoves';

let one: Soldier;
beforeAll(async () => {
	one = await soldier();
});
afterAll(() => one.scene.getEngine().dispose());

describe('the Soldier’s model', () => {
	it('is two draws at rest and three as it fires, in cel bands and haze, and casts', () => {
		const drawn = () => one.model.meshes.filter((m) => m.isVisible).length;
		one.hold('stand', 0);
		expect(drawn()).toBe(2);
		for (const mesh of one.model.meshes) {
			expect(mesh.subMeshes).toHaveLength(1);
			expect(mesh.skeleton!.bones).toHaveLength(SOLDIER_JOINTS.length);
			expect(isCityHazed(mesh.material!)).toBe(true);
		}
		expect(isCraftCel(one.model.meshes.find((m) => m.name.endsWith('shell'))!.material)).toBe(true);
		one.hold('fire', SHOTS.R[0]! / ACTS.fire + 0.01);
		expect(drawn()).toBe(3);
		expect(auditShadows(one.scene)).toEqual([]);
	});

	it('stands on both feet at canon’s 2.3 m, and near its width', () => {
		one.hold('stand', 0);
		const parts = one.parts();
		const boxes = [...parts.values()].map((p) => p.box);
		const from = (a: number) => Math.min(...boxes.map((b) => b[a]!));
		const size = (a: number) => Math.max(...boxes.map((b) => b[a + 3]!)) - from(a);
		expect(Math.abs(size(1) - 2.3)).toBeLessThan(0.02);
		expect(Math.abs(size(0) / 1.2 - 1)).toBeLessThan(0.1);
		for (const side of ['L', 'R']) {
			const { at, box } = parts.get(`Foot.${side}`)!;
			expect(Math.abs(box[1])).toBeLessThan(0.005);
			// Flat: its back edge is down as well as its toe.
			const down = at.filter((_, i) => i % 3 === 2 && at[i - 1]! < 0.012);
			expect(Math.max(...down) - Math.min(...down)).toBeGreaterThan(0.3);
		}
	});
});

describe('the Soldier’s moves', () => {
	it.each(SOLDIER_ACTS)('%s never passes a piece through another, or parts or sinks one', (act) =>
		expect(wrongs(one, act, 4)).toEqual([])
	);

	it('would fail that if an arm went through the body or a foot came off', () => {
		one.hold('stand', 0);
		expect(amiss(one)).toEqual([]);
		one.model.set('Arm.L', Quaternion.RotationAxis(new Vector3(0, 0, 1), -0.9));
		one.settle();
		expect(amiss(one).filter((w) => w.endsWith('through')).length).toBeGreaterThan(0);
		one.hold('stand', 0);
		one.model.slide('Foot.L', new Vector3(0, -0.5, 0));
		one.settle();
		expect(amiss(one)).toContain('Foot.L Shin.L apart');
		one.model.slide('Foot.L', Vector3.Zero());
		one.settle();
	});

	it('each begin as the one before ends, and none jumps', () => {
		const holds = (act: SoldierAct, k: number) => {
			one.hold(act, k);
			return SOLDIER_JOINTS.map((j) => one.model.joint(j).clone());
		};
		/** The most any joint is turned between two, radians. */
		const apart = (a: Quaternion[], b: Quaternion[]) =>
			Math.max(...a.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, b[i]!))))));
		SOLDIER_ACTS.forEach((act, n) => {
			const next = SOLDIER_ACTS[(n + 1) % SOLDIER_ACTS.length]!;
			const [end, start] = [poseAt(act, 1), poseAt(next, 0)];
			const same = apart(holds(act, 1), holds(next, 0));
			expect(same, `${act} to ${next}`).toBeLessThan(0.03);
			expect(Math.abs(end.ahead - start.ahead), `${act} to ${next}`).toBeLessThan(1e-6);
			expect(Math.abs(Math.sin((end.turned - start.turned) / 2))).toBeLessThan(1e-6);
			const frames = Math.round(ACTS[act] * 60);
			let was = holds(act, 0);
			for (let f = 1; f <= frames; f++) {
				const now = holds(act, f / frames);
				expect(apart(was, now), `${act} ${f}/${frames}`).toBeLessThan(0.3);
				was = now;
			}
		});
	});

	it.each(['walk', 'turn', 'run', 'back'] as const)(
		'%s keeps a planted foot still on the ground',
		(act) => {
			const was: Record<string, [number, number][] | null> = {};
			const planted: Record<string, number> = { L: 0, R: 0 };
			for (let n = 0; n <= 120; n++) {
				const { ahead, turned, feet } = one.hold(act, n / 120);
				const parts = one.parts();
				const [s, c] = [Math.sin(turned), Math.cos(turned)];
				for (const side of ['L', 'R'] as const) {
					const { at, box } = parts.get(`Foot.${side}`)!;
					const before = was[side];
					was[side] = null;
					if ((feet[side].up ?? 0) >= 1e-6) continue;
					const when = `Foot.${side} ${n}/120`;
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

	it('has a gun level and straight ahead for a while before it fires', () => {
		for (const side of ['L', 'R'] as const)
			for (const at of SHOTS[side]) {
				const k = (at - 0.4) / ACTS.fire;
				// The first shot of each arm: the second is while it is still up.
				if (at === SHOTS[side][0]) expect(poseAt('fire', k).flash[side]).toBe(0);
				one.hold('fire', at === SHOTS[side][0] ? k : at / ACTS.fire);
				const way = new Vector3(side === 'L' ? BARREL.x : -BARREL.x, BARREL.y, BARREL.z);
				for (const j of [`Fore.${side}`, `Arm.${side}`, 'Body'] as const)
					way.applyRotationQuaternionInPlace(one.model.joint(j));
				expect(way.z, side).toBeGreaterThan(0.98);
				expect(poseAt('fire', (at + 0.05) / ACTS.fire).flash[side]).toBe(1);
			}
	});

	it('sweeps its eye further than its head, both ways', () => {
		const turned = Array.from({ length: 41 }, (_, n) => poseAt('stand', n / 40));
		for (const way of [1, -1]) {
			const eye = Math.max(...turned.map((p) => way * p.look));
			expect(eye).toBeGreaterThan(0.5);
			expect(eye).toBeGreaterThan(Math.max(...turned.map((p) => way * p.head[0])));
		}
	});
});
