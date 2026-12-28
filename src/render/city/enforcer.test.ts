// The Enforcer's model and its moves (#3247), as the game loads them. Every moment of every
// act is `enforcer.sweep.test.ts`'s; this takes a few of each.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { amiss, enforcer, wrongs, type Enforcer } from './enforcer.checks';
import { ENFORCER_JOINTS } from './enforcerModel';
import { ACTS, AIM, ENFORCER_ACTS, poseAt, type EnforcerAct } from './enforcerMoves';
import { isCityHazed } from './hazePlugin';

let one: Enforcer;
beforeAll(async () => {
	one = await enforcer();
});
afterAll(() => one.scene.getEngine().dispose());

const middle = (at: ArrayLike<number>) => {
	const sum = new Vector3();
	for (let i = 0; i < at.length; i += 3) sum.addInPlaceFromFloats(at[i]!, at[i + 1]!, at[i + 2]!);
	return sum.scaleInPlace(3 / at.length);
};

describe('the Enforcer’s model', () => {
	it('is three draws at rest and six as it fires, in cel bands and haze, and casts', () => {
		const drawn = () => one.model.meshes.filter((m) => m.isVisible).length;
		one.hold('stand', 0);
		expect(drawn()).toBe(3);
		for (const mesh of one.model.meshes) {
			expect(mesh.subMeshes).toHaveLength(1);
			expect(mesh.skeleton!.bones).toHaveLength(ENFORCER_JOINTS.length);
			expect(isCityHazed(mesh.material!)).toBe(true);
		}
		expect(isCraftCel(one.model.meshes.find((m) => m.name.endsWith('shell'))!.material)).toBe(true);
		one.hold('fire', 0.61);
		expect(drawn()).toBe(6);
		expect(auditShadows(one.scene)).toEqual([]);
	});

	it('stands on the ground at canon’s 9.7 m, and near its width and depth', () => {
		one.hold('stand', 0);
		const boxes = [...one.parts().values()].map((p) => p.box);
		const from = (a: number) => Math.min(...boxes.map((b) => b[a]!));
		const size = (a: number) => Math.max(...boxes.map((b) => b[a + 3]!)) - from(a);
		expect(from(1)).toBeCloseTo(0, 2);
		expect(Math.abs(size(1) - 9.7)).toBeLessThan(0.02);
		expect(Math.abs(size(0) / 9.1 - 1)).toBeLessThan(0.1);
		expect(Math.abs(size(2) / 6.4 - 1)).toBeLessThan(0.1);
	});
});

describe('the Enforcer’s moves', () => {
	it.each(ENFORCER_ACTS)('%s never passes a piece through another, or parts or sinks one', (act) =>
		expect(wrongs(one, act, 2)).toEqual([])
	);

	it('would fail that if a claw came off or an arm went through the body', () => {
		one.hold('stand', 0);
		expect(amiss(one)).toEqual([]);
		one.model.turn('Arm.L', 0, 0, -1.2);
		one.model.turn('Fore.L', -1.5, -1.5, 0);
		one.settle();
		expect(amiss(one).filter((w) => w.endsWith('through')).length).toBeGreaterThan(0);
		one.hold('stand', 0);
		const claw = one.model.root.getChildTransformNodes(false).find((n) => n.name === 'Claw1.L')!;
		claw.position.y += 1;
		one.settle();
		expect(amiss(one)).toContain('Claw1.L Fore.L apart');
		claw.position.y -= 1;
		one.settle();
	});

	it('each begin as the one before ends, and none jumps', () => {
		const holds = (act: EnforcerAct, k: number) => {
			one.hold(act, k);
			return ENFORCER_JOINTS.map((j) => one.model.joint(j).clone());
		};
		/** The most any joint is turned between two, radians. */
		const apart = (a: Quaternion[], b: Quaternion[]) =>
			Math.max(...a.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, b[i]!))))));
		ENFORCER_ACTS.forEach((act, n) => {
			const next = ENFORCER_ACTS[(n + 1) % ENFORCER_ACTS.length]!;
			expect(apart(holds(act, 1), holds(next, 0)), `${act} to ${next}`).toBeLessThan(0.03);
			const [end, start] = [poseAt(act, 1), poseAt(next, 0)];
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

	it('walk and turn with a planted foot flat and dead still on the ground', () => {
		one.hold('stand', 0);
		const stood = one.parts();
		const soles = (['L', 'R'] as const).flatMap((side) =>
			(['Heel', 'Toe'] as const).map((piece) => {
				const name = `${piece}.${side}`;
				const rest = stood.get(name)!.at;
				let tip = 0;
				for (let i = 0; i < rest.length; i += 3) if (rest[i + 1]! < rest[tip + 1]!) tip = i;
				return { side, name, tip };
			})
		);
		for (const act of ['walk', 'turn', 'home', 'back'] as const) {
			const was = new Map<string, [number, number] | null>();
			const planted = new Map<string, number>();
			for (let n = 0; n <= 90; n++) {
				const { ahead, turned, feet } = one.hold(act, n / 90);
				const [s, c] = [Math.sin(turned), Math.cos(turned)];
				const parts = one.parts();
				for (const { side, name, tip } of soles) {
					const { at, box } = parts.get(name)!;
					const [x, y, z] = [at[tip]!, at[tip + 1]!, at[tip + 2]!];
					const down = (feet[side].up ?? 0) < 1e-6;
					const now: [number, number] = [x * c + z * s, z * c - x * s + ahead];
					const when = `${name} ${act} ${n}/90`;
					const before = was.get(name);
					if (down) {
						expect(Math.abs(box[1]), when).toBeLessThan(0.03);
						expect(Math.abs(y), when).toBeLessThan(0.1);
						if (before) {
							planted.set(name, (planted.get(name) ?? 0) + 1);
							expect(Math.hypot(now[0] - before[0], now[1] - before[1]), when).toBeLessThan(0.02);
						}
					}
					was.set(name, down ? now : null);
				}
			}
			for (const { name } of soles) expect(planted.get(name), `${name} ${act}`).toBeGreaterThan(20);
		}
	});

	it('point both big guns at one place on the ground ahead, a round at a time, then all at once', () => {
		one.hold('fire', 0.21);
		const lines = (['L', 'R'] as const).map((side) => {
			const from = middle(one.parts().get(`Ports.${side}`)!.at);
			// The way its mouth looks as it stands (`MOUTH_WAY`, enforcer.py), turned as its gun is.
			const { turned } = one.model.stands(`Gun.${side}`);
			const spin = one.model
				.joint('Body')
				.multiply(one.model.joint(`Gun.${side}`))
				.multiply(turned.conjugate());
			const way = new Vector3(side === 'L' ? -0.2 : 0.2, -0.2, 0.96);
			way.applyRotationQuaternionInPlace(spin);
			return from.add(way.scale((AIM.at - from.z) / way.z));
		});
		expect(Vector3.Distance(lines[0]!, lines[1]!)).toBeLessThan(0.3);
		for (const at of lines) expect(Math.abs(at.y - AIM.high)).toBeLessThan(0.3);

		const lit = (k: number) => poseAt('fire', k).ports.map((p) => p > 0.3);
		expect(lit(0.2)).toEqual([false, false, false]);
		expect(lit(0.3)).toEqual([true, false, false]);
		expect(lit(0.4)).toEqual([true, true, false]);
		expect(lit(0.52)).toEqual([true, true, true]);
		expect(poseAt('fire', 0.62).ports).toEqual([1, 1, 1]);
		expect(poseAt('stand', 0.5).ports).toEqual([0, 0, 0]);
	});
});
