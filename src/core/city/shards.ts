/**
 * How a broken pane cracks (#565): into irregular shards, never a circle.
 *
 * David, 2026-12-09: "broken panes should crack in irregular shards, not
 * circular breaks." The first look (#363) cut a star-shaped hole round the
 * strike, its teeth at even turns: every hole was the same burst, a ring with
 * points. Glass breaks into polygons. So here a pane is a crack web: a point
 * where it was struck, and round it rings of points at uneven turns and
 * uneven reaches toward the frame; each point owns the glass nearer it than
 * any other (a Voronoi cell), so the cells are straight-sided shards, small
 * near the strike and long toward the frame. The cracks are where two shards
 * meet. Some shards are gone: nearly all near the strike, fewer outward, by
 * the pane's look. What is left hangs in the frame as jagged teeth.
 *
 * This is the CPU's copy of the pane shader's crack web
 * (render/city/glassView SHARD_FRAGMENT), for the tests: the shader is built
 * from the same numbers and hashes the same way, so what is proven here is
 * what it draws. Nothing is stored per pane: the shader rebuilds the web from
 * the pane's size, look and seed, per pixel. No texture, no extra triangle.
 */

/** The tuning, one place. Taste call (materials, David's category): every number a guess. */
export const SHARDS = {
	/** Rays of cracks out from the strike: this many to this many, by the seed. */
	sectors: [6, 8],
	/** The rings of shard points, each a share of the way from the strike to the frame. */
	rings: [0.2, 0.48, 0.82],
	/** Each point's reach is its ring's, times 1 ± spread/2: shards of every size. */
	spread: 0.6,
	/** ...but at most this share of the way to the frame. */
	inside: 0.95,
	/** Each point's turn is off its ray by up to half this share of a sector: no two rays alike. */
	turn: 0.8,
	/**
	 * Chance a shard is gone, by look (0 blown out, 1 punched through, 2 struck
	 * low with daggers hanging, 3 blown out with a corner sheet standing), for
	 * the strike's own shard and each ring outward.
	 */
	gone: [
		[1, 1, 0.8, 0.25],
		[1, 0.65, 0.15, 0],
		[1, 1, 0.9, 0.6],
		[1, 1, 0.8, 0.25]
	],
	/** Look 2: an outer shard above the strike, rising this steeply, hangs on (chance gone). */
	dagger: { rise: 0.2, gone: 0.2 },
	/** Look 3: the corner sheet's reach (share of width plus share of height), and its spread by the seed. */
	sheet: [0.6, 0.15]
} as const;

/** Points in a pane's web at most: the strike's and every ring's at the most sectors. */
export const SHARD_POINTS = 1 + SHARDS.rings.length * SHARDS.sectors[1];

/** Where a point is not drawn (a sector past this pane's count): far off, never the nearest. */
export const FAR = 1e4;

/** The shader's hash, as it computes it: the same seed makes the same web. */
export function h1(n: number): number {
	const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
}

/** Metres from `c` along the unit `(dx, dy)` to the frame of a `w` by `h` pane. */
export function toFrame(cx: number, cy: number, dx: number, dy: number, w: number, h: number) {
	const tx = dx > 1e-4 ? (w - cx) / dx : dx < -1e-4 ? -cx / dx : 1e5;
	const ty = dy > 1e-4 ? (h - cy) / dy : dy < -1e-4 ? -cy / dy : 1e5;
	return Math.min(tx, ty);
}

/** Where a pane was struck, in metres from its lower left. */
export function strike(w: number, h: number, look: number, seed: number): [number, number] {
	const x = w * (0.3 + 0.4 * h1(seed + 1));
	const y = look === 2 ? h * 0.28 : h * (0.35 + 0.3 * h1(seed + 2));
	return [x, y];
}

export interface ShardPoint {
	readonly x: number;
	readonly y: number;
	/** Whether its shard is gone (the hole) or still in the frame. */
	readonly gone: boolean;
	/** 0 the strike's own; 1.. the rings outward. */
	readonly ring: number;
}

