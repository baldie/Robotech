/** Stub (#3445): the deep sand under the storm, its tests first. */
import type { Drive } from '../drive';
import type { FootIntent, Pilot } from '../onfoot/pilot';

export const SOFT = { from: 650, slowest: 5, drag: 8, stride: 0.55, sink: 0.22 } as const;
export const bogAt = (_x: number, _z: number): number => 0;
export const sinkAt = (_at: { x: number; y: number; z: number }): number => 0;
interface Mired {
	readonly drive?: Drive | null;
	readonly foot?: Pilot | null;
}
export function mired<R extends Mired>(
	_run: R,
	_intent: FootIntent | null
): { readonly run: R; readonly intent: FootIntent | null } | null {
	return null;
}
