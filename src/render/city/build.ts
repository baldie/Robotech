// The city's layout (core/city/layout) turned into geometry (#216). Engine-free:
// index.ts hands the arrays to Babylon. The city is cut into tiles, each one
// merged mesh, so the camera culls what it cannot see and a frame costs a
// handful of draw calls however many buildings stand in it.
import {
	CITY,
	PALETTE,
	PILASTER,
	pilasters,
	SIDEWALK,
	WINDOW_DEPTH,
	type Building,
	type CityLayout,
	type Part,
	type Prop,
	type Sign,
	type Street
} from '../../core/city/layout';
import {
	Geo,
	IDENTITY,
	P,
	rgb,
	scaleRGB,
	type FaceStyle,
	type Pattern,
	type RGB
} from './geometry';

/** Which props a device draws. Low power drops the small clutter and coarsens the trees. */
export interface BuildOptions {
	readonly lowPower: boolean;
	/** The buildings' colours, '#rrggbb', indexed like core's PALETTE. */
	readonly palette?: readonly string[];
}

export const TILES_X = 4;
export const TILES_Z = 3;

export interface CityGeometry {
	/** Buildings, ground, props: TILES_X x TILES_Z merged meshes, x-major. */
	readonly tiles: Geo[];
	/** The hold: street plate, walls, ceiling, girders, the window wall's frame. */
	readonly hold: Geo;
	/** Lane paint, drawn over the road with a depth offset. */
	readonly markings: Geo;
	/** Shop signs' faces, for the lettering (index.ts maps them on the atlas). */
	readonly signs: readonly Sign[];
}

const C = {
	road: rgb('#8e9398'),
	paving: rgb('#d2cdbf'),
	grass: rgb('#9fcb76'),
	foliage: rgb('#72b257'),
	foliageDark: rgb('#5a9a4a'),
	trunk: rgb('#8a6a4a'),
	wall: rgb('#9fada7'),
	ceiling: rgb('#7d8b8a'),
	girder: rgb('#6a7977'),
	frame: rgb('#d9ddd8'),
	pole: rgb('#eef0ec'),
	light: rgb('#fffbe6'),
	hydrant: rgb('#d94a3a'),
	glass: rgb('#5d7896'),
	skylight: rgb('#9fd3e8'),
	planter: rgb('#e6dcc3'),
	bench: rgb('#b08a5a'),
	deck: rgb('#e8e2d2'),
	roof: rgb('#cfccc4'),
	paint: rgb('#f4f4ee'),
	yellow: rgb('#f2c94c'),
	tyre: rgb('#3a3d44')
} as const;

let palette: RGB[] = PALETTE.map(rgb);
const face = (color: RGB, pattern: Pattern, extra: Partial<FaceStyle> = {}): FaceStyle => ({
	color,
	pattern,
	...extra
});

function tileOf(x: number, z: number): number {
	const i = Math.min(
		TILES_X - 1,
		Math.max(0, Math.floor(((x - CITY.x0) / (CITY.x1 - CITY.x0)) * TILES_X))
	);
	const k = Math.min(
		TILES_Z - 1,
		Math.max(0, Math.floor(((z - CITY.z0) / (CITY.z1 - CITY.z0)) * TILES_Z))
	);
	return i * TILES_Z + k;
}

