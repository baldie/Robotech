// A little golden dust hanging over a ripe Flower of Life (#3228): its spores,
// which are golden (Canon.md). A few flat specks that drift, glint and turn to
// the eye, seen only from near by. They do nothing.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { Patch } from '../../core/earth/flowers';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';

/** taste:colour-lighting, guesses: how many, on a weak device, how big (m, half across), and from how far they show (m). */
export const FLOWER_DUST = {
	specks: 34,
	specksLow: 18,
	size: 0.022,
	seen: 30,
	/** They hang this far from the middle, and from this high to this high (m). */
	out: [0.2, 1.5],
	up: [0.7, 3.1],
	/** How far one drifts from where it hangs (m), and how long it takes there and back (ms). */
	drift: 0.22,
	everyMs: 9000
} as const;

/** The one paint every patch's dust shares. */
export function dustPaint(scene: Scene): StandardMaterial {
	const gold = new StandardMaterial('Spores', scene);
	gold.diffuseColor = Color3.Black();
	gold.specularColor = Color3.Black();
	gold.emissiveColor = new Color3(1, 0.8, 0.36);
	gold.disableLighting = true;
	gold.backFaceCulling = false;
	gold.alpha = 0.85;
	gold.disableDepthWrite = true;
	return gold;
}

export interface Dust {
	readonly mesh: Mesh;
	/** Where it hangs at `clock`, to an eye at `eye`; hidden unless `ripe` and near enough. */
	frame(ripe: boolean, clock: number, eye: Vec3): void;
}

export function createDust(
	scene: Scene,
	name: string,
	paint: StandardMaterial,
	p: Patch,
	low: boolean
): Dust {
	const D = FLOWER_DUST;
	const rnd = seeded(Math.floor(p.seed * 2 ** 31) + 3228);
	const range = ([from, to]: readonly [number, number]) => from + (to - from) * rnd();
	const specks = Array.from({ length: low ? D.specksLow : D.specks }, () => {
		const [a, r] = [rnd() * 2 * Math.PI, range(D.out)];
		return {
			x: Math.sin(a) * r,
			y: range(D.up),
			z: Math.cos(a) * r,
			late: rnd() * 2 * Math.PI,
			pace: 0.6 + 0.8 * rnd()
		};
	});
	const at = new Float32Array(specks.length * 12);
	const place = (clock: number, eye: Vec3) => {
		const [ex, ez] = [eye.x - p.x, eye.z - p.z];
		const far = Math.hypot(ex, ez) || 1;
		// Smaller toward the end of how far they show, so they never pop.
		const share = Math.max(0, Math.min(1, 2 * (1 - far / D.seen)));
		const [rx, rz] = [ez / far, -ex / far];
		specks.forEach(({ x, y, z, late, pace }, k) => {
			const t = (clock / D.everyMs) * 2 * Math.PI * pace + late;
			const cx = x + D.drift * Math.sin(t);
			const cy = y + D.drift * Math.sin(0.7 * t + late);
			const cz = z + D.drift * Math.cos(0.8 * t);
			const s = D.size * share * (0.65 + 0.35 * Math.sin(5 * t + late));
			at.set(
				[
					...[cx - rx * s, cy, cz - rz * s],
					...[cx, cy + s, cz],
					...[cx + rx * s, cy, cz + rz * s],
					...[cx, cy - s, cz]
				],
				k * 12
			);
		});
	};
	place(0, { x: p.x, y: 0, z: p.z - 1 });
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = at;
	data.indices = specks.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((i) => 4 * k + i));
	data.applyToMesh(mesh, true);
	mesh.material = paint;
	mesh.position.set(p.x, 0, p.z);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	return {
		mesh,
		frame(ripe, clock, eye) {
			const shows = ripe && Math.hypot(eye.x - p.x, eye.y, eye.z - p.z) < D.seen;
			mesh.setEnabled(shows);
			if (!shows) return;
			place(clock, eye);
			mesh.updateVerticesData(VertexBuffer.PositionKind, at);
		}
	};
}
