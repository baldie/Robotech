// The SD Macross figures (#436), loaded: the committed sources and the baked
// kit, each figure standing on y = 0 with its origin between its feet, and
// facing +z, read off each figure's shape (see checkFigure). The contact
// sheet and the viewer captures are on #436.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { KIT_FILE, KITS_DIR } from './kit';
import draco3d from 'draco3dgltf';
import { createIO } from './run';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const HEIGHTS = { regult: 18.67, glaug: 16.55, miriya: 16.75, battlesuit: 16.4 } as const;
type Figure = keyof typeof HEIGHTS;

/** Every vertex of a node's mesh, in world space (the nodes carry no transform). */
function vertices(doc: Document, name: string): number[][] {
	const node = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === name);
	expect(node, name).toBeDefined();
	expect(node!.getMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
	const out: number[][] = [];
	for (const p of node!.getMesh()!.listPrimitives()) {
		const a = p.getAttribute('POSITION')!;
		for (let i = 0; i < a.getCount(); i++) out.push(a.getElement(i, []));
	}
	return out;
}

function shape(v: number[][]) {
	const min = [0, 1, 2].map((k) => Math.min(...v.map((p) => p[k]!)));
	const max = [0, 1, 2].map((k) => Math.max(...v.map((p) => p[k]!)));
	const h = max[1]! - min[1]!;
	const feet = v.filter((p) => p[1]! < min[1]! + 0.12 * h);
	const mid = (k: number, set: number[][]) =>
		(Math.min(...set.map((p) => p[k]!)) + Math.max(...set.map((p) => p[k]!))) / 2;
	const body = v.filter((p) => p[1]! > min[1]! + 0.4 * h && p[1]! < min[1]! + 0.7 * h);
	return {
		min,
		max,
		height: h,
		feet: [mid(0, feet), mid(2, feet)],
		/** Mean depth of the body (40-70% up): above 0, it stands forward of the feet. */
		bodyZ: body.reduce((n, p) => n + p[2]!, 0) / body.length
	};
}

function checkFigure(name: Figure, v: number[][]) {
	const s = shape(v);
	expect(s.min[1], name).toBeCloseTo(0, 3);
	expect(s.height, name).toBeCloseTo(HEIGHTS[name], 2);
	// The origin between the feet, to a few centimetres.
	expect(Math.abs(s.feet[0]!), name).toBeLessThan(0.05);
	expect(Math.abs(s.feet[1]!), name).toBeLessThan(0.05);
	// Facing +z: each figure's body, its guns and hands, stand forward of its
	// feet (turned about, the mean is as far behind), and the Glaug's cannon
	// reaches far ahead.
	expect(s.bodyZ, name).toBeGreaterThan(0.5);
	if (name === 'glaug') expect(s.max[2]!, name).toBeGreaterThan(-s.min[2]! * 2);
}

describe('the SD Macross figures (#436), loaded', () => {
	it('stand on their feet at the origin, facing +z, at full size: the sources', async () => {
		const io = await createIO();
		for (const name of Object.keys(HEIGHTS) as Figure[]) {
			const doc = await io.read(join(REPO_ROOT, 'assets/source/sd_macross', `${name}.glb`));
			expect(doc.getRoot().listTextures()).toHaveLength(0);
			checkFigure(name, vertices(doc, name));
		}
	});

	it('and the baked kit the game loads', async () => {
		const io = (await createIO()).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const doc = await io.read(join(REPO_ROOT, 'public/assets', KITS_DIR, 'sd_macross', KIT_FILE));
		const scene = doc.getRoot().listScenes()[0]!;
		expect(scene.listChildren().map((n) => n.getName())).toEqual([
			'regult',
			'glaug',
			'miriya',
			'battlesuit'
		]);
		for (const name of Object.keys(HEIGHTS) as Figure[]) checkFigure(name, vertices(doc, name));
	});
});
