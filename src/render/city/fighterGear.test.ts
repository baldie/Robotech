// The Alpha and Beta Fighters' landing gear (#4336): level with each other on the ground,
// wholly inside the hull in flight, and back on its wheels where it was.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { ACTS, height, HOVER, type AlphaAct } from './alphaPreview';
import { ALPHA_URL, createAlphaModel, loadAlpha } from './alphaModel';
import { BETA_URL, createBetaModel, loadBeta } from './betaModel';
import { ALPHA_GEAR, alphaGear, BETA_GEAR, betaGear, GEAR_HEIGHTS, gearAt } from './fighterGear';

const scenes: Scene[] = [];
afterAll(() => scenes.forEach((scene) => scene.getEngine().dispose()));

async function made(which: 'alpha' | 'beta') {
	const file = `public${which === 'alpha' ? ALPHA_URL : BETA_URL}`;
	await loadInBabylon(file);
	const scene = new Scene(new NullEngine());
	scenes.push(scene);
	if (which === 'alpha') {
		// The green one's head hangs the lowest.
		const model = createAlphaModel(scene, await loadAlpha(scene, 'Green', file), 'Green');
		return { model, gear: [...ALPHA_GEAR], put: (down: number) => alphaGear(model, down) };
	}
	const model = createBetaModel(scene, await loadBeta(scene, 'Blue', file), 'Blue');
	return { model, gear: [...BETA_GEAR], put: (down: number) => betaGear(model, down) };
}

