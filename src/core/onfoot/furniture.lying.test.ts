// A knocked-over piece stops the pilot where it is drawn (#1695). A wrecked
// office floor (#531, core/city/wreck) lays chairs, cabinets and plants on
// their fronts; the collider (core/onfoot/furniture boxOf) must stand on the
// piece as the game draws it, not half its length behind. This reads the
// committed kits the office view draws (public/assets/kits, or the sealed ones
// opened in memory: no LFS), puts each lying piece's model where the render
// puts it (render/city/kitFrame drawnPositions and placementMatrix), and holds
// the box's plan centre to the drawn model's.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../tools/assets/draco3dgltf.d.ts" />
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { beforeAll, describe, expect, it } from 'vitest';
import { kitTriangles } from '../../../tools/assets/towerSolid';
import { drawnPositions, placementMatrix } from '../../render/city/kitFrame';
import { createInteriors } from '../city/interior';
import type { KitId } from '../city/kits';
import { macrossCity } from '../city/levels';
import { officeKits } from '../city/office';
import { officeFloor } from '../city/wreck';
import { boxOf } from './furniture';

const PUBLIC = resolve(fileURLToPath(import.meta.url), '../../../../public/assets');
/** The drawn centre and the box's may differ by this much on plan (m): the box's ease and rounding. */
const NEAR = 0.05;

/** A model's corners on its own axes (pack frame), min then max. */
type Bounds = readonly [number, number, number, number, number, number];

function boundsOf(tris: ArrayLike<number>): Bounds {
	const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
	for (let i = 0; i < tris.length; i += 3)
		for (let a = 0; a < 3; a++) {
			b[a] = Math.min(b[a]!, tris[i + a]!);
			b[a + 3] = Math.max(b[a + 3]!, tris[i + a]!);
		}
	return b as unknown as Bounds;
}

/** Each item of a committed (unsealed) kit as its triangles, by item id. */
async function plainKit(kit: KitId): Promise<Map<string, Float32Array>> {
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	const doc = await io.readBinary(
		new Uint8Array(readFileSync(resolve(PUBLIC, 'kits', kit, 'scene.glb')))
	);
	const out = new Map<string, Float32Array>();
	const scene = doc.getRoot().listScenes()[0]!;
	for (const top of scene.listChildren()) {
		const name = top.getName();
		if (name.includes('.')) continue;
		const pts: number[] = [];
		const walk = (n: Node) => {
			const mesh = n.getMesh();
			if (mesh) {
				const w = n.getWorldMatrix();
				for (const p of mesh.listPrimitives()) {
					const pos = p.getAttribute('POSITION')!;
					const v = [0, 0, 0];
					for (let i = 0; i < pos.getCount(); i++) {
						pos.getElement(i, v);
						pts.push(
							w[0] * v[0]! + w[4] * v[1]! + w[8] * v[2]! + w[12],
							w[1] * v[0]! + w[5] * v[1]! + w[9] * v[2]! + w[13],
							w[2] * v[0]! + w[6] * v[1]! + w[10] * v[2]! + w[14]
						);
					}
				}
			}
			for (const c of n.listChildren()) walk(c);
		};
		walk(top);
		out.set(name, new Float32Array(pts));
	}
	return out;
}

async function kitBounds(kit: KitId): Promise<Map<string, Bounds>> {
	const tris = existsSync(resolve(PUBLIC, 'kits', kit, 'scene.glb'))
		? await plainKit(kit)
		: existsSync(resolve(PUBLIC, 'sealed', kit, 'model.bin'))
			? await kitTriangles(kit)
			: new Map<string, Float32Array>();
	const out = new Map<string, Bounds>();
	for (const [name, t] of tris) if (t.length) out.set(name, boundsOf(drawnPositions(t)));
	return out;
}

/** The plan centre of a model's bounds put where `m` (row-major, as Babylon's) draws it. */
function drawnCentre(b: Bounds, m: Float32Array): { x: number; z: number } {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const x of [b[0], b[3]])
		for (const y of [b[1], b[4]])
			for (const z of [b[2], b[5]]) {
				const wx = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
				const wz = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
				x0 = Math.min(x0, wx);
				x1 = Math.max(x1, wx);
				z0 = Math.min(z0, wz);
				z1 = Math.max(z1, wz);
			}
	return { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
}

// The grid city (#664's avenue off), as furniture.drawn.test.ts samples it.
const city = macrossCity(1, { avenue: false, hull: false });
const interiors = createInteriors(city, 64);
const IDS = [0, 1, 2, 14, 23, 50, 120];

describe('knocked-over furniture stops the pilot where it is drawn (#1695)', () => {
	const bounds = new Map<string, Bounds>();
	beforeAll(async () => {
		const kits = new Set<KitId>();
		for (const id of IDS) for (const k of officeKits(interiors.interiorFor(id))) kits.add(k);
		for (const kit of kits)
			for (const [name, b] of await kitBounds(kit)) bounds.set(`${kit}/${name}`, b);
	}, 60_000);

	it('centres a lying piece box on its drawn model', () => {
		const m = new Float32Array(16);
		const off: string[] = [];
		let lying = 0;
		for (const id of IDS) {
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < inside.floors.length; k++) {
				const floor = inside.floors[k]!;
				for (const p of officeFloor(inside, k, true)) {
					if (!p.tip || Math.abs(Math.sin(p.tip)) < 0.5) continue;
					const box = boxOf(p, floor);
					const b = bounds.get(p.item);
					if (!box || !b) continue;
					lying++;
					placementMatrix(m, 0, p);
					const c = drawnCentre(b, m);
					const gap = Math.hypot(c.x - box.center.x, c.z - box.center.z);
					if (gap > NEAR) off.push(`${id}/${k} ${p.item}: ${gap.toFixed(3)} m`);
				}
			}
		}
		expect(lying).toBeGreaterThan(20);
		expect(off.slice(0, 12)).toEqual([]);
	});
});
