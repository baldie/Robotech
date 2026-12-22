/**
 * Loose bits of the torn ceiling (#215): as the fighter breaks through, a
 * handful of plates shake free of the rim and fall into the city. In space
 * everything drifts; in here it drops, and accelerates as it drops. That is
 * gravity shown before it is felt, with no text.
 *
 * Engine-free: where each piece is at a time since the break-through.
 * render/arrival draws them.
 */
import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import { ARRIVAL, throughWall, type Arrival, type CeilingBreach } from './arrival';

/** m/s². The city's gravity is normal (Canon.md): plain Earth gravity. */
export const G = 9.81;
/**
 * How long the falling is kept up after the break-through: long enough for the
 * slowest piece to reach the street, 440 m down (about 9 s). Each piece is
 * drawn until it gets there (render/arrival), so none vanishes in mid-air.
 */
export const DEBRIS_SECONDS = 10;
const COUNT = 16;

export interface Debris {
	readonly from: Vec3;
	readonly velocity: Vec3;
	/** Radians/second about x, y, z. */
	readonly tumble: Vec3;
	/** Metres: the plate's longest side. */
	readonly size: number;
}

/**
 * The pieces that come loose, seeded so they are the same every run. None
 * through the wall's doors (#594): the fighter flies through an open door,
 * it does not break one.
 */
export function looseDebris(breach: CeilingBreach): Debris[] {
	if (throughWall(breach)) return [];
	const rnd = seeded(215);
	const out: Debris[] = [];
	for (let i = 0; i < COUNT; i++) {
		const a = (i / COUNT) * Math.PI * 2 + rnd() * 0.3;
		const r = 0.7 + rnd() * 0.3;
		const out_ = 4 + rnd() * 10;
		out.push({
			from: {
				x: breach.hole.x + Math.cos(a) * breach.half.x * r,
				y: breach.hole.y - 2 - rnd() * 6,
				z: breach.hole.z + Math.sin(a) * breach.half.z * r
			},
			// Knocked down and outward by the fighter's passage.
			velocity: { x: Math.cos(a) * out_, y: -(6 + rnd() * 18), z: Math.sin(a) * out_ },
			tumble: { x: (rnd() - 0.5) * 6, y: (rnd() - 0.5) * 6, z: (rnd() - 0.5) * 6 },
			size: 1.5 + rnd() * 4
		});
	}
	return out;
}

/** Where a piece is `t` seconds after it came loose, and how far it has turned. */
export function debrisAt(piece: Debris, t: number): { position: Vec3; spin: Vec3 } {
	const { from, velocity: v, tumble } = piece;
	return {
		position: {
			x: from.x + v.x * t,
			y: from.y + v.y * t - 0.5 * G * t * t,
			z: from.z + v.z * t
		},
		spin: { x: tumble.x * t, y: tumble.y * t, z: tumble.z * t }
	};
}

/** Seconds since the fighter broke through the ceiling; null before it, or once every piece has landed. */
export function debrisClock(arrival: Arrival): number | null {
	const t = arrival.ms / 1000 - ARRIVAL.lead / arrival.speed;
	return t > 0 && t < DEBRIS_SECONDS ? t : null;
}
