// Minmei's cassette on screen (#450): the tape on the record store's counter,
// the stereo in the electronics shop, and the record store's own signs. All
// made here in code, plain on purpose (taste: materials, a guess not yet seen
// by David), in the supplies' cel look (render/city/supplyView: the city's
// light bands, ink on the outlines, haze).
//
// IP rule (#450): no likeness of anyone, anywhere. The tape is a plain
// cassette shell with a blank cream label; the signs are lettering and an
// abstract disc, drawn in code. Nothing is copied from the show.
//
// The record store is found, never spotted (David): its signs draw only
// within `CASSETTE_LOOK.signNear` of the eye, so from the street's far end it
// is one more shopfront among the city's (some of which say RECORDS anyway).
//
// Four meshes, four draw calls at most, a few hundred triangles, and only
// near: everything here is off beyond `near` metres of the eye.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CassettePhase } from '../../core/cassette/cassette';
import type { CassetteSites, Shop } from '../../core/cassette/sites';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { SIMPLE_VERTEX } from './shader';
import { geometry, material, type Geometry } from './supplyView';

/** The look, in one place (taste: materials, a guess not yet seen by David). Metres. */
export const CASSETTE_LOOK = {
	/** The tape's shell, its label and its window. */
	shell: rgb('#3a3540'),
	label: rgb('#f2e6c9'),
	window: rgb('#8f8a96'),
	/** The stereo: a silver deck, dark speakers, a wooden counter. */
	silver: rgb('#b9bcc2'),
	dark: rgb('#2c2a30'),
	cone: rgb('#55525c'),
	wood: rgb('#8a6a4a'),
	/** The record store's signs draw only this near the eye (m)... */
	signNear: 40,
	/** ...and the tape and stereo this near. */
	near: 60
} as const;

/** Triangles at most, all drawn at once: for the lobbies' budget (render/city/lobbies.checks). */
export const CASSETTE_TRIANGLES = 220;

function toMesh(name: string, g: Geometry, scene: Scene, mat: ShaderMaterial): Mesh {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = g.positions;
	data.normals = g.normals;
	data.colors = g.colors;
	data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
	data.applyToMesh(mesh, false);
	mesh.setVerticesData('bary', g.bary, false, 3);
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	return mesh;
}

/**
 * The tape on a small counter: a cassette shell lying flat on a stool-high
 * stand, half again a real tape's size (15 x 9.6 cm) so it reads at a walk's distance.
 */
export function tapeGeometry(): Geometry {
	const g = geometry();
	const L = CASSETTE_LOOK;
	g.box([0, 0.45, 0], [0.22, 0.45, 0.22], L.wood);
	g.box([0, 0.912, 0], [0.075, 0.012, 0.048], L.shell);
	g.box([0, 0.926, 0.006], [0.057, 0.003, 0.027], L.label);
	g.box([0, 0.931, 0.006], [0.021, 0.003, 0.008], L.window);
	return g;
}

/** The stereo on its counter: a silver deck between two speakers, facing +z (out of the shop). */
export function stereoGeometry(): Geometry {
	const g = geometry();
	const L = CASSETTE_LOOK;
	g.box([0, 0.5, 0], [0.9, 0.5, 0.3], L.wood);
	g.box([0, 1.12, 0], [0.32, 0.12, 0.17], L.silver);
	g.box([0, 1.15, 0.172], [0.12, 0.04, 0.003], L.dark);
	for (const x of [-0.65, 0.65]) {
		g.box([x, 1.28, 0], [0.2, 0.28, 0.18], L.dark);
		g.box([x, 1.36, 0.182], [0.11, 0.11, 0.004], L.cone);
		g.box([x, 1.12, 0.182], [0.06, 0.05, 0.004], L.cone);
	}
	return g;
}

