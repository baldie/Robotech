// Minmei's cassette on screen (#450): a disc on a desk in each record store,
// a boombox on one in each radio shop (#1482: three of each), and each record
// store's own signs.
//
// The tape and the stereo are David's models (#539, CC-BY-4.0, CREDITS.md):
// the "Holotape" re-lettered MINMEI and tinted pink (tools/assets/tape.ts),
// and the "Boombox", baked as the `tape` and `boombox` kits and drawn in the
// city's inked cel shader (kitView.ts). Each rests on a desk of the office
// pack's (`OWN_DESK`, #655) set inside the shop's door. Until a kit is in (or if it never comes) a plain stand-in made in code stands there
// instead: a wooden counter the desk's size, a cassette shell, a deck between
// two speakers, in the supplies' cel look (render/city/supplyView).
//
// The boombox's green PLAYING display lights only while the tape plays
// (David, #539): dark on the shelf and in the pilot's hand. Destroyed, the
// stereo stays on its desk, its display dark and a thin plume of smoke rising
// out of it, unless its building came down with it (#787, core/cassette/
// deadRadio; `?deadradio=off` the kill switch, the stereo gone as before).
//
// IP rule (#450): no likeness of anyone, anywhere. The tape's label is
// lettering; the signs are lettering and an abstract disc, drawn in code.
// Nothing is copied from the show.
//
// The record store is found, never spotted (David): its signs draw only
// within `CASSETTE_LOOK.signNear` of the eye, so from the street's far end it
// is one more shopfront among the city's (some of which say RECORDS anyway).
//
// A handful of draw calls, under CASSETTE_TRIANGLES, and only near:
// everything here is off beyond `near` metres of the eye.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { coplanar } from '../coplanar';
import type { CassetteShown } from '../../core/cassette/cassette';
import { CARRY } from '../../core/depot/carry';
import type { Placement } from '../../core/city/dressing';
import { ITEM_TRIANGLES, type ItemRef } from '../../core/city/kits';
import type { StoreSign } from '../../core/cassette/signs';
import { allShops, OWN_DESK, type CassetteSites, type Shop } from '../../core/cassette/sites';
import { itemSize } from '../../core/city/kits';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { SIMPLE_VERTEX } from './shader';
import { geometry, material, type Geometry } from './supplyView';
import { InstanceSet, loadKit } from './kitView';
import { seeded } from '../../core/breach/random';
import {
	crackedLevel,
	crackPattern,
	createRadioSmoke,
	DEAD_RADIO,
	stereoLook,
	type StereoLook
} from '../../core/cassette/deadRadio';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { createSmokeView } from '../smokeView';
import { CAR_SMOKE_LOOK } from './carFireView';
import { letter, onSignFonts, signFace, type LetteredQuad, type SignFace } from './signText';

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
	/**
	 * The boombox at half its kit's size (David, #748: "about 2x larger than
	 * it should be"): 0.70 m long and 0.51 m tall on the desk, a real
	 * boombox's size beside the 1.66 m desk and the pilot. The display, cut
	 * from the same model, scales with it about the same point; the stand-in
	 * deck too.
	 */
	boombox: 0.5,
	/** The record store's signs draw only this near the eye (m)... */
	signNear: 40,
	/** ...and the tape and stereo this near. */
	near: 60
} as const;

/** The kit items drawn: the tape, and the boombox with its display. */
const TAPE: ItemRef = 'tape/tape';
const BOOMBOX: ItemRef = 'boombox/boombox';
const DISPLAY: ItemRef = 'boombox/display';

/** Triangles at most, all drawn at once: for the lobbies' budget (render/city/lobbies.checks). */
export const CASSETTE_TRIANGLES = 700;

/** What the stereo shows (core/cassette/deadRadio stereoLook): its display lit only while it plays; destroyed, dark and smoking (#787). */
export const stereoShows = stereoLook;

/**
 * What the models cost at most, the desks' and the signs' included (the
 * stand-ins are smaller): one shop's, as only one is ever drawn at once (no
 * two closer than CASSETTE.apart, 300 m; each draws within CASSETTE_LOOK.near).
 */
