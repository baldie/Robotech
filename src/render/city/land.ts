/**
 * The land round the Earth town, drawn (#2891, core/earth/land): grass in the
 * middle, bare broken concrete further out, sand past it. The three run into
 * each other in ragged patches, in the ground's own shader (`LAND`, only on a
 * place that has land: the city's shader is what it was), so there is no line,
 * no seam and no triangle to it. The dunes are the same ground, on the very
 * solids the pilot walks on; the old foundations and the rubble are the city's
 * own faces and ink.
 *
 * Also the creepers up the town's walls (`CREEPER`): drawn in the wall's own
 * shader from its metres, so they go down with the house.
 *
 * Engine-free. Taste call (materials): every colour a guess, not yet seen by David.
 */
import { seeded } from '../../core/breach/random';
import { GLAZED } from '../../core/city/facade';
import { boxFaces } from '../../core/collision/cuts';
import type { Box } from '../../core/collision/proxy';
import { streetPavedAt, type CityLayout } from '../../core/city/layout';
import { builtOn } from '../../core/city/ruin';
import { atFlowers } from '../../core/earth/flowers';
import { atHangar } from '../../core/earth/alphaHangar';
import { atGarage, garagePlan, within } from '../../core/earth/garage';
import { atTruck, truckPlan } from '../../core/earth/trucks';
import { atHive, HIVE } from '../../core/earth/hive';
import { greenAt, landTop, RINGS, sandAt, type Mound } from '../../core/earth/land';
import { YARD, YARD_MIDDLE } from '../../core/earth/passage';
import { rotateVector, type Vec3 } from '../../core/math';
import { DUST, STORM_MELT } from '../sky/stormEdge';
import { type FaceStyle, type Geo, IDENTITY, P, rgb, scaleRGB, type V3 } from './geometry';
import { clipped } from './hiveWays';

const f = (n: number) => n.toFixed(4);
const vec3Of = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
const vec3 = (hex: string) => vec3Of(rgb(hex));

export const LAND_COLOURS = {
	/** Long grass, and where the sun has dried it. */
	grass: '#77993c',
	dry: '#a9ac58',
	/** The earth between it. */
	dirt: '#94805a',
	/** Bare concrete. */
	concrete: '#aaa69c',
	sand: '#dfd1b3',
	/** The earth the hive heaved up (#4529): its damp and its dry, and what is burnt by the dome's foot. */
	hiveDamp: '#5f4432',
	hiveDry: '#96765a',
	hiveBurnt: '#4f4047',
	/** The creepers' leaves, light and dark. */
	leaf: '#5f8a35',
	leafDark: '#3f6530'
} as const;

/** The define a ground with land compiles. It reads the old road's texture (oldRoad.ts), so it goes with `OLD_ROAD`. */
export const LAND_DEFINE = '#define LAND';
/** ...and a town's walls. */
export const CREEPER_DEFINE = '#define CREEPER';

/** ...and one with an Invid hive on it (#4529). */
export const HIVE_DEFINE = '#define HIVE';

/** How far off the hive's middle its own earth gives out to the land's (m): all of it short of the first, none past the second. */
export const HIVE_EDGE = [HIVE.rim.outer - 9, HIVE.rim.outer + 13] as const;
/** The most the noise moves that (m): past it the shader has nothing to do. */
const HIVE_STRAYS = 24;

