// Flat arrays for the city's merged meshes (#216): no Babylon here, so the
// counts and the winding are testable in node. index.ts hands the arrays to
// Babylon. Every face carries what the cel shader (shader.ts) needs to draw
// its windows and ink lines without textures: its size in metres, its own
// (u, v) in metres, the height its bottom edge stands at, and a pattern.
import { cellsAround } from '../../core/city/stairFrame';
import { steadySeed } from '../steadySeed';

// A face's seed is hashed in the fragment shader: kept on a whole step so
// the interpolated varying hashes the same at every pixel (render/steadySeed, #486).
export { SEED_STEPS, steadySeed } from '../steadySeed';

/** An axis-aligned rectangle on plan: a hole in a roof (#409). */
export interface PlanRect {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

/**
 * A convex outline on plan less a rectangle inside it, as the cells of the
 * three-by-three grid the rectangle's lines cut it into, the middle one left
 * out. Neighbouring cells share whole edges, so no corner of one lies part
 * way along another's: no T-junction to rasterise with pinholes (#408).
 */
export function aroundHole(
	poly: readonly (readonly [number, number])[],
	hole: PlanRect
): [number, number][][] {
	return cellsAround(poly, [hole]).map((c) => c.map((p) => [p[0], p[1]]));
}

/** What the fragment shader paints on a face. Keep in step with shader.ts. */
export const P = {
	plain: 0,
	ribbon: 1,
	grid: 2,
	fins: 3,
	curtain: 4,
	panel: 5,
	banded: 6,
	road: 9,
	paving: 10,
	grass: 11,
	plating: 12,
	ceiling: 13,
	roof: 14,
	pad: 15,
	grille: 16,
	light: 17,
	glass: 18,
	foliage: 19,
	/** The hold's walls in plated panels (#359): drawn from world metres, no texture. */
	holdPlate: 20,
	/**
	 * A ceiling light in a hurt building that sputters now and then (#626),
	 * on the city's `clock`; the face's width carries its phase, 0-1.
	 */
	lightFlicker: 21,
	/** A ceiling light gone out (#626): a dead grey panel, no glow. */
	lightOut: 22,
	/**
	 * A bay of the hold's ceiling (#670): plates, and the light the face's
	 * seed picks (core/city/holdDress BAY_LIGHTS): none, strip rows, round
	 * fixtures or big panels, spaced by the seed too.
	 */
	holdCeiling: 23,
	/** Black and yellow hazard stripes, diagonal, in the face's metres (#670). */
	hazard: 24,
	/**
	 * The road's own surfaces (#1046), all on the lane paint: a zebra crossing as
	 * one quad, its bars along u (0.5 m on, 0.5 off) and the road's asphalt between.
	 */
	zebra: 25,
	/** A narrow street's kerb strip (#1046): v metres out from the kerb, the gutter, a green walk, a white line; grates along u. */
	kerbStrip: 26,
	/** A drain grate at the kerb (#1046): dark iron, bars along u. */
	grate: 27,
	/** A manhole cover (#1046): a round iron lid in its square of asphalt. */
	manhole: 28,
	/** A shopping street's paving (#1046): small square pavers, world metres, no texture. */
	pavers: 29,
	/** The painted stop word, 止まれ (#1046, stopWord.ts): u metres to the reader's right, v metres toward the stop line. */
	word: 30,
	/** A house's windows (#2892, core/city/facade): on every storey, the street's too. */
	house: 31,
	housewide: 32
} as const;

/** The road's grey (build.ts C.road): the zebra's gaps (P.zebra) are asphalt of this colour. */
export const ROAD_HEX = '#8e9398';
export type Pattern = (typeof P)[keyof typeof P];

export type RGB = readonly [number, number, number];
export type V3 = readonly [number, number, number];

export interface FaceStyle {
	readonly color: RGB;
	readonly pattern: Pattern;
	/** Shop fronts on the bottom storey. */
	readonly shops?: boolean;
	/** 0-1, varies windows and glints per building. */
	readonly seed?: number;
	/** Outline the face's edges (default true). */
	readonly ink?: boolean;
	/**
	 * The ground its building stands on (#297): windows and shopfronts count
	 * their storeys from here, so a building on a terrace keeps its shops at
	 * its own street level. 0, the street, by default.
	 */
	readonly ground?: number;
	/** Rides the tram's offset along x (#297): the shader moves it, the mesh stays put. */
	readonly moving?: boolean;
	/** A double-height lobby's walls (#633): its two lowest storeys glazed as one tall pane a bay. */
	readonly lobby?: boolean;
}

/** Which faces of a box to emit. */
export interface BoxFaces {
	readonly top?: boolean;
	readonly bottom?: boolean;
	readonly sides?: boolean;
	/**
	 * Sides left out, by the edge they stand on: one against a wall or a
	 * neighbour is never seen, and drawn it lies in that wall's plane and
	 * fights it for the depth buffer (#486).
	 */
	readonly skip?: readonly ('x0' | 'x1' | 'z0' | 'z1')[];
	/** The bottom's own look (a soffit): plain and unlined. Default: the side style. */
	readonly under?: FaceStyle;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossV = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const norm = (a: V3): V3 => {
	const l = Math.hypot(a[0], a[1], a[2]) || 1;
	return [a[0] / l, a[1] / l, a[2] / l];
};

/** A placement for a prop: local x/z turned by yaw about +y (yaw 0 keeps +z), scaled, moved. */
export interface Place {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly size: number;
}
export const IDENTITY: Place = { x: 0, y: 0, z: 0, yaw: 0, size: 1 };

type Typed = Float32Array | Uint32Array;

/** A typed array that grows by doubling. */
class Grow<T extends Typed> {
	private data: T;
	length = 0;
	constructor(private readonly make: { new (n: number): T }) {
		this.data = new make(1024);
	}
	private room(k: number) {
		if (this.length + k <= this.data.length) return;
		const next = new this.make(Math.max(this.data.length * 2, this.length + k));
		next.set(this.data);
		this.data = next;
	}
	push2(a: number, b: number) {
		this.room(2);
		this.data[this.length++] = a;
		this.data[this.length++] = b;
	}
	push3(a: number, b: number, c: number) {
		this.room(3);
		this.data[this.length++] = a;
		this.data[this.length++] = b;
		this.data[this.length++] = c;
	}
	push4(a: number, b: number, c: number, d: number) {
		this.room(4);
		this.data[this.length++] = a;
		this.data[this.length++] = b;
		this.data[this.length++] = c;
		this.data[this.length++] = d;
	}
	view(): T {
		return this.data.subarray(0, this.length) as T;
	}
}

export class Geo {
	// Typed and grown by doubling, never arrays of doubles: a desktop city is
	// half a million vertices, and these go to the GPU as they are.
	private readonly pos = new Grow(Float32Array);
	private readonly nrm = new Grow(Float32Array);
	private readonly col = new Grow(Float32Array);
	private readonly uv = new Grow(Float32Array);
	private readonly uv2 = new Grow(Float32Array);
	private readonly fac = new Grow(Float32Array);
	private readonly idx = new Grow(Uint32Array);
	place: Place = IDENTITY;

