// The pods in the city's cel bands (#1323; card #1297 option C, decided #1485). The city's own prop shader
// (city/propShader.ts) and ink (city/ink.ts) on the SD figures of #436's kit,
// with Babylon's bone includes spliced in so the walking legs (render/podRig.ts,
// skinned on the GPU) bend under it. The kit is inked once per scene, before
// the rig weighs it and before any copy: every triangle its own three corners
// and a barycentric coordinate, as a city kit is. The rig finds the Glaug's
// pieces by place, not by index (core/foes/podGait bonesOf), so un-indexing
// leaves its parts as they were. Its colours are the kit's vertex colours,
// on the white map; no new art. Every intruder kind is under it (#1419): the Queadluun-Rau, textured and unskinned,
// keeps its own colour map in place of the white one (foeShade shadeFoes).
import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Material } from '@babylonjs/core/Materials/material';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
// The includes the shader names (#1512): its own, not left to whichever city
// view (pilotView, kitView) happened to load them first.
import '@babylonjs/core/Shaders/ShadersInclude/bonesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/bonesVertex';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { coverMaterial, coverOptions } from './city/cover';
import { inkGeometry } from './city/ink';
import { cityLookOf } from './city/haze';
import type { CityLook } from './city/looks';
import { propFragment, propVertex } from './city/propShader';
import { BONES } from '../core/foes/podGait';
import { bindOwnBones } from './ownBones';
import { warmShader } from './warmShader';

/**
 * The props' darkest and brightest band (city/kitView CEL_BANDS, pinned to it
 * by foeCel.test.ts): held here so the pods do not load the city's kit view.
 */
export const CEL_BANDS = [0.82, 1] as const;

/** The fold, in degrees, past which a pod's crease is inked: the city's. */
export const POD_CREASE = 40;

/**
 * The city's prop vertex shader with skinning: Babylon's bone includes after
 * its instance ones, so `finalWorld` carries each vertex's bone (they compile
 * to nothing on a mesh without a skeleton).
 */
export function celVertex(): string {
	const source = propVertex('off')
		.replace(
			'#include<instancesDeclaration>',
			'#include<instancesDeclaration>\n#include<bonesDeclaration>'
		)
		.replace('#include<instancesVertex>', '#include<instancesVertex>\n#include<bonesVertex>');
	if (!source.includes('#include<bonesVertex>') || !source.includes('#include<bonesDeclaration>')) {
		throw new Error('foeCel: the prop shader lost its instance includes');
	}
	return source;
}

export const CEL_FRAGMENT = propFragment('off');

const inked = new WeakSet<Geometry>();

/** What an inked geometry carries: the rest is per old vertex (skinning comes after, from the rig). */
const KEPT = new Set(['position', 'normal', 'uv', 'color']);

/**
 * Each mesh's geometry inked (once per geometry: copies share it), as a city
 * kit's: un-indexed, flat normals, the barycentric `bary`. Left in glTF's frame
 * (the loader root turns it, as it turns the rest of the model).
 */
export function inkFoeMeshes(meshes: readonly AbstractMesh[]): AbstractMesh[] {
	const done: AbstractMesh[] = [];
	for (const mesh of meshes) {
		if (!('geometry' in mesh)) continue;
		const geometry = (mesh as { geometry: Geometry | null }).geometry;
		if (!geometry) continue;
		if (inked.has(geometry)) {
			done.push(mesh);
			continue;
		}
		const positions = mesh.getVerticesData('position');
		const indices = mesh.getIndices();
		if (!positions || !indices || indices.length < 3) continue;
		const g = inkGeometry(
			{
				positions,
				indices,
				uvs: mesh.getVerticesData('uv'),
				colors: mesh.getVerticesData('color')
			},
			POD_CREASE
		);
		// Every other attribute (the Queadluun-Rau's tangents and spare uv sets)
		// is per old vertex: dropped, not left the wrong length.
		for (const kind of geometry.getVerticesDataKinds()) {
			if (!KEPT.has(kind)) geometry.removeVerticesData(kind);
		}
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.uvs = g.uvs;
		data.colors = g.colors;
		data.indices = g.indices;
		data.applyToGeometry(geometry, false);
		geometry.setVerticesData('bary', g.bary, false, 3);
		inked.add(geometry);
		done.push(mesh);
	}
	return done;
}

const materials = new WeakMap<Scene, Map<BaseTexture | null, ShaderMaterial>>();
const aceMaterials = new WeakMap<Scene, Map<BaseTexture | null, ShaderMaterial>>();

