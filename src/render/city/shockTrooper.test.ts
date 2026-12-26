// The Shock Trooper's model and its moves (#3246), as the game loads them. Every moment of
// every act is `shockTrooper.sweep.test.ts`'s; this takes a few of each.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { isCityHazed } from './hazePlugin';
import { trooper, trooperFile, wrongs, type Trooper } from './shockTrooper.checks';
import { TROOPER_JOINTS } from './shockTrooperModel';
import { ACTS, actsOf, poseAt, TROOPER_ACTS, type TrooperAct } from './shockTrooperMoves';
import { clashes, gaps } from './modelParts.checks';
import { trooperMeetings, trooperPiece } from './shockTrooperParts.checks';

let scene: Scene;
let file: AssetContainer;
let armed: Trooper;
let plain: Trooper;
beforeAll(async () => {
	({ scene, file } = await trooperFile());
	armed = trooper(scene, file, true);
	plain = trooper(scene, file, false);
});
afterAll(() => scene.getEngine().dispose());

/** Its box over every piece. */
function size(t: Trooper) {
	const boxes = [...t.parts().values()].map((p) => p.box);
	const [lo, hi] = [0, 3].map((from) =>
		[0, 1, 2].map((a) =>
			from ? Math.max(...boxes.map((b) => b[a + 3]!)) : Math.min(...boxes.map((b) => b[a]!))
		)
	) as [number[], number[]];
	return { lo, wide: hi[0]! - lo[0]!, high: hi[1]! - lo[1]!, deep: hi[2]! - lo[2]! };
}