	/** Views on the storage: writes through them land in the geometry. */
	get positions(): Float32Array {
		return this.pos.view();
	}
	get normals(): Float32Array {
		return this.nrm.view();
	}
	get colors(): Float32Array {
		return this.col.view();
	}
	get uvs(): Float32Array {
		return this.uv.view();
	}
	/** x: the face bottom's height in the world; y: the per-building seed. */
	get uv2s(): Float32Array {
		return this.uv2.view();
	}
	/** Face width, height (metres), pattern, flags (1 = shops, 2 = no ink, 4 = rides the tram, 8 = a tall lobby's). */
	get faces(): Float32Array {
		return this.fac.view();
	}
	get indices(): Uint32Array {
		return this.idx.view();
	}

	get vertexCount(): number {
		return this.pos.length / 3;
	}
	get triangleCount(): number {
		return this.idx.length / 3;
	}

	private toWorld(p: V3): V3 {
		const { x, y, z, yaw, size } = this.place;
		const c = Math.cos(yaw),
			s = Math.sin(yaw);
		const lx = p[0] * size,
			lz = p[2] * size;
		return [x + c * lx + s * lz, y + p[1] * size, z - s * lx + c * lz];
	}
	private turn(n: V3): V3 {
		const c = Math.cos(this.place.yaw),
			s = Math.sin(this.place.yaw);
		return [c * n[0] + s * n[2], n[1], -s * n[0] + c * n[2]];
	}