/**
 * The Quadrono battalion's blue (Canon.md: Quadrono power armor is blue), the
 * endless boss's paint (#1831): the armour's own light and shade kept, its
 * hue given over. A cool mid blue; a guess for David's eye (taste:colour-lighting).
 */
export const QUADRONO_BLUE = [0.1, 0.3, 0.85] as const;

/** The cel fragment with the ace's paint: after the vertex colours, the hue goes blue. */
function aceFragment(): string {
	const swatch = QUADRONO_BLUE.map((v) => v.toFixed(3)).join(', ');
	const source = CEL_FRAGMENT.replace(
		'albedo *= vColor.rgb;',
		`albedo *= vColor.rgb;
	albedo = mix(albedo, vec3(${swatch}) * (0.45 + 1.1 * dot(albedo, vec3(0.3, 0.59, 0.11))), 0.88);`
	);
	if (source === CEL_FRAGMENT) throw new Error('foeCel: the prop shader lost its albedo line');
	return source;
}
const made = new WeakSet<Material>();

/** Whether a material is a foe cel one (so a mesh is not dressed twice). */
export function isFoeCel(material: Material | null | undefined): boolean {
	return !!material && made.has(material);
}

/**
 * The cel material for a scene's foes: the city props' key, bands, ink and
 * haze. One per scene and colour map: `map` null is the pods' white map (their
 * colours are in the vertices); a textured foe (the Queadluun-Rau) gives its own.
 */
export function foeCelMaterial(
	scene: Scene,
	map: BaseTexture | null = null,
	look: CityLook = cityLookOf(scene),
	paint: 'plain' | 'ace' = 'plain'
): ShaderMaterial {
	const cache = paint === 'ace' ? aceMaterials : materials;
	let byMap = cache.get(scene);
	if (!byMap) cache.set(scene, (byMap = new Map()));
	const known = byMap.get(map);
	if (known) return known;
	const cover = coverOptions(scene);
	const m = new ShaderMaterial(
		paint === 'ace' ? 'Foe cel ace' : 'Foe cel',
		scene,
		{ vertexSource: celVertex(), fragmentSource: paint === 'ace' ? aceFragment() : CEL_FRAGMENT },
		{
			attributes: ['position', 'normal', 'uv', 'color', 'bary'],
			defines: [...cover.defines],
			uniforms: [
				'world',
				'viewProjection',
				'eye',
				'reach',
				'near',
				'key',
				'haze',
				'hazeRange',
				'ink',
				'bands',
				...cover.uniforms
			],
			samplers: ['map']
		}
	);
	// One paint for every foe on legs of its own (#3019).
	bindOwnBones(m);
	coverMaterial(scene, m, CEL_BANDS[1] / look.bands[2]);
	m.setTexture(
		'map',
		map ?? RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene, false)
	);
	// Never dissolved by distance: a foe stays drawn as far as it is seen.
	m.setFloat('reach', 1e7);
	m.setFloat('near', 0);
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('bands', new Vector3(look.bands[0], ...CEL_BANDS));
	m.setVector3('eye', Vector3.Zero());
	// The eye, for the ink's fade and the haze, each frame from the camera drawing.
	const eye = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (camera) m.setVector3('eye', camera.globalPosition);
	});
	m.onDisposeObservable.addOnce(() => {
		scene.onBeforeRenderObservable.remove(eye);
		byMap.delete(map);
	});
	// The shader turns each normal toward the eye, as the props': both sides drawn.
	m.backFaceCulling = false;
	m.alphaMode = Constants.ALPHA_DISABLE;
	byMap.set(map, m);
	made.add(m);
	return m;
}

const warmed = new WeakSet<Scene>();

/**
 * The paints the kit foes wear on their legs (render/podRig), the plain and the
 * ace's, compiled with the city, behind its card: the first ace's model comes in
 * mid-fight, and its blue compiled then (#3026). Once a scene, and only once its
 * city is made: a paint takes the city's look and covered spaces as it is made.
 */
export function warmFoePaints(scene: Scene): void {
	if (warmed.has(scene)) return;
	warmed.add(scene);
	for (const paint of ['plain', 'ace'] as const) {
		warmShader(scene, foeCelMaterial(scene, null, undefined, paint), {
			kinds: ['position', 'normal', 'uv', 'color', 'bary'],
			bones: BONES.length
		});
	}
}
