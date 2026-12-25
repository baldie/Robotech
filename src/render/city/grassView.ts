// The long grass and the weeds of the Earth town (#2891, land.ts wildGrass):
// a mesh a patch, one triangle a blade, in the props' light, shadow and haze.
// A blade past `reach` has sunk into the ground, so none pops. The wind bends
// their tips; with reduced motion they stand still. Nothing meets them: they
// hide nothing taller than a knee.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import { WORLD_GROUP } from '../groups';
import { prefersReducedMotion } from '../motes';
import { noShadow } from '../shadowPolicy';
import { HAZE_UNIFORMS, setHaze } from './haze';
import { PROP_BANDS } from './kitView';
import { wildGrass } from './land';
import type { CityLook } from './looks';
import { rigOf } from './shadowRig';
import { shade, SHADOW_DECL, SHADOW_SAMPLERS, SHADOW_UNIFORMS } from './shadowShader';

/** Metres from the eye the grass is drawn to. */
const REACH = { all: 150, lowPower: 80 } as const;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 color;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform float reach;
uniform float wind;
varying vec3 vPos;
varying vec4 vColor;
void main() {
	vec3 p = position;
	float far = distance(p.xz, eye.xz);
	// Its tip sinks to the ground out at the edge of its reach.
	p.y -= color.a * 1.2 * smoothstep(reach * 0.6, reach, far);
	vec2 gust = vec2(sin(wind + p.x * 0.35 + p.z * 0.2), sin(wind * 1.3 + p.z * 0.4)) * 0.05;
	p.xz += gust * color.a * step(0.0001, wind);
	vPos = p;
	vColor = color;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const fragment = (shadows: boolean) => /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec4 vColor;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 bands;${shadows ? SHADOW_DECL : ''}
void main() {
	// A blade is lit as the ground it stands in, a little brighter at its tip.
	vec3 n = vec3(0.0, 1.0, 0.0);
	vec3 color = vColor.rgb * (0.82 + 0.3 * step(0.45, vColor.a));
	float d = dot(n, key) * 0.5 + 0.5;
	float lit = mix(bands.y, bands.z, clamp(floor(d * bands.x + 0.15) / bands.x, 0.0, 1.0));${shadows ? shade('false') : ''}
	color *= lit;
	float h = smoothstep(hazeRange.x, hazeRange.y, length(vPos - eye)) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

export interface GrassView {
	readonly meshes: readonly Mesh[];
	readonly triangles: number;
}

/** The town's wild grass; null in a place with no land of its own. */
export function createGrassView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	lowPower: boolean
): GrassView | null {
	if (!layout.land) return null;
	const rig = rigOf(scene);
	const shadows = rig?.mode === 'full';
	const material = new ShaderMaterial(
		'Wild grass',
		scene,
		{ vertexSource: VERTEX, fragmentSource: fragment(shadows) },
		{
			attributes: ['position', 'color'],
			uniforms: [
				'viewProjection',
				'eye',
				'reach',
				'wind',
				'key',
				'bands',
				...HAZE_UNIFORMS,
				...(shadows ? SHADOW_UNIFORMS : [])
			],
			samplers: shadows ? [...SHADOW_SAMPLERS] : []
		}
	);
	if (shadows) rig?.receive(material, 'prop');
	material.setVector3('key', new Vector3(...look.key).normalize());
	material.setVector3('bands', new Vector3(look.bands[0], ...PROP_BANDS));
	const reach = lowPower ? REACH.lowPower : REACH.all;
	material.setFloat('reach', reach);
	material.setFloat('wind', 0);
	setHaze(material, look);
	// A blade is seen from both sides.
	material.backFaceCulling = false;
	material.alphaMode = Constants.ALPHA_DISABLE;
	const patches = wildGrass(layout, lowPower);
	const meshes = patches.map(({ positions, colours, bounds }, i) => {
		const mesh = new Mesh(`Wild grass ${i}`, scene);
		const engine = scene.getEngine();
		const n = positions.length / 3;
		mesh.setVerticesBuffer(new VertexBuffer(engine, positions, VertexBuffer.PositionKind, false));
		mesh.setVerticesBuffer(
			new VertexBuffer(
				engine,
				colours,
				VertexBuffer.ColorKind,
				false,
				undefined,
				4,
				false,
				undefined,
				undefined,
				VertexBuffer.UNSIGNED_BYTE,
				true
			)
		);
		mesh.setIndices(
			Uint32Array.from({ length: n }, (_, k) => k),
			n
		);
		mesh.setBoundingInfo(new BoundingInfo(new Vector3(...bounds[0]), new Vector3(...bounds[1])));
		mesh.material = material;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.freezeWorldMatrix();
		mesh.doNotSyncBoundingInfo = true;
		return mesh;
	});
	const triangles = meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
	noShadow(meshes, 'ground');
	const eye = new Vector3();
	const still = prefersReducedMotion();
	let wind = 0;
	const follow = scene.onBeforeRenderObservable.add(() => {
		if (!still) {
			wind += Math.min(scene.getEngine().getDeltaTime(), 250) / 1000;
			material.setFloat('wind', wind);
		}
		const camera = scene.activeCamera;
		if (!camera) return;
		material.setVector3('eye', eye.copyFrom(camera.globalPosition));
		// A patch wholly out of reach is all sunk: not drawn.
		for (const [i, mesh] of meshes.entries()) {
			const [low, high] = patches[i]!.bounds;
			const dx = Math.max(low[0] - eye.x, 0, eye.x - high[0]),
				dz = Math.max(low[2] - eye.z, 0, eye.z - high[2]);
			mesh.setEnabled(Math.hypot(dx, dz) < reach);
		}
	});
	material.onDisposeObservable.addOnce(() => scene.onBeforeRenderObservable.remove(follow));
	return { meshes, triangles };
}
