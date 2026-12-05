import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, Logger } from '@gltf-transform/core';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createIO } from './run';
import { checkLoadsInBabylon } from './sanity';
import { compressGeometry } from './stages';

/**
 * Whether the next read of the Draco wasm fails. `configureDecoders` resolves
 * two deep subpaths inside `draco3dgltf` and then reads one of them, and that is
 * the only fallible step in the whole decoder configuration — the realistic way
 * for it to break is the package publishing an `exports` map, which would make
 * `require.resolve` throw at the same point in the same sequence. Failing the
 * read stands in for that.
 */
const state = vi.hoisted(() => ({ wasmUnreadable: false }));

vi.mock('node:fs/promises', async (importOriginal) => {
	const actual = await importOriginal<typeof import('node:fs/promises')>();
	return {
		...actual,
		readFile: async (...args: Parameters<typeof actual.readFile>) => {
			if (state.wasmUnreadable) throw new Error('simulated: the Draco wasm could not be read');
			return await actual.readFile(...args);
		}
	};
});

const made: string[] = [];
afterAll(async () => {
	await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
});

/** A Draco-compressed quad, written as glTF + .bin by the pipeline's own io. */
async function dracoFixture(): Promise<string> {
	const doc = new Document();
	doc.setLogger(new Logger(Logger.Verbosity.ERROR));
	const buffer = doc.createBuffer();
	const position = doc
		.createAccessor()
		.setType('VEC3')
		.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))
		.setBuffer(buffer);
	const indices = doc
		.createAccessor()
		.setArray(new Uint32Array([0, 1, 2, 0, 2, 3]))
		.setBuffer(buffer);
	const primitive = doc.createPrimitive().setAttribute('POSITION', position).setIndices(indices);
	doc
		.createScene()
		.addChild(doc.createNode('quad').setMesh(doc.createMesh('quad').addPrimitive(primitive)));
	await compressGeometry(doc, 'draco');
	const dir = await mkdtemp(join(tmpdir(), 'babylon-memo-'));
	made.push(dir);
	const file = join(dir, 'scene.gltf');
	await (await createIO()).write(file, doc);
	return file;
}

/**
 * This is the only test in this file on purpose. It depends on being the first
 * thing in its module to touch Babylon's decoder statics: once a successful
 * configuration has been installed, a surviving memo is indistinguishable from a
 * cleared one, because the state it would early-return into is a working one.
 * Vitest isolates modules per file, so a file of its own is what guarantees that.
 */
describe('the decoder configuration memo', () => {
	it('does not record a configuration that failed, so the next load re-attempts it', async () => {
		const file = await dracoFixture();

		state.wasmUnreadable = true;
		const first = await checkLoadsInBabylon(file);
		expect(first).toHaveLength(1);
		expect(first[0]!.severity).toBe('fail');
		expect(first[0]!.detail).toContain('simulated');

		// The defect this pins is the memo surviving that failure. If it did, this
		// call would early-return into a Babylon still holding its
		// cdn.babylonjs.com decoder defaults with the refusal guard uninstalled,
		// and fail naming that url — on a fresh clone with no network, every
		// remaining variant of the run with it.
		state.wasmUnreadable = false;
		expect(await checkLoadsInBabylon(file)).toEqual([]);
	});
});
