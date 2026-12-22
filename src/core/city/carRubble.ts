// A blown car's rubble (#1044, David's answer 7 on the city upgrade: a blown
// car explodes and leaves scorch and rubble, nothing else). Built in code, as
// the spec allows (B3: the packs have no wrecks): a burnt chassis plate low on
// the street with a few charred lumps on it, each heap one of three so a street
// of them does not repeat. Under 40 triangles, unbanded vertex colours, drawn
// as the props are (render/city/kitView proceduralSource). Nothing solid: its
// car's box has left the world (core/world/world `gone`).
//
// Engine-free. In Babylon's frame (no glTF mirror), standing on y = 0, its
// length along z, as a car's.
import { seeded } from '../breach/random';
import { CAR_RUBBLE } from './kits';

export type RubbleItem = (typeof CAR_RUBBLE)[number];

export interface RubbleGeometry {
	readonly positions: Float32Array;
	readonly indices: Uint32Array;
	/** RGBA per vertex, alpha 1. */
	readonly colors: Float32Array;
}

/** Soot, scorched metal and a little rust: display RGB, taste guess (colour-lighting). */
const CHAR: readonly (readonly [number, number, number])[] = [
	[0.16, 0.15, 0.15],
	[0.24, 0.22, 0.21],
	[0.33, 0.27, 0.23],
	[0.42, 0.3, 0.22]
];

/** A heap's plan: the chassis plate (w, h, d) and its lumps, by variant. */
const HEAPS: Readonly<Record<RubbleItem, { seed: number; plate: [number, number, number] }>> = {
	'rivercars/rubble-a': { seed: 1, plate: [2.0, 0.3, 3.6] },
	'rivercars/rubble-b': { seed: 2, plate: [2.2, 0.26, 3.9] },
	'rivercars/rubble-c': { seed: 3, plate: [1.9, 0.32, 3.3] }
};

/** Which heap a blown car leaves: by the car's own place, so a city's rubble is the same every visit. */
export function rubbleFor(x: number, z: number): RubbleItem {
	const h = Math.abs(Math.round(x * 7.31) * 31 + Math.round(z * 3.17) * 17);
	return CAR_RUBBLE[h % CAR_RUBBLE.length]!;
}

export function rubbleGeometry(item: RubbleItem): RubbleGeometry {
	const { seed, plate } = HEAPS[item];
	const rnd = seeded(1044 * 10 + seed);
	const positions: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	const colour = () => CHAR[Math.floor(rnd() * CHAR.length)]!;
	const quad = (a: number[], b: number[], c: number[], d: number[], rgb: readonly number[]) => {
		const base = positions.length / 3;
		for (const p of [a, b, c, d]) {
			positions.push(p[0]!, p[1]!, p[2]!);
			colors.push(rgb[0]!, rgb[1]!, rgb[2]!, 1);
		}
		indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
	};
	const tri = (a: number[], b: number[], c: number[], rgb: readonly number[]) => {
		const base = positions.length / 3;
		for (const p of [a, b, c]) {
			positions.push(p[0]!, p[1]!, p[2]!);
			colors.push(rgb[0]!, rgb[1]!, rgb[2]!, 1);
		}
		indices.push(base, base + 1, base + 2);
	};
	/** A box (no floor) at (x, z), yawed, its top sagging toward one end: 10 triangles. */
	const lump = (x: number, z: number, w: number, h: number, d: number, yaw: number) => {
		const c = Math.cos(yaw),
			s = Math.sin(yaw);
		const at = (u: number, y: number, v: number) => [x + u * c + v * s, y, z - u * s + v * c];
		const sag = h * (0.4 + rnd() * 0.4);
		const [u0, u1, v0, v1] = [-w / 2, w / 2, -d / 2, d / 2];
		const top = (v: number) => (v > 0 ? sag : h);
		const rgb = colour();
		quad(at(u0, top(v0), v0), at(u0, top(v1), v1), at(u1, top(v1), v1), at(u1, top(v0), v0), rgb);
		const side = colour();
		quad(at(u0, 0, v0), at(u0, 0, v1), at(u0, top(v1), v1), at(u0, top(v0), v0), side);
		quad(at(u1, 0, v0), at(u1, top(v0), v0), at(u1, top(v1), v1), at(u1, 0, v1), side);
		quad(at(u0, 0, v0), at(u0, top(v0), v0), at(u1, top(v0), v0), at(u1, 0, v0), rgb);
		quad(at(u0, 0, v1), at(u1, 0, v1), at(u1, top(v1), v1), at(u0, top(v1), v1), rgb);
	};
	/** A shard leaning on the heap: a triangular prism, no floor, 6 triangles. */
	const shard = (x: number, z: number, w: number, h: number, d: number, yaw: number) => {
		const c = Math.cos(yaw),
			s = Math.sin(yaw);
		const at = (u: number, y: number, v: number) => [x + u * c + v * s, y, z - u * s + v * c];
		const rgb = colour();
		const ridge = (rnd() - 0.5) * w * 0.6;
		const a0 = at(-w / 2, 0, -d / 2),
			b0 = at(w / 2, 0, -d / 2),
			r0 = at(ridge, h, -d / 2);
		const a1 = at(-w / 2, 0, d / 2),
			b1 = at(w / 2, 0, d / 2),
			r1 = at(ridge, h * 0.7, d / 2);
		tri(a0, r0, b0, rgb);
		tri(a1, b1, r1, rgb);
		quad(a0, a1, r1, r0, colour());
		quad(b0, r0, r1, b1, rgb);
	};
	const [pw, ph, pd] = plate;
	// The chassis, burnt flat where it stood.
	lump(0, 0, pw, ph, pd, (rnd() - 0.5) * 0.08);
	// What is left of the cabin, slumped on it.
	lump(
		(rnd() - 0.5) * 0.3,
		(rnd() - 0.5) * 0.6,
		pw * 0.7,
		ph + 0.18 + rnd() * 0.12,
		pd * 0.42,
		(rnd() - 0.5) * 0.5
	);
	// Torn panels and a wheel's remains about it.
	const shards = item === 'rivercars/rubble-b' ? 3 : 2;
	for (let i = 0; i < shards; i++) {
		const end = i % 2 ? 1 : -1;
		shard(
			(rnd() - 0.5) * pw * 0.8,
			end * pd * (0.25 + rnd() * 0.15),
			0.5 + rnd() * 0.5,
			ph + 0.1 + rnd() * 0.15,
			0.4 + rnd() * 0.4,
			rnd() * Math.PI
		);
	}
	return {
		positions: new Float32Array(positions),
		indices: new Uint32Array(indices),
		colors: new Float32Array(colors)
	};
}

/** A heap's width, height and depth (m) and triangles, as built: what core/city/kits PROCEDURAL_ITEMS says. */
export function rubbleMeasure(item: RubbleItem): {
	size: [number, number, number];
	triangles: number;
} {
	const g = rubbleGeometry(item);
	const lo = [Infinity, Infinity, Infinity];
	const hi = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < g.positions.length; i += 3)
		for (let k = 0; k < 3; k++) {
			lo[k] = Math.min(lo[k]!, g.positions[i + k]!);
			hi[k] = Math.max(hi[k]!, g.positions[i + k]!);
		}
	const r = (v: number) => Math.round(v * 1000) / 1000;
	return {
		size: [r(hi[0]! - lo[0]!), r(hi[1]! - lo[1]!), r(hi[2]! - lo[2]!)],
		triangles: g.indices.length / 3
	};
}
