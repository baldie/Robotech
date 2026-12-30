/**
 * The road tunnel's shell (#671, core/city/tunnel), drawn into the city's
 * tiles a stretch at a time, so each piece is culled with its tile and a
 * phone draws only what it can see. Inside: a dark road with four lanes each
 * way under rows of strip lights, plated walls with an emergency niche every
 * so often, a walkway along each wall. At each mouth: the ramp, the trench's
 * walls, the parapets along it and a heavy concrete head over the portal with
 * a blank green sign. Taste guesses, not yet seen by David (Taste.md).
 */
import { RAMP_LENGTH, TUNNEL, TUNNEL_LANES, type Mouth, type Tunnel } from '../../core/city/tunnel';
import { P, rgb, type FaceStyle, type Geo, type V3 } from './geometry';

const C = {
	road: rgb('#5d6266'),
	walkway: rgb('#a9aba4'),
	wall: rgb('#c9cdc4'),
	ceiling: rgb('#6f7778'),
	concrete: rgb('#c3cbd2'),
	niche: rgb('#3a4044'),
	light: rgb('#fff4d6'),
	sign: rgb('#2f7a52'),
	paint: rgb('#f4f4ee'),
	yellow: rgb('#f2c94c')
} as const;

const face = (color: FaceStyle['color'], pattern: FaceStyle['pattern'], ink = true): FaceStyle => ({
	color,
	pattern,
	ink
});

/** How long each drawn stretch is: about a tile's culling grain. */
const STRETCH = 100;
/** The lights: two rows, a strip this long every `LIGHT_EVERY` metres. */
const LIGHT = { length: 6, every: 12, rows: [-9, 9], width: 0.8, drop: 0.3 } as const;
/** An emergency niche every this many metres, each wall, staggered. */
const NICHE_EVERY = 240;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

/** A quad wound to face `want` (Geo.quad's normal is (d - a) × (b - a)). */
function facing(g: Geo, a: V3, b: V3, c: V3, d: V3, want: V3, style: FaceStyle) {
	const n = cross(sub(d, a), sub(b, a));
	if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0) g.quad(a, b, c, d, style);
	else g.quad(a, d, c, b, style);
}

const UP: V3 = [0, 1, 0];
const DOWN: V3 = [0, -1, 0];

