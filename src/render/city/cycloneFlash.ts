// What draws the Cyclone's change (#3428) in one draw a model: each model's faces are put in
// the order its parts lock on (./cycloneSwap `LOCK_ORDER`), so what shows of it is one run of
// them; and each corner says which part it is on, for the flash as that part locks.
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { LOCK_ORDER, type Lock } from './cycloneSwap';

const NAME = 'CycloneFlash';
const KIND = 'cycloneLock';
/** The flash's own colour as it is seen, and how much of the paint it covers (taste: colour-lighting, the mock-up's). */
export const FLASH_LOOK = { colour: [0.86, 0.97, 1], most: 0.85 } as const;

class CycloneFlashDefines extends MaterialDefines {
	CYCLONEFLASH = false;
}

export class CycloneFlashPlugin extends MaterialPluginBase {
	/** Which part flashes, by its place in `LOCK_ORDER`, and how brightly: 0 is out. */
	part = 0;
	glow = 0;

	constructor(material: Material) {
		// Over the cel bands' light, under the haze (330).
		super(material, NAME, 325, { CYCLONEFLASH: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CycloneFlashDefines, _: Scene, mesh: AbstractMesh): void {
		defines.CYCLONEFLASH = mesh.isVerticesDataPresent(KIND);
	}

	override getClassName(): string {
		return 'CycloneFlashPlugin';
	}

	override getAttributes(attributes: string[], _: Scene, mesh: AbstractMesh): void {
		if (mesh.isVerticesDataPresent(KIND)) attributes.push(KIND);
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'cycloneFlash', size: 2, type: 'vec2' }],
			fragment: '#ifdef CYCLONEFLASH\nuniform vec2 cycloneFlash;\n#endif'
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		uniformBuffer.updateFloat2('cycloneFlash', this.part, this.glow * FLASH_LOOK.most);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType === 'vertex')
			return {
				CUSTOM_VERTEX_DEFINITIONS: `
#ifdef CYCLONEFLASH
attribute float ${KIND};
varying float vCycloneLock;
#endif
`,
				CUSTOM_VERTEX_MAIN_END: `
#ifdef CYCLONEFLASH
	vCycloneLock = ${KIND};
#endif
`
			};
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef CYCLONEFLASH
varying float vCycloneLock;
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef CYCLONEFLASH
	if (abs(vCycloneLock - cycloneFlash.x) < 0.5)
		finalColor.rgb = mix(finalColor.rgb, vec3(${FLASH_LOOK.colour.map((c) => c.toFixed(2)).join(', ')}), cycloneFlash.y);
#endif
`
		};
	}
}

/** Its material's flash, once however many share it. */
export function flashOf(material: Material): CycloneFlashPlugin {
	const has = material.pluginManager?.getPlugin(NAME) as CycloneFlashPlugin | null | undefined;
	return has ?? new CycloneFlashPlugin(material);
}

/** What locks on with no part (#4276): the exhaust pipes, there all through the change. */
export const APART = 'apart';
/** ...and what goes with its rider (#4277): the boots, there all through it too, but not on a bike with nobody on it. */
export const WORN = 'worn';
const APART_ORDER = -2;
const WORN_ORDER = -1;

/** Where each part's faces start in a mesh's indices, and, last, where they end. Before the first are those `APART`, then from `worn` those `WORN`. */
export type LockRuns = readonly number[] & { readonly worn: number };
const sorted = new WeakMap<Geometry, LockRuns>();

/** Puts `mesh`'s faces in the order their parts lock on: `lockOf` a joint's name. Once for all that share its geometry. */
export function inLockOrder(
	mesh: Mesh,
	lockOf: (joint: string) => Lock | typeof APART | typeof WORN | null
): LockRuns {
	const geometry = mesh.geometry!;
	const known = sorted.get(geometry);
	if (known) return known;
	// A corner names its bone by `getIndex`, which is not its place in the list.
	const orders: number[] = [];
	for (const b of mesh.skeleton!.bones) {
		const lock = lockOf(b.getTransformNode()?.name ?? b.name);
		orders[b.getIndex()] =
			lock === APART
				? APART_ORDER
				: lock === WORN
					? WORN_ORDER
					: lock
						? LOCK_ORDER.indexOf(lock)
						: 0;
	}
	const joints = mesh.getVerticesData('matricesIndices')!;
	const weights = mesh.getVerticesData('matricesWeights')!;
	const corners = Float32Array.from({ length: joints.length / 4 }, (_, v) => {
		let most = 0;
		for (let k = 1; k < 4; k++) if (weights[v * 4 + k]! > weights[v * 4 + most]!) most = k;
		return orders[joints[v * 4 + most]!] ?? 0;
	});
	const apart: number[] = [];
	const worn: number[] = [];
	const faces: number[][] = LOCK_ORDER.map(() => []);
	const indices = mesh.getIndices()!;
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
		const [p, q, r] = [corners[a]!, corners[b]!, corners[c]!];
		// Two of three say; else the first to go.
		const lock = p === q || p === r ? p : q === r ? q : Math.min(p, q, r);
		(lock === APART_ORDER ? apart : lock === WORN_ORDER ? worn : faces[lock]!).push(a, b, c);
	}
	const starts = [apart.length + worn.length];
	for (const f of faces) starts.push(starts[starts.length - 1]! + f.length);
	const runs: LockRuns = Object.assign(starts, { worn: apart.length });
	mesh.setIndices([apart, worn, ...faces].flat(), mesh.getTotalVertices());
	mesh.setVerticesData(KIND, corners, false, 1);
	sorted.set(geometry, runs);
	return runs;
}

/** Draws `mesh`'s parts `from` up to `to` of `LOCK_ORDER`, and nothing for none; from `APART`, what is that as well, and up to `WORN`, only that. */
export function showParts(
	mesh: AbstractMesh,
	runs: LockRuns,
	from: number | typeof APART,
	to: number | typeof WORN
): void {
	const [start, end] = [from === APART ? 0 : runs[from]!, to === WORN ? runs.worn : runs[to]!];
	const sub = mesh.subMeshes[0]!;
	sub.indexStart = start;
	sub.indexCount = end - start;
	mesh.setEnabled(end > start);
}
