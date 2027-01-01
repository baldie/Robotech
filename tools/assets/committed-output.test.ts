import { access, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DECODER_DIR, decoderUrls } from './decoders';
import type { ManifestEntry } from './manifest';
import { DECODER_BASE, DECODER_URLS } from '../../src/render/decoders';
import { readFileSync } from 'node:fs';
import { GAME_VARIANT, LOADED_MODELS } from '../../src/render/gameAssets';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

/**
 * The committed manifest, so this reads the set the game actually serves rather
 * than a list written out here that could fall behind it.
 */
async function manifest(): Promise<ManifestEntry[]> {
	const text = await readFile(join(REPO_ROOT, 'public/assets/manifest.json'), 'utf8');
	return JSON.parse(text) as ManifestEntry[];
}

/**
 * `skins` straight out of the glTF JSON rather than through `@gltf-transform`.
 * A skin is a JSON-level fact, and the hero slice is Draco-compressed — reading
 * it with the pipeline's `createIO` would need a decoder dependency registered
 * to answer a question the file states outright. A `.glb` (the pilot, #421)
 * carries the same JSON as its first chunk.
 */
async function skinJointCounts(entry: ManifestEntry): Promise<number[]> {
	const files = entry.outputs.filter((name) => name.endsWith('.gltf') || name.endsWith('.glb'));
	// Exactly one model file: a second, or none, would be read as "no skins",
	// which is the silent pass this whole file exists to prevent.
	expect(files).toHaveLength(1);
	const path = join(REPO_ROOT, 'public/assets', entry.id, entry.variant, files[0]!);
	const bytes = await readFile(path);
	const text = files[0]!.endsWith('.glb')
		? bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')
		: bytes.toString('utf8');
	const doc = JSON.parse(text) as { skins?: { joints?: unknown[] }[] };
	return (doc.skins ?? []).map((skin) => (skin.joints ?? []).length);
}

/**
 * A 90-joint skin needs about 360 vertex uniform vectors and WebGL2 guarantees
 * only 256, so a minimum-spec device could draw nothing at all. Babylon keeps
 * bone matrices in a texture by default (`useTextureToStoreBoneMatrices`), but
 * the reason the defect is **dormant** rather than live is that the game loads
 * `slice` variants and the only skinned ones are the pilot's (#421, and David's
 * TRELLIS pilot that replaces it, #649), at 23 joints, and the Cyclone's and
 * its rider's (#3068), at 59 and 22.
 *
 * That is an assumption, not a law, so it is pinned here. What must not happen
 * is that a big skinned `slice` goes by unnoticed, because it moves a dormant
 * adverse-condition defect onto the critical path.
 */
