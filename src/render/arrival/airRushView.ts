// The dust streaks and loose sheets of paper a raid's hole sucks out of the
// city (#2583, core/waves/airRush): one mesh, one draw call, a quad each, thin
// instances posed here each frame from the core's formula, and the mesh off
// whenever no air is rushing. A dust streak lies along its flight and turns to
// face the eye; a sheet tumbles, its two sides in two flat tones. Both fade
// out close to the eye, so none ever fills the screen. Counted in the effects'
// slice (core/city/fxBudget airRush).
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { claimFx } from '../../core/city/fxBudget';
import { smoothstep, type Vec3 } from '../../core/math';
import {
	AIR_RUSH,
	airRushShows,
	airRushStreaks,
	createStreakPose,
	layStreaks,
	streakAt,
	type AirRush,
	type Streak
} from '../../core/waves/airRush';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';

/** Taste call (colour-lighting): guesses, not yet seen by David. */
export const AIR_RUSH_LOOK = {
	/** A sheet's lit side and its shaded one: held under the bloom's threshold, or a sheet glows like a lamp. */
	paper: [0.8, 0.78, 0.72],
	shade: [0.55, 0.56, 0.63],
	/** Plaster dust, the falling buildings' (render/boom BOOM_DUST), and how solid. */
	dust: [0.82, 0.77, 0.7],
	dustAlpha: 0.85,
	/** A streak is as long as it flies in this many seconds, and at most this, metres. */
	smearS: 0.08,
	longest: 30,
	/** A streak is no wider than this share of its distance, so one by the eye is no beam. */
	widest: 0.006,
	/** A sheet's height against its width. */
	sheet: 1.35
} as const;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 rushColor;
#include<instancesDeclaration>
uniform mat4 viewProjection;
varying vec4 vColor;
varying vec2 vUv;
void main() {
#include<instancesVertex>
	vColor = rushColor;
	vUv = uv;
	gl_Position = viewProjection * finalWorld * vec4(position, 1.0);
}`;

// A sheet (alpha up to 1) is a flat card; a streak (alpha + 2) tapers to its tail and ends.
const FRAGMENT = /* glsl */ `
precision highp float;
varying vec4 vColor;
varying vec2 vUv;
void main() {
	// Halfway between the two ranges: interpolation can leave a fading streak's 2 a hair under it.
	bool dust = vColor.a > 1.5;
	float a = clamp(dust ? vColor.a - 2.0 : vColor.a, 0.0, 1.0);
	if (dust && abs(vUv.y * 2.0 - 1.0) > smoothstep(0.0, 0.8, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x))) discard;
	gl_FragColor = vec4(vColor.rgb, a);
}`;

export interface AirRushView {
	/** Quads drawn last frame. */
	readonly drawn: number;
	/** Every frame: the rush (null: none) at `now` on the effects' clock, seen from `eye`. */
	frame(rush: AirRush | null, now: number, eye: Vec3): void;
	dispose(): void;
}

export function createAirRushView(scene: Scene, lowPower: boolean): AirRushView {
	const count = airRushStreaks(lowPower);
	claimFx('airRush', lowPower, 2 * count);
	const mesh = new Mesh('Air rush', scene);
	const data = new VertexData();
	data.positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
	data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh, false);
	const material = new ShaderMaterial(
		'Air rush',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'uv', 'rushColor'],
			uniforms: ['world', 'viewProjection'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_COMBINE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	noShadow([mesh], 'vfx');
	const matrices = new Float32Array(count * 16);
	const colours = new Float32Array(count * 4);
	mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
	mesh.thinInstanceSetBuffer('rushColor', colours, 4, false);
	mesh.thinInstanceCount = 0;
	mesh.setEnabled(false);

	let laid: { seed: number; index: number; streaks: Streak[] } | null = null;
	let drawn = 0;
	const pose = createStreakPose();
	const L = AIR_RUSH_LOOK;

	/** Quad `n`: its width along `a`, its height along `b` (unit), its colour. */
	function put(
		n: number,
		a: Vec3,
		w: number,
		b: Vec3,
		h: number,
		rgb: readonly number[],
		alpha: number
	) {
		const m = n * 16;
		matrices[m] = a.x * w;
		matrices[m + 1] = a.y * w;
		matrices[m + 2] = a.z * w;
		matrices[m + 4] = b.x * h;
		matrices[m + 5] = b.y * h;
		matrices[m + 6] = b.z * h;
		// The quad is flat: any third axis will do, so long as it is one.
		matrices[m + 8] = a.y * b.z - a.z * b.y;
		matrices[m + 9] = a.z * b.x - a.x * b.z;
		matrices[m + 10] = a.x * b.y - a.y * b.x;
		matrices[m + 12] = pose.x;
		matrices[m + 13] = pose.y;
		matrices[m + 14] = pose.z;
		matrices[m + 15] = 1;
		const c = n * 4;
		colours[c] = rgb[0]!;
		colours[c + 1] = rgb[1]!;
		colours[c + 2] = rgb[2]!;
		colours[c + 3] = alpha;
	}

	return {
		get drawn() {
			return drawn;
		},
		frame(rush, now, eye) {
			let n = 0;
			if (rush && airRushShows(rush, now)) {
				if (laid?.seed !== rush.seed || laid.index !== rush.index)
					laid = { seed: rush.seed, index: rush.index, streaks: layStreaks(rush, count) };
				for (const s of laid.streaks) {
					if (!streakAt(rush, s, now, pose)) continue;
					const ex = eye.x - pose.x;
					const ey = eye.y - pose.y;
					const ez = eye.z - pose.z;
					const far = Math.hypot(ex, ey, ez);
					const [gone, whole] = AIR_RUSH.nearFade;
					const alpha = pose.alpha * smoothstep(gone, whole, far);
					if (alpha <= 0.003) continue;
					if (!s.paper) {
						const along = { x: pose.dx, y: pose.dy, z: pose.dz };
						// Across the flight, square to the eye.
						const x = along.y * ez - along.z * ey;
						const y = along.z * ex - along.x * ez;
						const z = along.x * ey - along.y * ex;
						const l = Math.hypot(x, y, z);
						if (l < 1e-3) continue;
						const length = Math.min(L.longest, Math.max(s.size * 3, pose.speed * L.smearS));
						const side = { x: x / l, y: y / l, z: z / l };
						put(
							n++,
							along,
							length,
							side,
							Math.min(s.size, far * L.widest),
							L.dust,
							2 + alpha * L.dustAlpha
						);
						continue;
					}
					// A sheet: tumbling end over end about an axis that itself turns.
					const yaw = s.turn * 6.28 + pose.spin * 0.37;
					const a = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
					const cos = Math.cos(pose.spin);
					const sin = Math.sin(pose.spin);
					const b = { x: -a.z * cos, y: sin, z: a.x * cos };
					// Which side the eye sees, and whether that side faces up to the light.
					const nx = a.y * b.z - a.z * b.y;
					const ny = a.z * b.x - a.x * b.z;
					const nz = a.x * b.y - a.y * b.x;
					const up = nx * ex + ny * ey + nz * ez >= 0 ? ny : -ny;
					put(n++, a, s.size, b, s.size * L.sheet, up > -0.1 ? L.paper : L.shade, alpha);
				}
			}
			if (n === 0 && drawn === 0) return;
			if (n > 0 !== drawn > 0) mesh.setEnabled(n > 0);
			drawn = n;
			mesh.thinInstanceCount = n;
			if (!n) return;
			mesh.thinInstanceBufferUpdated('matrix');
			mesh.thinInstanceBufferUpdated('rushColor');
		},
		dispose() {
			material.dispose();
			mesh.dispose();
		}
	};
}
