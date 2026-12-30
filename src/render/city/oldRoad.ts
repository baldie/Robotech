/**
 * A road nobody has driven for years (#2893): the Earth town's streets,
 * cracked and patched, sand blown into the gutters and out over the kerb, the
 * centre line worn nearly off. It is drawn by the ground's own shader, on the
 * one plate every street lies on, so it adds no triangle and nothing that
 * could flicker against the road. Behind a define (`OLD_ROAD`) only an
 * `abandoned` place's ground compiles (core/world/locale): the city's shader
 * is what it was.
 *
 * Nothing on it has a straight edge (David, #331: no squares on asphalt): the
 * patches are blobs, the cracks wander, and the road's own edge crumbles.
 *
 * One tiling texture, made in code at load as the asphalt's is: red the
 * cracks, green the patches (their tarred rim brighter), blue where the sand
 * lies, alpha what is left of the paint.
 */
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';

/** Texels a side: about 5 cm of road each, a crack's width. */
export const OLD_ROAD_SIZE = 512;
/** Metres a side it repeats over. */
export const OLD_ROAD_TILE = 25;

/**
 * Tiling value noise in several octaves, each `[cells a side, weight]`,
 * centred on 0. Its columns' weights are worked out once, as the texture is
 * four times the asphalt's and is made while the player waits.
 */
function octaves(
	rnd: () => number,
	size: number,
	layers: readonly (readonly [number, number])[]
): Float32Array {
	const out = new Float32Array(size * size);
	const cell = new Int32Array(size);
	const next = new Int32Array(size);
	const ease = new Float32Array(size);
	for (const [cells, weight] of layers) {
		const grid = Float32Array.from({ length: cells * cells }, () => (rnd() - 0.5) * weight);
		for (let x = 0; x < size; x++) {
			const g = (x / size) * cells;
			const t = g - Math.floor(g);
			cell[x] = Math.floor(g);
			next[x] = (cell[x]! + 1) % cells;
			ease[x] = t * t * (3 - 2 * t);
		}
		const row = new Float32Array(cells);
		for (let y = 0; y < size; y++) {
			const a = cell[y]! * cells,
				b = next[y]! * cells;
			for (let c = 0; c < cells; c++)
				row[c] = grid[a + c]! + (grid[b + c]! - grid[a + c]!) * ease[y]!;
			for (let x = 0; x < size; x++) {
				const v = row[cell[x]!]!;
				out[y * size + x]! += v + (row[next[x]!]! - v) * ease[x]!;
			}
		}
	}
	return out;
}

