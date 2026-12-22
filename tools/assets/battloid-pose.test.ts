import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { defaultBattloidTuning, defaultGuardianTuning } from '../../src/core/guardian/mode';
import { BATTLOID_CLIP, BATTLOID_MARKS } from '../../src/render/transformMarks';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

/** Poses every channel of the clip at the key nearest `seconds`. */
function poseAt(doc: Document, seconds: number) {
	const clip = doc
		.getRoot()
		.listAnimations()
		.find((a) => a.getName() === BATTLOID_CLIP)!;
	for (const channel of clip.listChannels()) {
		const sampler = channel.getSampler()!;
		const size = channel.getTargetPath() === 'rotation' ? 4 : 3;
		const input = sampler.getInput()!.getArray()!;
		let k = 0;
		for (let i = 0; i < input.length; i++) {
			if (Math.abs(input[i]! - seconds) < Math.abs(input[k]! - seconds)) k = i;
		}
		const v = Array.from(
			sampler
				.getOutput()!
				.getArray()!
				.slice(k * size, k * size + size)
		);
		const node = channel.getTargetNode()!;
		if (size === 4) node.setRotation(v as [number, number, number, number]);
		else node.setTranslation(v as [number, number, number]);
	}
}

/** The model's lowest and highest points, in the frame the game flies it in (y up, metres). */
function span(doc: Document): { low: number; high: number } {
	let low = Infinity;
	let high = -Infinity;
	const e = [0, 0, 0];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const position = prim.getAttribute('POSITION')!;
			for (let i = 0; i < position.getCount(); i++) {
				position.getElement(i, e);
				const y = m[1] * e[0]! + m[5] * e[1]! + m[9] * e[2]! + m[13];
				low = Math.min(low, y);
				high = Math.max(high, y);
			}
		}
	}
	return { low, high };
}

/**
 * Battloid (#219) reads where Guardian ends and where it stands up from
 * `BATTLOID_MARKS`, and stands with its pivot `footHeight` above the street,
 * so both have to be the committed asset's.
 */
// And its lite form (#258), which a low-power device loads instead: same pivots, same clip.
describe.each(['battloid', 'battloid-lite'])('the committed vermillion %s', (variant) => {
	it('is the fighter at 0, Guardian at its marks, and Battloid at the end, on core footHeights', async () => {
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		const doc = await io.read(join(REPO_ROOT, 'public/assets/vermillion', variant, 'scene.gltf'));
		poseAt(doc, 0);
		expect(span(doc).low).toBeCloseTo(-2.59, 1);
		poseAt(doc, BATTLOID_MARKS.guardian);
		expect(-span(doc).low).toBeCloseTo(defaultGuardianTuning.footHeight, 1);
		poseAt(doc, BATTLOID_MARKS.stand);
		expect(-span(doc).low).toBeCloseTo(defaultGuardianTuning.footHeight, 1);
		poseAt(doc, BATTLOID_MARKS.battloid);
		const robot = span(doc);
		expect(-robot.low).toBeCloseTo(defaultBattloidTuning.footHeight, 1);
		// Upright: about 14 m from sole to the top of the head (Canon.md).
		expect(robot.high - robot.low).toBeGreaterThan(13);
		expect(robot.high - robot.low).toBeLessThan(15);
	}, 30_000);
});