export function drawTunnel(t: Tunnel, tile: (x: number, z: number) => Geo, markings: Geo): void {
	const [w, e] = t.mouths;
	const roof = -TUNNEL.roof;
	const y = t.road;
	const ww = TUNNEL.walkway;
	const rise = TUNNEL.walkwayRise;
	const road = face(C.road, P.road, false);
	const wall = face(C.wall, P.plating);
	const ceiling = face(C.ceiling, P.plating);
	const walk = face(C.walkway, P.paving);
	const light = face(C.light, P.light, false);
	const niche = face(C.niche, P.plain);
	const sign = face(C.sign, P.light, false);
	const white = face(C.paint, P.plain, false);
	const yellow = face(C.yellow, P.plain, false);

	// The covered stretch, piece by piece.
	for (let a = w.portal; a < e.portal - 1e-6; a += STRETCH) {
		const last = a + STRETCH >= e.portal - 1e-6;
		const b = last ? e.portal : a + STRETCH;
		const g = tile((a + b) / 2, t.z);
		// The road between the walkways, and the walkways: skip inner stretch
		// joints, keep the end faces at the two portals (#3780).
		const ends: ('x0' | 'x1')[] = [];
		if (a > w.portal) ends.push('x0');
		if (!last) ends.push('x1');
		facing(g, [a, y, t.z0 + ww], [b, y, t.z0 + ww], [b, y, t.z1 - ww], [a, y, t.z1 - ww], UP, road);
		g.box(a, b, y, y + rise, t.z0, t.z0 + ww, walk, walk, { skip: ['z0', ...ends] });
		g.box(a, b, y, y + rise, t.z1 - ww, t.z1, walk, walk, { skip: ['z1', ...ends] });
		// The walls, facing in, and the ceiling, facing down.
		facing(g, [a, y, t.z0], [b, y, t.z0], [b, roof, t.z0], [a, roof, t.z0], [0, 0, 1], wall);
		facing(g, [a, y, t.z1], [b, y, t.z1], [b, roof, t.z1], [a, roof, t.z1], [0, 0, -1], wall);
		facing(g, [a, roof, t.z0], [b, roof, t.z0], [b, roof, t.z1], [a, roof, t.z1], DOWN, ceiling);
		// The lights: strips under the ceiling, their undersides lit.
		for (let x = Math.ceil(a / LIGHT.every) * LIGHT.every; x + LIGHT.length <= b; x += LIGHT.every)
			for (const row of LIGHT.rows)
				g.box(
					x,
					x + LIGHT.length,
					roof - LIGHT.drop,
					roof,
					t.z + row - LIGHT.width / 2,
					t.z + row + LIGHT.width / 2,
					light,
					light,
					{ top: false, bottom: true, under: light }
				);
		// An emergency niche now and then, staggered wall to wall, a green lamp over each.
		for (let x = Math.ceil(a / NICHE_EVERY) * NICHE_EVERY; x < b; x += NICHE_EVERY) {
			if (x < w.portal + 40 || x > e.portal - 40) continue;
			const south = Math.round(x / NICHE_EVERY) % 2 === 0;
			const z = south ? t.z0 + 0.03 : t.z1 - 0.03;
			const n: V3 = [0, 0, south ? 1 : -1];
			const top = y + rise + 3.2;
			facing(
				g,
				[x - 1.6, y + rise, z],
				[x + 1.6, y + rise, z],
				[x + 1.6, top, z],
				[x - 1.6, top, z],
				n,
				niche
			);
			const sz = south ? t.z0 + 0.06 : t.z1 - 0.06;
			facing(
				g,
				[x - 0.6, top + 0.4, sz],
				[x + 0.6, top + 0.4, sz],
				[x + 0.6, top + 0.9, sz],
				[x - 0.6, top + 0.9, sz],
				n,
				sign
			);
		}
		// Lane paint: the double yellow down the middle, white lines dashed between the lanes, solid at the edges.
		const ly = y + 0.01;
		const strip = (x0: number, x1: number, z0: number, z1: number, style: FaceStyle) =>
			facing(markings, [x0, ly, z0], [x1, ly, z0], [x1, ly, z1], [x0, ly, z1], UP, style);
		strip(a, b, t.z - 0.45, t.z - 0.15, yellow);
		strip(a, b, t.z + 0.15, t.z + 0.45, yellow);
		const lane = (t.z1 - t.z0 - 2 * ww) / (2 * TUNNEL_LANES);
		for (const side of [-1, 1]) {
			const edge = t.z + side * (TUNNEL_LANES * lane - 0.4);
			strip(a, b, edge - 0.15, edge + 0.15, white);
			for (let k = 1; k < TUNNEL_LANES; k++) {
				const z = t.z + side * k * lane;
				for (let d = Math.ceil(a / 12) * 12; d + 6 <= b; d += 12)
					strip(d, d + 6, z - 0.15, z + 0.15, white);
			}
		}
	}
	for (const m of t.mouths)
		mouth(t, m, tile(m.x0 + RAMP_LENGTH / 2, t.z), markings, {
			road,
			wall: face(C.concrete, P.plain),
			sign,
			yellow
		});
}

