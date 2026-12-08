// The city's textures (#195), painted in code on a 2D canvas: nothing is added
// to assets/source, and the same seed paints the same city every run.
//
//   backdrop  the far city on the back wall of the hold, high resolution
//   windows   one tower facade tile, shared by every low-poly tower
//   streets   the floor seen from above: blocks and pavement
//   ceiling   the hold's roof and walls: pale plating, rows of daylight panels
//
// It is daylit (#301): the Macross City the player lands in, seen from afar. Every
// colour comes from CITY_LOOK (render/city/looks.ts), the look the city itself
// is drawn with, so the glimpse and the arrival cannot drift apart again.
import { seeded } from '../../core/breach/random';
import { CITY_LOOK, type CityLook } from '../city/looks';

type Ctx = CanvasRenderingContext2D;
export type Painter = (ctx: Ctx, width: number, height: number) => void;
type RGB = readonly [number, number, number];

function toRgb(hex: string): RGB {
	const n = parseInt(hex.slice(1), 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function css(c: RGB): string {
	return `#${c
		.map((v) =>
			Math.round(Math.min(1, Math.max(0, v)) * 255)
				.toString(16)
				.padStart(2, '0')
		)
		.join('')}`;
}

function mix(a: RGB, b: RGB, t: number): RGB {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** The painters' colours, all taken from the city's look: facades, glass, air, plating. */
export function breachColours(look: CityLook = CITY_LOOK) {
	const haze: RGB = look.haze;
	const white: RGB = [1, 1, 1];
	return {
		haze,
		/** The city's own pastels. */
		facades: look.palette.map(toRgb),
		glass: look.glass,
		pane: look.curtain,
		/** Ink, as the city's: a dark blue-grey, soft. */
		ink: mix(look.glass, [0, 0, 0], 0.7),
		/** The hold's pale plating and its daylight panels. */
		plating: mix(haze, white, 0.25),
		seam: mix(haze, look.glass, 0.35),
		panel: white,
		pavement: mix(haze, look.palette.length ? toRgb(look.palette[8]!) : haze, 0.5)
	};
}

function pick<T>(rnd: () => number, list: readonly T[]): T {
	return list[Math.floor(rnd() * list.length)]!;
}

/** One layer of skyline: pastel blocks standing on `ground`, glass windows on each. */
function skyline(
	ctx: Ctx,
	rnd: () => number,
	width: number,
	ground: number,
	{
		tall,
		wide,
		fade,
		cell,
		ink
	}: { tall: number; wide: number; fade: number; cell: number; ink: number }
) {
	const c = breachColours();
	const hazed = (col: RGB) => css(mix(col, c.haze, fade));
	const glass = hazed(c.glass);
	const pane = hazed(c.pane);
	let x = -rnd() * wide;
	while (x < width) {
		const w = wide * (0.4 + rnd());
		const h = tall * (0.25 + 0.75 * rnd() ** 1.3);
		const top = ground - h;
		const body = pick(rnd, c.facades);
		ctx.fillStyle = hazed(body);
		ctx.fillRect(x, top, w, h + 2);
		// A narrower crown on some, a mast on a few.
		if (rnd() < 0.3) ctx.fillRect(x + w * 0.25, top - h * 0.12, w * 0.5, h * 0.12 + 1);
		if (rnd() < 0.15) ctx.fillRect(x + w * 0.48, top - h * 0.3, Math.max(1, w * 0.04), h * 0.3);
		// Windows: a grid of glass, some panes catching the sky.
		const cw = Math.max(1, Math.round(cell)),
			ch = Math.max(1, Math.round(cell * 1.4));
		for (let wy = top + ch; wy < ground - ch; wy += ch * 2) {
			for (let wx = x + cw; wx < x + w - cw; wx += cw * 2) {
				ctx.fillStyle = rnd() < 0.3 ? pane : glass;
				ctx.fillRect(wx, wy, cw, ch);
			}
		}
		// Ink on the edge, as the cels have it (#242), fainter with distance.
		ctx.strokeStyle = hazed(c.ink);
		ctx.globalAlpha = ink;
		ctx.lineWidth = Math.max(1, cell * 0.5);
		ctx.strokeRect(x, top, w, h + 2);
		ctx.globalAlpha = 1;
		// Now and then a sign, in the facade colours.
		if (rnd() < 0.12) {
			ctx.fillStyle = hazed(pick(rnd, c.facades));
			ctx.fillRect(x + w * 0.2, top + h * (0.15 + 0.4 * rnd()), w * 0.6, Math.max(2, cell * 2));
		}
		x += w + wide * 0.08 * rnd();
	}
}

/**
 * The far city in daylight: the hold's ceiling at the top, three layers of
 * skyline from hazy to near, the city's haze in the air between.
 */
export const paintBackdrop: Painter = (ctx, width, height) => {
	const rnd = seeded(1953);
	const s = width / 4096;
	const c = breachColours();
	const air = ctx.createLinearGradient(0, 0, 0, height);
	air.addColorStop(0, css(mix(c.haze, c.glass, 0.25)));
	air.addColorStop(0.5, css(c.haze));
	air.addColorStop(1, css(mix(c.haze, [1, 1, 1], 0.3)));
	ctx.fillStyle = air;
	ctx.fillRect(0, 0, width, height);
	// The hold's ceiling: pale plating, girders and daylight panels across the top.
	ctx.fillStyle = css(c.plating);
	ctx.fillRect(0, 0, width, height * 0.1);
	ctx.fillStyle = css(c.seam);
	for (let x = 0; x < width; x += 96 * s) {
		ctx.fillRect(x, 0, 10 * s, height * 0.16);
	}
	ctx.fillStyle = css(c.panel);
	for (let x = 48 * s; x < width; x += 96 * s) {
		ctx.fillRect(x, height * 0.085, 14 * s, 4 * s);
	}
	const ground = height * 0.97;
	skyline(ctx, rnd, width, ground, {
		tall: height * 0.55,
		wide: 70 * s,
		fade: 0.6,
		cell: 2.2 * s,
		ink: 0.15
	});
	skyline(ctx, rnd, width, ground, {
		tall: height * 0.45,
		wide: 120 * s,
		fade: 0.35,
		cell: 3.2 * s,
		ink: 0.3
	});
	skyline(ctx, rnd, width, ground, {
		tall: height * 0.34,
		wide: 190 * s,
		fade: 0.1,
		cell: 4.5 * s,
		ink: 0.6
	});
};

/**
 * A tower facade tile: 16 x 16 window cells on pastel cladding. The first few
 * pixels of each cell are cladding, so the tile's bottom-left corner
 * (uv near 0, 0 once uploaded the right way up) samples it: the roofs use that.
 */
export const paintWindows: Painter = (ctx, width, height) => {
	const rnd = seeded(1954);
	const c = breachColours();
	ctx.fillStyle = css(c.facades[2]!);
	ctx.fillRect(0, 0, width, height);
	const cw = width / 16,
		ch = height / 16;
	for (let row = 0; row < 16; row++) {
		for (let col = 0; col < 16; col++) {
			ctx.fillStyle = css(rnd() < 0.3 ? c.pane : c.glass);
			ctx.fillRect(col * cw + cw * 0.22, row * ch + ch * 0.25, cw * 0.62, ch * 0.55);
		}
	}
};

/** City blocks from above: pastel roofs between pale streets. */
export const paintStreets: Painter = (ctx, width, height) => {
	const rnd = seeded(1955);
	const c = breachColours();
	ctx.fillStyle = css(c.pavement);
	ctx.fillRect(0, 0, width, height);
	const block = width / 4;
	for (let by = 0; by < 4; by++) {
		for (let bx = 0; bx < 4; bx++) {
			const x = bx * block,
				y = by * block;
			ctx.fillStyle = css(pick(rnd, c.facades));
			ctx.fillRect(x + block * 0.12, y + block * 0.12, block * 0.76, block * 0.76);
			// Roof furniture and courtyards seen from above.
			for (let i = 0; i < 14; i++) {
				if (rnd() < 0.5) continue;
				ctx.fillStyle = css(mix(pick(rnd, c.facades), c.haze, 0.5));
				ctx.fillRect(x + block * (0.15 + 0.68 * rnd()), y + block * (0.15 + 0.68 * rnd()), 6, 6);
			}
		}
	}
};

/** The hold's plating: pale, with a row of daylight panels. */
export const paintCeiling: Painter = (ctx, width, height) => {
	const c = breachColours();
	ctx.fillStyle = css(c.plating);
	ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = css(c.seam);
	for (let i = 0; i < 4; i++) ctx.fillRect(0, (i * height) / 4, width, 2);
	for (let i = 0; i < 4; i++) ctx.fillRect((i * width) / 4, 0, 2, height);
	ctx.fillStyle = css(c.panel);
	for (let i = 0; i < 8; i++) {
		ctx.fillRect((i + 0.5) * (width / 8) - 6, height * 0.5 - 3, 12, 6);
	}
};
