// The city's textures (#195), painted in code on a 2D canvas: nothing is added
// to assets/source, and the same seed paints the same city every run.
//
//   backdrop  the far city on the back wall of the hold, high resolution
//   windows   one tower facade tile, shared by every low-poly tower
//   streets   the floor seen from above: blocks, lit streets
//   ceiling   the hold's roof and walls: dark plating, rows of lamps
import { seeded } from '../../core/breach/random';

type Ctx = CanvasRenderingContext2D;
export type Painter = (ctx: Ctx, width: number, height: number) => void;

const WARM = ['#ffd58a', '#ffc46b', '#ffe7b8', '#fff2d6', '#f7b35c'];
const COOL = ['#cfe6ff', '#a9d2ff', '#e6f2ff'];
const NEON = ['#ff5ea8', '#4fe3ff', '#ffb347', '#9dff6a', '#ff4f4f'];

function pick<T>(rnd: () => number, list: readonly T[]): T {
	return list[Math.floor(rnd() * list.length)]!;
}

function windowColor(rnd: () => number): string {
	return rnd() < 0.8 ? pick(rnd, WARM) : pick(rnd, COOL);
}

/** One layer of skyline: blocks standing on `ground`, lit windows on each. */
function skyline(
	ctx: Ctx,
	rnd: () => number,
	width: number,
	ground: number,
	{
		tall,
		wide,
		body,
		cell,
		lit,
		alpha
	}: { tall: number; wide: number; body: string; cell: number; lit: number; alpha: number }
) {
	let x = -rnd() * wide;
	while (x < width) {
		const w = wide * (0.4 + rnd());
		const h = tall * (0.25 + 0.75 * rnd() ** 1.3);
		const top = ground - h;
		ctx.globalAlpha = 1;
		ctx.fillStyle = body;
		ctx.fillRect(x, top, w, h + 2);
		// A narrower crown on some.
		if (rnd() < 0.3) ctx.fillRect(x + w * 0.25, top - h * 0.12, w * 0.5, h * 0.12 + 1);
		if (rnd() < 0.15) ctx.fillRect(x + w * 0.48, top - h * 0.3, Math.max(1, w * 0.04), h * 0.3);
		// Windows: a grid, some lit.
		const cw = Math.max(1, Math.round(cell)),
			ch = Math.max(1, Math.round(cell * 1.4));
		const busy = lit * (0.4 + rnd());
		ctx.globalAlpha = alpha;
		for (let wy = top + ch; wy < ground - ch; wy += ch * 2) {
			for (let wx = x + cw; wx < x + w - cw; wx += cw * 2) {
				if (rnd() < busy) {
					ctx.fillStyle = windowColor(rnd);
					ctx.fillRect(wx, wy, cw, ch);
				}
			}
		}
		// Now and then a sign.
		if (rnd() < 0.12) {
			ctx.globalAlpha = Math.min(1, alpha + 0.2);
			ctx.fillStyle = pick(rnd, NEON);
			ctx.fillRect(x + w * 0.2, top + h * (0.15 + 0.4 * rnd()), w * 0.6, Math.max(2, cell * 2));
		}
		x += w + wide * 0.08 * rnd();
	}
	ctx.globalAlpha = 1;
}

/**
 * The far city: the hold's ceiling at the top, three layers of skyline from
 * hazy to near, and the warm glow of the streets at the bottom.
 */
export const paintBackdrop: Painter = (ctx, width, height) => {
	const rnd = seeded(1953);
	const s = width / 4096;
	const air = ctx.createLinearGradient(0, 0, 0, height);
	air.addColorStop(0, '#05070b');
	air.addColorStop(0.3, '#0c121b');
	air.addColorStop(0.72, '#2a2622');
	air.addColorStop(1, '#3d2c1f');
	ctx.fillStyle = air;
	ctx.fillRect(0, 0, width, height);
	// The hold's ceiling: girders and lamps across the top.
	ctx.fillStyle = '#030406';
	ctx.fillRect(0, 0, width, height * 0.1);
	for (let x = 0; x < width; x += 96 * s) {
		ctx.fillRect(x, 0, 10 * s, height * 0.16);
	}
	for (let x = 48 * s; x < width; x += 96 * s) {
		ctx.fillStyle = rnd() < 0.85 ? '#f4ead2' : '#2b2b2b';
		ctx.fillRect(x, height * 0.085, 14 * s, 4 * s);
	}
	const ground = height * 0.97;
	skyline(ctx, rnd, width, ground, {
		tall: height * 0.55,
		wide: 70 * s,
		body: '#1b2230',
		cell: 2.2 * s,
		lit: 0.28,
		alpha: 0.55
	});
	skyline(ctx, rnd, width, ground, {
		tall: height * 0.45,
		wide: 120 * s,
		body: '#121722',
		cell: 3.2 * s,
		lit: 0.24,
		alpha: 0.8
	});
	skyline(ctx, rnd, width, ground, {
		tall: height * 0.34,
		wide: 190 * s,
		body: '#0a0d14',
		cell: 4.5 * s,
		lit: 0.2,
		alpha: 1
	});
	// Street glow over the bottom of it all.
	const glow = ctx.createLinearGradient(0, height * 0.7, 0, height);
	glow.addColorStop(0, 'rgba(255,170,90,0)');
	glow.addColorStop(1, 'rgba(255,170,90,0.35)');
	ctx.fillStyle = glow;
	ctx.fillRect(0, height * 0.7, width, height * 0.3);
};