/** The hive's earth, over the land's own `albedo`, out of the same textures: it gives way in patches, so there is no edge to see. */
const HIVE_SHADE = /* glsl */ `
#ifdef HIVE
		float hiveOff = distance(vPos.xz, hiveAt);
		if (hiveOff < ${f(HIVE_EDGE[1] + HIVE_STRAYS)}) {
			float strays = 34.0 * (wear - 0.5) + 16.0 * (old.b - 0.5) + 9.0 * (old.a - 0.5) + 5.0 * (grain - 0.5);
			float heaved = 1.0 - smoothstep(${f(HIVE_EDGE[0])}, ${f(HIVE_EDGE[1])}, hiveOff + clamp(strays, -${f(HIVE_STRAYS)}, ${f(HIVE_STRAYS)}));
			float dry = clamp(0.5 + 1.6 * (wear - 0.5) + 1.3 * (old.b - 0.5) + 0.9 * (broad - 0.5), 0.0, 1.0);
			vec3 loam = mix(${vec3(LAND_COLOURS.hiveDamp)}, ${vec3(LAND_COLOURS.hiveDry)}, dry);
			// Burnt by the dome's foot, and clear of it only in patches.
			loam = mix(loam, ${vec3(LAND_COLOURS.hiveBurnt)}, 0.7 * (1.0 - smoothstep(${f(HIVE.dome.half)}, ${f(HIVE.rim.inner + 4)}, hiveOff + 0.6 * strays)));
			// The land's own dust, blown in and lying where it is dry.
			loam = mix(loam, albedo, 0.45 * smoothstep(0.5, 0.72, old.b + 0.5 * (wear - 0.5)));
			// Clods, grit, and the cracks of ground that dried out.
			loam *= 1.0 - 0.2 * smoothstep(0.5, 0.58, old.a) + 0.45 * (grain - 0.5) + 0.3 * (old.a - 0.5);
			loam *= 1.0 - 0.4 * old.r;
			albedo = mix(albedo, loam, heaved);
			landMatt = max(landMatt, heaved);
		}
#endif`;

const OUTWARDS = `length(vec2(max(abs(vPos.x) - ${f(RINGS.spine)}, 0.0), vPos.z))`;

/** Lays the rings on the ground's \`albedo\` (pattern 9), before the streets. Needs \`old\`, \`oldPx\`, \`grain\`, \`wear\` and \`broad\`. */
export const LAND_SHADE = /* glsl */ `
#ifdef OLD_ROAD
#ifdef LAND
	// How matt the land is (roughness.ts): the grass and the sand, not the concrete.
	float landMatt = 0.0;
	float landGreen = 0.0;
	vec3 landGrass = ${vec3(LAND_COLOURS.grass)};
	vec3 landDust = vec3(0.76, 0.7, 0.58);
	{
		// The rings' own edges wander by tens of metres.
		float out0 = ${OUTWARDS} + 150.0 * (broad - 0.5) + 50.0 * (wear - 0.5);
		float green = 1.0 - smoothstep(${f(RINGS.green[0])}, ${f(RINGS.green[1])}, out0);
		float sandy = smoothstep(${f(RINGS.sand[0])}, ${f(RINGS.sand[1])}, out0);
		// Each gives out in patches: big ones, their edges ragged.
		float patchy = clamp(0.5 + 1.3 * (wear - 0.5) + 0.9 * (old.b - 0.5) + 0.35 * (old.a - 0.5) + 0.3 * (grain - 0.5), 0.02, 0.98);
		float soft = 0.05 + min(oldPx * 0.02, 0.2);
		float lawn = smoothstep(patchy - soft, patchy + soft, green * 1.15);
		float earth = smoothstep(patchy - 0.3, patchy - 0.05, green * 1.3);
		float dune = smoothstep(patchy - 0.12, patchy + 0.12, sandy * 1.2 - 0.05);
		vec3 bare = ${vec3(LAND_COLOURS.concrete)} * (1.0 + 0.22 * (grain - 0.5) + 0.5 * (wear - 0.5) + 0.3 * (broad - 0.5));
		// Cracked right across, as the streets are.
		bare *= 1.0 - 0.55 * old.r;
		vec3 soil = ${vec3(LAND_COLOURS.dirt)} * (1.0 + 0.3 * (grain - 0.5) + 0.35 * (old.b - 0.5));
		vec3 grass = mix(${vec3(LAND_COLOURS.grass)}, ${vec3(LAND_COLOURS.dry)}, smoothstep(0.3, 0.75, old.b + 0.6 * (0.7 - green)));
		// Its tufts, two tones, from close to.
		grass *= 1.0 - 0.2 * smoothstep(0.5, 0.56, old.a) + 0.24 * (grain - 0.5);
		// Wind's ripples in the sand, gone before they are a pixel wide.
		vec2 wind = vec2(0.86, 0.5);
		float blown = dot(vPos.xz, wind) + 2.6 * (old.b - 0.5) + 5.0 * (wear - 0.5);
		float ripple = 0.5 + 0.5 * sin(blown * 5.2);
		ripple = mix(ripple, 0.5, smoothstep(0.12, 0.5, oldPx));
		vec3 sand = ${vec3(LAND_COLOURS.sand)} * (1.0 + 0.1 * (grain - 0.5) + 0.12 * (old.b - 0.5) + 0.14 * (broad - 0.5));
		sand *= 0.95 + 0.06 * smoothstep(0.35, 0.65, ripple);
		// A dune's slopes, softer than the light's own bands would step them.
		sand *= 1.0 + 2.4 * clamp(dot(n.xz, key.xz), -0.12, 0.1);
		albedo = mix(mix(mix(bare, soil, earth), grass, lawn), sand, dune);
		landMatt = max(max(lawn, 0.7 * earth), dune);${HIVE_SHADE}
		landGreen = green;
		landGrass = grass;
		// What has blown into the gutters: earth in the green, sand among the ruins.
		landDust = mix(landDust, mix(soil, grass, 0.35 + 0.4 * smoothstep(0.45, 0.6, old.b)), smoothstep(0.2, 0.7, green));
	}
#endif
#endif`;