export function cassetteTriangles(): number {
	const desk = ITEM_TRIANGLES[OWN_DESK]!;
	return Math.max(
		desk + ITEM_TRIANGLES[TAPE]! + 4,
		desk +
			ITEM_TRIANGLES[BOOMBOX]! +
			Math.max(ITEM_TRIANGLES[DISPLAY]!, 2 * DEAD_RADIO.puffs + CRACKED_TRIANGLES)
	);
}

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

/** The desk's stand-in, till the office kit is in: a wooden counter its size, its top at OWN_DESK_TOP. */
export function deskGeometry(): Geometry {
	const g = geometry();
	const [w, h, d] = itemSize(OWN_DESK);
	g.box([0, h / 2, 0], [w / 2, h / 2, d / 2], CASSETTE_LOOK.wood);
	return g;
}

/**
 * The tape's stand-in, till its kit is in: a cassette shell lying flat on
 * the desk (y 0 its top), half again a real tape's size (15 x 9.6 cm) so it
 * reads at a walk's distance.
 */
export function tapeShellGeometry(): Geometry {
	const g = geometry();
	const L = CASSETTE_LOOK;
	g.box([0, 0.012, 0], [0.075, 0.012, 0.048], L.shell);
	g.box([0, 0.026, 0.006], [0.057, 0.003, 0.027], L.label);
	g.box([0, 0.031, 0.006], [0.021, 0.003, 0.008], L.window);
	return g;
}

/**
 * The stereo's stand-in, till its kit is in: a silver deck between two
 * speakers on the desk (y 0 its top), facing +z, within the boombox's own
 * footprint so it fits wherever the model does (at its scale, #748).
 */
export function stereoDeckGeometry(): Geometry {
	const g = geometry();
	const L = CASSETTE_LOOK;
	const k = L.boombox;
	type Box = ReturnType<typeof geometry>['box'];
	type P = Parameters<Box>[0];
	const box = ([cx, cy, cz]: P, [hx, hy, hz]: P, col: Parameters<Box>[2]) =>
		g.box([cx * k, cy * k, cz * k], [hx * k, hy * k, hz * k], col);
	box([0, 0.12, 0], [0.32, 0.12, 0.17], L.silver);
	box([0, 0.15, 0.172], [0.12, 0.04, 0.003], L.dark);
	for (const x of [-0.47, 0.47]) {
		box([x, 0.28, 0], [0.2, 0.28, 0.18], L.dark);
		box([x, 0.36, 0.182], [0.11, 0.11, 0.004], L.cone);
		box([x, 0.12, 0.182], [0.06, 0.05, 0.004], L.cone);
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

/** The signs' art: a hanging plate, RECORDS & DISCS, and a plaque beside the door, DISCS. Lettering and a disc only. */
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
		words.forEach((w, i) =>
			letter(
				ctx,
				w,
				STORE_FACE,
				{ cx: 166, cy: y + 64 + (i - (words.length - 1) / 2) * 34, w: 150, h: 34 },
				{ fill: fg, max: 30 }
			)
		);
	};
	panel(0, '#f3aec0', '#d23c6c', ['RECORDS', '& DISCS']);
	panel(128, '#c4bbef', '#4b3f8f', ['DISCS']);
}

function signTexture(scene: Scene): DynamicTexture {
	const texture = new DynamicTexture(
		'Record store signs',
		{ width: 256, height: 256 },
		scene,
		true
	);
	const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
	const draw = () => {
		drawSigns(ctx);
		texture.update(true);
	};
	draw();
	onSignFonts(draw);
	return texture;
}

/** The plate and plaque's lettering: the RECORDS shop signs' face (signText.ts). */
const STORE_FACE: SignFace = signFace('RECORDS');