/** The cracks, patches, sand and wear, RGBA. Seeded: the same road every visit. */
export function oldRoadTexels(size = OLD_ROAD_SIZE): Uint8Array {
	const rnd = seeded(2893);
	const n = size * size;
	const wrap = (v: number) => ((Math.floor(v) % size) + size) % size;
	const smooth = (a: number, b: number, v: number) => {
		const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
		return t * t * (3 - 2 * t);
	};
	const broad = octaves(rnd, size, [
		[4, 0.6],
		[9, 0.4]
	]);
	const fine = octaves(rnd, size, [
		[24, 0.5],
		[70, 0.5]
	]);

	const crack = new Float32Array(n);
	const mark = (x: number, y: number, v: number) => {
		const i = wrap(y) * size + wrap(x);
		crack[i] = Math.max(crack[i]!, v);
	};
	// Long cracks that wander and fork, each thinning out to nothing.
	const walk = (x: number, y: number, a: number, steps: number, forks: number) => {
		// It strays, and comes back to its own line: never round in a loop.
		let stray = 0;
		for (let s = 0; s < steps; s++) {
			const v = Math.sqrt(1 - s / steps);
			mark(x, y, v);
			mark(x + 1, y, v * 0.6);
			mark(x, y + 1, v * 0.6);
			stray = stray * 0.94 + (rnd() - 0.5) * 0.75;
			x += Math.cos(a + stray);
			y += Math.sin(a + stray);
			if (forks > 0 && rnd() < 0.012)
				walk(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.6), (steps - s) * 0.6, forks - 1);
		}
	};
	for (let k = 0; k < 11; k++)
		walk(rnd() * size, rnd() * size, rnd() * Math.PI * 2, size * (0.35 + rnd() * 0.4), 2);
	// Where it is worst, broken all over like a dry river bed: cells whose sides the noise bends.
	const cells = 56;
	const seeds = Float32Array.from({ length: cells * cells * 2 }, () => rnd());
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const i = y * size + x;
			const bad = smooth(0.12, 0.2, broad[i]!);
			if (bad <= 0) continue;
			const gx = (x / size) * cells + fine[i]! * 1.2,
				gy = (y / size) * cells + fine[(i + n / 2) % n]! * 1.2;
			const cx = Math.floor(gx),
				cy = Math.floor(gy);
			let d1 = 9,
				d2 = 9;
			for (let j = -1; j <= 1; j++)
				for (let k = -1; k <= 1; k++) {
					const at = (((cy + j + cells) % cells) * cells + ((cx + k + cells) % cells)) * 2;
					const u = cx + k + seeds[at]! - gx,
						v = cy + j + seeds[at + 1]! - gy;
					const d = u * u + v * v;
					if (d < d1) {
						d2 = d1;
						d1 = d;
					} else if (d < d2) d2 = d;
				}
			crack[i] = Math.max(
				crack[i]!,
				0.85 * bad * (1 - smooth(0.05, 0.16, Math.sqrt(d2) - Math.sqrt(d1)))
			);
		}

	// Patches: a few blobs of newer tar, no edge of them straight, sealed round the rim.
	const patch = new Float32Array(n);
	for (let k = 0; k < 7; k++) {
		const cx = rnd() * size,
			cy = rnd() * size;
		const r = (0.7 + rnd() * 1.1) * (size / OLD_ROAD_TILE);
		const long = 1 + rnd() * 0.9,
			a = rnd() * Math.PI;
		const wob = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3] as const;
		const reach = Math.ceil(r * long * 1.4);
		for (let y = -reach; y <= reach; y++)
			for (let x = -reach; x <= reach; x++) {
				const u = (x * Math.cos(a) + y * Math.sin(a)) / long,
					v = -x * Math.sin(a) + y * Math.cos(a);
				const t = Math.atan2(v, u);
				const edge =
					r *
					(1 +
						0.13 * Math.sin(2 * t + wob[0]) +
						0.08 * Math.sin(3 * t + wob[1]) +
						0.05 * Math.sin(7 * t + wob[2]));
				const inside = edge - Math.hypot(u, v);
				if (inside <= 0) continue;
				const i = wrap(cy + y) * size + wrap(cx + x);
				patch[i] = Math.max(patch[i]!, inside < 2.5 ? 1 : 0.6);
				// Laid over the cracks that were there; a few have come back through.
				crack[i]! *= 0.3;
			}
	}

	const sand = octaves(rnd, size, [
		[5, 0.45],
		[13, 0.3],
		[40, 0.15],
		[128, 0.1]
	]);
	const wear = octaves(rnd, size, [
		[18, 0.4],
		[60, 0.35],
		[170, 0.25]
	]);
	const out = new Uint8Array(n * 4);
	const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
	for (let i = 0; i < n; i++) {
		out[i * 4] = byte(crack[i]!);
		out[i * 4 + 1] = byte(patch[i]!);
		out[i * 4 + 2] = byte(0.5 + sand[i]!);
		out[i * 4 + 3] = byte(0.5 + wear[i]!);
	}
	return out;
}

/** The streets as the shader reads them, four numbers each: its line, its half width (below 0 for one along z), and its two ends. */
export function oldStreets(layout: Pick<CityLayout, 'streets'>): number[] {
	return layout.streets.flatMap((s) => [
		s.at,
		(s.axis === 'z' ? -1 : 1) * (s.width / 2),
		s.from,
		s.to
	]);
}

/** Each street's paved `[from, to]` span for the shader (#3815): `from > to` marks a wholly unpaved dirt road. */
export function oldPaved(layout: Pick<CityLayout, 'streets'>): number[] {
	return layout.streets.flatMap((s) =>
		s.paved === null ? [1, -1] : s.paved ? [s.paved[0], s.paved[1]] : [s.from, s.to]
	);
}