describe('the Shock Trooper’s model', () => {
	it('is three draws, and a fourth as it fires, in cel bands and haze, and casts', () => {
		for (const t of [armed, plain]) {
			t.hold('stand', 0);
			expect(t.model.meshes.filter((m) => m.isVisible)).toHaveLength(3);
			for (const mesh of t.model.meshes) {
				expect(mesh.subMeshes).toHaveLength(1);
				expect(mesh.skeleton!.bones).toHaveLength(TROOPER_JOINTS.length);
				expect(isCityHazed(mesh.material!)).toBe(true);
			}
			const shell = t.model.meshes.find((m) => m.name.endsWith('shell'))!;
			expect(isCraftCel(shell.material)).toBe(true);
		}
		armed.hold('fire', 0.53);
		expect(armed.model.meshes.filter((m) => m.isVisible)).toHaveLength(4);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('stands on the ground at canon’s height, guns on and off, and near its width and depth', () => {
		for (const [t, high, wide, deep] of [
			[armed, 4.8, 3.6, 3.6],
			[plain, 4.4, 3.2, 3.6]
		] as const) {
			t.hold('stand', 0);
			const is = size(t);
			expect(is.lo[1]).toBeCloseTo(0, 2);
			expect(Math.abs(is.high - high)).toBeLessThan(0.02);
			expect(Math.abs(is.wide / wide - 1)).toBeLessThan(0.1);
			expect(Math.abs(is.deep / deep - 1)).toBeLessThan(0.1);
		}
	});

	it('has caps where its guns would be, and no guns, without them', () => {
		const names = (t: Trooper) => [...t.parts().keys()];
		expect(names(plain)).toContain('Caps');
		expect(names(plain).some((n) => /Gun|Mounts|Muzzle/.test(n))).toBe(false);
		expect(names(armed)).not.toContain('Caps');
	});
});

describe('the Shock Trooper’s moves', () => {
	it('never pass a piece through another, pull two apart or sink one', () => {
		for (const t of [armed, plain])
			for (const act of actsOf(t.guns)) expect(wrongs(t, act, 4)).toEqual([]);
	});

	it('would fail that if an arm came off or went through the body', () => {
		const said = () => [
			clashes(armed.model.meshes, trooperMeetings(true), trooperPiece),
			gaps(armed.model.meshes, trooperMeetings(true), trooperPiece)
		];
		armed.hold('stand', 0);
		expect(said()).toEqual([[], []]);
		armed.model.turn('Fore.L', -2.2, 0, 1);
		armed.model.turn('Arm.L', 0, 0, -1.2);
		for (const n of armed.model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
		expect(said()[0]!.length).toBeGreaterThan(0);
		const parts = trooperMeetings(true).map((m) => ({ ...m, joint: m.joint }));
		armed.hold('stand', 0);
		const claw = armed.model.root.getChildTransformNodes(false).find((n) => n.name === 'Claw1.L')!;
		claw.position.y += 1;
		claw.computeWorldMatrix(true);
		expect(gaps(armed.model.meshes, parts, trooperPiece)).toContain('Claw1.L Fore.L');
		claw.position.y -= 1;
	});

	it('each begin as the one before ends, and none jumps', () => {
		const flat = (o: unknown): number[] =>
			typeof o === 'number'
				? [o]
				: o && typeof o === 'object'
					? Object.values(o).flatMap(flat)
					: [];
		const holds = (act: TrooperAct, k: number) => {
			armed.hold(act, k);
			return TROOPER_JOINTS.map((j) => armed.model.joint(j).clone());
		};
		/** The most any joint is turned between two, radians. */
		const apart = (a: Quaternion[], b: Quaternion[]) =>
			Math.max(...a.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, b[i]!))))));
		TROOPER_ACTS.forEach((act, n) => {
			const next = TROOPER_ACTS[(n + 1) % TROOPER_ACTS.length]!;
			expect(apart(holds(act, 1), holds(next, 0)), `${act} to ${next}`).toBeLessThan(0.03);
			const [end, start] = [poseAt(act, 1), poseAt(next, 0)];
			expect(Math.abs(end.ahead - start.ahead), `${act} to ${next}`).toBeLessThan(1e-6);
			expect(Math.abs(Math.sin((end.turned - start.turned) / 2))).toBeLessThan(1e-6);
			expect(flat(end).every(Number.isFinite)).toBe(true);
			// The claw comes down fastest.
			const frames = Math.round(ACTS[act] * 60);
			let was = holds(act, 0);
			for (let f = 1; f <= frames; f++) {
				const now = holds(act, f / frames);
				expect(apart(was, now), `${act} ${f}/${frames}`).toBeLessThan(0.5);
				was = now;
			}
		});
	});

	it('walk, turn and run with a planted foot dead still on the ground', () => {
		for (const side of ['L', 'R'] as const) {
			plain.hold('stand', 0);
			const rest = plain.parts().get(`Toe.${side}`)!.at;
			let tip = 0;
			for (let i = 0; i < rest.length; i += 3) if (rest[i + 1]! < rest[tip + 1]!) tip = i;
			for (const act of ['walk', 'turn', 'run', 'back'] as const) {
				let was: [number, number] | null = null;
				let planted = 0;
				for (let n = 0; n <= 90; n++) {
					const { ahead, turned, feet } = plain.hold(act, n / 90);
					const [x, y, z] = plain
						.parts()
						.get(`Toe.${side}`)!
						.at.slice(tip, tip + 3) as [number, number, number];
					const down = (feet[side].up ?? 0) < 1e-6;
					const [s, c] = [Math.sin(turned), Math.cos(turned)];
					const now: [number, number] = [x * c + z * s, z * c - x * s + ahead];
					if (down) {
						expect(Math.abs(y), `${act} ${n}/90`).toBeLessThan(0.01);
						if (was) {
							planted++;
							expect(Math.hypot(now[0] - was[0], now[1] - was[1]), `${act} ${n}/90`).toBeLessThan(
								0.012
							);
						}
					}
					was = down ? now : null;
				}
				expect(planted).toBeGreaterThan(20);
			}
		}
	});

	it('fire with both guns level, together', () => {
		armed.hold('fire', 0.45);
		const parts = armed.parts();
		const [l, r] = ['L', 'R'].map((s) => parts.get(`Muzzle.${s}`)!.box);
		expect(Math.abs(l![1] - r![1])).toBeLessThan(0.01);
		expect(poseAt('fire', 0.53).muzzles).toBeGreaterThan(0.9);
		expect(poseAt('stand', 0.5).muzzles).toBe(0);
	});
});