/** The store's signs' lettered faces, for signText.test.ts: each quad shows its band, 256 px wide. */
export function storeSignQuads(signs: readonly StoreSign[]): LetteredQuad[] {
	return signs.map((s) => ({
		kind: 'record store sign',
		label: s.label,
		w: s.w,
		h: s.h,
		cellW: 256,
		cellH: (s.v1 - s.v0) * 256
	}));
}

/** The record store's two signs (core/cassette/signs places them): a plate over the door, a plaque on the face beside it. */
function signMesh(
	scene: Scene,
	store: Shop,
	signs: readonly StoreSign[],
	look: CityLook
): Mesh | null {
	if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
	if (!signs.length) return null;
	const { out } = store;
	// Along the facade, left to right seen from the street.
	const sx = out.z,
		sz = -out.x;
	const positions: number[] = [];
	const uvs: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	// A quad facing `out`, centred (x, y, z), w x h, the texture's v0..v1 band.
	// DynamicTexture's v runs up from the canvas's foot: the top panel is v 0.5..1.
	for (const { x, y, z, w, h, v0, v1 } of signs) {
		const n = positions.length / 3;
		for (const [u, v] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		] as const) {
			positions.push(x + sx * u * (w / 2), y + v * (h / 2), z + sz * u * (w / 2));
			// Seen from the street, -1 along the facade is the viewer's right.
			uvs.push(u < 0 ? 1 : 0, v < 0 ? v0 : v1);
			colors.push(0.95, 0.95, 0.95, 1);
		}
		indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
	}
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
	coplanar(m, 'cassetteSign');
	mesh.material = m;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	return mesh;
}

