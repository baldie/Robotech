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

/** The define a ground with `streets` old streets compiles. */
export const oldRoadDefine = (streets: number): string => `#define OLD_ROAD ${streets}`;

export const OLD_ROAD_DECL = /* glsl */ `
#ifdef OLD_ROAD
// The abandoned place's streets (#2893, oldRoad.ts): x its line, y its half width (negative along z), zw its ends.
uniform vec4 oldStreets[OLD_ROAD];
uniform sampler2D oldRoad;
#endif`;

/** Read outside any branch, for its derivatives. */
export const OLD_ROAD_READ = /* glsl */ `
#ifdef OLD_ROAD
	vec4 old = texture2D(oldRoad, vPos.xz / ${OLD_ROAD_TILE.toFixed(1)});
	float oldPx = fwidth(vPos.x) + fwidth(vPos.z);
	// How much sand lies here: it is matt, so the road's sheen leaves it be.
	float oldSand = 0.0;
#endif`;

/** Lays the streets on the ground's \`albedo\` (pattern 9). Needs \`grain\` and \`broad\`. */
export const OLD_ROAD_SHADE = /* glsl */ `
#ifdef OLD_ROAD
	{
		// How far inside the nearest street this is, metres, and inside the next one: a junction where both are.
		float inside = -1000.0;
		float other = -1000.0;
		vec2 lane = vec2(0.0);
		for (int i = 0; i < OLD_ROAD; i++) {
			vec4 s = oldStreets[i];
			vec2 q = s.y < 0.0 ? vPos.zx : vPos.xz;
			float across = q.y - s.x;
			float g = min(abs(s.y) - abs(across), min(q.x - s.z, s.w - q.x));
			if (g > inside) {
				other = inside;
				inside = g;
				lane = vec2(q.x, across);
			} else other = max(other, g);
		}
		// Its edge crumbles: nowhere a straight line.
		float edge = inside + (old.a - 0.5) * 1.1 + (old.b - 0.5) * 1.4;
		vec3 tar = vec3(0.47, 0.46, 0.44) * (1.0 + 0.3 * (grain - 0.5) + 0.7 * (wear - 0.5) + 0.5 * (broad - 0.5));
		tar *= 1.0 - 0.4 * smoothstep(0.25, 0.6, old.g) - 0.22 * smoothstep(0.7, 1.0, old.g);
		// The centre line: a scrap of it here and there, none across a junction.
		float dash = pulse(lane.x, 0.0, 3.0, 9.0, oldPx) * (1.0 - smoothstep(0.07, 0.07 + max(oldPx, 0.02), abs(lane.y)));
		dash *= smoothstep(0.5, 0.62, old.a) * step(other, -3.0) * 0.6;
		tar = mix(tar, vec3(0.78, 0.68, 0.4), dash);
		tar *= 1.0 - 0.62 * old.r;
		// Sand: deep in the gutters, tongues of it out across the road, thinning to nothing over the ground beyond.
#ifdef LAND
		// In its own land's colours (#2891, land.ts): earth in the green, sand further out.
		vec3 dust = landDust;
#else
		vec3 dust = vec3(0.76, 0.7, 0.58);
#endif
		dust *= (1.0 + 0.16 * (grain - 0.5) + 0.2 * (old.b - 0.5));
		float reach = 0.25 + 2.6 * smoothstep(0.42, 0.72, old.b);
		oldSand = 1.0 - smoothstep(reach - 0.7, reach + 0.15, inside);
		oldSand = max(oldSand, 0.4 * smoothstep(0.5, 0.66, old.b + 0.6 * (broad - 0.5)));
		float road = smoothstep(-0.25, 0.1, edge);
		oldSand = mix(smoothstep(-5.5, -0.8, inside + (old.b - 0.5) * 7.0), oldSand, road);
		albedo = mix(mix(albedo, tar, road), dust, oldSand);
#ifdef LAND
		oldSand = max(oldSand, landMatt * (1.0 - road));
#endif
	}
#endif`;
