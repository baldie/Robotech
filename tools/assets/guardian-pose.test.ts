import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { defaultGuardianTuning } from '../../src/core/guardian/guardian';
import { GUARDIAN_CLIP } from '../../src/render/transform';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

/** Poses every channel of the clip at key `k` (the last if null). */
function poseAt(doc: Document, k: number | null) {
	const clip = doc
		.getRoot()
		.listAnimations()
		.find((a) => a.getName() === GUARDIAN_CLIP)!;
	for (const channel of clip.listChannels()) {
		const sampler = channel.getSampler()!;
		const size = channel.getTargetPath() === 'rotation' ? 4 : 3;
		const i = k ?? sampler.getInput()!.getCount() - 1;
		const v = Array.from(
			sampler
				.getOutput()!
				.getArray()!
				.slice(i * size, i * size + size)
		);
		const node = channel.getTargetNode()!;
		if (size === 4) node.setRotation(v as [number, number, number, number]);
		else node.setTranslation(v as [number, number, number]);
	}
}

/** The model's lowest point, in the frame the game flies it in (y up, metres). */
function lowest(doc: Document): number {
	let low = Infinity;
	const e = [0, 0, 0];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const position = prim.getAttribute('POSITION')!;
			for (let i = 0; i < position.getCount(); i++) {
				position.getElement(i, e);
				low = Math.min(low, m[1] * e[0]! + m[5] * e[1]! + m[9] * e[2]! + m[13]);
			}
		}
	}
	return low;
}

/**
 * Guardian (#218) stands with its pivot `footHeight` above the street, so that
 * figure has to be the committed asset's: a re-cut clip or a rescaled model
 * that moved the soles would otherwise sink it into the road or float it.
 */
// And its lite form (#258), which a low-power device loads instead: same pivots, same clip.
describe.each(['guardian', 'guardian-lite'])('the committed vermillion %s', (variant) => {
	it('stands on its soles at the core tuning footHeight, and starts as the authored fighter', async () => {
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		const doc = await io.read(join(REPO_ROOT, 'public/assets/vermillion', variant, 'scene.gltf'));
		poseAt(doc, 0);
		// The fighter is 14.23 m long and lies about 5.2 m deep, centred.
		expect(lowest(doc)).toBeCloseTo(-2.59, 1);
		poseAt(doc, null);
		expect(-lowest(doc)).toBeCloseTo(defaultGuardianTuning.footHeight, 1);
	}, 30_000);
});