export interface CassetteView {
	/**
	 * This frame: each disc and boombox as the run has it (`shown`), and the
	 * eye. `fallen`: whether a building has come down (#531): a shop's
	 * fittings and signs go with it. `clockMs`, the run's clock, times the
	 * dead radio's smoke (#787).
	 */
	frame(
		shown: CassetteShown,
		eye: Vec3,
		fallen?: (building: number) => boolean,
		clockMs?: number,
		loose?: Loose | null
	): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/**
 * The tape out of its shop (#918): in the pilot's fist (core/depot/carry
 * carriedTape) or lying where it was put down (core/hand). Its foot and yaw.
 */
export interface Loose {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	/** About its own x after the yaw (#955): in the fist it stands on its edge; absent, flat. */
	readonly tip?: number;
}

const near = (eye: Vec3, at: Vec3, r: number) =>
	(eye.x - at.x) ** 2 + (eye.y - at.y) ** 2 + (eye.z - at.z) ** 2 <= r * r;

/** Boombox `j`'s look this frame: its phase, and destroyed (`silent`) it played (#787). */
const stereoOf = (shown: CassetteShown, j: number, fallen: boolean, dead: boolean): StereoLook => {
	const phase = shown.stereos[j] ?? 'shelf';
	return stereoShows(phase, { played: phase === 'silent', fallen, dead });
};

/**
 * The models standing this frame, by what `shown` says and the eye: each
 * disc on its desk till it is taken, each boombox till its building falls
 * (or, with `?deadradio=off`, till it is destroyed), and its display only
 * while the song plays from it (`stereoShows`).
 */
export function cassettePlacements(
	sites: CassetteSites,
	shown: CassetteShown,
	eye: Vec3,
	fallen: (building: number) => boolean = () => false,
	dead = true,
	/** The tape in the hand or on the ground (#918): drawn there, near the eye. */
	loose: Loose | null = null
): Placement[] {
	const out: Placement[] = [];
	sites.stores.forEach((store, i) => {
		if (shown.discs[i] && near(eye, store.at, CASSETTE_LOOK.near)) out.push(place(TAPE, store));
	});
	if (shown.loose && loose && near(eye, loose, CASSETTE_LOOK.near))
		out.push({
			item: TAPE,
			x: loose.x,
			y: loose.y,
			z: loose.z,
			yaw: loose.yaw,
			scale: CARRY.tapeScale,
			prop: -1,
			...(loose.tip ? { tip: loose.tip } : {})
		});
	sites.stereos.forEach((stereo, j) => {
		const shows = stereoOf(shown, j, fallen(stereo.building), dead);
		if (!shows.stereo || !near(eye, stereo.at, CASSETTE_LOOK.near)) return;
		out.push(place(BOOMBOX, stereo, CASSETTE_LOOK.boombox));
		if (shows.display) out.push(place(DISPLAY, stereo, CASSETTE_LOOK.boombox));
	});
	return out;
}

/**
 * The desks this frame: one under each disc and one under each boombox, near
 * the eye, its shop standing. It stays when the disc is taken: it is the
 * shop's now.
 */
export function deskPlacements(
	sites: CassetteSites,
	eye: Vec3,
	fallen: (building: number) => boolean = () => false
): Placement[] {
	return allShops(sites)
		.filter((s) => !fallen(s.building) && near(eye, s.at, CASSETTE_LOOK.near))
		.map((s) => ({
			item: OWN_DESK,
			x: s.at.x,
			y: s.at.y,
			z: s.at.z,
			yaw: s.yaw,
			scale: 1,
			prop: -1
		}));
}

/** The cracked display's quad (#819): two triangles. */
const CRACKED_TRIANGLES = 2;

const CRACKED_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec3 vColor;
uniform sampler2D art;
uniform float lit;
uniform vec3 eye;
uniform vec3 haze;
uniform vec3 hazeRange;
void main() {
	vec4 a = texture2D(art, vUV);
	// The art's red is the cracks, its green the letters.
	vec3 glass = vec3(0.025, 0.04, 0.03);
	vec3 green = vec3(0.38, 1.0, 0.42);
	vec3 c = glass + green * a.g * lit;
	c = mix(c, vec3(0.62, 0.68, 0.66), a.r * 0.75);
	float far = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	gl_FragColor = vec4(mix(c, haze, h), 1.0);
}`;

/**
 * The cracked display's art (#819 C): PLAYING in the green channel, the crack
 * pattern (core/cassette/deadRadio crackPattern) in the red, on black. Our own
 * lettering; nothing copied.
 */
export function drawCrackedDisplay(ctx: CanvasRenderingContext2D, w = 256, h = 64): void {
	ctx.globalCompositeOperation = 'source-over';
	ctx.fillStyle = '#000';
	ctx.fillRect(0, 0, w, h);
	ctx.globalCompositeOperation = 'lighter';
	ctx.fillStyle = '#00ff00';
	letter(
		ctx,
		'PLAYING',
		'mono',
		{ cx: w / 2, cy: h / 2 + 1, w: w * 0.92, h: h * 0.72 },
		{ fill: '#00ff00' }
	);
	ctx.strokeStyle = '#ff0000';
	ctx.lineCap = 'round';
	crackPattern().forEach((c, i) => {
		ctx.lineWidth = i % 3 === 0 ? 1.6 : 1;
		ctx.beginPath();
		// The crack's y runs up; the canvas's runs down.
		ctx.moveTo(c.x0 * w, (1 - c.y0) * h);
		ctx.lineTo(c.x1 * w, (1 - c.y1) * h);
		ctx.stroke();
	});
	ctx.globalCompositeOperation = 'source-over';
}

/**
 * The cracked display over the boombox's glass (#819): a quad under `parent`
 * (the stereo's spot on its desk), one unit square at its origin facing +z,
 * placed and sized onto the glass by its owner. Null without a canvas (the
 * engine-free tests).
 */
function crackedMesh(scene: Scene, look: CityLook, parent: TransformNode): Mesh | null {
	if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
	const mesh = new Mesh('Cassette: cracked display', scene);
	const data = new VertexData();
	data.positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
	// Seen from the front (+z), -x is the viewer's right; DynamicTexture's v runs up.
	data.uvs = [1, 0, 0, 0, 0, 1, 1, 1];
	data.colors = Array.from({ length: 16 }, () => 1);
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh, false);
	const texture = new DynamicTexture(
		'Cassette: cracked display',
		{ width: 256, height: 64 },
		scene,
		true
	);
	drawCrackedDisplay(texture.getContext() as unknown as CanvasRenderingContext2D);
	texture.update(true);
	const m = new ShaderMaterial(
		'Cassette: cracked display',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: CRACKED_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'eye', 'haze', 'hazeRange', 'lit'],
			samplers: ['art']
		}
	);
	m.setTexture('art', texture);
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setFloat('lit', 0);
	m.backFaceCulling = false;
	coplanar(m, 'cassetteArt');
	mesh.material = m;
	mesh.parent = parent;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	return mesh;
}

/** Where the glass is on the stand-in deck (stereoDeckGeometry), in its units before the boombox's scale: centre, half size. */
const DECK_GLASS = { at: [0, 0.15, 0.176], half: [0.12, 0.04] } as const;

/** The boombox's height on its desk (m), at its scale (#748): the smoke leaves it just under its top. */
const STEREO_HEIGHT = itemSize(BOOMBOX)[1] * CASSETTE_LOOK.boombox;

/** A model on its shop's desk: `top` over the floor, square to the desk, at `scale`. */
function place(item: ItemRef, shop: Shop, scale = 1): Placement {
	const { x, y, z } = shop.at;
	return { item, x, y: y + shop.top, z, yaw: shop.yaw, scale, prop: -1 };
}

/** The models' key for a frame's placements: rebuilt only when it changes. */
const keyOf = (ps: readonly Placement[]) =>
	ps
		.map((p) =>
			p.item === TAPE ? `${p.item}@${p.x},${p.y},${p.z},${p.yaw},${p.tip ?? 0}` : p.item
		)
		.join(' ');

export function createCassetteView(
	scene: Scene,
	sites: CassetteSites,
	look: CityLook,
	/** Load the tape's and boombox's kits (false in the engine-free tests: the stand-ins stay). */
	kits = true,
	/** Each record store's signs, in `stores` order (core/cassette/signs storeSigns); none in the engine-free tests. */
	storeSigns: readonly (readonly StoreSign[])[] = [],
	/** The dead radio (#787): false is `?deadradio=off`, a destroyed stereo gone. */
	dead = true
): CassetteView {
	const mat = material(scene, look, 'Cassette');
	// On the floor (a desk's stand-in), or `top` over it (what rests on the desk).
	const at3 = (m: Mesh, shop: Shop, onTop: boolean) => {
		m.position.set(shop.at.x, shop.at.y + (onTop ? shop.top : 0), shop.at.z);
		m.rotation.y = shop.yaw;
		return m;
	};
	// Each record store (#1482): its desk's stand-in, its disc's, its signs.
	const stores = sites.stores.map((store, i) => {
		const signs = signMesh(scene, store, storeSigns[i] ?? [], look);
		const { door } = store;
		return {
			store,
			stand: at3(toMesh('Cassette: desk', deskGeometry(), scene, mat), store, false),
			shell: at3(toMesh('Cassette: tape', tapeShellGeometry(), scene, mat), store, true),
			signs,
			signMat: signs?.material as ShaderMaterial | undefined,
			signAt: { x: (door.a[0] + door.b[0]) / 2, y: door.y1, z: (door.a[1] + door.b[1]) / 2 }
		};
	});
	// The disc out of its shop (#918): the stand-in, wherever it is loose.
	const looseShell = toMesh('Cassette: tape', tapeShellGeometry(), scene, mat);
	looseShell.setEnabled(false);
	// Each radio shop: its desk's stand-in, its deck's, and the dead radio (#787, #819).
	const stereos = sites.stereos.map((stereo) => {
		// The cracked display (#819), on the stereo's spot, turned as its desk.
		const spot = new TransformNode('Cassette: stereo spot', scene);
		spot.position.set(stereo.at.x, stereo.at.y + stereo.top, stereo.at.z);
		spot.rotation.y = stereo.yaw;
		const cracked = dead ? crackedMesh(scene, look, spot) : null;
		// The dead radio's plume (#787): one draw call while it smokes, none else.
		const plume = dead ? createRadioSmoke(seeded(787)) : null;
		const smoke = plume
			? createSmokeView(scene, 'Cassette: dead radio smoke', plume.capacity, {
					...CAR_SMOKE_LOOK,
					key: look.key,
					haze: look.haze,
					hazeRange: look.hazeRange
				})
			: null;
		return {
			stereo,
			counter: at3(toMesh('Cassette: stereo desk', deskGeometry(), scene, mat), stereo, false),
			deck: at3(toMesh('Cassette: stereo', stereoDeckGeometry(), scene, mat), stereo, true),
			spot,
			cracked,
			crackedMat: cracked?.material as ShaderMaterial | undefined,
			plume,
			smoke,
			// Out of the deck, just under the boombox's top, at its scale on the desk.
			smokeAt: {
				x: stereo.at.x,
				y: stereo.at.y + stereo.top + STEREO_HEIGHT - DEAD_RADIO.sink,
				z: stereo.at.z
			}
		};
	});
	// Onto the glass, in the boombox's units at its scale: the stand-in's till the model's is in.
	const onGlass = (cx: number, cy: number, z: number, w: number, h: number) => {
		const k = CASSETTE_LOOK.boombox;
		for (const { cracked } of stereos) {
			cracked?.position.set(cx * k, cy * k, z * k);
			cracked?.scaling.set(w * k, h * k, 1);
		}
	};
	onGlass(
		DECK_GLASS.at[0],
		DECK_GLASS.at[1],
		DECK_GLASS.at[2],
		DECK_GLASS.half[0] * 2,
		DECK_GLASS.half[1] * 2
	);
	const meshes = [
		...stores.flatMap((s) => [s.stand, s.shell, ...(s.signs ? [s.signs] : [])]),
		looseShell,
		...stereos.flatMap((s) => [s.counter, s.deck, ...(s.cracked ? [s.cracked] : [])])
	];
	const first = sites.stores[0] ?? sites.stereos[0]!;
	// David's models (#539), once their kits are in; till then the stand-ins.
	let set: InstanceSet | null = null;
	// The desks brought in (#655), from the office pack's kit, once it is in.
	let desks: InstanceSet | null = null;
	let disposed = false;
	let shown = '';
	let deskShown = '';
	if (kits)
		void loadKit(scene, 'office')
			.then((office) => {
				if (disposed || !office.has(OWN_DESK)) return;
				desks = new InstanceSet(
					scene,
					new Map([[OWN_DESK, office.get(OWN_DESK)!]]),
					[{ ...place(OWN_DESK, first), y: first.at.y }],
					{
						name: 'Cassette desks',
						// In the shops, where the sun never reaches (#1650).
						shadow: 'interior-only',
						look,
						parent: null,
						reach: () => CASSETTE_LOOK.near,
						// The office furniture's InstanceSet draws the same desk: its own buffers.
						ownGeometry: true
					}
				);
				desks.replace([]);
				deskShown = '';
			})
			.catch((e: unknown) => console.warn("Minmei's cassette: the desk did not load", e));
	if (kits)
		void Promise.all([loadKit(scene, 'tape'), loadKit(scene, 'boombox')])
			.then(([tape, boombox]) => {
				if (disposed) return;
				const items = new Map([...tape, ...boombox]);
				if (![TAPE, BOOMBOX, DISPLAY].every((i) => items.has(i))) return;
				set = new InstanceSet(
					scene,
					items,
					[TAPE, BOOMBOX, DISPLAY].map((item) => place(item, first)),
					{
						name: 'Cassette',
						look,
						parent: null,
						reach: () => CASSETTE_LOOK.near,
						// On a shop's desk, where the sun never reaches (#1650).
						shadow: 'interior-only'
					}
				);
				set.replace([]);
				shown = '';
				// The model's glass: where its lit display sits, a hair in front of it.
				const glass = items.get(DISPLAY)!.parts[0]?.mesh;
				if (glass) {
					const { minimum: lo, maximum: hi } = glass.getBoundingInfo().boundingBox;
					onGlass(
						(lo.x + hi.x) / 2,
						(lo.y + hi.y) / 2,
						hi.z + 0.004,
						(hi.x - lo.x) * 1.04,
						(hi.y - lo.y) * 1.25
					);
				}
			})
			.catch((e: unknown) => console.warn("Minmei's cassette: its models did not load", e));
	const at = new Vector3();
	return {
		frame(now, eye, fallen, clockMs = 0, loose) {
			at.set(eye.x, eye.y, eye.z);
			stores.forEach((s, i) => {
				const down = fallen?.(s.store.building) ?? false;
				const nearIt = near(eye, s.store.at, CASSETTE_LOOK.near);
				// The desk's stand-in till the office kit's desk is in; the disc's while on its shelf.
				s.stand.setEnabled(!desks && !down && nearIt);
				s.shell.setEnabled(!set && !!now.discs[i] && nearIt);
				s.signs?.setEnabled(!down && near(eye, s.signAt, CASSETTE_LOOK.signNear));
				s.signMat?.setVector3('eye', at);
			});
			// The stand-in disc wherever it is loose (#918).
			const out = now.loose ? (loose ?? null) : null;
			if (out) {
				looseShell.position.set(out.x, out.y, out.z);
				looseShell.rotation.y = out.yaw;
				looseShell.rotation.x = out.tip ?? 0;
			}
			looseShell.setEnabled(!set && !!out && near(eye, out, CASSETTE_LOOK.near));
			stereos.forEach((s, j) => {
				const down = fallen?.(s.stereo.building) ?? false;
				const nearIt = near(eye, s.stereo.at, CASSETTE_LOOK.near);
				const shows = stereoOf(now, j, down, dead);
				s.counter.setEnabled(!desks && !down && nearIt);
				s.deck.setEnabled(!set && shows.stereo && nearIt);
				// The cracked display (#819): dim, stuttering in brief bursts, on the run's clock.
				s.cracked?.setEnabled(shows.cracked && nearIt);
				if (s.crackedMat && shows.cracked && nearIt) {
					s.crackedMat.setFloat('lit', crackedLevel(clockMs));
					s.crackedMat.setVector3('eye', at);
				}
				if (s.plume && s.smoke) {
					// Smoking only near: the plume is the shop's, seen from inside or its door.
					s.plume.frame(shows.smoke && nearIt, s.smokeAt, clockMs / 1000);
					if (s.plume.busy || s.smoke.drawn)
						s.smoke.frame(s.plume.system, clockMs / 1000, OVERDRAW_BUDGET.desktop);
				}
			});
			mat.setVector3('eye', at);
			if (set) {
				const placed = cassettePlacements(sites, now, eye, fallen, dead, loose ?? null);
				const key = keyOf(placed);
				if (key !== shown) {
					shown = key;
					set.replace(placed);
				}
				set.setEye(at);
				set.updateFixed(at);
			}
			if (desks) {
				const placed = deskPlacements(sites, eye, fallen);
				const key = placed.map((p) => `${p.x},${p.z}`).join(' ');
				if (key !== deskShown) {
					deskShown = key;
					desks.replace(placed);
				}
				desks.setEye(at);
				desks.updateFixed(at);
			}
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const m of meshes)
				if (m.isEnabled()) {
					drawCalls++;
					triangles += m.getTotalIndices() / 3;
				}
			for (const { smoke } of stereos)
				if (smoke?.mesh.isVisible) {
					drawCalls++;
					triangles += 2 * smoke.drawn;
				}
			for (const kit of [set?.stats(), desks?.stats()]) {
				drawCalls += kit?.drawCalls ?? 0;
				triangles += kit?.triangles ?? 0;
			}
			return { drawCalls, triangles };
		},
		dispose() {
			disposed = true;
			for (const m of meshes) m.dispose();
			set?.dispose();
			desks?.dispose();
			for (const s of stereos) {
				s.smoke?.dispose();
				s.cracked?.dispose(false, true);
				s.spot.dispose();
			}
			mat.dispose();
			for (const s of stores) s.signMat?.dispose();
		}
	};
}
