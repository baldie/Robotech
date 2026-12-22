// A model's solid by horizontal sections (#1294): what a landmark tower's part
// list is derived from and held to. Engine-free; reads triangles, nothing else.
//
// A section at height y is the model's triangles cut by the plane: segments on
// plan. Each grid row is filled from the first segment it crosses to the last,
// and each column the same; a cell is solid where both are. So a section fills
// the model's outer skin and ignores whatever lies inside it (floors, a lobby),
// and a concave notch is filled only where it is open on neither axis.
//
// A band (y0 to y1) is solid where every section through it is: a floor slab
// or a balcony standing proud of the glass between them, a diagrid's members,
// a twist's turn, are all cut back to what is solid the whole band's height.
// The boxes chosen in it lie inside that, so drawn set in from the model's
// skin they stay hidden behind it at every height of the band.

/** Triangles, nine floats each (three xyz corners), in the model's own frame. */
export type Triangles = Float32Array;

/** A plan grid: `nx` by `nz` cells of `cell` metres from (x0, z0). */
export interface Grid {
	readonly x0: number;
	readonly z0: number;
	readonly cell: number;
	readonly nx: number;
	readonly nz: number;
}

export interface SectionBox {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

/** A grid round the triangles' plan, one cell of margin all round. */
export function gridFor(tris: Triangles, cell = 0.2): Grid {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (let i = 0; i < tris.length; i += 3) {
		x0 = Math.min(x0, tris[i]!);
		x1 = Math.max(x1, tris[i]!);
		z0 = Math.min(z0, tris[i + 2]!);
		z1 = Math.max(z1, tris[i + 2]!);
	}
	x0 = Math.floor(x0 / cell - 1) * cell;
	z0 = Math.floor(z0 / cell - 1) * cell;
	return {
		x0,
		z0,
		cell,
		nx: Math.ceil((x1 - x0) / cell) + 2,
		nz: Math.ceil((z1 - z0) / cell) + 2
	};
}

/** The section at height `y`: 1 where solid. */
export function section(tris: Triangles, y: number, g: Grid): Uint8Array {
	// The segments the plane cuts, as x0 z0 x1 z1.
	const seg: number[] = [];
	const p: number[] = [];
	for (let t = 0; t < tris.length; t += 9) {
		p.length = 0;
		for (let e = 0; e < 3; e++) {
			const a = t + e * 3,
				b = t + ((e + 1) % 3) * 3;
			const ya = tris[a + 1]! - y,
				yb = tris[b + 1]! - y;
			if (ya < 0 === yb < 0) continue;
			const f = ya / (ya - yb);
			p.push(
				tris[a]! + (tris[b]! - tris[a]!) * f,
				tris[a + 2]! + (tris[b + 2]! - tris[a + 2]!) * f
			);
		}
		if (p.length === 4) seg.push(p[0]!, p[1]!, p[2]!, p[3]!);
	}
	const rows = new Uint8Array(g.nx * g.nz);
	const cols = new Uint8Array(g.nx * g.nz);
	// Each row (fixed z) from its first crossing to its last; then each column.
	const lo = new Float64Array(Math.max(g.nx, g.nz)).fill(Infinity);
	const hi = new Float64Array(Math.max(g.nx, g.nz)).fill(-Infinity);
	for (const axis of [0, 1] as const) {
		const n = axis === 0 ? g.nz : g.nx;
		const o = axis === 0 ? g.z0 : g.x0;
		lo.fill(Infinity);
		hi.fill(-Infinity);
		for (let s = 0; s < seg.length; s += 4) {
			// axis 0: rows of fixed z, crossings in x. axis 1: columns of fixed x, crossings in z.
			const ua = axis === 0 ? seg[s + 1]! : seg[s]!,
				ub = axis === 0 ? seg[s + 3]! : seg[s + 2]!;
			const va = axis === 0 ? seg[s]! : seg[s + 1]!,
				vb = axis === 0 ? seg[s + 2]! : seg[s + 3]!;
			const j0 = Math.max(0, Math.ceil((Math.min(ua, ub) - o) / g.cell - 0.5));
			const j1 = Math.min(n - 1, Math.floor((Math.max(ua, ub) - o) / g.cell - 0.5));
			for (let j = j0; j <= j1; j++) {
				const u = o + (j + 0.5) * g.cell;
				const v = ua === ub ? Math.min(va, vb) : va + ((vb - va) * (u - ua)) / (ub - ua);
				const w = ua === ub ? Math.max(va, vb) : v;
				if (v < lo[j]!) lo[j] = v;
				if (w > hi[j]!) hi[j] = w;
			}
		}
		const m = axis === 0 ? g.nx : g.nz;
		const o2 = axis === 0 ? g.x0 : g.z0;
		const out = axis === 0 ? rows : cols;
		for (let j = 0; j < n; j++) {
			if (!(hi[j]! > lo[j]!)) continue;
			for (let i = 0; i < m; i++) {
				const c = o2 + (i + 0.5) * g.cell;
				if (c < lo[j]! || c > hi[j]!) continue;
				out[axis === 0 ? j * g.nx + i : i * g.nx + j] = 1;
			}
		}
	}
	for (let k = 0; k < rows.length; k++) rows[k] = rows[k]! & cols[k]!;
	return rows;
}

/** Solid through the whole band: every section from y0 to y1, `step` apart, ANDed. */
export function bandSolid(
	tris: Triangles,
	y0: number,
	y1: number,
	g: Grid,
	step = 0.25
): Uint8Array {
	const out = new Uint8Array(g.nx * g.nz).fill(1);
	const n = Math.max(1, Math.ceil((y1 - y0) / step));
	for (let k = 0; k <= n; k++) {
		// Off the band's very ends, and off any exact vertex height.
		const y = y0 + 0.02 + ((y1 - y0 - 0.04) * k) / n + 1e-4;
		const s = section(tris, y, g);
		for (let i = 0; i < out.length; i++) out[i] = out[i]! & s[i]!;
	}
	return out;
}

/**
 * Up to `max` boxes inside the solid cells, each covering the most cells the
 * ones before it left, stopping when the next would add less than `least` of
 * the solid, and none narrower than `minSide` metres either way (a sliver
 * of a ridge or a sill is no part). Each box shrunk half a cell, so it lies inside the solid's true
 * outline (a cell is solid by its centre).
 */
export function boxesIn(
	solid: Uint8Array,
	g: Grid,
	max = 3,
	least = 0.04,
	minSide = 2
): SectionBox[] {
	const total = solid.reduce((a, v) => a + v, 0);
	if (!total) return [];
	const covered = new Uint8Array(solid.length);
	const out: SectionBox[] = [];
	for (let k = 0; k < max; k++) {
		// Prefix sums of the cells still to cover, for a rectangle's gain in O(1).
		const W = g.nx + 1;
		const sum = new Int32Array(W * (g.nz + 1));
		for (let j = 0; j < g.nz; j++)
			for (let i = 0; i < g.nx; i++) {
				const v = solid[j * g.nx + i]! & (1 - covered[j * g.nx + i]!);
				sum[(j + 1) * W + i + 1] =
					v + sum[j * W + i + 1]! + sum[(j + 1) * W + i]! - sum[j * W + i]!;
			}
		const gain = (i0: number, i1: number, j0: number, j1: number) =>
			sum[j1 * W + i1]! - sum[j0 * W + i1]! - sum[j1 * W + i0]! + sum[j0 * W + i0]!;
		// Every maximal rectangle of solid cells (a gain is never less on a larger
		// rectangle, so the best is one): the histogram of runs up each column,
		// each bar popped off a stack the rectangle as tall as it and as wide as it reaches.
		const h = new Int32Array(g.nx + 1);
		const stack: number[] = [];
		let best = { gain: 0, i0: 0, i1: 0, j0: 0, j1: 0 };
		for (let j = 0; j < g.nz; j++) {
			for (let i = 0; i < g.nx; i++) h[i] = solid[j * g.nx + i] ? h[i]! + 1 : 0;
			stack.length = 0;
			for (let i = 0; i <= g.nx; i++) {
				const hi = i < g.nx ? h[i]! : 0;
				while (stack.length && h[stack.at(-1)!]! >= hi) {
					const top = stack.pop()!;
					const tall = h[top]!;
					if (!tall) continue;
					const l0 = stack.length ? stack.at(-1)! + 1 : 0;
					if ((i - l0) * g.cell < minSide + g.cell || tall * g.cell < minSide + g.cell) continue;
					const l = stack.length ? stack.at(-1)! + 1 : 0;
					const v = gain(l, i, j + 1 - tall, j + 1);
					if (v > best.gain) best = { gain: v, i0: l, i1: i, j0: j + 1 - tall, j1: j + 1 };
				}
				stack.push(i);
			}
		}
		if (best.gain < least * total) break;
		for (let j = best.j0; j < best.j1; j++)
			for (let i = best.i0; i < best.i1; i++) covered[j * g.nx + i] = 1;
		const half = g.cell / 2;
		out.push({
			x0: g.x0 + best.i0 * g.cell + half,
			x1: g.x0 + best.i1 * g.cell - half,
			z0: g.z0 + best.j0 * g.cell + half,
			z1: g.z0 + best.j1 * g.cell - half
		});
	}
	return out;
}

/** Whether box `b` lies inside the solid cells, to within `slack` metres of its edges. */
export function boxInside(solid: Uint8Array, g: Grid, b: SectionBox, slack = 0): boolean {
	const i0 = Math.floor((b.x0 + slack - g.x0) / g.cell),
		i1 = Math.ceil((b.x1 - slack - g.x0) / g.cell);
	const j0 = Math.floor((b.z0 + slack - g.z0) / g.cell),
		j1 = Math.ceil((b.z1 - slack - g.z0) / g.cell);
	for (let j = j0; j < j1; j++)
		for (let i = i0; i < i1; i++) {
			if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return false;
			if (!solid[j * g.nx + i]) return false;
		}
	return true;
}