/** Declared before the ground's shader has its `main`. */
export const STORM_EDGE_DECL = /* glsl */ `
#ifdef LAND
uniform vec4 stormRise;
${STORM_MELT}
#endif
#ifdef HIVE
uniform vec2 hiveAt;
#endif`;

/** The world's edge (#3445, sky/stormEdge): the sand runs into the horizon, over all else, with no line. */
export const STORM_FOOT = /* glsl */ `
#ifdef LAND
	color = stormMelt(color, haze, vPos, eye, stormRise);
	// The yard beyond the mesa (#2905) has a storm all round it (#2899, sky/storm): into its dust, by how far off that is.
	vec2 yard = vec2(${f(YARD_MIDDLE.x)}, ${f(YARD_MIDDLE.z)});
	if (stormRise.w > 0.5)
		color = mix(color, ${vec3Of(DUST.thick)}, smoothstep(${f(YARD.storm * 0.55)}, ${f(YARD.storm - 6)}, distance(vPos.xz, yard)));
#endif`;

/** Read outside any branch, for its derivatives: the wall's metres, along it and up. */
export const CREEPER_READ = /* glsl */ `
#ifdef CREEPER
	vec2 ivyAt = vec2(abs(n.x) > abs(n.z) ? vPos.z : vPos.x, vPos.y);
	float ivyPx = fwidth(ivyAt.x) + fwidth(ivyAt.y);
	float ivyBig = texture2D(asphalt, vec2(ivyAt.x / 41.0 + 0.13 * floor(faceSeed * 16.0), 0.37)).g;
	vec2 ivySmall = texture2D(asphalt, ivyAt / 9.0 + vec2(faceSeed, 0.21)).rg;
#endif`;

/** The walls creepers climb: a plain one, and every facade with windows, so a new one is never left bare. */
export const CLIMBED = [P.plain, ...GLAZED.map((k) => P[k])]
	.map((n) => `abs(pattern - ${n}.0) < 0.5`)
	.join(' || ');

