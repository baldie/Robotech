import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { registeredGLTFExtensions } from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry.js';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unseal } from '../core/sealed';
import './gltf';

const filesIn = (dir: string, match: RegExp): string[] =>
	readdirSync(dir, { recursive: true, encoding: 'utf8' })
		.filter((f) => match.test(f))
		.map((f) => join(dir, f));

type Extensions = { extensionsUsed?: string[] };

function glbJson(glb: Uint8Array): Extensions {
	const bytes = Buffer.from(glb);
	return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as Extensions;
}

/** Every model the game ships, sealed ones opened, with the extensions it uses. */
async function shipped(): Promise<{ file: string; used: string[] }[]> {
	const plain = filesIn('public', /\.(gltf|glb)$/).map((file) => {
		const bytes = readFileSync(file);
		const json = file.endsWith('.glb')
			? glbJson(bytes)
			: (JSON.parse(bytes.toString('utf8')) as Extensions);
		return { file, used: json.extensionsUsed ?? [] };
	});
	const sealed = filesIn('public/assets/sealed', /model\.bin$/).map(async (file) => {
		const glb = await unseal(new Uint8Array(readFileSync(file)), basename(dirname(file)));
		return { file, used: glbJson(glb).extensionsUsed ?? [] };
	});
	return [...plain, ...(await Promise.all(sealed))];
}

describe('the glTF loader (#3108)', () => {
	it('knows every extension a shipped model uses', async () => {
		const models = await shipped();
		expect(models.filter((m) => m.file.includes('sealed')).length).toBeGreaterThan(20);
		expect(models.length).toBeGreaterThan(50);
		const missing = models.flatMap(({ file, used }) =>
			used.filter((e) => !registeredGLTFExtensions.has(e)).map((e) => `${file}: ${e}`)
		);
		expect(missing).toEqual([]);
	});

	it('still brings the thin instances the views draw with', () => {
		expect(Mesh.prototype.thinInstanceSetBuffer).toBeTypeOf('function');
	});

	it('is the only way the game loads glTF, so the full index stays out of the first visit', () => {
		const direct = filesIn('src', /\.ts$/)
			.filter((f) => !f.endsWith('.test.ts') && basename(f) !== 'gltf.ts')
			.filter((f) => /['"]@babylonjs\/loaders/.test(readFileSync(f, 'utf8')));
		expect(direct).toEqual([]);
	});
});