	/**
	 * A flat quad, corners anticlockwise seen from the side it faces. (u, v)
	 * run along a->b and a->d, in metres; `w`, `h` are the face's size for the ink.
	 * `size` overrides that size: a piece of a larger surface passes the
	 * surface's size and its own place in it as `uvs`, so the ink rings the
	 * surface and not every piece of it (#408).
	 */
	quad(
		a: V3,
		b: V3,
		c: V3,
		d: V3,
		style: FaceStyle,
		uvs?: readonly [number, number][],
		size?: readonly [number, number]
	) {
		const wa = this.toWorld(a),
			wb = this.toWorld(b),
			wc = this.toWorld(c),
			wd = this.toWorld(d);
		const n = norm(crossV(sub(wd, wa), sub(wb, wa)));
		const w = size?.[0] ?? Math.hypot(...sub(wb, wa));
		const h = size?.[1] ?? Math.hypot(...sub(wd, wa));
		const base = Math.min(wa[1], wb[1]);
		const corner = uvs ?? [
			[0, 0],
			[w, 0],
			[w, h],
			[0, h]
		];
		const start = this.vertexCount;
		[wa, wb, wc, wd].forEach((p, i) => {
			this.push(p, n, style, corner[i]!, w, h, base);
		});
		this.tri(start, start + 1, start + 2);
		this.tri(start, start + 2, start + 3);
	}

	/**
	 * An upward face x0..x1 by z0..z1 at height y, `style` but for `bands` of
	 * other styles across it (each z0..z1 within the face, apart): every piece
	 * in the one plane, side by side, so nothing is drawn over anything else
	 * (#1531). The pieces of `style` carry the whole face's size, so its ink
	 * and pattern run on across the bands as if they were one face (#408).
	 */
	bands(
		x0: number,
		x1: number,
		y: number,
		z0: number,
		z1: number,
		style: FaceStyle,
		bands: readonly { readonly z0: number; readonly z1: number; readonly style: FaceStyle }[]
	) {
		const w = x1 - x0,
			h = z1 - z0;
		const piece = (a: number, b: number, s: FaceStyle, whole: boolean) => {
			if (b - a < 1e-6) return;
			const uvs: [number, number][] = whole
				? [
						[0, a - z0],
						[w, a - z0],
						[w, b - z0],
						[0, b - z0]
					]
				: [
						[0, 0],
						[w, 0],
						[w, b - a],
						[0, b - a]
					];
			this.quad(
				[x0, y, a],
				[x1, y, a],
				[x1, y, b],
				[x0, y, b],
				s,
				uvs,
				whole ? [w, h] : [w, b - a]
			);
		};
		let at = z0;
		for (const b of [...bands].sort((p, q) => p.z0 - q.z0)) {
			piece(at, b.z0, style, true);
			piece(b.z0, b.z1, b.style, false);
			at = b.z1;
		}
		piece(at, z1, style, true);
	}

	/**
	 * A flat roof x0..x1 by z0..z1 at height y with a rectangular hole in it
	 * (#409, the headhouse's stair): eight triangles from the outer corners to the
	 * hole's, every one a piece of the whole roof for the ink. No vertex lies on
	 * another's edge, so there is no T-junction (#408).
	 */
	roofRing(
		x0: number,
		x1: number,
		z0: number,
		z1: number,
		y: number,
		hole: PlanRect,
		style: FaceStyle
	) {
		const w = x1 - x0,
			h = z1 - z0;
		const up = this.turn([0, 1, 0]);
		const s = this.vertexCount;
		const corners: [number, number][] = [
			[x0, z0],
			[x1, z0],
			[x1, z1],
			[x0, z1],
			[hole.x0, hole.z0],
			[hole.x1, hole.z0],
			[hole.x1, hole.z1],
			[hole.x0, hole.z1]
		];
		for (const [x, z] of corners) {
			const p = this.toWorld([x, y, z]);
			this.push(p, up, style, [x - x0, z - z0], w, h, p[1]);
		}
		for (let k = 0; k < 4; k++) {
			const o0 = s + k,
				o1 = s + ((k + 1) % 4),
				i0 = s + 4 + k,
				i1 = s + 4 + ((k + 1) % 4);
			this.tri(o0, o1, i1);
			this.tri(o0, i1, i0);
		}
	}