/** Lays creepers over a wall, up from its foot, never over its glass: thick in the middle of town, none by the ruins. */
export const CREEPER_SHADE = /* glsl */ `
#ifdef CREEPER
	if (wall && glass < 0.5 && (${CLIMBED})) {
		float lush = 1.0 - smoothstep(${f(RINGS.green[0])}, ${f(RINGS.green[1])}, ${OUTWARDS});
		// How high they have climbed here: up to the eaves on some stretches, nothing on most.
		float climbed = 8.5 * lush * smoothstep(0.4, 0.66, ivyBig + 0.1 * (faceSeed - 0.5));
		float thick = climbed + 6.0 * (ivySmall.r - 0.5) + 12.0 * (ivySmall.g - 0.5) - ivyAt.y;
		if (climbed > 0.2 && thick > -0.6) {
			// Leaves: a jittered cell each, its own size and tone, inked round.
			vec2 q = ivyAt / 0.34;
			vec2 cell = floor(q);
			float leaf = -1.0;
			float tone = 0.0;
			for (int j = -1; j <= 1; j++)
				for (int i = -1; i <= 1; i++) {
					vec2 c = cell + vec2(float(i), float(j));
					float h = hash(c + faceSeed);
					vec2 d = q - c - vec2(h, hash(c + 9.0));
					// Pointed at the foot, as a leaf hangs.
					float r = 0.78 * smoothstep(-0.6, 1.2, thick + h - 0.4) - length(vec2(d.x * 1.25, d.y + 0.35 * abs(d.x)));
					if (r > leaf) {
						leaf = r;
						tone = hash(c + 21.0);
					}
				}
			float px = ivyPx / 0.34;
			vec3 green = mix(${vec3(LAND_COLOURS.leafDark)}, ${vec3(LAND_COLOURS.leaf)}, step(0.45, tone));
			green *= 1.0 - 0.45 * (1.0 - smoothstep(0.05, 0.1 + px * 0.5, leaf)) * (1.0 - smoothstep(0.3, 1.0, px));
			float on = mix(clamp(leaf / max(px, 0.02) + 0.5, 0.0, 1.0), smoothstep(-0.6, 0.8, thick), smoothstep(0.5, 1.5, px));
			albedo = mix(albedo, green, on);
		}
	}
#endif`;

/** The asphalt's grain and wear on concrete's colour: nothing left out here is one flat tone. */
const CONCRETE: FaceStyle = { color: rgb(LAND_COLOURS.concrete), pattern: P.road };
const RUBBLE: FaceStyle = {
	color: scaleRGB(rgb(LAND_COLOURS.concrete), 0.9),
	pattern: P.road,
	ink: false
};

/** Too small for the ink: a stone would be all outline. */
const STONE: FaceStyle = { ...CONCRETE, ink: false };

/** A convex solid's faces over the ground, its corners in the world. */
export function facesOver(b: Box): V3[][] {
	const at = (p: Vec3): V3 => {
		const w = rotateVector(b.orientation, p);
		return [b.center.x + w.x, b.center.y + w.y, b.center.z + w.z];
	};
	return boxFaces(b)
		.filter((face) => face.normal.y > -0.5)
		.map((face) => face.ring.map(at))
		.filter((ring) => ring.some((p) => p[1] > 0.01));
}

/** A flat convex face, as a fan. */
function fan(g: Geo, ring: readonly V3[], out: V3, style: FaceStyle) {
	const [a, b, c] = [ring[0]!, ring[1]!, ring[2]!];
	// Geo.quad's normal is cross(d - a, b - a): turned round if that faces in.
	const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
	const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
	const faces =
		(u[1] * v[2] - u[2] * v[1]) * out[0] +
		(u[2] * v[0] - u[0] * v[2]) * out[1] +
		(u[0] * v[1] - u[1] * v[0]) * out[2];
	const pts = faces >= 0 ? ring : [...ring].reverse();
	const flat = style.ink === false;
	// A four-cornered face is one quad, so the ink runs round it.
	if (!flat && pts.length === 4) {
		g.quad(pts[0]!, pts[1]!, pts[2]!, pts[3]!, style);
		return;
	}
	const plain = { ...style, ink: false };
	// Two triangles at a time: an odd one out is a quad with a corner twice.
	for (let i = 1; i + 1 < pts.length; i += 2)
		g.quad(pts[0]!, pts[i]!, pts[i + 1]!, pts[Math.min(i + 2, pts.length - 1)]!, plain);
}