/** Its triangles as its joints have them now, in the model's own frame, and which joint holds each. */
function posed({ model }: Awaited<ReturnType<typeof made>>) {
	const back = model.root.computeWorldMatrix(true).clone().invert();
	const all: { joint: string; at: [Vector3, Vector3, Vector3] }[] = [];
	for (const mesh of model.meshes.filter((m) => !m.name.includes('engines'))) {
		const skeleton = mesh.skeleton!;
		for (const bone of skeleton.bones) {
			let node = bone.getTransformNode();
			const chain = [];
			for (; node; node = node.parent as typeof node) chain.unshift(node);
			chain.forEach((n) => n.computeWorldMatrix(true));
		}
		skeleton.prepare(true);
		const turned = skeleton.getTransformMatrices(mesh);
		const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
		const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
		const world = mesh.computeWorldMatrix(true).multiply(back);
		const corner = (i: number) => {
			const m = by[i * 4]! * 16;
			const [x, y, z] = [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
			const v = (a: number) =>
				x * turned[m + a]! + y * turned[m + 4 + a]! + z * turned[m + 8 + a]! + turned[m + 12 + a]!;
			return Vector3.TransformCoordinates(new Vector3(v(0), v(1), v(2)), world);
		};
		const order = mesh.getIndices()!;
		for (let i = 0; i < order.length; i += 3)
			all.push({
				joint: skeleton.bones[by[order[i]! * 4]!]!.name,
				at: [corner(order[i]!), corner(order[i + 1]!), corner(order[i + 2]!)]
			});
	}
	return all;
}
const lowest = (all: ReturnType<typeof posed>) =>
	Math.min(...all.flatMap(({ at }) => at.map((p) => p.y)));

/** Directions all round, evenly. */
const ROUND = Array.from({ length: 40 }, (_, i) => {
	const y = 1 - (2 * (i + 0.5)) / 40;
	const turn = i * Math.PI * (1 + Math.sqrt(5));
	return new Vector3(
		Math.cos(turn) * Math.sqrt(1 - y * y),
		y,
		Math.sin(turn) * Math.sqrt(1 - y * y)
	);
});
/** Whether anything of `hull` is between `from` and the open air towards `to`. */
function covered(hull: Float64Array, from: Vector3, to: Vector3): boolean {
	for (let t = 0; t < hull.length; t += 9) {
		const [ax, ay, az] = [hull[t]!, hull[t + 1]!, hull[t + 2]!];
		const [ux, uy, uz] = [hull[t + 3]! - ax, hull[t + 4]! - ay, hull[t + 5]! - az];
		const [vx, vy, vz] = [hull[t + 6]! - ax, hull[t + 7]! - ay, hull[t + 8]! - az];
		const [hx, hy, hz] = [to.y * vz - to.z * vy, to.z * vx - to.x * vz, to.x * vy - to.y * vx];
		const det = ux * hx + uy * hy + uz * hz;
		if (Math.abs(det) < 1e-12) continue;
		const [sx, sy, sz] = [from.x - ax, from.y - ay, from.z - az];
		const u = (sx * hx + sy * hy + sz * hz) / det;
		if (u < 0 || u > 1) continue;
		const [qx, qy, qz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux];
		const v = (to.x * qx + to.y * qy + to.z * qz) / det;
		if (v < 0 || u + v > 1) continue;
		if ((vx * qx + vy * qy + vz * qz) / det > 0) return true;
	}
	return false;
}

describe('the Alpha and Beta Fighters’ landing gear', () => {
	it('stands both on all their wheels, their undersides clear and level with each other', async () => {
		const clear: number[] = [];
		for (const which of ['alpha', 'beta'] as const) {
			const fighter = await made(which);
			fighter.put(1);
			const all = posed(fighter);
			for (const leg of fighter.gear.filter((g) => g.includes('Leg')))
				expect(lowest(all.filter((t) => t.joint === leg))).toBeCloseTo(0, 2);
			clear.push(lowest(all.filter((t) => t.joint === 'Body')));
			// Nor does a door or a brace touch the ground.
			expect(
				lowest(all.filter((t) => /Door|Brace/.test(t.joint)).concat(all.slice(0, 1)))
			).toBeGreaterThan(0.25);
		}
		for (const up of clear) expect(up).toBeGreaterThan(0.25);
		expect(Math.abs(clear[0]! - clear[1]!)).toBeLessThan(0.1);
	});

	it.each(['alpha', 'beta'] as const)(
		'hides all of the %s’s legs, wheels and braces in its hull in flight',
		async (which) => {
			const fighter = await made(which);
			fighter.put(0);
			const all = posed(fighter);
			// The Beta's doors lie shut on its side, in plain sight.
			const hull = Float64Array.from(
				all.filter((t) => t.joint === 'Body').flatMap((t) => t.at.flatMap((p) => [p.x, p.y, p.z]))
			);
			for (const piece of fighter.gear.filter((g) => !g.startsWith('Door'))) {
				const corners = all.filter((t) => t.joint === piece).flatMap((t) => t.at);
				expect(corners.length).toBeGreaterThan(30);
				// The outermost corner each way, and some of the rest.
				const some = [
					...ROUND.map((to) =>
						corners.reduce((a, b) => (Vector3.Dot(b, to) > Vector3.Dot(a, to) ? b : a))
					),
					...corners.filter((_, i) => i % Math.ceil(corners.length / 40) === 0)
				];
				const seen = some.filter((p) => ROUND.some((to) => !covered(hull, p, to)));
				expect(seen.map((p) => `${piece} at ${p.toString()}`)).toEqual([]);
			}
		}
	);

	it('shuts the Beta’s doors flat against its side', async () => {
		const fighter = await made('beta');
		fighter.put(0);
		const doors = posed(fighter).filter((t) => t.joint.startsWith('Door'));
		const out = doors.flatMap((t) => t.at.map((p) => Math.abs(p.x)));
		expect(Math.max(...out)).toBeLessThan(0.75);
		expect(lowest(doors)).toBeGreaterThan(0.8);
	});

	it.each(['alpha', 'beta'] as const)(
		'puts the %s back on its wheels exactly as it was',
		async (which) => {
			const fighter = await made(which);
			const before = posed(fighter);
			for (const down of [1, 0.4, 0, 0.6, 1]) fighter.put(down);
			const after = posed(fighter);
			const off = after.map((t, i) =>
				Math.max(...t.at.map((p, c) => Vector3.Distance(p, before[i]!.at[c]!)))
			);
			expect(Math.max(...off)).toBeLessThan(1e-4);
		}
	);

	it('follows the height: down near the ground, away above, with no jump', () => {
		expect(gearAt(0)).toBe(1);
		expect(gearAt(GEAR_HEIGHTS.away)).toBe(0);
		expect(gearAt(HOVER)).toBe(0);
		const acts = Object.keys(ACTS) as AlphaAct[];
		acts.forEach((act, n) =>
			expect(height(act, 1)).toBeCloseTo(height(acts[(n + 1) % acts.length]!, 0), 5)
		);
		expect(height('parked', 0.5)).toBe(0);
	});
});
