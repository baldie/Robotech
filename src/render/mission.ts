import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { INTRUDER_MODEL, modelRoot } from './gameAssets';
import { Color3, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../core/flight/model';
import { SDF1_BREACH } from '../core/mission/breach';
import type { MissionState } from '../core/mission/sequencer';
import type { Projected } from '../ui/hud/targetMarker';
import { WORLD_GROUP } from './groups';
import { QUADRONO_NOZZLES } from '../core/exhaust/nozzles';
import type { Exhaust } from './exhaust';

/** What the beat sequencer puts in the world: the intruder and the breach. */
export interface MissionView {
	/** Pose the intruder between two sim steps. */
	update(previous: MissionState, current: MissionState, alpha: number): void;
	/** Where the HUD marker should point, projected with the last rendered camera. */
	markerTarget(state: MissionState): Projected | null;
	/** Settles once the intruder model has loaded and its shaders compiled. Loading starts on the first update. */
	readonly loaded: Promise<void>;
}

/*
 * Taste call: how the Queadluun-Rau flies. The model stands upright (its
 * 16.75 m is standing height) and already faces +Z as loaded, the direction
 * of travel (checked by rendering it from both ends). It is pitched forward so it flies
 * chest-down on its back thrusters rather than gliding along standing up.
 */
const INTRUDER_PITCH = (70 * Math.PI) / 180;

export interface MissionViewOptions {
	/** Gives the intruder its thrusters (#78); omitted, it flies without them. */
	readonly exhaust?: Exhaust;
	/** Hears of the intruder's meshes when they load, to light and shadow them (#77). */
	readonly onMeshes?: (meshes: readonly AbstractMesh[]) => void;
}

export function createMissionView(
	scene: Scene,
	{ exhaust, onMeshes }: MissionViewOptions = {}
): MissionView {
	const pivot = new TransformNode('Intruder pivot', scene);
	pivot.rotationQuaternion = Quaternion.Identity();
	const align = new TransformNode('Intruder alignment', scene);
	align.parent = pivot;
	align.rotation.x = INTRUDER_PITCH;
	pivot.setEnabled(false);
	// Built now, not on load: it does not depend on the model, and the pivot
	// hides it until the intruder shows.
	const burner =
		exhaust?.look && exhaust.craft('Intruder', align, QUADRONO_NOZZLES, exhaust.look.quadrono);
	// The Queadluun-Rau, processed into public/assets as INTRUDER_MODEL (Canon.md).
	// It is not needed until contact, so it stays out of the initial download:
	// 3.1 MB that would otherwise sit between the click and the first frame.
	// Until it arrives the pivot still moves, so the HUD marker still works.
	let startLoad: () => void = () => undefined;
	const loaded = new Promise<void>((resolve, reject) => {
		startLoad = () => {
			startLoad = () => undefined;
			ImportMeshAsync(`${modelRoot(INTRUDER_MODEL)}scene.gltf`, scene).then((result) => {
				result.meshes[0]!.parent = align;
				for (const mesh of result.meshes) mesh.renderingGroupId = WORLD_GROUP;
				onMeshes?.(result.meshes);
				// Compile its shaders now, while it is still hidden, so the first
				// frame of contact does not stall on them (#56 review). Babylon
				// caches the compiled effects, so the real draw reuses them.
				const compiling = result.meshes.flatMap((mesh) =>
					mesh.material ? [mesh.material.forceCompilationAsync(mesh).catch(() => undefined)] : []
				);
				// The plume's shader too: it was built hidden with the pivot.
				if (burner) compiling.push(burner.compiled);
				void Promise.all(compiling).then(() => resolve());
			}, reject);
		};
	});

	// A failed load must not surface as an unhandled rejection (a page error that
	// fails the release boot check). The marker still tracks the pivot without it.
	loaded.catch((error: unknown) => {
		console.warn('The Queadluun-Rau did not load; the HUD marker still tracks it.', error);
	});

	// Beat 7: "a dark plane on the hull with a trigger volume". The trigger is
	// core (crossedPortal); this is only what the player sees.
	const { center, normal, halfWidth, halfHeight } = SDF1_BREACH;
	const portal = CreatePlane(
		'Breach',
		{ width: halfWidth * 2, height: halfHeight * 2, sideOrientation: Mesh.DOUBLESIDE },
		scene
	);
	portal.position.set(center.x, center.y, center.z);
	portal.renderingGroupId = WORLD_GROUP;
	// A plane faces -Z; turn it to face along the outward normal.
	portal.rotation.y = Math.atan2(-normal.x, -normal.z);
	const dark = new StandardMaterial('Breach dark', scene);
	dark.disableLighting = true;
	dark.diffuseColor = Color3.Black();
	dark.specularColor = Color3.Black();
	dark.emissiveColor = Color3.FromHexString('#020407');
	portal.material = dark;

	const world = new Vector3();
	const out = new Vector3();
	function project(p: Vec3): Projected {
		world.set(p.x, p.y, p.z);
		Vector3.TransformCoordinatesToRef(world, scene.getViewMatrix(), out);
		const behind = out.z <= 0;
		Vector3.TransformCoordinatesToRef(world, scene.getTransformMatrix(), out);
		return { x: out.x, y: out.y, behind };
	}

	return {
		loaded,
		update(previous, current, alpha) {
			startLoad();
			const now = current.intruder;
			pivot.setEnabled(!!now?.visible);
			if (!now?.visible) return;
			const before = previous.intruder?.position ?? now.position;
			pivot.position.set(
				before.x + (now.position.x - before.x) * alpha,
				before.y + (now.position.y - before.y) * alpha,
				before.z + (now.position.z - before.z) * alpha
			);
			// Full thrust while it flies its route; a low burn while it waits.
			const moving = current.travelled !== previous.travelled;
			if (burner) burner.drive(moving ? 0.75 : 0.2, scene.getEngine().getDeltaTime());
			const q = now.orientation;
			pivot.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
		},
		markerTarget(state) {
			if (state.phase === 'entry') return project(center);
			if (state.phase !== 'contact' && state.phase !== 'chase') return null;
			return project(pivot.position);
		}
	};
}