/** The dune's own slope at a corner: round, not its flats', and level at its foot, where it meets the ground. */
function duneNormal(b: Box, p: V3): V3 {
	const { x: qx, y: qy, z: qz, w } = b.orientation;
	const l = rotateVector(
		{ x: -qx, y: -qy, z: -qz, w },
		{ x: p[0] - b.center.x, y: 0, z: p[2] - b.center.z }
	);
	const a = b.half.x / 1.06,
		c = b.half.z / 1.06;
	const tall = b.center.y + b.half.y;
	const r = Math.hypot(l.x / a, l.z / c);
	const k = 2 * tall * Math.min(Math.max((1.02 - r) / 0.3, 0), 1);
	const n = rotateVector(b.orientation, { x: (k * l.x) / a ** 2, y: 1, z: (k * l.z) / c ** 2 });
	const s = Math.hypot(n.x, n.y, n.z);
	return [n.x / s, n.y / s, n.z / s];
}

function dune(g: Geo, m: Mound, ground: FaceStyle) {
	const start = g.vertexCount;
	for (const ring of facesOver(m.box)) fan(g, ring, [0, 1, 0], ground);
	const { positions: at, normals } = g;
	for (let i = start; i < g.vertexCount; i++)
		normals.set(duneNormal(m.box, [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!]), i * 3);
}

/** The rim's slopes are drawn in strips, cut at these heights (m): its light turns between them. */
const RIM_STRIPS = [0, 0.5, 1.2, 2.4, 4, HIVE.rim.tall + 1] as const;

/**
 * A length of the hive's rim (#4529), on its very solid, in the ground's own style: level
 * at its foot, where the land runs up it, and turning with the crater and not length by length.
 */
function rim(
	g: Geo,
	m: Mound,
	hive: { readonly x: number; readonly z: number },
	ground: FaceStyle
) {
	const mix = (a: V3, b: V3, k: number): V3 => [
		a[0] + (b[0] - a[0]) * k,
		a[1] + (b[1] - a[1]) * k,
		a[2] + (b[2] - a[2]) * k
	];
	const bare = { ...ground, ink: false };
	for (const { normal, ring } of boxFaces(m.box)) {
		if (normal.y < -0.5) continue;
		// Where the next length is lower, this one's end shows: lit as the slope it is a step in.
		const rise = Math.max(normal.y, 0.6);
		const { center: c } = m.box;
		const world = ring.map((p): V3 => [c.x + p.x, c.y + p.y, c.z + p.z]);
		const flat = Math.hypot(normal.x, normal.z);
		const start = g.vertexCount;
		RIM_STRIPS.slice(1).forEach((top, k) => {
			const over = clipped(world, (p) => RIM_STRIPS[k]! - p[1], mix);
			const strip = clipped(over, (p) => p[1] - top, mix);
			if (strip.length > 2) fan(g, strip, [normal.x, normal.y, normal.z], bare);
		});
		const { positions: at, normals } = g;
		for (let i = start; i < g.vertexCount; i++) {
			const [x, y, z] = [at[i * 3]! - hive.x, at[i * 3 + 1]!, at[i * 3 + 2]! - hive.z];
			const off = Math.hypot(x, z);
			const along = (normal.x * x + normal.z * z) / off;
			// A slope faces straight out or in from where you stand on it; a fallen end, its own way.
			const round = Math.abs(along) > 0.9 * flat;
			const [nx, nz] = round
				? [(Math.sign(along) * flat * x) / off, (Math.sign(along) * flat * z) / off]
				: [normal.x, normal.z];
			const up = Math.min(y / 1.2, 1);
			const l = Math.hypot(nx * up, rise, nz * up);
			normals.set([(nx * up) / l, rise / l, (nz * up) / l], i * 3);
		}
	}
}

/** How many loose stones lie about the ruins. */
const STONES = { all: 420, lowPower: 150, heap: 24, heapLow: 9 } as const;

