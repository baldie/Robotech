import { add, cross, scale, type Vec3 } from '../math';
import type { Breach } from '../mission/breach';
import { shipLength } from '../sdf1';
import { seeded } from './random';

/**
 * The torn hole (#195), as plain geometry. Everything here is in the breach's
 * own frame: `u` across the opening, `v` up it, `d` depth into the ship along
 * the inward normal, with the portal plane at d = 0 (mission/breach.ts).
 * render/breach turns it into meshes with `breachFrame`.
 */
export interface Point2 {
	readonly u: number;
	readonly v: number;
}

/** A triangle list in breach coordinates, with a burn per vertex (0 paint, 1 scorched). */
export interface TearMesh {
	readonly positions: number[];
	readonly indices: number[];
	readonly shade: number[];
}

/**
 * How far behind the portal plane the torn hull runs into the ship: the
 * hole's walls, seen only through the hole.
 */
export const HOLE_DEPTH = shipLength(30);

/**
 * Where the hole's lip lies, behind the portal plane: on the hull. The elbow's
 * inner face is flat, 2 m behind the plane at canon size (mission/breach.ts,
 * #391); the lip sits 0.4 m proud of it, flush to the eye but clear of the
 * hull's own depth. A hole punched into the plating, not a barrel stood on it
 * (David, #391): nothing of the lip stands proud but a few small curls of
 * torn plate.
 */
export const LIP_DEPTH = shipLength(1.6);

export interface BreachFrame {
	/** World position of a point at (u, v, d) in the breach's frame. */
	at(u: number, v: number, d: number): Vec3;
}

export function breachFrame(breach: Breach): BreachFrame {
	const { center, normal, up } = breach;
	const side = cross(normal, up);
	return {
		at: (u, v, d) => add(add(add(center, scale(side, u)), scale(up, v)), scale(normal, -d))
	};
}

/**
 * The ellipse the hole is torn from: about 75 x 57.5 m in the game, half the
 * 150 x 115 m it was torn at first (#343: David found it enormous). A wound,
 * not a hangar door; still about five wingspans across, its nearest tooth
 * some 23 m off the middle the fighter and the intruder fly through
 * (mission/clearance.test.ts holds them clear of it).
 *
 * Taste call (taste:silhouettes), a guess David has not seen yet: half is the
 * issue's figure.
 */
const HALF_U = shipLength(7.5);
const HALF_V = shipLength(5.75);
const POINTS = 44;
const SEED = 195;

/**
 * The opening's outline, once round anticlockwise. Saw-toothed (every other
 * point pulled in, the rest pushed out) with a few long tears, so it reads as
 * metal that was blown open rather than cut. No point reaches past 1.3 of the
 * ellipse, which keeps the whole hole inside the trigger window.
 */
export function tornOutline(): Point2[] {
	const rnd = seeded(SEED);
	const step = (2 * Math.PI) / POINTS;
	const points: Point2[] = [];
	for (let i = 0; i < POINTS; i++) {
		const angle = i * step + (rnd() - 0.5) * 0.6 * step;
		let reach = i % 2 === 0 ? 1 + 0.22 * rnd() : 0.8 + 0.14 * rnd();
		// A long tear now and then, on a tooth.
		if (i % 2 === 0 && rnd() < 0.3) reach += 0.12 + 0.18 * rnd();
		reach = Math.min(reach, 1.3);
		points.push({ u: HALF_U * reach * Math.cos(angle), v: HALF_V * reach * Math.sin(angle) });
	}
	return points;
}

/**
 * The hull's torn edge, from the lip of the hole back into the ship: the
 * hole's walls, a ring that runs back from the lip on the hull face and opens
 * a little as it goes deeper, so it is seen only through the hole, as its
 * inside. Scorched at the lip.
 */
