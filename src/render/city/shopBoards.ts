// The two shops' rooftop billboards (#690, core/cassette/boards places them):
// RECORDS & DISCS over Minmei's record store, RADIO & STEREO over the radio
// shop, so both are spotted from the air. `?shopboards=off` builds none.
//
// Drawn as the Miss Macross board is (billboardView.ts): one canvas texture
// in code, in the shop signs' inked pastel style, lettering and an abstract
// disc or boombox only, no likeness. On legs, lettered on both faces, its
// edges and legs in the border's ink.
//
// Taste call (taste:colour-lighting, #690; a guess, not yet seen by David):
// they stand out from the city's other roof boards by being bigger, higher
// (core/cassette/boards SHOP_BOARD) and lit: a row of marquee bulbs round
// each, and only half the city's haze on them, so they still read from far
// across the city where the haze greys everything else.
//
// One mesh a board (a fallen building takes its own), one material: two draw
// calls, a few dozen triangles.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { BoardShop, ShopBoard } from '../../core/cassette/boards';
import { Geo } from './geometry';
import { toMesh } from './index';
import { SIMPLE_VERTEX } from './shader';
import type { CityLook } from './looks';
import { letter, onSignFonts, type LetteredQuad } from './signText';
import { castShadow } from '../shadowPolicy';

/** The texture's side: each shop's art in a band 512 by 192, the board's own aspect near enough. */
export const BOARD_ART = 512;
const BOARD_DEPTH = 0.5;

const INK = '#2b2333';
const CREAM = '#f7eedb';
const BULB = '#fff6c2';

type Cell = readonly [number, number, number, number];
/** Each shop's band of the texture: its top row. */
const BANDS: Readonly<Record<BoardShop, number>> = { records: 0, radio: 256 };
/** A full-size board's shape (core/cassette/boards SHOP_BOARD, 24 by 9). */
const FULL_ASPECT = 512 / 192;

/**
 * A shop's art cell, at its board's own shape (#995): a board cut down by the
 * girders' airspace, or a narrow roof, gets art drawn to its shape, so its
 * lettering is never stretched to fit. 512 wide down to 2:1, 256 high below.
 */
export function boardCell(shop: BoardShop, aspect = FULL_ASPECT): Cell {
	const y = BANDS[shop];
	return aspect >= 2
		? [0, y, BOARD_ART, Math.round(BOARD_ART / aspect)]
		: [0, y, Math.round(256 * aspect), 256];
}

/** Each shop's board's shape, width over height, for the art. */
type Aspects = Partial<Record<BoardShop, number>>;
const aspectsOf = (boards: readonly ShopBoard[]): Aspects =>
	Object.fromEntries(boards.map((b) => [b.shop, b.width / b.height]));

/** A point well inside the board's ink border, for its edges and legs. */
const INK_AT: readonly [number, number] = [4, 4];

/** Lit (#690): only `HAZE_SHARE` of the city's haze, so it reads from far off. */
export const HAZE_SHARE = 0.5;

const FRAGMENT = /* glsl */ `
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
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z * ${HAZE_SHARE.toFixed(2)};
	gl_FragColor = vec4(mix(c, haze, h), 1.0);
}`;