/** Loose lumps of concrete, thickest where the town gave out: a step high at most, in nobody's way. */
function stones(layout: CityLayout, tile: (x: number, z: number) => Geo, n: number) {
	const rnd = seeded((layout.seed ^ 0x28910d) >>> 0);
	const reach = RINGS.sand[1];
	const built = layout.buildings.map((b) => builtOn(b));
	for (let k = 0; n > 0 && k < 12000; k++) {
		const x = (rnd() * 2 - 1) * (reach + RINGS.spine),
			z = (rnd() * 2 - 1) * reach;
		const [size, yaw, keep] = [0.12 + 0.36 * rnd() ** 2, rnd() * Math.PI, rnd()];
		if (keep > (1 - greenAt(x, z)) * (1 - sandAt(x, z))) continue;
		if (
			built.some((l) => x > l.x0 - 1 && x < l.x1 + 1 && z > l.z0 - 1 && z < l.z1 + 1) ||
			atGarage(layout.garages, x, z, 0.5) ||
			atTruck(layout.trucks, x, z, 0.5) ||
			atHangar(layout.hangar, x, z, 0.5) ||
			atFlowers(layout.flowers, x, z, 0.3) ||
			atHive(layout.hive, x, z)
		)
			continue;
		const g = tile(x, z);
		g.place = { x, y: landTop(layout, x, z) - 0.05, z, yaw, size };
		g.wedge(-0.6, 0.6, 0, 0.75, -0.45, 0.45, keep < 0.1 ? 'x0' : 'z1', 0.35, STONE, STONE);
		g.place = IDENTITY;
		n--;
	}
}

/** How far a loose lump may stand over the solid it lies on, and how deep it is bedded in it (m). */
export const LUMP = 0.25;
const BEDDED = 0.12;

/** The broken lumps a heap is made of, thickest low down: drawn only, bedded in the solid they lie on. */
function lumps(layout: CityLayout, m: Mound, g: Geo, n: number) {
	const rnd = seeded(Math.floor(m.seed * 2 ** 31) + 1);
	const { center: c, half, orientation } = m.box;
	for (let k = 0; k < n; k++) {
		const t = rnd() * Math.PI * 2,
			r = Math.sqrt(0.08 + 0.92 * rnd());
		const at = rotateVector(orientation, {
			x: Math.cos(t) * r * half.x,
			y: 0,
			z: Math.sin(t) * r * half.z
		});
		const [x, z] = [c.x + at.x, c.z + at.z];
		const size = 0.25 + 0.75 * rnd() ** 2;
		const [long, flat, slant] = [0.5 + 0.5 * rnd(), 0.25 + 0.35 * rnd(), 0.05 + 0.25 * rnd()];
		// Never over the solid by a step (LUMP): a foot goes up it, and nothing drawn here stands taller.
		const tall = Math.min(flat + slant, (LUMP + BEDDED) / size);
		const tone = scaleRGB(CONCRETE.color, 0.78 + 0.36 * rnd());
		const style: FaceStyle = { ...CONCRETE, color: tone, seed: m.seed, ink: size > 0.4 };
		const yaw = rnd() * Math.PI;
		// On a slope, by its lowest corner: its downhill end never hangs over the ground.
		let y = Infinity;
		for (const u of [-long, long])
			for (const v of [-0.5, 0.5])
				y = Math.min(
					y,
					landTop(
						layout,
						x + (Math.cos(yaw) * u + Math.sin(yaw) * v) * size,
						z + (Math.cos(yaw) * v - Math.sin(yaw) * u) * size
					)
				);
		g.place = { x, y: y - BEDDED, z, yaw, size };
		g.wedge(
			-long,
			long,
			0,
			tall,
			-0.5,
			0.5,
			rnd() < 0.5 ? 'x0' : 'z1',
			Math.min(slant, tall * 0.8),
			style,
			style
		);
	}
	g.place = IDENTITY;
}

