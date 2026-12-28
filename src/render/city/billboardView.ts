// The Miss Macross billboard (#271): the board on a roof by the boulevard and its
// posters at street level (core/city/billboard places them). Standard since
// David kept it (2026-12-09); `?billboard=off` builds none of it.
//
// All of it is one 512 px canvas texture drawn in code, in the shop signs'
// inked pastel style: lettering and an abstract sunburst, no character, no
// likeness, nothing copied from the show. One mesh per building it stands or
// hangs on (#2542), so a fallen building takes its own piece with it.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { BILLBOARD, type MissMacross, type WallBoard } from '../../core/city/billboard';
import { Geo } from './geometry';
import { toMesh } from './index';
import { SIMPLE_VERTEX } from './shader';
import type { CityLook } from './looks';
import { coplanar } from '../coplanar';
import { letter, onSignFonts, type LetteredQuad, type SignFace } from './signText';
import { castShadow } from '../shadowPolicy';

/** The texture's side: the board's art in the top half, two posters below. */
export const ART_SIZE = 512;
/** The board's thickness; a poster lies nearly flat on its wall. */
const BOARD_DEPTH = 0.5;
const POSTER_OFF = 0.1;

const INK = '#2b2333';
const CREAM = '#f7eedb';
const PINK = '#f3aec0';
const ROSE = '#d23c6c';
const LAVENDER = '#c4bbef';

/** Texture cells, in canvas pixels: [x, y, w, h]. */
const CELLS = {
	board: [0, 0, 512, 256],
	posterA: [0, 256, 256, 256],
	posterB: [256, 256, 256, 256]
} as const;
type Cell = readonly [number, number, number, number];

/** A point well inside the board's ink border, for the board's edges. */
const INK_AT: readonly [number, number] = [5, 5];