/**
 * A tower facade tile: 16 x 16 window cells on dark cladding. The first few
 * pixels of each cell are cladding, so (0, 0) samples it (the roofs use that).
 */
export const paintWindows: Painter = (ctx, width, height) => {
	const rnd = seeded(1954);
	ctx.fillStyle = '#1a1f28';
	ctx.fillRect(0, 0, width, height);
	const cw = width / 16,
		ch = height / 16;
	for (let row = 0; row < 16; row++) {
		// Whole floors lit or dark, the way an office block reads at night.
		const floor = rnd();
		for (let col = 0; col < 16; col++) {
			const on = rnd() < (floor < 0.25 ? 0.08 : floor < 0.75 ? 0.4 : 0.75);
			ctx.fillStyle = on ? windowColor(rnd) : rnd() < 0.5 ? '#0d1118' : '#161c27';
			ctx.fillRect(col * cw + cw * 0.22, row * ch + ch * 0.25, cw * 0.62, ch * 0.55);
		}
	}
};

/** City blocks from above, streets lit along their edges. */
export const paintStreets: Painter = (ctx, width, height) => {
	const rnd = seeded(1955);
	ctx.fillStyle = '#0b0d10';
	ctx.fillRect(0, 0, width, height);
	const block = width / 4;
	for (let by = 0; by < 4; by++) {
		for (let bx = 0; bx < 4; bx++) {
			const x = bx * block,
				y = by * block;
			ctx.fillStyle = rnd() < 0.5 ? '#14171c' : '#191c21';
			ctx.fillRect(x + block * 0.12, y + block * 0.12, block * 0.76, block * 0.76);
			// Lamps along the street.
			for (let i = 0; i < 8; i++) {
				ctx.fillStyle = pick(rnd, WARM);
				ctx.fillRect(x + (i + 0.5) * (block / 8), y + block * 0.05, 2, 2);
				ctx.fillRect(x + block * 0.05, y + (i + 0.5) * (block / 8), 2, 2);
			}
			// Lit windows and courtyards seen from above.
			for (let i = 0; i < 14; i++) {
				if (rnd() < 0.5) continue;
				ctx.fillStyle = windowColor(rnd);
				ctx.globalAlpha = 0.6;
				ctx.fillRect(x + block * (0.15 + 0.68 * rnd()), y + block * (0.15 + 0.68 * rnd()), 3, 3);
				ctx.globalAlpha = 1;
			}
		}
	}
};

/** The hold's plating, with a row of lamps. */
export const paintCeiling: Painter = (ctx, width, height) => {
	const rnd = seeded(1956);
	ctx.fillStyle = '#07090c';
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = '#0e1116';
	for (let i = 0; i < 4; i++) ctx.fillRect(0, (i * height) / 4, width, 2);
	for (let i = 0; i < 4; i++) ctx.fillRect((i * width) / 4, 0, 2, height);
	for (let i = 0; i < 8; i++) {
		ctx.fillStyle = rnd() < 0.85 ? '#e9dfc6' : '#1c1c1c';
		ctx.fillRect((i + 0.5) * (width / 8) - 3, height * 0.5 - 2, 6, 4);
	}
};

/** A canvas painted by `paint`, or null where there is no DOM (tests). */
export function paintCanvas(
	paint: Painter,
	width: number,
	height: number
): HTMLCanvasElement | null {
	if (typeof document === 'undefined') return null;
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;
	paint(ctx, width, height);
	return canvas;
}
