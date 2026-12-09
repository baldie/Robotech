// The pilot on foot (#222): an invented, low-poly stand-in, not a canon
// character (Canon.md). A flight suit in off-white with navy panels, a white
// helmet with an orange stripe and a dark visor, dark boots and gloves, a
// small life-support pack: about 1.75 m, human scale beside a 14 m Battloid.
// Drawn in the city's own cel shader (bands, haze, ink round every face), so
// it sits in Macross City as its buildings do.
//
// Five meshes on one pivot: the body, and each leg and arm swinging about its
// hip or shoulder with the run cycle (core/onfoot/pilot `stride`, `gait`).
import { Quaternion } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { cityMaterial, toMesh } from './index';
import { Geo, P, rgb, type FaceStyle, type RGB } from './geometry';
import type { CityLook } from './looks';

const SUIT = rgb('#ece9de');
const PANEL = rgb('#2f4a7c');
const ACCENT = rgb('#e2782c');
const DARK = rgb('#3b3d45');
const VISOR = rgb('#1f2b36');
const PACK = rgb('#9aa2a8');

const face = (color: RGB, ink = true): FaceStyle => ({ color, pattern: P.plain, ink });

/** Hip and shoulder heights and spacing, metres over the soles. */
const HIP = { y: 0.92, x: 0.1 } as const;
const SHOULDER = { y: 1.42, x: 0.25 } as const;
/** Metres the hips come down crouched (#416): core/onfoot PILOT's height less its crouchHeight. */
const CROUCH_DROP = 0.6;

export interface PilotPose {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** The body's heading (radians, 0 faces +z, turning toward +x). */
	readonly facing: number;
	readonly stride: number;
	readonly gait: number;
	/** 0 standing .. 1 crouched (#416): down on one knee, the other foot planted ahead. */
	readonly crouch?: number;
}

export interface PilotView {
	show(pose: PilotPose | null): void;
	dispose(): void;
}

function body(): Geo {
	const g = new Geo();
	// Pelvis and torso.
	g.box(-0.17, 0.17, 0.84, 1.0, -0.11, 0.11, face(PANEL));
	g.box(-0.21, 0.21, 0.98, 1.46, -0.12, 0.12, face(SUIT));
	// A navy chest panel and an orange stripe across it.
	g.box(-0.13, 0.13, 1.16, 1.4, 0.12, 0.135, face(PANEL));
	g.box(-0.13, 0.13, 1.24, 1.28, 0.135, 0.14, face(ACCENT, false));
	// The life-support pack on the back.
	g.box(-0.15, 0.15, 1.05, 1.4, -0.22, -0.12, face(PACK));
	// Neck, then the helmet: a rounded shell, its orange stripe, and the visor.
	g.box(-0.06, 0.06, 1.46, 1.53, -0.05, 0.05, face(DARK));
	g.blob(0, 1.62, 0, 0.14, 0.14, face(SUIT), 1);
	g.box(-0.02, 0.02, 1.62, 1.77, -0.15, 0.08, face(ACCENT, false));
	g.box(-0.1, 0.1, 1.57, 1.67, 0.08, 0.145, face(VISOR));
	return g;
}

/** A leg hanging from its hip (the pivot at 0), the boot at its foot. */
function leg(): Geo {
	const g = new Geo();
	g.box(-0.075, 0.075, -0.78, 0, -0.08, 0.08, face(SUIT));
	g.box(-0.08, 0.08, -0.6, -0.5, -0.085, 0.085, face(PANEL));
	g.box(-0.08, 0.08, -HIP.y, -0.74, -0.09, 0.15, face(DARK));
	return g;
}

/** An arm hanging from its shoulder, the glove at its end. */
function arm(): Geo {
	const g = new Geo();
	g.box(-0.055, 0.055, -0.56, 0, -0.06, 0.06, face(SUIT));
	g.box(-0.06, 0.06, -0.66, -0.55, -0.06, 0.06, face(DARK));
	return g;
}

export function createPilotView(scene: Scene, look: CityLook): PilotView {
	const material = cityMaterial(scene, 'Pilot', look);
	const root = new TransformNode('Pilot', scene);
	root.rotationQuaternion = Quaternion.Identity();
	const meshes: Mesh[] = [];
	const part = (geo: Geo, name: string, x: number, y: number) => {
		const mesh = toMesh(geo, name, scene);
		mesh.material = material;
		mesh.unfreezeWorldMatrix();
		mesh.doNotSyncBoundingInfo = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.parent = root;
		mesh.position.set(x, y, 0);
		meshes.push(mesh);
		return mesh;
	};
	part(body(), 'Pilot body', 0, 0);
	const legs = [
		part(leg(), 'Pilot leg L', -HIP.x, HIP.y),
		part(leg(), 'Pilot leg R', HIP.x, HIP.y)
	];
	const arms = [
		part(arm(), 'Pilot arm L', -SHOULDER.x, SHOULDER.y),
		part(arm(), 'Pilot arm R', SHOULDER.x, SHOULDER.y)
	];
	// The eye uniform follows the camera, for the ink's fade and the haze.
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (camera) material.setVector3('eye', camera.globalPosition);
	});
	root.setEnabled(false);
	return {
		show(pose) {
			root.setEnabled(!!pose);
			if (!pose) return;
			const phase = Math.PI * pose.stride;
			const c = Math.min(1, Math.max(0, pose.crouch ?? 0));
			// Crouched (#416) the run's swing narrows to a shuffle.
			const swing = 0.62 * pose.gait * Math.cos(phase) * (1 - 0.6 * c);
			const bob = 0.04 * pose.gait * (Math.abs(Math.sin(phase)) - 1);
			// The hips come down by CROUCH_DROP; each leg, hanging HIP.y from them,
			// swings out to keep its foot on the ground: the left ahead, the right
			// behind, a knee nearly down. A stand-in: the legs are one piece each.
			const drop = CROUCH_DROP * c;
			const reach = c > 0 ? Math.acos(Math.min(1, (HIP.y - drop) / HIP.y)) : 0;
			root.position.set(pose.x, pose.y + bob - drop, pose.z);
			root.rotationQuaternion!.set(0, Math.sin(pose.facing / 2), 0, Math.cos(pose.facing / 2));
			// Positive x-rotation carries a hanging limb's end forward (+z).
			legs[0]!.rotation.x = -swing - reach;
			legs[1]!.rotation.x = swing + reach;
			arms[0]!.rotation.x = swing * 0.8 - 0.5 * c;
			arms[1]!.rotation.x = -swing * 0.8 - 0.5 * c;
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			for (const m of meshes) m.dispose();
			material.dispose();
			root.dispose();
		}
	};
}