export interface ShopBoardsView {
	/** This frame: a board whose building has fallen (#454) goes with it. */
	frame(fallen?: (building: number) => boolean): void;
	/** Draw calls and triangles this frame, for a headless check. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createShopBoards(
	scene: Scene,
	boards: readonly ShopBoard[],
	look: CityLook
): ShopBoardsView | null {
	// No canvas (node, the tests): nothing to letter them with.
	const canvas = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
	if (!boards.length || !canvas) return null;
	const m = new ShaderMaterial(
		'Shop billboards',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'eye', 'haze', 'hazeRange'],
			samplers: ['art']
		}
	);
	const texture = artTexture(scene, aspectsOf(boards));
	m.setTexture('art', texture);
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	const meshes = boards.map((b) => {
		const g = new Geo();
		board(g, b, boardCell(b.shop, b.width / b.height));
		const mesh = toMesh(g, `Shop billboard: ${b.shop}`, scene);
		mesh.material = m;
		// On its legs on the roof: it casts there (#1650).
		castShadow(scene, [mesh]);
		return { mesh, building: b.building };
	});
	const eye = new Vector3();
	// Either may be down while the other stands: each hands the shader the eye.
	const see = () => {
		const camera = scene.activeCamera;
		if (camera) m.setVector3('eye', eye.copyFrom(camera.globalPosition));
	};
	for (const { mesh } of meshes) mesh.onBeforeRenderObservable.add(see);
	return {
		frame(fallen) {
			for (const { mesh, building } of meshes) {
				const up = !fallen?.(building);
				if (mesh.isEnabled() !== up) mesh.setEnabled(up);
			}
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const { mesh } of meshes)
				if (mesh.isEnabled()) {
					drawCalls++;
					triangles += mesh.getTotalIndices() / 3;
				}
			return { drawCalls, triangles };
		},
		dispose() {
			for (const { mesh } of meshes) mesh.dispose();
			m.dispose();
			texture.dispose();
		}
	};
}

/** A cell's corners in texture space, from the quad's first corner (the viewer's left): DynamicTexture is flipped, row 0 the canvas's top. */
function uvs(cell: Cell): [[number, number], [number, number], [number, number], [number, number]] {
	const [x, y, w, h] = cell;
	const u0 = x / BOARD_ART,
		u1 = (x + w) / BOARD_ART;
	const v1 = 1 - y / BOARD_ART,
		v0 = 1 - (y + h) / BOARD_ART;
	return [
		[u0, v0],
		[u1, v0],
		[u1, v1],
		[u0, v1]
	];
}

const WHITE = { color: [1, 1, 1] as const, pattern: 0 as const };

function board(g: Geo, b: ShopBoard, cell: Cell) {
	g.place = { x: b.x, y: b.y, z: b.z, yaw: b.yaw, size: 1 };
	const w = b.width / 2,
		h = b.height,
		d = BOARD_DEPTH;
	// Its face toward the street (+z), and its back lettered too, read the right way round.
	g.quad([w, 0, d], [-w, 0, d], [-w, h, d], [w, h, d], WHITE, uvs(cell));
	g.quad([-w, 0, 0], [w, 0, 0], [w, h, 0], [-w, h, 0], WHITE, uvs(cell));
	const u = INK_AT[0] / BOARD_ART,
		v = 1 - (cell[1] + INK_AT[1]) / BOARD_ART;
	const ink: [number, number][] = [
		[u, v],
		[u, v],
		[u, v],
		[u, v]
	];
	g.quad([-w, 0, d], [-w, 0, 0], [-w, h, 0], [-w, h, d], WHITE, ink);
	g.quad([w, 0, 0], [w, 0, d], [w, h, d], [w, h, 0], WHITE, ink);
	g.quad([-w, h, 0], [w, h, 0], [w, h, d], [-w, h, d], WHITE, ink);
	g.quad([-w, 0, d], [w, 0, d], [w, 0, 0], [-w, 0, 0], WHITE, ink);
	// Its legs down to the roof.
	const legs = b.y - b.roof;
	for (const x of [-w * 0.7, 0, w * 0.7]) inkBox(g, x - 0.3, x + 0.3, -legs, 0, 0, d, ink);
	g.place = { x: 0, y: 0, z: 0, yaw: 0, size: 1 };
}

/** A box's four sides in the border's ink. */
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

function artTexture(scene: Scene, aspects: Aspects): DynamicTexture {
	const texture = new DynamicTexture(
		'Shop billboards',
		{ width: BOARD_ART, height: BOARD_ART },
		scene,
		true
	);
	const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
	const draw = () => {
		drawBoards(ctx, aspects);
		texture.update(true);
	};
	draw();
	onSignFonts(draw);
	return texture;
}

/**
 * The art, all in code: each board a pastel ground in an ink frame ringed
 * with marquee bulbs, its icon at the left and its two words at the right.
 * The record store's matches its shop sign (cassetteView drawSigns): pink,
 * a record, RECORDS & DISCS in rose. The radio shop's is sky blue, a boombox,
 * RADIO & STEREO in navy.
 */
export function drawBoards(ctx: CanvasRenderingContext2D, aspects: Aspects = {}): void {
	ctx.clearRect(0, 0, BOARD_ART, BOARD_ART);
	ctx.lineJoin = 'round';
	{
		const [x, y, w, h] = boardCell('records', aspects.records);
		ground(ctx, x, y, w, h, '#f3aec0', '#ffd3df');
		record(ctx, x + 92, y + h / 2, 62);
		words(ctx, ['RECORDS', '& DISCS'], x + 166 + (w - 196) / 2, y + h / 2, w - 212, '#d23c6c');
		frame(ctx, x, y, w, h);
	}
	{
		const [x, y, w, h] = boardCell('radio', aspects.radio);
		ground(ctx, x, y, w, h, '#a9dcf2', '#d4f0fb');
		boombox(ctx, x + 92, y + h / 2, 64);
		words(ctx, ['RADIO', '& STEREO'], x + 166 + (w - 196) / 2, y + h / 2, w - 212, '#24408e');
		frame(ctx, x, y, w, h);
	}
}

/** A pastel ground, lighter toward the middle: lit from within. */
function ground(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	edge: string,
	middle: string
) {
	const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, w * 0.6);
	g.addColorStop(0, middle);
	g.addColorStop(1, edge);
	ctx.fillStyle = g;
	ctx.fillRect(x, y, w, h);
}

