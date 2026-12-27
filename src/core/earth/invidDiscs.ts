import type { Vec3 } from '../math';

export const DISCS = {
	warnMs: 1080,
	pairs: 4,
	gapMs: 180,
	speed: 30,
	reach: 90,
	radius: 0.55,
	spread: 0.6
} as const;
export interface DiscGun {
	readonly heldMs: number | null;
	readonly gone: number;
}
export interface Disc {
	readonly id: string;
	readonly from: Vec3;
	readonly dir: Vec3;
	readonly side: -1 | 0 | 1;
	readonly ageMs: number;
}
// Stubs: the tests come first (#3296).
export const discGun = (): DiscGun => ({ heldMs: null, gone: 0 });
export const stepDiscGun = (
	gun: DiscGun,
	_order: { readonly pull: boolean; readonly up: boolean },
	_stepMs: number
): { gun: DiscGun; pairs: number } => ({ gun, pairs: 0 });
export const swell = (_gun: DiscGun): number => 0;
export const discsFrom = (_shot: string, _barrels: readonly Vec3[], _at: Vec3): Disc[] => [];
export const discAt = (disc: Disc, _backMs = 0): Vec3 => disc.from;
export const stepDiscs = (
	discs: readonly Disc[],
	_lands: (from: Vec3, to: Vec3) => Vec3 | null,
	_stepMs: number
): { discs: readonly Disc[]; landed: { id: string; at: Vec3 }[] } => ({ discs, landed: [] });