const SIGN_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec3 vColor;
uniform sampler2D art;
uniform vec3 eye;
uniform vec3 haze;
uniform vec3 hazeRange;
void main() {
	vec3 c = texture2D(art, vUV).rgb * vColor;
	float far = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	gl_FragColor = vec4(mix(c, haze, h), 1.0);
}`;

/** The signs' art: a hanging plate, RECORDS & TAPES, and a pavement board, TAPES. Lettering and a disc only. */
export function drawSigns(ctx: CanvasRenderingContext2D): void {
	const W = 256;
	ctx.clearRect(0, 0, W, W);
	const panel = (y: number, bg: string, fg: string, words: readonly string[]) => {
		ctx.fillStyle = '#2b2333';
		ctx.fillRect(0, y, W, 128);
		ctx.fillStyle = bg;
		ctx.fillRect(6, y + 6, W - 12, 116);
		// A record: an abstract disc, grooves and a label dot.
		ctx.fillStyle = '#2b2333';
		ctx.beginPath();
		ctx.arc(46, y + 64, 34, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = '#5a5066';
		ctx.lineWidth = 2;
		for (const r of [26, 19]) {
			ctx.beginPath();
			ctx.arc(46, y + 64, r, 0, Math.PI * 2);
			ctx.stroke();
		}
		ctx.fillStyle = fg;
		ctx.beginPath();
		ctx.arc(46, y + 64, 9, 0, Math.PI * 2);
		ctx.fill();
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.font = 'bold 30px "Trebuchet MS", "Arial Rounded MT Bold", sans-serif';
		words.forEach((w, i) => ctx.fillText(w, 166, y + 64 + (i - (words.length - 1) / 2) * 34));
	};
	panel(0, '#f3aec0', '#d23c6c', ['RECORDS', '& TAPES']);
	panel(128, '#c4bbef', '#4b3f8f', ['TAPES']);
}

function signTexture(scene: Scene): DynamicTexture {
	const texture = new DynamicTexture(
		'Record store signs',
		{ width: 256, height: 256 },
		scene,
		true
	);
	drawSigns(texture.getContext() as unknown as CanvasRenderingContext2D);
	texture.update(true);
	return texture;
}

/** The record store's two signs, in world space: a plate over the door, a board on the pavement. */
function signMesh(scene: Scene, store: Shop, look: CityLook): Mesh | null {
	if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
	const { door, out } = store;
	const mx = (door.a[0] + door.b[0]) / 2,
		mz = (door.a[1] + door.b[1]) / 2;
	// Along the facade, left to right seen from the street.
	const sx = out.z,
		sz = -out.x;
	const positions: number[] = [];
	const uvs: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	// A quad facing `out`, centred (cx, cy, cz), w x h, the texture's v0..v1 band.
	const plate = (
		cx: number,
		cy: number,
		cz: number,
		w: number,
		h: number,
		v0: number,
		v1: number
	) => {
		const n = positions.length / 3;
		for (const [u, v] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		] as const) {
			positions.push(cx + sx * u * (w / 2), cy + v * (h / 2), cz + sz * u * (w / 2));
			// Seen from the street, -1 along the facade is the viewer's right.
			uvs.push(u < 0 ? 1 : 0, v < 0 ? v0 : v1);
			colors.push(0.95, 0.95, 0.95, 1);
		}
		indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
	};
	// DynamicTexture's v runs up from the canvas's foot: the top panel is v 0.5..1.
	const doorTop = door.y1;
	plate(mx + out.x * 0.12, doorTop + 0.55, mz + out.z * 0.12, 1.9, 0.95, 0.5, 1);
	const side = Math.hypot(door.b[0] - door.a[0], door.b[1] - door.a[1]) / 2 + 0.9;
	plate(
		mx + out.x * 1.6 + sx * side,
		door.y0 + 0.65,
		mz + out.z * 1.6 + sz * side,
		1.3,
		0.65,
		0,
		0.5
	);
	const mesh = new Mesh('Record store signs', scene);
	const data = new VertexData();
	data.positions = positions;
	data.uvs = uvs;
	data.colors = colors;
	data.indices = indices;
	data.applyToMesh(mesh, false);
	const m = new ShaderMaterial(
		'Record store signs',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: SIGN_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'eye', 'haze', 'hazeRange'],
			samplers: ['art']
		}
	);
	m.setTexture('art', signTexture(scene));
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.backFaceCulling = false;
	m.zOffset = -1;
	mesh.material = m;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	return mesh;
}

export interface CassetteView {
	/**
	 * This frame: where the tape is (the shelf shows it), and the eye.
	 * `storeDown`: the record store's building has fallen (#531), its signs with it.
	 */
	frame(phase: CassettePhase, eye: Vec3, storeDown?: boolean): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

const yawOut = (s: Shop) => Math.atan2(s.out.x, s.out.z);
const near = (eye: Vec3, at: Vec3, r: number) =>
	(eye.x - at.x) ** 2 + (eye.y - at.y) ** 2 + (eye.z - at.z) ** 2 <= r * r;

export function createCassetteView(
	scene: Scene,
	sites: CassetteSites,
	look: CityLook
): CassetteView {
	const mat = material(scene, look, 'Cassette');
	const tape = toMesh('Cassette: tape', tapeGeometry(), scene, mat);
	tape.position.set(sites.store.at.x, sites.store.at.y, sites.store.at.z);
	tape.rotation.y = yawOut(sites.store);
	const stereo = toMesh('Cassette: stereo', stereoGeometry(), scene, mat);
	stereo.position.set(sites.stereo.at.x, sites.stereo.at.y, sites.stereo.at.z);
	stereo.rotation.y = yawOut(sites.stereo);
	const signs = signMesh(scene, sites.store, look);
	const signMat = signs?.material as ShaderMaterial | undefined;
	const signAt = { x: sites.store.at.x, y: sites.store.door.y1, z: sites.store.at.z };
	const meshes = [tape, stereo, ...(signs ? [signs] : [])];
	const at = new Vector3();
	return {
		frame(phase, eye, storeDown = false) {
			tape.setEnabled(phase === 'shelf' && near(eye, sites.store.at, CASSETTE_LOOK.near));
			stereo.setEnabled(phase !== 'silent' && near(eye, sites.stereo.at, CASSETTE_LOOK.near));
			signs?.setEnabled(!storeDown && near(eye, signAt, CASSETTE_LOOK.signNear));
			at.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', at);
			signMat?.setVector3('eye', at);
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const m of meshes)
				if (m.isEnabled()) {
					drawCalls++;
					triangles += m.getTotalIndices() / 3;
				}
			return { drawCalls, triangles };
		},
		dispose() {
			for (const m of meshes) m.dispose();
			mat.dispose();
			signMat?.dispose();
		}
	};
}
