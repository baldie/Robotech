// normaliseScale over the real sources, which live in Git LFS, so this runs in
// the asset tier, not the edit loop (#814). The unit cases are in scale.test.ts.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NodeIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { MODELS } from './config';
import { measureLongestAxis, normaliseScale } from './scale';
import { createIO } from './run';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('normaliseScale', () => {
	it('leaves the Veritech correctly tiny against the SDF-1', async () => {
		const io: NodeIO = await createIO();
		const lengths = new Map(MODELS.map((m) => [m.id, m.realWorldLength]));
		const measured: number[] = [];
		for (const id of ['veritech', 'sdf1']) {
			const doc = await io.read(join(REPO_ROOT, 'assets/source', id, 'scene.gltf'));
			await normaliseScale(doc, lengths.get(id)!);
			measured.push(measureLongestAxis(doc));
		}
		const ratio = measured[1]! / measured[0]!;
		expect(ratio).toBeCloseTo(1210 / 14.23, 0);
		expect(ratio).toBeGreaterThan(80);
		expect(ratio).toBeLessThan(90);
	});
});
