// The GU-11's spent brass as drawn (#2310): every casing in core/gun/casings'
// pools, one thin instance each on a six-sided brass prism. One draw call
// however many fly or lie; the matrices are rewritten in place each frame and
// nothing is allocated per casing. A fading casing shrinks away.
//
// Standing, opaque things cast (#1650): the one mesh goes to `castShadow`.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { CASING, casingScale, type CasingPool } from '../core/gun/casings';
import { WORLD_GROUP } from './groups';
import { castShadow } from './shadowPolicy';

/** The look (a guess, not yet seen by David): polished brass, a touch of shine. */
export const CASING_LOOK = {
	brass: [0.83, 0.62, 0.24],
	shine: [0.55, 0.45, 0.25],
	/** Lit a little from within so it reads in the street's shade. */
	glow: [0.16, 0.11, 0.03]
} as const;

export interface CasingView {
	/** Draws the pools as they are now, all in the one draw call: this player's, and the others' (#3007). */
	draw(...pools: readonly CasingPool[]): void;
	dispose(): void;
}

export function createCasingView(scene: Scene, slots: number): CasingView {
	const mesh = CreateCylinder(
		'gun brass',
		{
			height: CASING.length,
			diameterTop: CASING.radius * 1.7,
			diameterBottom: CASING.radius * 2,
			tessellation: 6
		},
		scene
	);
	// Its long axis lies along z, so yaw turns it on plan and pitch tumbles it end over end.
	mesh.rotation.x = Math.PI / 2;
	mesh.bakeCurrentTransformIntoVertices();
	mesh.convertToFlatShadedMesh();
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	const material = new StandardMaterial('gun brass', scene);
	material.diffuseColor = new Color3(...CASING_LOOK.brass);
	material.specularColor = new Color3(...CASING_LOOK.shine);
	material.specularPower = 24;
	material.emissiveColor = new Color3(...CASING_LOOK.glow);
	mesh.material = material;

	let buffer = new Float32Array(slots * 16);
	mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
	mesh.thinInstanceCount = 0;
	// With no thin instances Babylon draws the mesh itself, one casing at the world's origin (#2493).
	mesh.isVisible = false;
	castShadow(scene, [mesh]);

	const scale = new Vector3();
	const turn = new Quaternion();
	const at = new Vector3();
	const m = new Matrix();
	let shown = 0;

	return {
		draw(...pools) {
			// Another player's pile (#3007): room for all of it, kept from then on.
			const most = pools.reduce((sum, pool) => sum + pool.casings.length, 0);
			if (most > buffer.length / 16) {
				buffer = new Float32Array(most * 16);
				mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
			}
			let n = 0;
			for (const pool of pools)
				for (const c of pool.casings) {
					if (!c.live) continue;
					const s = casingScale(c);
					scale.set(s, s, s);
					// Roll turns it about its long axis as it rolls along the floor (#4491).
					Quaternion.RotationYawPitchRollToRef(c.yaw, c.pitch, c.roll, turn);
					at.set(c.x, c.y, c.z);
					Matrix.ComposeToRef(scale, turn, at, m);
					m.copyToArray(buffer, n * 16);
					n++;
				}
			if (n === 0 && shown === 0) {
				mesh.thinInstanceCount = 0;
				return;
			}
			shown = n;
			mesh.thinInstanceCount = n;
			mesh.isVisible = n > 0;
			mesh.thinInstanceBufferUpdated('matrix');
			// The shadow rig picks casters by their bounds: they follow the brass.
			if (n) mesh.thinInstanceRefreshBoundingInfo(false);
		},
		dispose() {
			mesh.dispose(false, true);
		}
	};
}