export function buildCity(
	layout: CityLayout,
	{ lowPower, palette: colours = PALETTE }: BuildOptions
): CityGeometry {
	palette = colours.map(rgb);
	const tiles = Array.from({ length: TILES_X * TILES_Z }, () => new Geo());
	const tile = (x: number, z: number) => tiles[tileOf(x, z)]!;
	const hold = new Geo();
	const markings = new Geo();

	ground(layout, tile, hold);
	layout.buildings.forEach((b, i) =>
		building(tile((b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2), b, i)
	);
	let lamps = 0;
	for (const p of layout.props) {
		if (lowPower && LOW_POWER_SKIPS.has(p.kind)) continue;
		// Every other street lamp on low power: they are the commonest prop.
		if (lowPower && p.kind === 'lamp' && lamps++ % 2) continue;
		prop(tile(p.x, p.z), p, lowPower);
	}
	for (const b of layout.bridges) bridge(tile((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), b);
	for (const s of layout.signs) board(tile(s.x, s.z), s);
	lanes(layout, markings);
	holdShell(layout, hold);
	for (const g of [...tiles, hold, markings]) g.place = IDENTITY;
	return { tiles, hold, markings, signs: layout.signs };
}

const LOW_POWER_SKIPS = new Set<Prop['kind']>([
	'crate',
	'canister',
	'vent',
	'mast',
	'bench',
	'shrub'
]);

/** The street plate, the raised sidewalks round every block, parks, the median, the esplanade. */
function ground(layout: CityLayout, tile: (x: number, z: number) => Geo, hold: Geo) {
	const { x0, x1, z0, z1 } = CITY;
	hold.quad(
		[x0, 0, z0],
		[x1, 0, z0],
		[x1, 0, z1],
		[x0, 0, z1],
		face(C.road, P.road, { ink: false })
	);
	const kerb = 0.25;
	const along = layout.streets.filter((s) => s.axis === 'x').sort((a, b) => a.at - b.at);
	const across = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	for (let i = 0; i + 1 < across.length; i++) {
		for (let k = 0; k + 1 < along.length; k++) {
			const bx0 = across[i]!.at + across[i]!.width / 2;
			const bx1 = across[i + 1]!.at - across[i + 1]!.width / 2;
			const bz0 = along[k]!.at + along[k]!.width / 2;
			const bz1 = along[k + 1]!.at - along[k + 1]!.width / 2;
			tile((bx0 + bx1) / 2, (bz0 + bz1) / 2).box(
				bx0,
				bx1,
				0,
				kerb,
				bz0,
				bz1,
				face(C.paving, P.paving)
			);
		}
	}
	for (const o of layout.open) {
		const g = tile((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2);
		if (o.kind === 'park')
			g.box(
				o.x0,
				o.x1,
				kerb,
				kerb + 0.35,
				o.z0,
				o.z1,
				face(C.planter, P.plain),
				face(C.grass, P.grass)
			);
	}
	for (const s of layout.streets.filter((m) => m.median > 0)) {
		for (let x = s.from; x < s.to; x += 300) {
			const end = Math.min(s.to, x + 300);
			tile((x + end) / 2, s.at).box(
				x + 6,
				end - 6,
				0,
				0.6,
				s.at - s.median / 2,
				s.at + s.median / 2,
				face(C.planter, P.plain),
				face(C.grass, P.grass)
			);
		}
	}
	// The esplanade by the window wall.
	const end = across.at(-1)!;
	const from = end.at + end.width / 2;
	for (let k = 0; k < 3; k++) {
		const za = z0 + ((z1 - z0) * k) / 3,
			zb = z0 + ((z1 - z0) * (k + 1)) / 3;
		tile(from + 1, (za + zb) / 2).box(from, x1, 0, kerb, za, zb, face(C.paving, P.paving));
	}
}

function partStyle(p: Part, seed: number, top: boolean): [FaceStyle, FaceStyle] {
	const color = palette[p.color]!;
	const pattern: Pattern = P[p.facade];
	const walls = face(color, pattern, { shops: p.shops, seed });
	const roof = face(top ? C.roof : scaleRGB(color, 0.95), P.roof, { seed });
	return [walls, roof];
}

function building(g: Geo, b: Building, index: number) {
	const seed = (((index * 0.61803398875) % 1) + 1) % 1;
	b.parts.forEach((p, i) => {
		const top = i === b.parts.length - 1;
		const [walls, roofFace] = partStyle(p, seed, top);
		const roof =
			top && b.roof === 'garden'
				? face(C.grass, P.grass, { seed })
				: top && b.roof === 'pad'
					? face(C.roof, P.pad, { seed })
					: roofFace;
		if (p.shape === 'cylinder') {
			const sides = 16;
			g.cylinder(
				(p.x0 + p.x1) / 2,
				(p.z0 + p.z1) / 2,
				(p.x1 - p.x0) / 2,
				(p.z1 - p.z0) / 2,
				p.y0,
				p.y1,
				sides,
				walls,
				roof
			);
		} else if (p.shape === 'chamfer') {
			g.chamfered(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, p.chamfer ?? 4, walls, roof);
		} else if (p.shape === 'wedge' && p.slope) {
			g.wedge(
				p.x0,
				p.x1,
				p.y0,
				p.y1,
				p.z0,
				p.z1,
				p.slope.side,
				p.slope.drop,
				walls,
				face(C.skylight, P.curtain, { seed })
			);
		} else {
			g.box(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, walls, roof);
		}
	});
	if (b.parapet) {
		const t = b.parts.at(-1)!;
		const rim = face(scaleRGB(palette[t.color]!, 0.92), P.plain, { seed });
		const y0 = t.y1,
			y1 = t.y1 + 1.2,
			w = 0.6;
		g.box(t.x0, t.x1, y0, y1, t.z0, t.z0 + w, rim);
		g.box(t.x0, t.x1, y0, y1, t.z1 - w, t.z1, rim);
		g.box(t.x0, t.x0 + w, y0, y1, t.z0 + w, t.z1 - w, rim);
		g.box(t.x1 - w, t.x1, y0, y1, t.z0 + w, t.z1 - w, rim);
	}
}

/** One prop, built in its own frame: +z is its front (or its length). */
function prop(g: Geo, p: Prop, lowPower: boolean) {
	g.place = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, size: p.size };
	const body = palette[p.color] ?? C.pole;
	switch (p.kind) {
		case 'lamp': {
			// The tall white T-lamps of the reference streets, the arm over the road.
			const pole = face(C.pole, P.plain);
			g.box(-0.15, 0.15, 0, 7.5, -0.15, 0.15, pole, pole);
			g.box(-0.12, 0.12, 7.2, 7.5, 0, 2.6, pole, pole);
			g.box(-0.35, 0.35, 6.9, 7.2, 1.7, 2.7, face(C.light, P.light, { ink: false }), pole, {
				top: false,
				bottom: true
			});
			break;
		}
		case 'hydrant':
			g.cylinder(0, 0, 0.25, 0.25, 0, 0.8, 6, face(C.hydrant, P.plain), face(C.hydrant, P.plain));
			g.box(-0.35, 0.35, 0.45, 0.6, -0.1, 0.1, face(C.hydrant, P.plain));
			break;
		case 'crate':
			g.box(-0.7, 0.7, 0, 1.4, -0.7, 0.7, face(scaleRGB(body, 0.9), P.plain));
			break;
		case 'canister':
			g.cylinder(
				0,
				0,
				0.45,
				0.45,
				0,
				1.3,
				8,
				face(body, P.grille),
				face(scaleRGB(body, 0.85), P.plain)
			);
			break;
		case 'tree': {
			g.box(-0.25, 0.25, 0, 3.2, -0.25, 0.25, face(C.trunk, P.plain), face(C.trunk, P.plain), {
				top: false
			});
			const leaf = face(C.foliage, P.foliage);
			g.blob(0, 5.6, 0, 2.8, 2.6, leaf, lowPower ? 0 : 1);
			if (!lowPower) g.blob(0.9, 7.4, -0.4, 1.9, 1.7, face(C.foliageDark, P.foliage), 0);
			break;
		}
		case 'planter': {
			g.box(-3, 3, 0, 1, -3, 3, face(C.planter, P.plain), face(C.grass, P.grass));
			g.box(-0.3, 0.3, 1, 3.6, -0.3, 0.3, face(C.trunk, P.plain), face(C.trunk, P.plain), {
				top: false
			});
			g.blob(0, 6, 0, 3.2, 2.8, face(C.foliage, P.foliage), lowPower ? 0 : 1);
			break;
		}
		case 'shrub':
			g.blob(0, 1.2, 0, 1.6, 1.3, face(C.foliage, P.foliage), 0);
			break;
		case 'car': {
			// A 1980s wedge of a car: a long low body, a glass cabin, dark wheels.
			const paint = face(body, P.plain);
			g.box(-0.95, 0.95, 0.35, 1.05, -2.2, 2.2, paint, paint);
			g.box(-0.85, 0.85, 1.05, 1.55, -0.9, 0.9, face(C.glass, P.glass), paint);
			const tyre = face(C.tyre, P.plain, { ink: false });
			for (const [x, z] of [
				[-0.85, -1.4],
				[0.85, -1.4],
				[-0.85, 1.4],
				[0.85, 1.4]
			] as const)
				g.box(x - 0.15, x + 0.15, 0, 0.6, z - 0.35, z + 0.35, tyre, tyre);
			break;
		}
		case 'bench':
			g.box(-1.2, 1.2, 0.4, 0.55, -0.3, 0.3, face(C.bench, P.plain));
			g.box(-1.1, -0.9, 0, 0.4, -0.25, 0.25, face(C.tyre, P.plain, { ink: false }));
			g.box(0.9, 1.1, 0, 0.4, -0.25, 0.25, face(C.tyre, P.plain, { ink: false }));
			break;
		case 'ac':
			g.box(
				-1.6,
				1.6,
				0,
				2.4,
				-1.1,
				1.1,
				face(rgb('#c9cdd0'), P.grille),
				face(rgb('#b5babd'), P.plain)
			);
			break;
		case 'tank':
			g.cylinder(
				0,
				0,
				2,
				2,
				0,
				5.5,
				10,
				face(rgb('#dcd6c6'), P.plain),
				face(rgb('#c4bfb0'), P.plain)
			);
			break;
		case 'vent':
			g.box(-0.8, 0.8, 0, 1.6, -0.8, 0.8, face(rgb('#b8bcc0'), P.grille));
			break;
		case 'mast':
			g.box(-0.2, 0.2, 0, 8, -0.2, 0.2, face(rgb('#e6e6e2'), P.plain));
			g.box(-1.2, 1.2, 6.5, 6.7, -0.1, 0.1, face(rgb('#e6e6e2'), P.plain));
			break;
		case 'skylight': {
			// Sized in metres already: undo the prop scale.
			const s = p.size / 2;
			g.place = { ...g.place, size: 1 };
			g.box(-s, s, 0, 0.6, -s, s, face(C.frame, P.plain), face(C.frame, P.plain), { top: false });
			g.pyramid(-s, s, 0.6, p.height, -s, s, face(C.skylight, P.curtain));
			break;
		}
	}
	g.place = IDENTITY;
}

function bridge(g: Geo, b: CityLayout['bridges'][number]) {
	const deck = face(C.deck, P.plain);
	g.box(b.x0, b.x1, b.y - 1.2, b.y, b.z0, b.z1, deck, face(C.paving, P.paving), { bottom: true });
	const rail = face(C.frame, P.grille);
	if (b.axis === 'x') {
		g.box(b.x0, b.x1, b.y, b.y + 1.2, b.z0, b.z0 + 0.3, rail);
		g.box(b.x0, b.x1, b.y, b.y + 1.2, b.z1 - 0.3, b.z1, rail);
	} else {
		g.box(b.x0, b.x0 + 0.3, b.y, b.y + 1.2, b.z0, b.z1, rail);
		g.box(b.x1 - 0.3, b.x1, b.y, b.y + 1.2, b.z0, b.z1, rail);
	}
}

/** The board behind each sign's lettering; the lettering is index.ts's. */
function board(g: Geo, s: Sign) {
	g.place = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, size: 1 };
	const style = face(SIGN_BOARDS[s.style] ?? C.paint, P.plain);
	g.box(-s.width / 2, s.width / 2, 0, s.height, 0, SIGN_DEPTH, style, style, { bottom: true });
	g.place = IDENTITY;
}

/** How far a sign board stands proud of its wall; the lettering sits just in front. */
export const SIGN_DEPTH = 0.4;
/** Board and letter colours per sign style (core SIGN_STYLES); style 0 is the White Dragon's red. */
export const SIGN_BOARDS: readonly RGB[] = [
	'#b8262c',
	'#1d1d24',
	'#b9b2ea',
	'#f4f0e6',
	'#2f6fb2',
	'#f2c94c'
].map(rgb);
export const SIGN_INKS: readonly string[] = [
	'#f7e7a8',
	'#ff4a4a',
	'#f07a2a',
	'#24408e',
	'#ffffff',
	'#5a3a1a'
];

/** Painted lane lines, stop lines, arrows and crossings. */
function lanes(layout: CityLayout, g: Geo) {
	const white = face(C.paint, P.plain, { ink: false });
	const yellow = face(C.yellow, P.plain, { ink: false });
	const y = 0.01;
	const crossing = (s: Street) => layout.streets.filter((c) => c.axis !== s.axis);
	for (const s of layout.streets) {
		const gaps = crossing(s)
			.map((c) => [c.at - c.width / 2 - 2, c.at + c.width / 2 + 2] as const)
			.sort((a, b) => a[0] - b[0]);
		// Runs between intersections.
		const runs: [number, number][] = [];
		let at = s.from;
		for (const [a, b] of gaps) {
			if (a > at) runs.push([at, a]);
			at = Math.max(at, b);
		}
		if (at < s.to) runs.push([at, s.to]);
		const put = (a: number, b: number, off0: number, off1: number, style: typeof white) => {
			if (s.axis === 'x')
				g.quad(
					[a, y, s.at + off0],
					[b, y, s.at + off0],
					[b, y, s.at + off1],
					[a, y, s.at + off1],
					style
				);
			else
				g.quad(
					[s.at + off1, y, a],
					[s.at + off1, y, b],
					[s.at + off0, y, b],
					[s.at + off0, y, a],
					style
				);
		};
		const half = s.width / 2;
		for (const [a, b] of runs) {
			if (s.median > 0) {
				const lane = (half - s.median / 2) / 2 + s.median / 2;
				for (const side of [-1, 1])
					for (let d = a + 4; d + 6 < b; d += 12)
						put(d, d + 6, side * lane - 0.15, side * lane + 0.15, white);
			} else {
				for (let d = a + 4; d + 6 < b; d += 12) put(d, d + 6, -0.15, 0.15, yellow);
			}
			// Stop lines and arrows at each end, in the lane that drives toward it.
			if (b - a > 40) {
				const laneMid = s.median > 0 ? (half + s.median / 2) / 2 : half / 2;
				for (const [end, dir, side] of [
					[b, 1, 1],
					[a, -1, -1]
				] as const) {
					const lo = side * (s.median > 0 ? s.median / 2 : 0.4);
					const hi = side * (half - 0.6);
					put(end - dir * 1.2, end - dir * 0.6, Math.min(lo, hi), Math.max(lo, hi), white);
					arrow(g, s, end - dir * 10, dir, side * laneMid, white, y);
				}
			}
		}
		// Zebra crossings across the boulevard at each intersection.
		if (s.median > 0) {
			for (const [a, b] of gaps) {
				for (const edge of [a - 3, b + 3]) {
					for (let o = -half + 1; o < half - 1; o += 1.6) {
						if (Math.abs(o) < s.median / 2) continue;
						put(edge - 2.5, edge + 2.5, o, o + 0.8, white);
					}
				}
			}
		}
	}
}

/** A straight-ahead arrow painted in a lane, pointing along `dir`. */
function arrow(
	g: Geo,
	s: Street,
	along: number,
	dir: number,
	off: number,
	style: FaceStyle,
	y: number
) {
	const pt = (d: number, o: number): [number, number, number] =>
		s.axis === 'x' ? [along + dir * d, y, s.at + off + o] : [s.at + off + o, y, along + dir * d];
	// Shaft, then the head as a quad folded to a triangle. Turned to face up.
	const shaft = [pt(-3, -0.2), pt(-3, 0.2), pt(1, 0.2), pt(1, -0.2)] as const;
	const head = [pt(1, -0.8), pt(1, 0.8), pt(3, 0), pt(3, 0)] as const;
	for (const q of [shaft, head]) {
		// Pick the order that faces up.
		const [a, b, c, d] = q;
		const ux = b[0] - a[0],
			uz = b[2] - a[2],
			vx = d[0] - a[0],
			vz = d[2] - a[2];
		// The quad's normal is cross(d - a, b - a); its y is this.
		const up = vz * ux - vx * uz > 0;
		if (up) g.quad(a, b, c, d, style);
		else g.quad(b, a, d, c, style);
	}
}

/** Walls, ceiling and girders, and the window wall's sill and frame at +x. */
function holdShell(layout: CityLayout, g: Geo) {
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	const wall = face(C.wall, P.plating);
	// Inward-facing walls: the -x end and both long sides.
	g.quad([x0, 0, z1], [x0, 0, z0], [x0, ceiling, z0], [x0, ceiling, z1], wall);
	g.quad([x0, 0, z0], [x1, 0, z0], [x1, ceiling, z0], [x0, ceiling, z0], { ...wall });
	g.quad([x1, 0, z1], [x0, 0, z1], [x0, ceiling, z1], [x1, ceiling, z1], wall);
	// Flip the sides so they face in: built as an outside box, seen from within.
	flipLast(g, 3);
	g.quad(
		[x0, ceiling, z1],
		[x1, ceiling, z1],
		[x1, ceiling, z0],
		[x0, ceiling, z0],
		face(C.ceiling, P.ceiling)
	);
	const girder = face(C.girder, P.plain);
	// Main girders across the hold, ribs along it, pilasters down the walls.
	for (const x of pilasters()) {
		g.box(x - 5, x + 5, ceiling - girderDepth, ceiling, z0, z1, girder, girder, {
			top: false,
			bottom: true
		});
		for (const z of [z0, z1]) {
			const inward = z === z0 ? 1 : -1;
			const d = PILASTER.depth;
			g.box(
				x - PILASTER.half,
				x + PILASTER.half,
				0,
				ceiling,
				Math.min(z, z + inward * d),
				Math.max(z, z + inward * d),
				girder,
				girder,
				{ top: false }
			);
		}
	}
	for (let z = z0 + 175; z < z1 - 20; z += 350) {
		g.box(x0, x1, ceiling - girderDepth * 0.5, ceiling, z - 3, z + 3, girder, girder, {
			top: false,
			bottom: true
		});
	}
	// The window wall: a sill, then mullions and transoms with the glass between.
	const ww = layout.windowWall;
	const frame = face(C.frame, P.plain);
	g.box(ww.x - WINDOW_DEPTH, ww.x, 0, ww.sill, z0, z1, face(C.wall, P.plating), frame);
	for (const z of [z0, ...ww.columns, z1]) {
		const w = z === z0 || z === z1 ? 8 : 3;
		g.box(
			ww.x - WINDOW_DEPTH,
			ww.x,
			ww.sill,
			ceiling,
			Math.max(z0, z - w / 2),
			Math.min(z1, z + w / 2),
			frame,
			frame,
			{ bottom: true }
		);
	}
	for (const y of ww.rows)
		g.box(ww.x - 5, ww.x, y - 1.5, y + 1.5, z0, z1, frame, frame, { bottom: true });
	g.box(ww.x - 8, ww.x, ceiling - 10, ceiling, z0, z1, girder, girder, {
		top: false,
		bottom: true
	});
}

/** Turns the last `n` quads to face the other way. */
function flipLast(g: Geo, n: number) {
	const start = g.indices.length - n * 6;
	for (let i = start; i < g.indices.length; i += 3) {
		const t = g.indices[i + 1]!;
		g.indices[i + 1] = g.indices[i + 2]!;
		g.indices[i + 2] = t;
	}
	const vStart = g.normals.length - n * 12;
	for (let i = vStart; i < g.normals.length; i++) g.normals[i] = -g.normals[i]!;
}

/** Triangles a layout costs, per mesh group: what the PR reports. */
export function triangleCounts(geometry: CityGeometry): {
	tiles: number;
	hold: number;
	markings: number;
} {
	return {
		tiles: geometry.tiles.reduce((n, t) => n + t.triangleCount, 0),
		hold: geometry.hold.triangleCount,
		markings: geometry.markings.triangleCount
	};
}

export { SIDEWALK };
