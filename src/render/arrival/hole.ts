// The torn hole in Macross City's ceiling (#215), seen from below: where the
// fighter comes in. Plain arrays, so a test can check it without a GPU.
//
// Not cut into the city's own ceiling (render/city): a dark jagged patch just
// under the plate, its edge still glowing, with torn plates hanging down
// round it, bent in by whatever came through. The ceiling hides the fighter
// above it, so it comes out of the dark.
import { seeded } from '../../core/breach/random';
import type { CeilingBreach } from '../../core/arrival/arrival';

export interface HoleGeometry {
	positions: number[];
	colors: number[];
	indices: number[];
}

/** Points round the rim. */
const RIM = 30;
/** How far under the ceiling plate the patch lies, so it never fights it for depth. */
const UNDER = 0.4;
/** The ceiling's paint (render/city build.ts C.ceiling, #7d8b8a), in shadow: the plates' undersides. */
const PLATE: readonly [number, number, number] = [0.3, 0.34, 0.34];
const DARK: readonly [number, number, number] = [0.015, 0.017, 0.022];
const SOOT: readonly [number, number, number] = [0.06, 0.055, 0.05];
const GLOW: readonly [number, number, number] = [1, 0.42, 0.1];

/** The torn rim: an ellipse filling `half`, its radius wandering in by up to a quarter. */
export function rimOutline(breach: CeilingBreach): { x: number; z: number }[] {
	const rnd = seeded(2150);
	const out: { x: number; z: number }[] = [];
	for (let i = 0; i < RIM; i++) {
		const a = (i / RIM) * Math.PI * 2;
		const r = 1 - rnd() * (i % 2 ? 0.25 : 0.1);
		out.push({
			x: breach.hole.x + Math.cos(a) * breach.half.x * r,
			z: breach.hole.z + Math.sin(a) * breach.half.z * r
		});
	}
	return out;
}

export function holeGeometry(breach: CeilingBreach): HoleGeometry {
	const positions: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	const y = breach.hole.y - UNDER;
	const { x: cx, z: cz } = breach.hole;
	const vertex = (x: number, vy: number, z: number, c: readonly number[]) => {
		positions.push(x, vy, z);
		colors.push(c[0]!, c[1]!, c[2]!, 1);
		return positions.length / 3 - 1;
	};
	const rim = rimOutline(breach);
	const toward = (p: { x: number; z: number }, k: number) => ({
		x: cx + (p.x - cx) * k,
		z: cz + (p.z - cz) * k
	});
	// The dark: a fan from the middle to a ring short of the rim, then a band
	// out to the rim that warms to the glow of hot metal at the very edge.
	const centre = vertex(cx, y, cz, DARK);
	const inner = rim.map((p) => {
		const q = toward(p, 0.88);
		return vertex(q.x, y, q.z, SOOT);
	});
	const edge = rim.map((p) => vertex(p.x, y, p.z, GLOW));
	for (let i = 0; i < RIM; i++) {
		const j = (i + 1) % RIM;
		indices.push(centre, inner[i]!, inner[j]!);
		indices.push(inner[i]!, edge[i]!, edge[j]!, inner[i]!, edge[j]!, inner[j]!);
	}
	// Torn plates: one off each stretch of rim, hanging down and in.
	const rnd = seeded(2151);
	for (let i = 0; i < RIM; i++) {
		const a = rim[i]!;
		const b = rim[(i + 1) % RIM]!;
		const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
		const inward = { x: cx - mid.x, z: cz - mid.z };
		const n = Math.hypot(inward.x, inward.z) || 1;
		const length = 5 + rnd() * 16;
		const droop = ((35 + rnd() * 45) * Math.PI) / 180;
		const tip = {
			x: mid.x + (inward.x / n) * length * Math.cos(droop) + (rnd() - 0.5) * 4,
			y: y - length * Math.sin(droop),
			z: mid.z + (inward.z / n) * length * Math.cos(droop) + (rnd() - 0.5) * 4
		};
		const shade = 0.75 + rnd() * 0.35;
		const plate = PLATE.map((c) => c * shade);
		const p = vertex(
			a.x,
			y - 0.1,
			a.z,
			GLOW.map((c) => c * 0.8)
		);
		const q = vertex(
			b.x,
			y - 0.1,
			b.z,
			GLOW.map((c) => c * 0.8)
		);
		const t = vertex(tip.x, tip.y, tip.z, plate);
		indices.push(p, q, t);
	}
	return { positions, colors, indices };
}