/** A pane's crack web: `SHARD_POINTS` points, those past its sectors at `FAR`. */
export function shardWeb(w: number, h: number, look: number, seed: number): ShardPoint[] {
	const [cx, cy] = strike(w, h, look, seed);
	const sectors =
		SHARDS.sectors[0] + Math.floor(h1(seed + 3) * (SHARDS.sectors[1] - SHARDS.sectors[0] + 1));
	const spin = h1(seed + 4) * Math.PI * 2;
	const sheetCorner = [h1(seed + 5) < 0.5 ? 0 : w, h1(seed + 6) < 0.5 ? 0 : h];
	const sheet = SHARDS.sheet[0] + SHARDS.sheet[1] * h1(seed + 7);
	const out: ShardPoint[] = [{ x: cx, y: cy, gone: true, ring: 0 }];
	const per = SHARDS.sectors[1];
	for (let k = 1; k < SHARD_POINTS; k++) {
		const ring = Math.floor((k - 1) / per);
		const s = k - 1 - ring * per;
		if (s >= sectors) {
			out.push({ x: FAR, y: FAR, gone: false, ring: ring + 1 });
			continue;
		}
		// Every other ring half a sector round: the cross cracks do not line up into circles.
		const a =
			spin +
			((s + 0.5 * (ring % 2) + SHARDS.turn * (h1(seed + 11 + k * 1.37) - 0.5)) / sectors) *
				Math.PI *
				2;
		const dx = Math.cos(a),
			dy = Math.sin(a);
		// Never past the frame: every shard has some glass to show.
		const reach =
			toFrame(cx, cy, dx, dy, w, h) *
			Math.min(
				SHARDS.inside,
				SHARDS.rings[ring]! * (1 - SHARDS.spread / 2 + SHARDS.spread * h1(seed + 23 + k * 2.11))
			);
		const x = cx + dx * reach,
			y = cy + dy * reach;
		let chance: number = SHARDS.gone[look]![ring + 1]!;
		if (look === 2 && ring === SHARDS.rings.length - 1 && dy > SHARDS.dagger.rise)
			chance = SHARDS.dagger.gone;
		if (look === 3) {
			const q = Math.abs(x - sheetCorner[0]!) / w + Math.abs(y - sheetCorner[1]!) / h;
			if (q < sheet) chance = 0;
		}
		out.push({ x, y, gone: h1(seed + 37 + k * 3.73) < chance, ring: ring + 1 });
	}
	return out;
}

/**
 * What a point of the pane is (metres from its lower left): which shard,
 * `hole` metres into the hole (negative: into glass left, to the hole's
 * edge), and `crack` metres to the nearest crack or edge of any kind.
 */
export function shardAt(
	web: readonly ShardPoint[],
	x: number,
	y: number
): { index: number; hole: number; crack: number } {
	let best = 0,
		bestD = Infinity;
	for (let k = 0; k < web.length; k++) {
		const p = web[k]!;
		const d = (x - p.x) ** 2 + (y - p.y) ** 2;
		if (d < bestD) {
			bestD = d;
			best = k;
		}
	}
	const a = web[best]!;
	let edge = 1e5,
		crack = 1e5;
	for (let k = 0; k < web.length; k++) {
		if (k === best) continue;
		const p = web[k]!;
		const nx = p.x - a.x,
			ny = p.y - a.y;
		const l = Math.hypot(nx, ny);
		if (l < 1e-6) continue;
		// To the line halfway between the two points: the crack between their shards.
		const d = (((a.x + p.x) / 2 - x) * nx + ((a.y + p.y) / 2 - y) * ny) / l;
		crack = Math.min(crack, d);
		if (p.gone !== a.gone) edge = Math.min(edge, d);
	}
	return { index: best, hole: a.gone ? edge : -edge, crack };
}