/** Draws the land's solids: the dunes and the hive's rim into the ground's own mesh, in its style, the ruins into the city's tiles. */
export function drawLand(
	layout: CityLayout,
	tile: (x: number, z: number) => Geo,
	hold: Geo,
	ground: FaceStyle,
	lowPower: boolean
): void {
	if (!layout.land) return;
	for (const m of layout.land) {
		const { center: c } = m.box;
		if (m.kind === 'crater') {
			if (layout.hive) rim(hold, m, layout.hive, ground);
			continue;
		}
		if (m.kind === 'dune') {
			dune(hold, m, ground);
			continue;
		}
		const g = tile(c.x, c.z);
		if (m.kind === 'heap') lumps(layout, m, g, lowPower ? STONES.heapLow : STONES.heap);
		const style = m.kind === 'heap' ? RUBBLE : CONCRETE;
		for (const ring of facesOver(m.box)) {
			const mid = ring.reduce<V3>(
				(s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length],
				[0, 0, 0]
			);
			// Convex: a face looks away from the solid's middle.
			fan(g, ring, [mid[0] - c.x, mid[1] - c.y, mid[2] - c.z], {
				...style,
				seed: m.seed,
				color: scaleRGB(style.color, 0.92 + 0.14 * m.seed)
			});
		}
	}
	stones(layout, tile, lowPower ? STONES.lowPower : STONES.all);
}

/** What grows wild. Tuning in one place, all guesses. */
export const WILD = {
	/** One spot tried to about this square (m): spaced for the 2.5x green footprint (#3815) so total blades stay within budget. */
	every: 1.68,
	everyLow: 3.05,
	/** Blades to a tuft. */
	blades: 6,
	bladesLow: 5,
	/** How tall the grass stands, middle of town and where it gives out (m). */
	tall: [0.75, 0.3],
	/** Of the spots on a paved road, how many have a weed through pavement cracks. */
	road: 0.055,
	/** Of the spots on a dirt road's central crown between tire tracks, how many have grass tufts (#3815). */
	crown: 0.42
} as const;

export interface Blades {
	readonly positions: Float32Array;
	/** rgb the blade's colour, a how far up it: 0 the root, 1 the tip. */
	readonly colours: Uint8Array;
	readonly bounds: readonly [V3, V3];
}

/** Side (m) of a patch of grass drawn at once. */
export const PATCH = 60;