export function flange(outline: readonly Point2[]): TearMesh {
	const rnd = seeded(SEED + 1);
	// Each ring: how far out it flares, how deep it sits, how burnt it is.
	const rings = [
		{ out: 1, depth: 0, burn: 0.85 },
		{ out: 1.04, depth: 0.25, burn: 0.55 },
		{ out: 1.1, depth: 0.55, burn: 0.25 },
		{ out: 1.25, depth: 1, burn: 0.05 }
	];
	const positions: number[] = [];
	const shade: number[] = [];
	for (const ring of rings) {
		for (const p of outline) {
			const wobble = ring.depth > 0 && ring.depth < 1 ? 1 + (rnd() - 0.5) * 0.12 : 1;
			const depth =
				LIP_DEPTH +
				ring.depth * (HOLE_DEPTH - LIP_DEPTH) * (ring.depth < 1 ? 0.8 + 0.4 * rnd() : 1);
			positions.push(p.u * ring.out * wobble, p.v * ring.out * wobble, depth);
			shade.push(ring.burn);
		}
	}
	const n = outline.length;
	const indices: number[] = [];
	for (let r = 0; r < rings.length - 1; r++) {
		for (let i = 0; i < n; i++) {
			const a = r * n + i,
				b = r * n + ((i + 1) % n),
				c = a + n,
				d = b + n;
			indices.push(a, c, b, b, c, d);
		}
	}
	return { positions, indices, shade };
}

/**
 * Plates torn loose at the lip: most bent in by the blast, down into the hole;
 * a few curled back out along the hull face, standing no more than about 2 m
 * proud of it at canon size (#391). Each is a bent strip of three triangles,
 * rooted on a tooth of the outline.
 */
export function shards(outline: readonly Point2[]): TearMesh {
	const rnd = seeded(SEED + 2);
	const positions: number[] = [];
	const indices: number[] = [];
	const shade: number[] = [];
	const n = outline.length;
	for (let i = 0; i < n; i += 2) {
		// Every other tooth, and not all of those: about a dozen plates.
		if (rnd() < 0.5) continue;
		const p = outline[i]!;
		const r = Math.hypot(p.u, p.v);
		const ru = p.u / r,
			rv = p.v / r;
		const tu = -rv,
			tv = ru;
		const curl = rnd() < 0.25;
		// Half the size they were torn at, with the hole (#343).
		const length = shipLength(1.5 + 3 * rnd() ** 1.5);
		const width = shipLength(1 + rnd());
		const twist = (rnd() - 0.5) * width;
		// Bent-in plates reach into the hole, never past half the lip's radius,
		// and down into the ship; curls lie back along the hull face, lifting
		// at most PROUD off it.
		const reach = curl
			? (0.3 + 0.3 * rnd()) * length
			: -Math.min((0.2 + 0.2 * rnd()) * length, 0.5 * r);
		const lift = curl
			? -Math.min(PROUD, (0.15 + 0.15 * rnd()) * length)
			: (0.45 + 0.35 * rnd()) * length;
		const base = positions.length / 3;
		const vertex = (along: number, across: number, out: number, depth: number, burn: number) => {
			positions.push(
				p.u + ru * out + tu * across,
				p.v + rv * out + tv * across,
				Math.max(LIP_DEPTH - PROUD, Math.min(HOLE_DEPTH * 0.9, LIP_DEPTH + depth))
			);
			shade.push(burn);
			return along;
		};
		vertex(0, -width / 2, 0, 0, 0.75);
		vertex(0, width / 2, 0, 0, 0.75);
		vertex(0.5, -width * 0.4 + twist * 0.5, reach * 0.4, lift * 0.45, 0.4);
		vertex(0.5, width * 0.35 + twist * 0.5, reach * 0.45, lift * 0.5, 0.4);
		vertex(1, twist + (rnd() - 0.5) * width * 0.3, reach, lift, 0.15);
		indices.push(
			base,
			base + 2,
			base + 1,
			base + 1,
			base + 2,
			base + 3,
			base + 2,
			base + 4,
			base + 3
		);
	}
	return { positions, indices, shade };
}

/** The most a curl of torn plate stands proud of the lip: 1.5 m at canon size. */
export const PROUD = shipLength(1.5);
