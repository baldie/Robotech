// The Invid hive's ways in (#4366), as holes cut in what is drawn of it: its dome from
// without (./hiveView) and its chamber from within (./hiveChamber).
import { HIVE, type Hive } from '../../core/earth/hive';
import type { V3 } from './geometry';

/** `ring`'s part where `at` is no more than 0; `mix` is the corner a share of the way from one to the next. */
export function clipped<P>(
	ring: readonly P[],
	at: (p: P) => number,
	mix: (a: P, b: P, k: number) => P
): P[] {
	return ring.flatMap((p, i) => {
		const q = ring[(i + 1) % ring.length]!;
		const [a, b] = [at(p), at(q)];
		const cross = (a < 0 && b > 0) || (a > 0 && b < 0) ? [mix(p, q, a / (a - b))] : [];
		return a <= 0 ? [p, ...cross] : cross;
	});
}

export interface Way {
	/** How far out past each side of it a spot is (m). */
	readonly sides: readonly ((p: V3) => number)[];
	/** Whether a spot is on its side of the hive. */
	readonly before: (p: V3) => boolean;
}

/** The ways in through `hive`, each by the sides of its outline. */
export function waysOf(hive: Pick<Hive, 'x' | 'z' | 'gaps'>): Way[] {
	return HIVE.doors.map(({ gap, outline }) => {
		const a = hive.gaps[gap]!;
		const [s, c] = [Math.sin(a), Math.cos(a)];
		const on = (p: V3) => [(p[0] - hive.x) * c - (p[2] - hive.z) * s, p[1]] as const;
		const sides = outline.slice(1).map(([u1, y1], k) => {
			const [u0, y0] = outline[k]!;
			const l = Math.hypot(u1 - u0, y1 - y0);
			return (p: V3) => {
				const [u, y] = on(p);
				return (-(y1 - y0) * (u - u0) + (u1 - u0) * (y - y0)) / l;
			};
		});
		return { sides, before: (p: V3) => (p[0] - hive.x) * s + (p[2] - hive.z) * c > 0 };
	});
}

/** How far into the wall from the chamber's face (m) a way's sides are its inner lip's (./hiveChamber): from there out they are its throat's (./hiveView). */
export const LIP_IN = 0.9;

/** A way's `outline` in short steps, foot to foot: the lip and the throat meet on these very spots. */
export function stepsOf(
	outline: readonly (readonly [number, number])[]
): (readonly [number, number])[] {
	const steps = outline.slice(1).flatMap(([u1, y1], i) => {
		const [u0, y0] = outline[i]!;
		const many = Math.ceil(Math.hypot(u1 - u0, y1 - y0) / 1.2);
		return Array.from(
			{ length: many },
			(_, k) => [u0 + ((u1 - u0) * k) / many, y0 + ((y1 - y0) * k) / many] as const
		);
	});
	return [...steps, outline.at(-1)!];
}
