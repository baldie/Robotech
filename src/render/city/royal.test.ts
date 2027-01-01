// The Royal Command Battloid's model and its moves (#3427), as the game loads them. Every
// moment of every act is `royal.sweep.test.ts`'s; this takes a few of each.
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { isCityHazed } from './hazePlugin';
import { amiss, paintOn, royal, wrongs, type Royal } from './royal.checks';
import { blackIn, isRoyalBlack } from './royalBlack';
import { ROYAL_JOINTS, ROYAL_PAINTS } from './royalModel';
import { ACTS, poseAt, ROYAL_ACTS, SHOTS, type RoyalAct } from './royalMoves';

let one: Royal;
beforeAll(async () => {
	one = await royal();
});
afterAll(() => one.scene.getEngine().dispose());

const SIDES = ['L', 'R'] as const;
const drawn = () => one.model.meshes.filter((m) => m.isVisible).length;
/** The lowest a foot comes, m. */
const under = (side: 'L' | 'R') => one.parts().get(`Foot.${side}`)!.box[1];

describe('the Royal Command Battloid’s model', () => {
	it('is two draws at rest and three as it fires, in cel bands and haze, and casts', () => {
		one.hold('stand', 0);
		expect(drawn()).toBe(2);
		for (const mesh of one.model.meshes) {
			expect(mesh.subMeshes).toHaveLength(1);
			expect(mesh.skeleton!.bones).toHaveLength(ROYAL_JOINTS.length);
			expect(isCityHazed(mesh.material!)).toBe(true);
		}
		expect(isCraftCel(one.model.meshes.find((m) => m.name.endsWith('shell'))!.material)).toBe(true);
		one.hold('fire', SHOTS[0]);
		expect(drawn()).toBe(3);
		expect(auditShadows(one.scene)).toEqual([]);
	});

	it('stands on the ground at canon’s 8.75 m', () => {
		one.hold('stand', 0);
		const boxes = [...one.parts().values()].map((p) => p.box);
		const from = (a: number) => Math.min(...boxes.map((b) => b[a]!));
		const size = (a: number) => Math.max(...boxes.map((b) => b[a + 3]!)) - from(a);
		expect(from(1)).toBeCloseTo(0, 1);
		expect(Math.abs(size(1) - 8.75)).toBeLessThan(0.03);
		// Canon has it 3.6 m deep; the model's wide shoulders and shields are its maker's.
		expect(Math.abs(size(2) / 3.6 - 1)).toBeLessThan(0.1);
		expect(size(0)).toBeLessThan(6.8);
	});
});

describe('the Royal Command Battloid’s paints (#3429, #4359)', () => {
	it('are one model, each all in one sheet, with the other let go of: the black one in Sera’s, made black', async () => {
		const all = [];
		for (const paint of ROYAL_PAINTS) {
			const { scene, file, model, hold, parts } = await royal(paint);
			const sheets = new Set(
				model.meshes.map(
					(m) =>
						(m.material as StandardMaterial).diffuseTexture ??
						(m.material as PBRMaterial).albedoTexture
				)
			);
			expect(sheets.size, paint).toBe(1);
			const [sheet] = sheets;
			expect(file.textures.map((t) => t.name)).toEqual([sheet!.name]);
			hold('fire', SHOTS[0]);
			expect(isRoyalBlack(model.meshes.find((m) => m.name.endsWith('shell'))!.material)).toBe(
				paint === 'Black'
			);
			all.push({
				sheet: sheet!.name,
				meshes: model.meshes.map((m) => [m.name, m.getTotalVertices(), m.isVisible]),
				boxes: [...parts()].map(([name, { box }]) => [name, box])
			});
			scene.getEngine().dispose();
		}
		const [sera, corg, black] = all;
		expect(corg!.sheet).not.toBe(sera!.sheet);
		expect({ ...corg, sheet: '' }).toEqual({ ...sera, sheet: '' });
		expect(black).toEqual(sera);
	});
});