describe('the committed slice variants', () => {
	it('carry no skin big enough to wake it: the pilots at 23 joints, the Cyclone inside the limit (#421, #649, #3068)', async () => {
		// The pilot on foot is skinned on purpose: its joints are posed from the
		// run cycle. 23 joints is about 92 uniform vectors, well inside the 256
		// WebGL2 guarantees, and Babylon keeps them in a texture by default.
		const slices = (await manifest()).filter((entry) => entry.variant === 'slice');
		expect(slices.length).toBeGreaterThan(0);
		const skinned: Record<string, number[]> = {};
		for (const entry of slices) {
			const counts = await skinJointCounts(entry);
			for (const n of counts)
				expect(n, `${entry.id}/slice`).toBeLessThanOrEqual(entry.id === 'cyclone' ? 60 : 32);
			if (counts.length) skinned[`${entry.id}/slice`] = counts;
		}
		// The Cyclone's rigid parts are a joint each, so that it is one draw and
		// not 59 (#3068, #4276). As uniforms that is 240 of the 256 vectors, so it is
		// loaded only where Babylon keeps them in a texture, which every WebGL2
		// device can read (cycloneModel.ts asks for the texture by name).
		expect(skinned).toEqual({
			'pilot/slice': [23],
			'pilot-trellis/slice': [23],
			'earth-pilot/slice': [23],
			'cyclone/slice': [59],
			'earth-rider/slice': [22],
			'invid-scout/slice': [16]
		});
	});

	it('are not the only variants, and the skins are the pilots’, the Cyclone’s, the armoured riders’, the parked Alpha’s and Beta’s one joint, the Invid Scout’s, Shock Trooper’s, Enforcer’s and Soldier’s, the Royal Command Battloid’s, and vermillion/rig', async () => {
		// The other half of the claim. Without it, the test above would also pass
		// on a day when nothing is skinned because nothing is rigged any more, and
		// this guard would be watching nothing.
		const entries = await manifest();
		const skinned: string[] = [];
		for (const entry of entries) {
			if ((await skinJointCounts(entry)).length > 0) skinned.push(`${entry.id}/${entry.variant}`);
		}
		expect(skinned.sort()).toEqual([
			'alpha-fighter/picked',
			'alpha-veritech/picked',
			'armoured-rider/picked',
			'beta-fighter/picked',
			'cyclone/slice',
			'earth-pilot/slice',
			'earth-rider/slice',
			'invid-enforcer/picked',
			'invid-scout/slice',
			'invid-shock-trooper/picked',
			'invid-soldier/picked',
			'pilot-trellis/slice',
			'pilot/slice',
			'rand-cyclone/earth',
			'rook-cyclone/picked',
			'royal-command-battloid/picked',
			'vermillion/rig',
			'vf1j-battloid/picked',
			'vf1j-fighter/picked'
		]);
	});

	it('are what the game loads, so no skinned model reaches a player (issue #6)', async () => {
		// The test above reads the manifest; this one reads what the game
		// actually loads (the scene's models and the mission's intruder). Point
		// any of them at `vermillion/rig` and this goes red. Before relaxing it:
		// a 90-joint skin on a WebGL1 device without vertex texture fetch
		// overflows the bone uniforms; see CutList.md (CPU skinning fallback).
		expect(GAME_VARIANT).toBe('slice');
		const entries = await manifest();
		for (const id of LOADED_MODELS) {
			const entry = entries.find((e) => e.id === id && e.variant === GAME_VARIANT);
			expect(entry, `${id}/${GAME_VARIANT} is in the manifest`).toBeDefined();
			expect(await skinJointCounts(entry!), `${id}/${GAME_VARIANT}`).toEqual([]);
		}
	});

	it('are named only in gameAssets.ts, so the list above is the list the game loads (#103 review)', () => {
		for (const file of ['src/render/scene.ts', 'src/render/mission.ts']) {
			const source = readFileSync(file, 'utf8');
			expect(source, file).not.toMatch(/['"`]\/assets\/[a-z0-9]+\//);
			expect(source, file).not.toMatch(/['"](vermillion|sdf1|meltrandi|veritech)['"]/);
		}
	});

	it('leave vermillion/rig as the only thing that would trip the uniform limit', async () => {
		const rig = (await manifest()).find((e) => e.id === 'vermillion' && e.variant === 'rig');
		expect(rig).toBeDefined();
		// 90 joints, the number on the board card and in the `skin-joints` warn
		// that `npm run assets` still prints. One warn, one variant.
		expect(await skinJointCounts(rig!)).toEqual([90]);
	});

	it('bind that 90-joint skin to one 24-vertex cube, not to the visible mech', async () => {
		// Measured for issue #6: the rig's visible parts are 200 rigid meshes moved
		// by their nodes; the one skinned mesh is a 3.4 cm export leftover. So even
		// where its bone uniforms overflow, a player loses nothing they could see.
		// A re-export that skins the airframe itself turns this red, and makes the
		// 90-bone budget matter for real.
		const path = join(REPO_ROOT, 'public/assets/vermillion/rig/scene.gltf');
		const doc = JSON.parse(await readFile(path, 'utf8')) as {
			nodes: { skin?: number; mesh?: number }[];
			meshes: { primitives: { attributes: { POSITION: number } }[] }[];
			accessors: { count: number }[];
		};
		const skinnedVertices = doc.nodes
			.filter((node) => node.skin !== undefined && node.mesh !== undefined)
			.flatMap((node) => doc.meshes[node.mesh!]!.primitives)
			.map((primitive) => doc.accessors[primitive.attributes.POSITION]!.count);
		expect(skinnedVertices).toEqual([24]);
	});
});

/**
 * Board card `task-1796451762198-7`. `src/` must not import from `tools/`, so
 * `src/render/decoders.ts` spells the decoder urls out and `tools/assets/
 * decoders.ts` spells the filenames out again for the copy step. Two statements
 * of the same four filenames drift silently: `copyBrowserDecoders` would throw
 * if Babylon renamed a file, while the game's hardcoded path would quietly 404
 * and show no mech. This is the join between them.
 */
describe('the decoder urls the game configures', () => {
	it('are the urls the pipeline copies the files to', () => {
		expect(DECODER_BASE).toBe(`/${DECODER_DIR}`);
		expect(DECODER_URLS.draco).toEqual(decoderUrls().draco);
		expect(DECODER_URLS.meshopt).toEqual(decoderUrls().meshopt);
	});

	it('each name a file that is committed under public/decoders', async () => {
		const urls = [
			DECODER_URLS.draco.wasmUrl,
			DECODER_URLS.draco.wasmBinaryUrl,
			DECODER_URLS.draco.fallbackUrl,
			DECODER_URLS.meshopt.url
		];
		expect(urls).toHaveLength(4);
		for (const url of urls) {
			// Served from the site root, so public/ + the url is the file on disk.
			await expect(access(join(REPO_ROOT, 'public', url)), url).resolves.toBeUndefined();
		}
	});

	it('name no cdn', () => {
		expect(JSON.stringify(DECODER_URLS)).not.toContain('babylonjs.com');
	});
});

/**
 * The SDF-1's window lights (#144, review of #149). 1007, 1008 and 1016 carry
 * an emissive factor of 1 and an emissive map that is black but for the cyan
 * bridge and sensor windows. Without the map the factor lights the whole
 * part, and the old hull's applyHull (render/hull, retired in #717) zeroed it,
 * so the windows went dark too. The game no longer loads this slice.
 */
describe('the committed sdf1 slice', () => {
	it('keeps the emissive maps that light the windows', async () => {
		const path = join(REPO_ROOT, 'public/assets/sdf1/slice/scene.gltf');
		const doc = JSON.parse(await readFile(path, 'utf8')) as {
			materials: { name?: string; emissiveTexture?: { index: number } }[];
		};
		for (const name of ['1007', '1008', '1016']) {
			const material = doc.materials.find((m) => m.name === name);
			expect(material?.emissiveTexture, name).toBeDefined();
		}
	});

	/**
	 * #169: the bridge tower (1016) shipped as BLEND for the glass strip in its
	 * albedo's alpha. Babylon draws a blended mesh without writing depth, so the
	 * tower's inner faces drew over its outer walls: the hull read as hollow,
	 * with the glass's light-blue triangles showing through. Drawn opaque, the
	 * glass is a lit window.
	 */
	it('blends no material, so every part writes depth', async () => {
		const path = join(REPO_ROOT, 'public/assets/sdf1/slice/scene.gltf');
		const doc = JSON.parse(await readFile(path, 'utf8')) as {
			materials: { name?: string; alphaMode?: string }[];
		};
		const translucent = doc.materials.filter((m) => (m.alphaMode ?? 'OPAQUE') !== 'OPAQUE');
		expect(translucent.map((m) => m.name)).toEqual([]);
	});
});

/**
 * #177, the same fault as #169 on the player's own fighter. The VF-1 source
 * ships its insignia decals (housing2.004_5, _7, _10, _14) as double-sided
 * BLEND. Their alpha is a real cut-out, so they are masked rather than made
 * opaque; masked, they write depth and cannot draw over themselves.
 *
 * The one material allowed to blend is Window.008, the canopy: it is glass,
 * transmissive by design, and src/render/canopy.ts depends on it.
 */
describe.each(['slice', 'rig'])('the committed vermillion %s', (variant) => {
	const read = async () => {
		const path = join(REPO_ROOT, 'public/assets/vermillion', variant, 'scene.gltf');
		return JSON.parse(await readFile(path, 'utf8')) as {
			materials: { name?: string; alphaMode?: string; alphaCutoff?: number }[];
		};
	};

	it('blends only the canopy, so every other part writes depth', async () => {
		const doc = await read();
		const blended = doc.materials.filter((m) => m.alphaMode === 'BLEND').map((m) => m.name);
		expect(blended).toEqual(['Window.008']);
	});

	it('masks the insignia decals at 0.5, keeping their cut-outs', async () => {
		const doc = await read();
		const masked = doc.materials
			.filter((m) => m.alphaMode === 'MASK')
			.map((m) => [m.name, m.alphaCutoff ?? 0.5]);
		expect(masked).toEqual([
			['housing2.004_5', 0.5],
			['housing2.004_7', 0.5],
			['housing2.004_10', 0.5],
			['housing2.004_14', 0.5]
		]);
	});
});