/** Two lines of lettering in `colour` with a thick ink outline, each fitted to `maxWidth` (signText.ts). */
function words(
	ctx: CanvasRenderingContext2D,
	lines: readonly string[],
	cx: number,
	cy: number,
	maxWidth: number,
	colour: string
) {
	lines.forEach((text, i) => {
		const ty = cy + (i - (lines.length - 1) / 2) * 62;
		letter(
			ctx,
			text,
			'round',
			{ cx, cy: ty, w: maxWidth, h: 60 },
			{ fill: colour, stroke: { colour: INK, share: 0.16 }, max: 58 }
		);
	});
}

/** Each board's lettered faces, front and back, for signText.test.ts: the whole cell on the whole board. */
export function shopBoardQuads(boards: readonly ShopBoard[]): LetteredQuad[] {
	return boards.flatMap((b) => {
		const [, , cw, ch] = boardCell(b.shop, b.width / b.height);
		const q = {
			kind: 'shop billboard',
			label: b.shop,
			w: b.width,
			h: b.height,
			cellW: cw,
			cellH: ch
		};
		return [q, q];
	});
}

/** A record: an ink disc, its grooves, a rose label. */
function record(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
	ctx.fillStyle = INK;
	ctx.beginPath();
	ctx.arc(cx, cy, r, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = '#5a5066';
	ctx.lineWidth = 3;
	for (const k of [0.8, 0.62, 0.46]) {
		ctx.beginPath();
		ctx.arc(cx, cy, r * k, 0, Math.PI * 2);
		ctx.stroke();
	}
	ctx.fillStyle = '#d23c6c';
	ctx.beginPath();
	ctx.arc(cx, cy, r * 0.26, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = CREAM;
	ctx.beginPath();
	ctx.arc(cx, cy, r * 0.06, 0, Math.PI * 2);
	ctx.fill();
}

/** A boombox, abstract: a body, a handle, two speakers and a cassette door, in ink and cream. */
function boombox(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
	const w = r * 1.25,
		h = r * 0.72;
	ctx.lineWidth = 7;
	ctx.strokeStyle = INK;
	ctx.beginPath();
	ctx.moveTo(cx - w * 0.55, cy - h + 4);
	ctx.lineTo(cx - w * 0.55, cy - h - 18);
	ctx.lineTo(cx + w * 0.55, cy - h - 18);
	ctx.lineTo(cx + w * 0.55, cy - h + 4);
	ctx.stroke();
	ctx.fillStyle = INK;
	ctx.fillRect(cx - w, cy - h + 4, 2 * w, 2 * h);
	ctx.fillStyle = CREAM;
	ctx.fillRect(cx - w + 6, cy - h + 10, 2 * w - 12, 2 * h - 12);
	for (const sx of [-1, 1]) {
		ctx.fillStyle = INK;
		ctx.beginPath();
		ctx.arc(cx + sx * w * 0.55, cy + 6, h * 0.62, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = '#24408e';
		ctx.beginPath();
		ctx.arc(cx + sx * w * 0.55, cy + 6, h * 0.22, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.fillStyle = INK;
	ctx.fillRect(cx - w * 0.18, cy - h * 0.55, w * 0.36, h * 0.9);
}

/** The ink frame round a cell, and its marquee bulbs: lit. */
function frame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
	const t = 12;
	ctx.fillStyle = INK;
	ctx.fillRect(x, y, w, t);
	ctx.fillRect(x, y + h - t, w, t);
	ctx.fillRect(x, y, t, h);
	ctx.fillRect(x + w - t, y, t, h);
	ctx.fillStyle = BULB;
	const step = 24;
	for (let bx = x + step / 2; bx < x + w; bx += step)
		for (const by of [y + t / 2, y + h - t / 2]) {
			ctx.beginPath();
			ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
			ctx.fill();
		}
	for (let by = y + step; by < y + h - step / 2; by += step)
		for (const bx of [x + t / 2, x + w - t / 2]) {
			ctx.beginPath();
			ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
			ctx.fill();
		}
}