/** The long grass and the weeds, a triangle a blade, in patches PATCH a side. The same town, the same grass. */
export function wildGrass(layout: CityLayout, lowPower: boolean): Blades[] {
	if (!layout.land) return [];
	const rnd = seeded((layout.seed ^ 0x28910e) >>> 0);
	const every = lowPower ? WILD.everyLow : WILD.every;
	const blades = lowPower ? WILD.bladesLow : WILD.blades;
	// Clumps: value noise over squares this wide.
	const wide = 11;
	const cells = 64;
	const grid = Float32Array.from({ length: cells * cells }, () => rnd());
	const ease = (t: number) => t * t * (3 - 2 * t);
	const noise = (x: number, z: number) => {
		const u = x / wide + 1000,
			v = z / wide + 1000;
		const i = Math.floor(u),
			k = Math.floor(v);
		const [s, t] = [ease(u - i), ease(v - k)];
		const at = (a: number, b: number) => grid[(b % cells) * cells + (a % cells)]!;
		const lo = at(i, k) + (at(i + 1, k) - at(i, k)) * s;
		return lo + (at(i, k + 1) + (at(i + 1, k + 1) - at(i, k + 1)) * s - lo) * t;
	};
	const patches = new Map<string, { p: number[]; c: number[] }>();
	const fresh = rgb(LAND_COLOURS.grass),
		dry = rgb(LAND_COLOURS.dry);
	const z1 = RINGS.green[1],
		x1 = z1 + RINGS.spine;
	const built = layout.buildings.map((b) => builtOn(b));
	for (let gx = -x1; gx < x1; gx += every)
		for (let gz = -z1; gz < z1; gz += every) {
			const x = gx + rnd() * every,
				z = gz + rnd() * every;
			const [keep, own] = [rnd(), rnd()];
			const green = greenAt(x, z);
			if (keep >= green * 0.95 || atHive(layout.hive, x, z, -6)) continue;
			const clump = ease(Math.min(Math.max((noise(x, z) - 0.36) / 0.3, 0), 1));
			let likely = green * (0.05 + 0.9 * clump);
			let short = 1;
			let onStreets = 0;
			let onPaved = false;
			let inRut = false;
			let inCrown = false;
			let inPavedMiddle = false;
			let onEdge = false;
			for (const s of layout.streets) {
				const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
				if (along < s.from || along > s.to) continue;
				const absAcross = Math.abs(across - s.at);
				const inside = s.width / 2 - absAcross;
				if (inside <= 0) continue;
				onStreets++;
				if (streetPavedAt(s, along)) {
					onPaved = true;
					if (inside > 0.75) inPavedMiddle = true;
					else onEdge = true;
				} else {
					const trackOff = Math.min(Math.max((s.width / 2) * 0.33, 0.95), 1.35);
					if (Math.abs(absAcross - trackOff) < 0.62) inRut = true;
					else if (absAcross < trackOff - 0.58) inCrown = true;
					else if (inside < 0.95) onEdge = true;
				}
			}
			if (onStreets > 0) {
				if (onPaved) {
					if (inPavedMiddle) {
						likely = Math.min(likely, WILD.road * green);
						short = 0.52;
					} else if (onEdge) {
						likely *= 0.7;
						short = 0.68;
					}
				} else if (onStreets > 1 || inRut) {
					// Keep worn tire tracks and dirt intersections clear so routes stay easy to follow (#3815).
					likely = 0;
				} else if (inCrown) {
					likely = Math.min(likely, WILD.crown * green * (0.25 + 0.75 * clump));
					short = 0.48;
				} else if (onEdge) {
					likely *= 0.65;
					short = 0.65;
				} else {
					likely = 0;
				}
			}
			if (keep > likely) continue;
			if (
				built.some(
					(l) => x > l.x0 - 0.15 && x < l.x1 + 0.15 && z > l.z0 - 0.15 && z < l.z1 + 0.15
				) ||
				layout.garages?.some((g) => within(garagePlan(g), x, z, 0.15)) ||
				layout.trucks?.some((t) => within(truckPlan(t), x, z, 0.15)) ||
				atHangar(layout.hangar, x, z, 0.15)
			)
				continue;
			const key = `${Math.floor(x / PATCH)}:${Math.floor(z / PATCH)}`;
			let patch = patches.get(key);
			if (!patch) patches.set(key, (patch = { p: [], c: [] }));
			const tall =
				short * (WILD.tall[1] + (WILD.tall[0] - WILD.tall[1]) * green) * (0.65 + 0.7 * own);
			const straw = Math.min(1, 0.9 * (1 - green) + 0.45 * own);
			for (let b = 0; b < blades; b++) {
				const t = ((b + rnd()) / blades) * Math.PI * 2;
				const [cx, cz] = [Math.cos(t), Math.sin(t)];
				const root = 0.05 + 0.13 * rnd();
				const wide2 = (0.034 + 0.028 * rnd()) * (lowPower ? 1.5 : 1);
				const lean = tall * (0.15 + 0.4 * rnd());
				const up = tall * (0.7 + 0.3 * rnd());
				const [bx, bz] = [x + cx * root, z + cz * root];
				const by = landTop(layout, bx, bz);
				const shade = 0.88 + 0.24 * rnd();
				const colour = [0, 1, 2].map((k) =>
					Math.min(255, Math.round((fresh[k]! + (dry[k]! - fresh[k]!) * straw) * shade * 255))
				);
				patch.p.push(bx - cz * wide2, by, bz + cx * wide2, bx + cz * wide2, by, bz - cx * wide2);
				patch.p.push(bx + cx * lean, by + up, bz + cz * lean);
				for (const a of [0, 0, 255]) patch.c.push(colour[0]!, colour[1]!, colour[2]!, a);
			}
		}
	return [...patches.values()].map(({ p, c }) => {
		const low: [number, number, number] = [Infinity, Infinity, Infinity],
			high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
		p.forEach((v, i) => {
			low[i % 3] = Math.min(low[i % 3]!, v);
			high[i % 3] = Math.max(high[i % 3]!, v);
		});
		return {
			positions: Float32Array.from(p),
			colours: Uint8Array.from(c),
			bounds: [low, high] as const
		};
	});
}
