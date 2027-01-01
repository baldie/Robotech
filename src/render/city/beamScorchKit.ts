// What an Enforcer's beam burns into the ground (#4290, core/earth/beamScorch), drawn: a
// big charred patch lying along the flat and the dunes alike, since it is cut out of the
// ground's own faces. It looks as a wreck's scorch does (../wreckScorchView's own shader):
// sooty at its heart, ragged and brown at its edge, glowing while the beam is on it and
// for a little after.
//
// One mesh, one draw. Its corners are laid once, as a patch is burnt, and never move
// after; each frame sets only how old each patch is and how much of it shows.
//
// Render only reads.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import {
	BEAM_SCORCH_CAP,
	beamScorchLook,
	burnOf,
	groundIn,
	layBeamScorch,
	type BeamScorch
} from '../../core/earth/beamScorch';
import type { BeamLine } from '../../core/earth/enforcerBeam';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { WRECK_SCORCH_EDGE, WRECK_SCORCH_FRAGMENT, WRECK_SCORCH_LOOK } from '../wreckScorchView';
import { cityLookOf } from './haze';

/** Metres it lies over the ground. */
const LIFT = 0.03;

const vertex = (slots: number) => /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 hazeRange;
uniform vec4 marks[${slots}];
varying vec2 vCorner;
varying vec2 vLocal;
varying vec4 vMark;
varying vec4 vClip;
void main(void) {
	float h = smoothstep(hazeRange.x, hazeRange.y, length(position - eye)) * hazeRange.z;
	// Its own birth and fade, by its slot.
	vec4 mark = marks[int(uv2.x + 0.5)];
	vCorner = uv;
	vLocal = uv;
	vMark = vec4(uv2.y, mark.x, mark.y, h);
	// Cut to its ground already.
	vClip = vec4(-2.0, 2.0, -2.0, 2.0);
	gl_Position = viewProjection * vec4(position, 1.0);
}`;

export interface BeamScorchKit {
	readonly mesh: Mesh;
	readonly marks: readonly BeamScorch[];
	/** The beam as core has it this step, `now` seconds on the scorch clock: burns the ground, if that is what it is on. */
	burn(beam: BeamLine, now: number): void;
	frame(now: number): void;
	/** A new run: every patch gone. */
	clear(): void;
	dispose(): void;
}

export function createBeamScorchKit(
	scene: Scene,
	layout: CityLayout,
	{ lowPower }: { lowPower: boolean }
): BeamScorchKit {
	const keep = lowPower ? BEAM_SCORCH_CAP.lowPower : BEAM_SCORCH_CAP.desktop;
	// One more, for the one fading out.
	const slots = keep + 1;
	const material = new ShaderMaterial(
		'beamScorch',
		scene,
		{ vertexSource: vertex(slots), fragmentSource: WRECK_SCORCH_FRAGMENT },
		{
			attributes: ['position', 'uv', 'uv2'],
			uniforms: [
				...['viewProjection', 'eye', 'hazeRange', 'marks', 'time'],
				...['soot', 'charColour', 'opacity', 'emberHot', 'emberCool']
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	coplanar(material, 'wreckScorch');
	const { soot, char, opacity, ember } = WRECK_SCORCH_LOOK;
	material.setVector3('soot', new Vector3(...soot));
	material.setVector3('charColour', new Vector3(...char));
	material.setFloat('opacity', opacity);
	material.setVector3('emberHot', new Vector3(...ember[0]));
	material.setVector3('emberCool', new Vector3(...ember[1]));
	material.setVector3('hazeRange', new Vector3(...cityLookOf(scene).hazeRange));
	// Ages are handed over as births before a clock that stands still.
	material.setFloat('time', 0);
	const live = new Array<number>(slots * 4).fill(0);
	material.setArray4('marks', live);

	const mesh = new Mesh('beamScorch', scene);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	// Under a wreck's scorch (-1) and every other mark.
	mesh.alphaIndex = -2;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	noShadow([mesh], 'vfx');
	mesh.isVisible = false;

	const marks: BeamScorch[] = [];
	const rings = new WeakMap<BeamScorch, ReturnType<typeof groundIn>>();
	const reachOf = (m: BeamScorch) => m.radius / WRECK_SCORCH_EDGE;
	const build = () => {
		const positions: number[] = [];
		const uvs: number[] = [];
		const uvs2: number[] = [];
		const indices: number[] = [];
		marks.forEach((m, slot) => {
			const { at } = m;
			const seed = Math.abs(Math.sin(at.x * 12.9898 + at.z * 78.233) * 43758.5453) % 1;
			for (const ring of rings.get(m)!) {
				const first = positions.length / 3;
				for (const p of ring) {
					positions.push(p.x, p.y + LIFT, p.z);
					uvs.push((p.x - at.x) / reachOf(m), (p.z - at.z) / reachOf(m));
					uvs2.push(slot, seed);
				}
				for (let i = 1; i + 1 < ring.length; i++) indices.push(first, first + i, first + i + 1);
			}
		});
		// Never empty, so its shader can be built before the first is burnt.
		if (!indices.length) {
			positions.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
			uvs.push(0, 0, 0, 0, 0, 0);
			uvs2.push(0, 0, 0, 0, 0, 0);
			indices.push(0, 1, 2);
		}
		const data = new VertexData();
		Object.assign(data, { positions, uvs, uvs2, indices });
		data.applyToMesh(mesh);
	};
	build();
	void material.forceCompilationAsync(mesh).catch(() => undefined);
	const eye = new Vector3();
	return {
		mesh,
		marks,
		burn(beam, now) {
			const burn = burnOf(layout, beam);
			const mark = burn && layBeamScorch(marks, keep, burn, now);
			if (!mark) return;
			rings.set(mark, groundIn(layout, mark.at, reachOf(mark)));
			build();
		},
		frame(now) {
			let shows = false;
			marks.forEach((m, slot) => {
				const { fade, age } = beamScorchLook(m, now);
				live[slot * 4] = -age;
				live[slot * 4 + 1] = fade;
				shows ||= fade > 0;
			});
			mesh.isVisible = shows;
			if (!shows) return;
			material.setArray4('marks', live);
			const camera = scene.activeCamera;
			if (camera) eye.copyFrom(camera.globalPosition);
			material.setVector3('eye', eye);
		},
		clear() {
			marks.length = 0;
			build();
			mesh.isVisible = false;
		},
		dispose() {
			mesh.dispose();
			material.dispose();
		}
	};
}