	/** A box, x/y/z ranges in local space. Side walls run u around, v up from y0. */
	box(
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		side: FaceStyle,
		top: FaceStyle = side,
		faces: BoxFaces = {}
	) {
		const { top: t = true, bottom = false, sides = true, skip = [], under = side } = faces;
		if (sides) {
			if (!skip.includes('z0'))
				this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], side); // -z
			if (!skip.includes('x1'))
				this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], side); // +x
			if (!skip.includes('z1'))
				this.quad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], side); // +z
			if (!skip.includes('x0'))
				this.quad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], side); // -x
		}
		if (t) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], top);
		if (bottom) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], under);
	}

	/**
	 * A box whose top drops toward one side: the slanted glass crowns of the
	 * reference stills. `drop` lowers the top edge on `side`.
	 */
	wedge(
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		side: 'x0' | 'x1' | 'z0' | 'z1',
		drop: number,
		walls: FaceStyle,
		roof: FaceStyle,
		/** A flat underside, for a part that overhangs. */
		under: FaceStyle | null = null
	) {
		const h = (x: number, z: number) =>
			y1 -
			((side === 'x0' && x === x0) ||
			(side === 'x1' && x === x1) ||
			(side === 'z0' && z === z0) ||
			(side === 'z1' && z === z1)
				? drop
				: 0);
		// Each corner carries the wall's own height over it (#2246): a gable's top
		// slopes, and the shader stops its glass, frames and ink under that line.
		const wall = (ax: number, az: number, bx: number, bz: number) => {
			const ha = h(ax, az),
				hb = h(bx, bz);
			const w = Math.hypot(bx - ax, bz - az);
			const pa = this.toWorld([ax, y0, az]),
				pb = this.toWorld([bx, y0, bz]),
				pc = this.toWorld([bx, hb, bz]),
				pd = this.toWorld([ax, ha, az]);
			const n = norm(crossV(sub(pd, pa), sub(pb, pa)));
			const base = Math.min(pa[1], pb[1]);
			const start = this.vertexCount;
			this.push(pa, n, walls, [0, 0], w, ha - y0, base);
			this.push(pb, n, walls, [w, 0], w, hb - y0, base);
			this.push(pc, n, walls, [w, hb - y0], w, hb - y0, base);
			this.push(pd, n, walls, [0, ha - y0], w, ha - y0, base);
			this.tri(start, start + 1, start + 2);
			this.tri(start, start + 2, start + 3);
		};
		wall(x0, z0, x1, z0);
		wall(x1, z0, x1, z1);
		wall(x1, z1, x0, z1);
		wall(x0, z1, x0, z0);
		this.quad(
			[x0, h(x0, z0), z0],
			[x1, h(x1, z0), z0],
			[x1, h(x1, z1), z1],
			[x0, h(x0, z1), z1],
			roof
		);
		if (under) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], under);
	}

	/**
	 * A flat face over a convex ring on plan at height y, less a rectangular
	 * hole (#409, #1249): cell by cell, each a fan from its first corner
	 * (`aroundHole`, no T-junctions). Facing up, or down for a soffit. Its
	 * pattern runs from `mid` (local, as the ring is), as a fan cap's does.
	 */
	flatAround(
		ring: readonly (readonly [number, number])[],
		y: number,
		hole: PlanRect,
		style: FaceStyle,
		mid: V3,
		down: boolean
	) {
		const n: V3 = down ? [0, -1, 0] : [0, 1, 0];
		const m = this.toWorld(mid);
		for (const cell of aroundHole(ring, hole)) {
			const s = this.vertexCount;
			for (const [x, z] of cell) {
				const p = this.toWorld([x, y, z]);
				this.push(p, n, style, [p[0] - m[0], p[2] - m[2]], 0, 0, p[1]);
			}
			const [ax, az] = cell[0]!,
				[bx, bz] = cell[1]!,
				[cx, cz] = cell[2]!;
			// The fan's turn follows the cell's, flipped for a face that looks down.
			const ccw = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0;
			for (let i = 1; i + 1 < cell.length; i++)
				if (ccw !== down) this.tri(s, s + i, s + i + 1);
				else this.tri(s, s + i + 1, s + i);
		}
	}

	/**
	 * A box with its four upright corners cut off by `cut`: eight flat walls, each
	 * inked, and a flat octagonal roof.
	 */
	chamfered(
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		cut: number,
		wall: FaceStyle,
		roof: FaceStyle,
		/** A flat underside, for a part that overhangs. */
		under: FaceStyle | null = null,
		/** Left out of the roof: under a stair's headhouse (#409). */
		hole: PlanRect | null = null
	) {
		// Clockwise seen from above, like the cylinder's ring: so each wall winds as a box's.
		const ring: [number, number][] = [
			[x0 + cut, z1],
			[x1 - cut, z1],
			[x1, z1 - cut],
			[x1, z0 + cut],
			[x1 - cut, z0],
			[x0 + cut, z0],
			[x0, z0 + cut],
			[x0, z1 - cut]
		];
		for (let i = 0; i < 8; i++) {
			const [ax, az] = ring[i]!;
			const [bx, bz] = ring[(i + 1) % 8]!;
			this.quad([bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], wall);
		}
		const c = this.vertexCount;
		const up: V3 = [0, 1, 0];
		const flat = { ...roof, ink: false };
		const mid = this.toWorld([(x0 + x1) / 2, y1, (z0 + z1) / 2]);
		if (hole) this.flatAround(ring, y1, hole, flat, [(x0 + x1) / 2, y1, (z0 + z1) / 2], false);
		else {
			this.push(mid, up, flat, [0, 0], 0, 0, mid[1]);
			for (const [x, z] of ring) {
				const p = this.toWorld([x, y1, z]);
				this.push(p, up, flat, [p[0] - mid[0], p[2] - mid[2]], 0, 0, p[1]);
			}
			for (let i = 0; i < 8; i++) this.tri(c, c + 1 + ((i + 1) % 8), c + 1 + i);
		}
		if (under) {
			const down: V3 = [0, -1, 0];
			const soffit = { ...under, ink: false };
			const d = this.vertexCount;
			const m = this.toWorld([(x0 + x1) / 2, y0, (z0 + z1) / 2]);
			this.push(m, down, soffit, [0, 0], 0, 0, m[1]);
			for (const [x, z] of ring) {
				const p = this.toWorld([x, y0, z]);
				this.push(p, down, soffit, [p[0] - m[0], p[2] - m[2]], 0, 0, p[1]);
			}
			for (let i = 0; i < 8; i++) this.tri(d, d + 1 + i, d + 1 + ((i + 1) % 8));
		}
	}

	/** An upright cylinder with smooth sides and a flat cap. */
	cylinder(
		cx: number,
		cz: number,
		rx: number,
		rz: number,
		y0: number,
		y1: number,
		sides: number,
		wall: FaceStyle,
		cap: FaceStyle | null = wall,
		/** Turns the ring about its axis, radians. */
		turn = 0,
		/** A flat underside, for a part that overhangs. */
		under: FaceStyle | null = null,
		/** Left out of the cap: where the stair climbs on up through it (#1249). */
		hole: PlanRect | null = null
	) {
		const ring: V3[] = [];
		for (let i = 0; i <= sides; i++) {
			const a = (i / sides) * Math.PI * 2 + turn;
			ring.push([cx + Math.sin(a) * rx, 0, cz + Math.cos(a) * rz]);
		}
		const around = Math.PI * (rx + rz);
		const height = y1 - y0;
		const start = this.vertexCount;
		for (let i = 0; i <= sides; i++) {
			const p = ring[i]!;
			const a = (i / sides) * Math.PI * 2 + turn;
			const n = this.turn(norm([Math.sin(a) / rx, 0, Math.cos(a) / rz]));
			const u = (i / sides) * around;
			const low = this.toWorld([p[0], y0, p[2]]);
			const high = this.toWorld([p[0], y1, p[2]]);
			// Width 0: no ink down the seams of a round wall.
			this.push(low, n, wall, [u, 0], 0, height * this.place.size, low[1]);
			this.push(high, n, wall, [u, height * this.place.size], 0, height * this.place.size, low[1]);
		}
		for (let i = 0; i < sides; i++) {
			// Same turn as the box's quads, seen from outside.
			const a = start + i * 2,
				b = a + 2;
			this.tri(a, a + 1, b);
			this.tri(a + 1, b + 1, b);
		}
		if (cap && hole) {
			const plan = ring.slice(0, sides).map((p) => [p[0], p[2]] as const);
			this.flatAround(plan, y1, hole, { ...cap, ink: false }, [cx, y1, cz], false);
		} else if (cap) {
			const centre = this.toWorld([cx, y1, cz]);
			const up: V3 = [0, 1, 0];
			const c0 = this.vertexCount;
			this.push(centre, up, { ...cap, ink: false }, [0, 0], 0, 0, centre[1]);
			for (let i = 0; i <= sides; i++) {
				const p = this.toWorld([ring[i]![0], y1, ring[i]![2]]);
				this.push(p, up, { ...cap, ink: false }, [p[0] - centre[0], p[2] - centre[2]], 0, 0, p[1]);
			}
			for (let i = 0; i < sides; i++) this.tri(c0, c0 + 2 + i, c0 + 1 + i);
		}
		if (under) {
			const down: V3 = [0, -1, 0];
			const soffit = { ...under, ink: false };
			const centre = this.toWorld([cx, y0, cz]);
			const d0 = this.vertexCount;
			this.push(centre, down, soffit, [0, 0], 0, 0, centre[1]);
			for (let i = 0; i <= sides; i++) {
				const p = this.toWorld([ring[i]![0], y0, ring[i]![2]]);
				this.push(p, down, soffit, [p[0] - centre[0], p[2] - centre[2]], 0, 0, p[1]);
			}
			for (let i = 0; i < sides; i++) this.tri(d0, d0 + 1 + i, d0 + 2 + i);
		}
	}

	/**
	 * A pipe from `a` to `b`, radius `r`, smooth sides and no ends (#670): it
	 * runs into a wall, the ceiling or the street. Only the arc from `from` to
	 * `to` (radians round its axis, from `zero`, the way 0 points) is drawn, in
	 * `sides` steps: a pipe against a wall or under the plate never shows its back.
	 */
	tube(
		a: V3,
		b: V3,
		r: number,
		sides: number,
		style: FaceStyle,
		zero: V3,
		from = 0,
		to = Math.PI * 2
	) {
		const wa = this.toWorld(a),
			wb = this.toWorld(b);
		const axis = norm(sub(wb, wa));
		const e1 = norm(this.turn(zero));
		const e2 = crossV(axis, e1);
		const length = Math.hypot(...sub(wb, wa));
		const flat = { ...style, ink: false };
		const start = this.vertexCount;
		for (let i = 0; i <= sides; i++) {
			const t = from + ((to - from) * i) / sides;
			const n: V3 = [
				e1[0] * Math.cos(t) + e2[0] * Math.sin(t),
				e1[1] * Math.cos(t) + e2[1] * Math.sin(t),
				e1[2] * Math.cos(t) + e2[2] * Math.sin(t)
			];
			const u = r * (t - from);
			for (const [p, v] of [
				[wa, 0],
				[wb, length]
			] as const)
				this.push([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, flat, [u, v], 0, 0, p[1]);
		}
		const pos = this.positions;
		const nrm = this.normals;
		const at = (k: number): V3 => [pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!];
		for (let i = 0; i < sides; i++) {
			const p = start + i * 2;
			// Same convention as quad(): a triangle (a, b, c) faces cross(c - a, b - a). Out, always.
			const facing = crossV(sub(at(p + 2), at(p)), sub(at(p + 1), at(p)));
			const out =
				facing[0] * nrm[p * 3]! + facing[1] * nrm[p * 3 + 1]! + facing[2] * nrm[p * 3 + 2]!;
			if (out > 0) {
				this.tri(p, p + 1, p + 2);
				this.tri(p + 1, p + 3, p + 2);
			} else {
				this.tri(p, p + 2, p + 1);
				this.tri(p + 1, p + 2, p + 3);
			}
		}
	}

	/**
	 * A flat convex polygon at height y, facing up or down: floors and ceilings
	 * inside (#217). (u, v) are world x and z, so a pattern runs on across pieces.
	 */
	flat(points: readonly (readonly [number, number])[], y: number, up: boolean, style: FaceStyle) {
		if (points.length < 3) return;
		const n: V3 = [0, up ? 1 : -1, 0];
		const plain = { ...style, ink: false };
		const start = this.vertexCount;
		for (const [x, z] of points) {
			const p = this.toWorld([x, y, z]);
			this.push(p, this.turn(n), plain, [p[0], p[2]], 0, 0, p[1]);
		}
		// Wind each triangle to face `n`, whichever way the outline runs.
		const [ax, az] = points[0]!;
		const [bx, bz] = points[1]!;
		const [cx, cz] = points[2]!;
		const ccw = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0;
		for (let i = 1; i + 1 < points.length; i++) {
			// Same convention as quad(): a triangle (a, b, c) faces cross(c - a, b - a).
			if (ccw === up) this.tri(start, start + i, start + i + 1);
			else this.tri(start, start + i + 1, start + i);
		}
	}

	/**
	 * `flat`, but each corner at `y(x, z)`: a plane's piece, such as a slanted
	 * roof's underside (#714). Plain and unlined like `flat`, its normal the plane's.
	 */
	sloped(
		points: readonly (readonly [number, number])[],
		y: (x: number, z: number) => number,
		up: boolean,
		style: FaceStyle
	) {
		if (points.length < 3) return;
		const plain = { ...style, ink: false };
		const at = points.map(([x, z]) => this.toWorld([x, y(x, z), z]));
		// The plane's normal from its widest corner triple, turned to face up or down.
		let n: V3 = [0, 1, 0];
		let best = 0;
		for (let i = 1; i + 1 < at.length; i++) {
			const c = crossV(sub(at[i]!, at[0]!), sub(at[i + 1]!, at[0]!));
			const m = Math.hypot(c[0], c[1], c[2]);
			if (m > best) {
				best = m;
				n = c;
			}
		}
		n = norm(n);
		if (n[1] < 0 === up) n = [-n[0], -n[1], -n[2]];
		const start = this.vertexCount;
		for (const p of at) this.push(p, n, plain, [p[0], p[2]], 0, 0, p[1]);
		const [ax, az] = points[0]!;
		const [bx, bz] = points[1]!;
		const [cx, cz] = points[2]!;
		const ccw = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0;
		for (let i = 1; i + 1 < points.length; i++) {
			if (ccw === up) this.tri(start, start + i, start + i + 1);
			else this.tri(start, start + i + 1, start + i);
		}
	}

	/**
	 * A flat convex polygon, a quad's generalisation: corners anticlockwise seen
	 * from the side it faces, `uvs` each corner's place on the surface (metres)
	 * and `size` the surface's, for the ink. A wall cut off along a slanted
	 * roof (#714) is drawn in these.
	 */
	poly(
		points: readonly V3[],
		style: FaceStyle,
		uvs: readonly (readonly [number, number])[],
		size: readonly [number, number]
	) {
		if (points.length < 3) return;
		const w = points.map((p) => this.toWorld(p));
		const n = norm(crossV(sub(w[w.length - 1]!, w[0]!), sub(w[1]!, w[0]!)));
		const base = Math.min(...w.map((p) => p[1]));
		const start = this.vertexCount;
		w.forEach((p, i) => this.push(p, n, style, uvs[i]!, size[0], size[1], base));
		for (let i = 1; i + 1 < w.length; i++) this.tri(start, start + i, start + i + 1);
	}

	/** A pyramid on a rectangle: skylights. */
	pyramid(
		x0: number,
		x1: number,
		y0: number,
		y1: number,
		z0: number,
		z1: number,
		style: FaceStyle
	) {
		const apex: V3 = [(x0 + x1) / 2, y1, (z0 + z1) / 2];
		const corners: V3[] = [
			[x0, y0, z0],
			[x1, y0, z0],
			[x1, y0, z1],
			[x0, y0, z1]
		];
		for (let i = 0; i < 4; i++) {
			const a = this.toWorld(corners[i]!),
				b = this.toWorld(corners[(i + 1) % 4]!),
				c = this.toWorld(apex);
			const n = norm(crossV(sub(c, a), sub(b, a)));
			const w = Math.hypot(...sub(b, a));
			const s = this.vertexCount;
			const flat = { ...style, ink: false };
			this.push(a, n, flat, [0, 0], w, 0, a[1]);
			this.push(b, n, flat, [w, 0], w, 0, a[1]);
			this.push(c, n, flat, [w / 2, y1 - y0], w, 0, a[1]);
			this.tri(s, s + 1, s + 2);
		}
	}

	/**
	 * A smooth low-poly blob (an icosahedron, optionally split once): foliage,
	 * and a roof's dome. `floor`, in the frame's own height, is as low as it
	 * reaches: whatever of it would hang below is pressed flat onto that height,
	 * and what lies wholly there is left out (#628: a dome's ball hung through
	 * the roof into the top floor's office).
	 */
	blob(
		cx: number,
		cy: number,
		cz: number,
		r: number,
		ry: number,
		style: FaceStyle,
		detail = 0,
		floor = -Infinity
	) {
		const t = (1 + Math.sqrt(5)) / 2;
		let verts: V3[] = [
			[-1, t, 0],
			[1, t, 0],
			[-1, -t, 0],
			[1, -t, 0],
			[0, -1, t],
			[0, 1, t],
			[0, -1, -t],
			[0, 1, -t],
			[t, 0, -1],
			[t, 0, 1],
			[-t, 0, -1],
			[-t, 0, 1]
		].map((v) => norm(v as unknown as V3));
		let tris: [number, number, number][] = [
			[0, 11, 5],
			[0, 5, 1],
			[0, 1, 7],
			[0, 7, 10],
			[0, 10, 11],
			[1, 5, 9],
			[5, 11, 4],
			[11, 10, 2],
			[10, 7, 6],
			[7, 1, 8],
			[3, 9, 4],
			[3, 4, 2],
			[3, 2, 6],
			[3, 6, 8],
			[3, 8, 9],
			[4, 9, 5],
			[2, 4, 11],
			[6, 2, 10],
			[8, 6, 7],
			[9, 8, 1]
		];
		for (let k = 0; k < detail; k++) {
			const mids = new Map<string, number>();
			const mid = (a: number, b: number) => {
				const key = a < b ? `${a}_${b}` : `${b}_${a}`;
				let i = mids.get(key);
				if (i === undefined) {
					const p = verts[a]!,
						q = verts[b]!;
					i = verts.length;
					verts = [...verts, norm([p[0] + q[0], p[1] + q[1], p[2] + q[2]])];
					mids.set(key, i);
				}
				return i;
			};
			const next: [number, number, number][] = [];
			for (const [a, b, c] of tris) {
				const ab = mid(a, b),
					bc = mid(b, c),
					ca = mid(c, a);
				next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
			}
			tris = next;
		}
		const start = this.vertexCount;
		const flat = { ...style, ink: false };
		const pressed = verts.map((v) => cy + v[1] * ry <= floor);
		for (const v of verts) {
			const p = this.toWorld([cx + v[0] * r, Math.max(cy + v[1] * ry, floor), cz + v[2] * r]);
			this.push(p, this.turn(v), flat, [v[0] * r, v[1] * ry], 0, 0, p[1]);
		}
		// The icosahedron above winds clockwise seen from outside: swap to match quads.
		for (const [a, b, c] of tris)
			if (!(pressed[a] && pressed[b] && pressed[c])) this.tri(start + a, start + c, start + b);
	}

	/**
	 * Takes `other`'s vertices on, but none of its triangles (#454: a ruin's
	 * rubble waits in its tile's vertices until it falls). Returns its
	 * triangles' indices, moved to point at them here.
	 */
	adopt(other: Geo): Uint32Array {
		const base = this.vertexCount;
		const n = other.vertexCount;
		const pos = other.positions,
			nrm = other.normals,
			col = other.colors,
			uv = other.uvs,
			uv2 = other.uv2s,
			fac = other.faces;
		for (let i = 0; i < n; i++) {
			this.pos.push3(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
			this.nrm.push3(nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!);
			this.col.push4(col[i * 4]!, col[i * 4 + 1]!, col[i * 4 + 2]!, col[i * 4 + 3]!);
			this.uv.push2(uv[i * 2]!, uv[i * 2 + 1]!);
			this.uv2.push2(uv2[i * 2]!, uv2[i * 2 + 1]!);
			this.fac.push4(fac[i * 4]!, fac[i * 4 + 1]!, fac[i * 4 + 2]!, fac[i * 4 + 3]!);
		}
		const out = new Uint32Array(other.indices.length);
		other.indices.forEach((k, i) => (out[i] = k + base));
		return out;
	}

	private push(
		p: V3,
		n: V3,
		style: FaceStyle,
		uv: readonly [number, number],
		w: number,
		h: number,
		base: number
	) {
		this.pos.push3(p[0], p[1], p[2]);
		this.nrm.push3(n[0], n[1], n[2]);
		this.col.push4(style.color[0], style.color[1], style.color[2], 1);
		this.uv.push2(uv[0], uv[1]);
		this.uv2.push2(base - (style.ground ?? 0), steadySeed(style.seed ?? 0));
		const flags =
			(style.shops ? 1 : 0) +
			(style.ink === false ? 2 : 0) +
			(style.moving ? 4 : 0) +
			(style.lobby ? 8 : 0);
		this.fac.push4(w, h, style.pattern, flags);
	}

	private tri(a: number, b: number, c: number) {
		this.idx.push3(a, b, c);
	}
}

/** '#rrggbb' to 0-1 floats. */
export function rgb(hex: string): RGB {
	const n = parseInt(hex.slice(1), 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function scaleRGB(c: RGB, k: number): RGB {
	return [c[0] * k, c[1] * k, c[2] * k];
}