const BILLBOARD_FRAGMENT = /* glsl */ `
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

export interface BillboardView {
	readonly meshes: readonly Mesh[];
	readonly triangles: number;
	/** The buildings the pieces belong to, each with its mesh: for a headless check. */
	readonly pieces: readonly { readonly building: number; readonly mesh: Mesh }[];
}

export function createBillboardView(
	scene: Scene,
	placed: MissMacross,
	look: CityLook,
	/** Render only reads (#2542): true once the building has fallen; its piece is then not drawn. */
	fallen?: (building: number) => boolean
): BillboardView | null {
	// No canvas (node, the tests): nothing to letter it with.
	const canvas = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
	if (!placed.billboard || !canvas) return null;
	// Each building's pieces in one mesh, the board's first.
	const groups = new Map<number, Geo>();
	const geoOf = (building: number) => {
		let g = groups.get(building);
		if (!g) groups.set(building, (g = new Geo()));
		return g;
	};
	if (placed.billboard) board(geoOf(placed.billboard.building), placed.billboard);
	placed.posters.forEach((p, i) =>
		poster(geoOf(p.building), p, i % 2 ? CELLS.posterB : CELLS.posterA)
	);
	const pieces = [...groups].map(([building, g]) => ({
		building,
		mesh: toMesh(g, `Miss Macross billboard ${building}`, scene)
	}));
	const meshes = pieces.map((x) => x.mesh);
	// The board on its roof and the posters by the boulevard cast (#1650).
	castShadow(scene, meshes);
	const m = new ShaderMaterial(
		'Miss Macross billboard',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: BILLBOARD_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'eye', 'haze', 'hazeRange'],
			samplers: ['art']
		}
	);
	m.setTexture('art', artTexture(scene));
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	coplanar(m, 'billboard');
	for (const mesh of meshes) mesh.material = m;
	const eye = new Vector3();
	// Any piece may be down while another stands: each hands the shader the eye.
	for (const mesh of meshes)
		mesh.onBeforeRenderObservable.add(() => {
			const camera = scene.activeCamera;
			if (!camera) return;
			eye.copyFrom(camera.globalPosition);
			m.setVector3('eye', eye);
		});
	// A fallen building's piece goes with it; a new run's reset brings it back. It is
	// `isVisible`, not `isEnabled`: the arrival hides the whole city by enabling its meshes.
	if (fallen) {
		const frame = scene.onBeforeRenderObservable.add(() => {
			for (const { building, mesh } of pieces) mesh.isVisible = !fallen(building);
		});
		pieces[0]?.mesh.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(frame));
	}
	return {
		meshes,
		pieces,
		triangles: meshes.reduce((n, mesh) => n + mesh.getTotalIndices() / 3, 0)
	};
}

/** A cell's corners in texture space: DynamicTexture is flipped, row 0 the canvas's top. */
function uvs(cell: Cell): [[number, number], [number, number], [number, number], [number, number]] {
	const [x, y, w, h] = cell;
	const u0 = x / ART_SIZE,
		u1 = (x + w) / ART_SIZE;
	const v1 = 1 - y / ART_SIZE,
		v0 = 1 - (y + h) / ART_SIZE;
	// As the shop signs: u0 at local +x, which is the viewer's left.
	return [
		[u0, v0],
		[u1, v0],
		[u1, v1],
		[u0, v1]
	];
}

const WHITE = { color: [1, 1, 1] as const, pattern: 0 as const };
// The art's own colours, a touch under full so it sits with the shaded walls.
const ART = { color: [0.95, 0.95, 0.95] as const, pattern: 0 as const };

function board(g: Geo, b: WallBoard) {
	g.place = { x: b.x, y: b.y, z: b.z, yaw: b.yaw, size: 1 };
	const w = b.width / 2,
		h = b.height,
		d = BOARD_DEPTH;
	g.quad([w, 0, d], [-w, 0, d], [-w, h, d], [w, h, d], ART, uvs(CELLS.board));
	// Its edges in the border's ink, as the city's ink lines its other boards.
	const u = INK_AT[0] / ART_SIZE,
		v = 1 - INK_AT[1] / ART_SIZE;
	const ink: [number, number][] = [
		[u, v],
		[u, v],
		[u, v],
		[u, v]
	];
	// Wound as Geo.box's faces: outward normal is (d - a) x (b - a).
	g.quad([-w, 0, d], [-w, 0, 0], [-w, h, 0], [-w, h, d], WHITE, ink);
	g.quad([w, 0, 0], [w, 0, d], [w, h, d], [w, h, 0], WHITE, ink);
	g.quad([-w, h, 0], [w, h, 0], [w, h, d], [-w, h, d], WHITE, ink);
	g.quad([-w, 0, d], [w, 0, d], [w, 0, 0], [-w, 0, 0], WHITE, ink);
	// Its legs down to the roof, three of them under so long a board.
	for (const x of [-w * 0.7, 0, w * 0.7])
		inkBox(g, x - 0.25, x + 0.25, -BILLBOARD.legs, 0, 0, d, ink);
	g.place = { x: 0, y: 0, z: 0, yaw: 0, size: 1 };
}

/** A box in the border's ink, its four sides (its top is under the board, its bottom on the roof). */
function inkBox(
	g: Geo,
	x0: number,
	x1: number,
	y0: number,
	y1: number,
	z0: number,
	z1: number,
	ink: [number, number][]
) {
	g.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], WHITE, ink);
	g.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], WHITE, ink);
	g.quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], WHITE, ink);
	g.quad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], WHITE, ink);
}

function poster(g: Geo, p: WallBoard, cell: Cell) {
	g.place = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, size: 1 };
	const w = p.width / 2,
		h = p.height;
	g.quad(
		[w, 0, POSTER_OFF],
		[-w, 0, POSTER_OFF],
		[-w, h, POSTER_OFF],
		[w, h, POSTER_OFF],
		ART,
		uvs(cell)
	);
	g.place = { x: 0, y: 0, z: 0, yaw: 0, size: 1 };
}

function artTexture(scene: Scene): DynamicTexture {
	const texture = new DynamicTexture(
		'Miss Macross billboard',
		{ width: ART_SIZE, height: ART_SIZE },
		scene,
		true
	);
	const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
	const draw = () => {
		drawArt(ctx);
		texture.update(true);
	};
	draw();
	onSignFonts(draw);
	return texture;
}

/**
 * The art, all in code. The board: MISS IDOL (David's name for it, #3479) in rose with an inked outline
 * over a pink-and-cream sunburst, the pageant's year on an ink band, a simple
 * stage microphone at each end of it. Two posters in the same hand. The words
 * are the pageant's name in this game and invented lines; nothing is from the show.
 */
export function drawArt(ctx: CanvasRenderingContext2D): void {
	ctx.clearRect(0, 0, ART_SIZE, ART_SIZE);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.lineJoin = 'round';

	// The board.
	{
		const [x, y, w, h] = CELLS.board;
		sunburst(ctx, x, y, w, h, x + w / 2, y + h * 1.05, CREAM, PINK, 22);
		glow(ctx, x, y, w, h, x + w / 2, y + h * 0.95, 'rgba(255, 214, 170, 0.75)');
		inked(ctx, 'MISS IDOL', x + w / 2, y + 92, w - 56, 100);
		band(ctx, x + 40, y + 168, w - 80, 46);
		small(ctx, 'CITY SECTION 2 PAGEANT  2009', x + w / 2, y + 192, w - 160, 24, CREAM);
		microphone(ctx, x + 64, y + 191);
		microphone(ctx, x + w - 64, y + 191);
		border(ctx, x, y, w, h, 10);
	}
	// Poster A: pink, the name stacked.
	{
		const [x, y, w, h] = CELLS.posterA;
		sunburst(ctx, x, y, w, h, x + w / 2, y + h * 1.1, PINK, CREAM, 16);
		inked(ctx, 'MISS', x + w / 2, y + 58, w - 50, 68);
		inked(ctx, 'IDOL', x + w / 2, y + 126, w - 50, 68);
		band(ctx, x + 28, y + 176, w - 56, 40);
		small(ctx, '2009', x + w / 2, y + 197, w - 96, 24, CREAM);
		border(ctx, x, y, w, h, 8);
	}
	// Poster B: cream and lavender, the final night.
	{
		const [x, y, w, h] = CELLS.posterB;
		sunburst(ctx, x, y, w, h, x + w / 2, y - h * 0.1, CREAM, LAVENDER, 16);
		small(ctx, 'FINAL NIGHT', x + w / 2, y + 52, w - 40, 22, INK);
		inked(ctx, 'MISS', x + w / 2, y + 100, w - 50, 58);
		inked(ctx, 'IDOL', x + w / 2, y + 160, w - 50, 58);
		microphone(ctx, x + w / 2, y + 216);
		border(ctx, x, y, w, h, 8);
	}
}

/** The TV card's canvas (#1059): a TV's 16:9-ish glass. */
export const BROADCAST_SIZE = { width: 256, height: 160 } as const;

/**
 * The Miss Macross broadcast's title card on a TV left on (#1059), in the
 * billboard's hand: the name over a sunburst, a LIVE mark, the pageant's
 * line on an ink band. Lettering and a sunburst only: no character, no
 * likeness, nothing from the show.
 */
export function drawBroadcast(ctx: CanvasRenderingContext2D): void {
	const { width: w, height: h } = BROADCAST_SIZE;
	ctx.clearRect(0, 0, w, h);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.lineJoin = 'round';
	sunburst(ctx, 0, 0, w, h, w / 2, h * 1.1, CREAM, PINK, 18);
	glow(ctx, 0, 0, w, h, w / 2, h, 'rgba(255, 214, 170, 0.75)');
	inked(ctx, 'MISS IDOL', w / 2, 74, w - 36, 60);
	band(ctx, 22, 112, w - 44, 26);
	small(ctx, 'CITY SECTION 2 PAGEANT  2009', w / 2, 125, w - 70, 15, CREAM);
	// The LIVE mark, top left: a rose tab with a cream dot.
	ctx.fillStyle = ROSE;
	ctx.fillRect(14, 12, 58, 22);
	ctx.fillStyle = CREAM;
	ctx.beginPath();
	ctx.arc(25, 23, 4.5, 0, Math.PI * 2);
	ctx.fill();
	small(ctx, 'LIVE', 49, 23, 34, 15, CREAM);
}

/** Rays from (cx, cy) in two alternating colours, clipped to the cell. */
function sunburst(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	cx: number,
	cy: number,
	ground: string,
	ray: string,
	rays: number
) {
	ctx.save();
	ctx.beginPath();
	ctx.rect(x, y, w, h);
	ctx.clip();
	ctx.fillStyle = ground;
	ctx.fillRect(x, y, w, h);
	ctx.fillStyle = ray;
	const r = Math.hypot(w, h) * 1.2;
	const step = (Math.PI * 2) / (rays * 2);
	for (let i = 0; i < rays * 2; i += 2) {
		const a0 = i * step,
			a1 = a0 + step;
		ctx.beginPath();
		ctx.moveTo(cx, cy);
		ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
		ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();
}

/** A soft warm light off the burst's centre: the procedural gradient. */
function glow(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	cx: number,
	cy: number,
	colour: string
) {
	ctx.save();
	ctx.beginPath();
	ctx.rect(x, y, w, h);
	ctx.clip();
	const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 1.1);
	g.addColorStop(0, colour);
	g.addColorStop(1, 'rgba(255, 214, 170, 0)');
	ctx.fillStyle = g;
	ctx.fillRect(x, y, w, h);
	ctx.restore();
}

/** The pageant's name's face, and its small print's (signText.ts). */
const NAME_FACE: SignFace = 'round';
const SMALL_FACE: SignFace = 'condensed';

/** Rose lettering with a thick ink outline, fitted to `maxWidth`. */
function inked(
	ctx: CanvasRenderingContext2D,
	text: string,
	cx: number,
	cy: number,
	maxWidth: number,
	size: number
) {
	letter(
		ctx,
		text,
		NAME_FACE,
		{ cx, cy, w: maxWidth, h: size * 1.1 },
		{ fill: ROSE, stroke: { colour: INK, share: 0.14, min: 4 }, max: size }
	);
}

/** A line of small print, up to `size`, fitted to `maxWidth`. */
function small(
	ctx: CanvasRenderingContext2D,
	text: string,
	cx: number,
	cy: number,
	maxWidth: number,
	size: number,
	colour: string
) {
	letter(
		ctx,
		text,
		SMALL_FACE,
		{ cx, cy, w: maxWidth, h: size * 1.25 },
		{ fill: colour, max: size }
	);
}

/** The board's and each poster's lettered face, for signText.test.ts: each quad shows its whole cell. */
export function billboardQuads(placed: MissMacross): LetteredQuad[] {
	const quad = (kind: string, b: WallBoard, cell: Cell): LetteredQuad => ({
		kind,
		label: 'MISS IDOL',
		w: b.width,
		h: b.height,
		cellW: cell[2],
		cellH: cell[3]
	});
	return [
		...(placed.billboard ? [quad('Miss Macross board', placed.billboard, CELLS.board)] : []),
		...placed.posters.map((p, i) =>
			quad('Miss Macross poster', p, i % 2 ? CELLS.posterB : CELLS.posterA)
		)
	];
}

/** A rounded ink band for a line of small cream lettering. */
function band(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
	const r = h / 2;
	ctx.fillStyle = INK;
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.lineTo(x + w - r, y);
	ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
	ctx.lineTo(x + r, y + h);
	ctx.arc(x + r, y + r, r, Math.PI / 2, (Math.PI * 3) / 2);
	ctx.closePath();
	ctx.fill();
}

/** A plain stage microphone: a round head on a short handle, cream with ink lines. */
function microphone(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
	ctx.save();
	ctx.lineWidth = 3;
	ctx.strokeStyle = INK;
	ctx.fillStyle = PINK;
	ctx.beginPath();
	ctx.moveTo(cx - 4, cy - 2);
	ctx.lineTo(cx + 4, cy - 2);
	ctx.lineTo(cx + 2.5, cy + 17);
	ctx.lineTo(cx - 2.5, cy + 17);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = CREAM;
	ctx.beginPath();
	ctx.arc(cx, cy - 9, 9, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(cx - 8, cy - 9);
	ctx.lineTo(cx + 8, cy - 9);
	ctx.stroke();
	ctx.restore();
}

/** The ink frame round a cell, its outer edge flush with the cell's. */
function border(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	t: number
) {
	ctx.fillStyle = INK;
	ctx.fillRect(x, y, w, t);
	ctx.fillRect(x, y + h - t, w, t);
	ctx.fillRect(x, y, t, h);
	ctx.fillRect(x + w - t, y, t, h);
	ctx.strokeStyle = CREAM;
	ctx.lineWidth = 2;
	ctx.strokeRect(x + t + 3, y + t + 3, w - 2 * t - 6, h - 2 * t - 6);
}
