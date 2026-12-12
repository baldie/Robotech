// Every building's street doors from the Veritech (#923, core/city/farDoors):
// one mesh, one draw call, of every street door's two shut leaves, built a
// slice at a time from arrival, nearest first. The same quads (leafQuads) and
// the same leaf (shutterTexture) as the shutters a pilot on foot meets (#420,
// #529), unlit like them, and hazed with the city past its first 90 m, so a
// door far off fades into the air like the wall it stands in: a regular door,
// never a marker. Where a near shutter is drawn, that door is left out here,
// so the near one alone draws it (and opens it); a fallen building's go too.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import {
	createFarDoorPlan,
	FAR_DOORS,
	farDoorIndices,
	type FarDoor
} from '../../core/city/farDoors';
import { leafQuads } from '../../core/city/shutters';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import type { CityLook } from './looks';
import { SHUTTER_TEXELS, shutterTexels } from './shutterTexture';

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec2 vUV;
void main() {
	vec4 p = world * vec4(position, 1.0);
	vPos = p.xyz;
	vUV = uv;
	gl_Position = viewProjection * p;
}`;

/** The leaf as painted (the near shutters' unlit face), hazed like the city's walls (shader.ts). */
export const FAR_DOOR_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
uniform sampler2D leaf;
uniform vec3 eye;
uniform vec3 haze;
uniform vec3 hazeRange;
void main() {
	vec4 c = texture2D(leaf, vUV);
	float h = smoothstep(hazeRange.x, hazeRange.y, length(vPos - eye)) * hazeRange.z;
	gl_FragColor = vec4(mix(c.rgb, haze, h), c.a);
}`;

export interface FarDoorView {
	readonly mesh: Mesh;
	/** The doors the near shutters draw this frame (their shutterKey): left out here. None: all drawn. */
	near(keys: ReadonlySet<string>): void;
	/** A building fallen (#454): its doors go with it. */
	fell(id: number): void;
	/** A new run: every building's doors back. */
	stand(): void;
	/** Doors planned so far, buildings still to plan, doors drawn: for a headless check. */
	said(): { doors: number; pending: number; drawn: number };
	dispose(): void;
}

export function createFarDoorView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{ lowPower = false }: { lowPower?: boolean } = {}
): FarDoorView {
	const plan = createFarDoorPlan(layout);
	const doors: FarDoor[] = [];
	let positions: number[] = [];
	let uvs: number[] = [];
	let nearKeys: ReadonlySet<string> = new Set();
	const fallen = new Set<number>();
	let drawn = 0;

	const mesh = new Mesh('Far doors', scene);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);

	const texture = new RawTexture(
		shutterTexels(),
		SHUTTER_TEXELS.width,
		SHUTTER_TEXELS.height,
		Constants.TEXTUREFORMAT_RGBA,
		scene,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE
	);
	texture.name = 'Far door leaf';
	texture.hasAlpha = true;
	texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
	const material = new ShaderMaterial(
		'Far doors',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FAR_DOOR_FRAGMENT },
		{
			attributes: ['position', 'uv'],
			uniforms: ['world', 'viewProjection', 'eye', 'haze', 'hazeRange'],
			samplers: ['leaf'],
			needAlphaBlending: true
		}
	);
	material.setTexture('leaf', texture);
	material.setVector3('haze', new Vector3(...look.haze));
	material.setVector3('hazeRange', new Vector3(...look.hazeRange));
	// Seen from inside a lobby too, as the near shutters are.
	material.backFaceCulling = false;
	// The near shutters' own depth pull (shutterView): the same door, the same place.
	coplanar(material, 'farDoor');
	mesh.material = material;

	const hidden = (d: FarDoor) => fallen.has(d.id) || nearKeys.has(d.key);
	/** The index buffer again: which doors draw. */
	function index() {
		const indices = farDoorIndices(doors, hidden);
		drawn = 0;
		for (let i = 0; i < indices.length; i += 12) if (indices[i + 1] !== indices[i + 2]) drawn++;
		mesh.setIndices(indices, doors.length * 8);
		mesh.setEnabled(drawn > 0);
	}
	/** New doors planned: the whole mesh again (only while the plan runs, from arrival). */
	function grow(found: readonly FarDoor[]) {
		for (const d of found) {
			doors.push(d);
			for (const q of leafQuads(d.door, 0)) {
				positions.push(...q.positions);
				uvs.push(...q.uvs);
			}
		}
		const data = new VertexData();
		data.positions = positions;
		data.uvs = uvs;
		data.indices = farDoorIndices(doors, hidden);
		data.applyToMesh(mesh, false);
		index();
		mesh.freezeWorldMatrix();
		if (!plan.pending) {
			// Every door in: the plan's working copies are let go.
			positions = [];
			uvs = [];
		}
	}

	const eye = new Vector3();
	const budget = lowPower ? FAR_DOORS.sliceMsLowPower : FAR_DOORS.sliceMs;
	const observer: Observer<Scene> = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		eye.copyFrom(camera.globalPosition);
		material.setVector3('eye', eye);
		if (plan.pending) {
			const found = plan.step(eye.x, eye.z, budget);
			if (found.length || !plan.pending) grow(found);
		}
	});

	const same = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
		a.size === b.size && [...a].every((k) => b.has(k));
	return {
		mesh,
		near(keys) {
			if (same(keys, nearKeys)) return;
			nearKeys = new Set(keys);
			if (doors.length) index();
		},
		fell(id) {
			if (fallen.has(id)) return;
			fallen.add(id);
			if (doors.length) index();
		},
		stand() {
			if (!fallen.size) return;
			fallen.clear();
			if (doors.length) index();
		},
		said: () => ({ doors: doors.length, pending: plan.pending, drawn }),
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
			mesh.dispose();
			material.dispose();
			texture.dispose();
		}
	};
}