/** One mouth: the ramp, the trench's walls, the parapets, and the portal's head and lintel. */
function mouth(
	t: Tunnel,
	m: Mouth,
	g: Geo,
	markings: Geo,
	s: { road: FaceStyle; wall: FaceStyle; sign: FaceStyle; yellow: FaceStyle }
) {
	const hi = m.high === 'x0' ? m.x0 : m.x1;
	const lo = m.portal;
	const y = t.road;
	const { parapet, parapetRise, header, headerRise, roof } = TUNNEL;
	// The ramp, smooth over its risers.
	facing(g, [hi, 0, t.z0], [lo, y, t.z0], [lo, y, t.z1], [hi, 0, t.z1], UP, s.road);
	// The trench's walls, from the ramp up to the street, facing in.
	facing(g, [hi, 0, t.z0], [lo, y, t.z0], [lo, 0, t.z0], [lo, 0, t.z0], [0, 0, 1], s.wall);
	facing(g, [hi, 0, t.z1], [lo, y, t.z1], [lo, 0, t.z1], [lo, 0, t.z1], [0, 0, -1], s.wall);
	// The parapets along it.
	const [a, b] = [Math.min(hi, lo), Math.max(hi, lo)];
	g.box(a, b, 0, parapetRise, t.z0 - parapet, t.z0, s.wall);
	g.box(a, b, 0, parapetRise, t.z1, t.z1 + parapet, s.wall);
	// The portal: its lintel (the street's slab end) facing the ramp, and the head over the street.
	const out: V3 = [m.high === 'x0' ? -1 : 1, 0, 0];
	facing(g, [lo, -roof, t.z0], [lo, -roof, t.z1], [lo, 0, t.z1], [lo, 0, t.z0], out, s.wall);
	const [h0, h1] = m.high === 'x0' ? [lo, lo + header] : [lo - header, lo];
	const [hz0, hz1] = [t.z0 - parapet, t.z1 + parapet];
	g.box(h0, h1, 0, headerRise, hz0, hz1, s.wall, s.wall, { skip: [m.high] });
	// The head's face over the way in, and on it a blank green sign: name-free
	// (#671). The sign lies in the face's plane, the face drawn round it (#1531):
	// it once stood 5 cm proud of the whole face, which fought it past 145 m on
	// foot. The face's pieces carry its whole size, so the ink rings the face (#408).
	const sz0 = t.z - 8,
		sz1 = t.z + 8,
		sy0 = 1,
		sy1 = headerRise - 0.6;
	const piece = (
		z0: number,
		z1: number,
		y0: number,
		y1: number,
		style: FaceStyle,
		whole: boolean
	) => {
		if (z1 - z0 < 1e-6 || y1 - y0 < 1e-6) return;
		// a -> b runs along the face as seen from in front, a -> d up it.
		const [za, zb] = out[0] > 0 ? [z0, z1] : [z1, z0];
		const u = (z: number) => (out[0] > 0 ? z - hz0 : hz1 - z);
		const uvs: [number, number][] = whole
			? [
					[u(za), y0],
					[u(zb), y0],
					[u(zb), y1],
					[u(za), y1]
				]
			: [
					[0, 0],
					[z1 - z0, 0],
					[z1 - z0, y1 - y0],
					[0, y1 - y0]
				];
		g.quad(
			[lo, y0, za],
			[lo, y0, zb],
			[lo, y1, zb],
			[lo, y1, za],
			style,
			uvs,
			whole ? [hz1 - hz0, headerRise] : [z1 - z0, y1 - y0]
		);
	};
	piece(hz0, sz0, 0, headerRise, s.wall, true);
	piece(sz1, hz1, 0, headerRise, s.wall, true);
	piece(sz0, sz1, 0, sy0, s.wall, true);
	piece(sz0, sz1, sy1, headerRise, s.wall, true);
	piece(sz0, sz1, sy0, sy1, s.sign, false);
	// The yellow centre line down the ramp.
	const lift = 0.02;
	facing(
		markings,
		[hi, lift, t.z - 0.3],
		[lo, y + lift, t.z - 0.3],
		[lo, y + lift, t.z + 0.3],
		[hi, lift, t.z + 0.3],
		UP,
		s.yellow
	);
}