/** The define a ground with `streets` old streets compiles. */
export const oldRoadDefine = (streets: number): string => `#define OLD_ROAD ${streets}`;

export const OLD_ROAD_DECL = /* glsl */ `
#ifdef OLD_ROAD
// The abandoned place's streets (#2893, #3815, oldRoad.ts): x its line, y its half width (negative along z), zw its ends.
uniform vec4 oldStreets[OLD_ROAD];
// Each street's paved [from, to] span along its axis (x > y: wholly unpaved dirt road with worn tracks).
uniform vec2 oldPaved[OLD_ROAD];
uniform sampler2D oldRoad;
#endif`;

/** Read outside any branch, for its derivatives. */
export const OLD_ROAD_READ = /* glsl */ `
#ifdef OLD_ROAD
	vec4 old = texture2D(oldRoad, vPos.xz / ${OLD_ROAD_TILE.toFixed(1)});
	float oldPx = fwidth(vPos.x) + fwidth(vPos.z);
	// How much sand or dirt lies here: it is matt, so the road's sheen leaves it be.
	float oldSand = 0.0;
#endif`;

/** Lays the paved and dirt streets on the ground's \`albedo\` (pattern 9). Needs \`grain\` and \`broad\`. */
export const OLD_ROAD_SHADE = /* glsl */ `
#ifdef OLD_ROAD
	{
		// How far inside the nearest street this is, metres, and inside the next one: a junction where both are.
		float inside = -1000.0;
		float other = -1000.0;
		float pavedIn = -1000.0;
		vec2 lane = vec2(0.0);
		vec2 otherLane = vec2(0.0);
		float halfW = 3.0;
		float otherHalfW = 3.0;
		for (int i = 0; i < OLD_ROAD; i++) {
			vec4 s = oldStreets[i];
			vec2 pv = oldPaved[i];
			vec2 q = s.y < 0.0 ? vPos.zx : vPos.xz;
			float across = q.y - s.x;
			float hw = abs(s.y);
			float g = min(hw - abs(across), min(q.x - s.z, s.w - q.x));
			if (pv.x <= pv.y) {
				float gp = min(hw - abs(across), min(q.x - pv.x, pv.y - q.x));
				pavedIn = max(pavedIn, gp);
			}
			if (g > inside) {
				other = inside;
				otherLane = lane;
				otherHalfW = halfW;
				inside = g;
				lane = vec2(q.x, across);
				halfW = hw;
			} else if (g > other) {
				other = g;
				otherLane = vec2(q.x, across);
				otherHalfW = hw;
			}
		}
		// Its edge crumbles: nowhere a straight line.
		float edge = inside + (old.a - 0.5) * 1.1 + (old.b - 0.5) * 1.4;
		float road = smoothstep(-0.25, 0.1, edge);
		// Organic crumbling transition where paved downtown streets meet unpaved outskirts dirt roads (#3815).
		float pavedEdge =
			pavedIn + (old.b - 0.5) * 5.0 + (old.a - 0.5) * 2.4 + (wear - 0.5) * 2.2 - old.r * 1.8;
		float paved = smoothstep(-1.8, 1.4, pavedEdge);

		// Paved cracked asphalt with weathered patches, faded centre line and weeds in cracks.
		vec3 tar = vec3(0.47, 0.46, 0.44) * (1.0 + 0.3 * (grain - 0.5) + 0.7 * (wear - 0.5) + 0.5 * (broad - 0.5));
		tar *= 1.0 - 0.4 * smoothstep(0.25, 0.6, old.g) - 0.22 * smoothstep(0.7, 1.0, old.g);
		// The centre line: a scrap of it here and there on paved stretches, none across a junction.
		float dash = pulse(lane.x, 0.0, 3.0, 9.0, oldPx) * (1.0 - smoothstep(0.07, 0.07 + max(oldPx, 0.02), abs(lane.y)));
		dash *= smoothstep(0.5, 0.62, old.a) * step(other, -3.0) * paved * 0.6;
		tar = mix(tar, vec3(0.78, 0.68, 0.4), dash);
		tar *= 1.0 - 0.62 * old.r;
#ifdef LAND
		// Weeds sprouting in pavement cracks in the green zone (#3815).
		float crackWeed = smoothstep(0.22, 0.52, old.r) * smoothstep(0.38, 0.68, old.b + 0.35 * (wear - 0.5)) * smoothstep(0.15, 0.65, landGreen);
		tar = mix(tar, mix(landGrass * 0.85, landGrass * 1.08, old.a), crackWeed * 0.78);
#endif

		// Unpaved dirt roads: distinct packed-earth roadbed, two worn tire tracks, and grass patches on the crown (#3815).
		float wander = (wear - 0.5) * 0.32 + (broad - 0.5) * 0.24;
		float trackOff = clamp(halfW * 0.33, 0.95, 1.35);
		float otherTrackOff = clamp(otherHalfW * 0.33, 0.95, 1.35);
		float rut1 = 1.0 - smoothstep(0.30, 0.62, abs(abs(lane.y + wander) - trackOff));
		float rut2 = smoothstep(-0.5, 0.5, other) * (1.0 - smoothstep(0.30, 0.62, abs(abs(otherLane.y + wander) - otherTrackOff)));
		float junc = smoothstep(-1.2, 1.0, other);
		float track = clamp(max(max(rut1, rut2), junc * 0.72), 0.0, 1.0);
		vec3 dirtBase = vec3(0.68, 0.57, 0.41) * (1.0 + 0.18 * (grain - 0.5) + 0.24 * (wear - 0.5) + 0.16 * (old.b - 0.5));
		vec3 rutCol = dirtBase * (0.75 + 0.08 * (grain - 0.5));
		vec3 dirtRoad = mix(dirtBase, rutCol, track);
#ifdef LAND
		// Grass patches growing up the central crown between tire tracks and encroaching along shoulders.
		float crown = (1.0 - smoothstep(0.28, trackOff - 0.28, abs(lane.y + wander))) * (1.0 - junc) * (1.0 - track);
		float centerPatch = smoothstep(0.34, 0.62, old.b + 0.38 * (wear - 0.5) + 0.28 * (old.a - 0.5)) * smoothstep(0.15, 0.55, landGreen);
		float shoulder = (1.0 - smoothstep(0.10, 1.15 + 0.85 * (old.b - 0.5), inside)) * (1.0 - track) * smoothstep(0.20, 0.60, landGreen);
		dirtRoad = mix(dirtRoad, landGrass, clamp(max(crown * centerPatch * 0.9, shoulder * 0.72), 0.0, 0.92));
#endif

		// Sand & encroaching earth: deep in paved gutters, tongues out across the asphalt, thinning over the ground beyond.
#ifdef LAND
		// In its own land's colours (#2891, land.ts): earth & encroaching vegetation in the green, sand further out.
		vec3 dust = landDust;
#else
		vec3 dust = vec3(0.76, 0.7, 0.58);
#endif
		dust *= (1.0 + 0.16 * (grain - 0.5) + 0.2 * (old.b - 0.5));
		float reach = 0.25 + 2.6 * smoothstep(0.42, 0.72, old.b);
		oldSand = 1.0 - smoothstep(reach - 0.7, reach + 0.15, inside);
		oldSand = max(oldSand, 0.4 * smoothstep(0.5, 0.66, old.b + 0.6 * (broad - 0.5)));
		oldSand = mix(smoothstep(-5.5, -0.8, inside + (old.b - 0.5) * 7.0), oldSand, road);
		float dustMask = oldSand * mix(0.25 * (1.0 - track), 1.0, paved);
		vec3 surface = mix(dirtRoad, tar, paved);
		albedo = mix(mix(albedo, surface, road), dust, dustMask);
		// Unpaved dirt roads stay matt (no asphalt sheen in roughness.ts).
		oldSand = max(dustMask, (1.0 - paved) * road);
#ifdef LAND
		oldSand = max(oldSand, landMatt * (1.0 - road));
#endif
	}
#endif`;