describe('the black paint (#4359)', () => {
	const linear = (v: number) => (v <= 10.31 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
	const light = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
	const of = (...rgb: [number, number, number]) => {
		const hers = rgb.map(linear) as [number, number, number];
		return { hers, now: blackIn(hers) };
	};

	it('makes her navy black, no darker than it was, and keeps its shade', () => {
		const { hers, now } = of(74, 62, 112);
		expect(Math.max(...now) / Math.min(...now)).toBeLessThan(1.3);
		expect(light(now)).toBeGreaterThan(light(hers));
		expect(light(now)).toBeLessThan(0.1);
		expect(light(of(50, 42, 76).now)).toBeLessThan(0.75 * light(now));
	});

	it('makes her pink purple, and the darker pink a darker one', () => {
		for (const pink of [of(232, 126, 172), of(170, 90, 125)]) {
			const [r, g, b] = pink.now;
			expect(b).toBeGreaterThan(1.3 * r);
			expect(r).toBeGreaterThan(2.5 * g);
		}
		expect(light(of(170, 90, 125).now)).toBeLessThan(0.6 * light(of(232, 126, 172).now));
	});

	it('leaves the steel as it is', () => {
		const { hers, now } = of(122, 114, 116);
		now.forEach((v, k) => expect(v).toBeCloseTo(hers[k]!, 2));
	});
});

describe('the maker’s navy (#3475)', () => {
	// Seam paint leaves about 60 to 100 of 765 on a piece; the maker's own navy, lifted, 130 and up.
	it.each([
		['upper arms', 'Arm', 0],
		['hips', 'Thigh', 5.3],
		['head blade', 'Head', 8]
	] as const)('shows on its %s, not the dark of a seam all over', async (_, joint, above) => {
		expect(await paintOn(one, joint, above)).toBeGreaterThan(115);
	});
});

describe('the Royal Command Battloid’s moves', () => {
	it.each(ROYAL_ACTS)('%s never passes a piece through another, or parts or sinks one', (act) =>
		expect(wrongs(one, act, 2)).toEqual([])
	);

	it('would fail that if a hand came off or an arm went through the body', () => {
		one.hold('stand', 0);
		expect(amiss(one)).toEqual([]);
		one.model.turn('Arm.L', 0, 0, -1.2);
		one.settle();
		expect(amiss(one).filter((w) => w.endsWith('through')).length).toBeGreaterThan(0);
		for (const [name, off] of [
			['Hand.L', -1.5],
			['Shin.R', -1.5],
			['Head', 1.5],
			['LidO.L', 4]
		] as const) {
			one.hold('stand', 0);
			const part = one.model.root.getChildTransformNodes(false).find((n) => n.name === name)!;
			part.position.y += off;
			one.settle();
			expect(
				amiss(one).filter((w) => w.includes(name) && w.endsWith('apart')),
				name
			).not.toEqual([]);
			part.position.y -= off;
			one.settle();
		}
	});

	it('each begin as the one before ends, and none jumps', () => {
		const holds = (act: RoyalAct, k: number) => {
			one.hold(act, k);
			return ROYAL_JOINTS.map((j) => one.model.joint(j).clone());
		};
		/** The most any joint is turned between two, radians. */
		const apart = (a: Quaternion[], b: Quaternion[]) =>
			Math.max(...a.map((q, i) => 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(q, b[i]!))))));
		ROYAL_ACTS.forEach((act, n) => {
			const next = ROYAL_ACTS[(n + 1) % ROYAL_ACTS.length]!;
			expect(apart(holds(act, 1), holds(next, 0)), `${act} to ${next}`).toBeLessThan(0.05);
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

	it('walk, turn and run with a planted foot flat and dead still on the ground', () => {
		for (const side of SIDES) {
			one.hold('stand', 0);
			const name = `Foot.${side}`;
			const rest = one.parts().get(name)!.at;
			let tip = 0;
			for (let i = 0; i < rest.length; i += 3) if (rest[i + 1]! < rest[tip + 1]!) tip = i;
			for (const act of ['walk', 'turn', 'run', 'back'] as const) {
				let was: [number, number] | null = null;
				let planted = 0;
				for (let n = 0; n <= 90; n++) {
					const { ahead, turned, feet } = one.hold(act, n / 90);
					const { at, box } = one.parts().get(name)!;
					const [x, y, z] = [at[tip]!, at[tip + 1]!, at[tip + 2]!];
					const down = (feet[side].up ?? 0) < 1e-6;
					const [s, c] = [Math.sin(turned), Math.cos(turned)];
					const now: [number, number] = [x * c + z * s, z * c - x * s + ahead];
					const when = `${name} ${act} ${n}/90`;
					if (down) {
						expect(Math.abs(box[1]), when).toBeLessThan(0.03);
						expect(Math.abs(y), when).toBeLessThan(0.05);
						if (was) {
							planted++;
							expect(Math.hypot(now[0] - was[0], now[1] - was[1]), when).toBeLessThan(0.02);
						}
					}
					was = down ? now : null;
				}
				expect(planted, `${name} ${act}`).toBeGreaterThan(15);
			}
		}
	});

	it('levels its cannon dead ahead to fire, and only half as far when it wavers', () => {
		/** How far the cannon's forearm has turned from hanging, radians. */
		const raised = () => {
			const way = new Vector3(0, -1, 0).applyRotationQuaternionInPlace(
				one.model
					.joint('Body')
					.multiply(one.model.joint('Arm.R'))
					.multiply(one.model.joint('Fore.R'))
			);
			return way;
		};
		one.hold('fire', 0.46);
		expect(raised().z).toBeGreaterThan(0.97);
		one.hold('waver', 0.4);
		expect(raised().z).toBeGreaterThan(0.2);
		expect(raised().z).toBeLessThan(0.9);
		one.hold('waver', 1);
		expect(raised().z).toBeLessThan(0.2);
		for (const shot of SHOTS) expect(poseAt('fire', shot + 0.005).muzzle).toBeGreaterThan(0.6);
		expect(poseAt('stand', 0.5).muzzle).toBe(0);
	});

	it('opens its pods before the missiles light, and shuts them again', () => {
		expect(poseAt('pods', 0).pods).toBe(0);
		expect(poseAt('pods', 1).pods).toBeCloseTo(0, 6);
		for (let k = 0; k <= 1; k += 0.01) {
			const { pods, rounds } = poseAt('pods', k);
			if (rounds > 0) expect(pods, `${k}`).toBeGreaterThan(0);
		}
		expect(poseAt('pods', 0.5).pods).toBeCloseTo(1, 3);
	});

	it('flies clear of the ground on its thrust, which is out whenever it stands', () => {
		for (const act of ['hover', 'fly', 'wheel', 'return'] as const)
			for (const k of [0, 0.25, 0.5, 0.75, 1]) {
				expect(one.hold(act, k).thrust, `${act} ${k}`).toBeGreaterThan(0.5);
				for (const side of SIDES) expect(under(side), `${act} ${k}`).toBeGreaterThan(1);
			}
		for (const act of ['stand', 'walk', 'run', 'fire', 'guard', 'wreck'] as const)
			expect(poseAt(act, 0.5).thrust, act).toBe(0);
		one.hold('land', 1);
		for (const side of SIDES) expect(Math.abs(under(side))).toBeLessThan(0.03);
	});

	it('lies wrecked flat on the ground, not propped up on an arm', () => {
		one.hold('wreck', 0.5);
		const parts = one.parts();
		const off = (name: string) => Math.abs(parts.get(name)!.box[1]);
		for (const name of ['Body', 'Thigh.L', 'Thigh.R']) expect(off(name), name).toBeLessThan(0.06);
		for (const name of ['Fore.L', 'Fore.R']) expect(off(name), name).toBeLessThan(0.15);
		for (const name of ['Shin.L', 'Shin.R']) expect(off(name), name).toBeLessThan(0.25);
	});
});
