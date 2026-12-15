/**
 * The punch-in cut (#1483). Stubs for the tests: the shapes only, no cut yet.
 */
import type { WindowDoll, WindowSpot } from '../city/windowDolls';
import type { Vec3 } from '../math';

export const WINDOW_CUT = { ms: 0 } as const;

export interface WindowCut {
	readonly doll: string;
	readonly at: number;
	readonly eye: Vec3;
	readonly window: WindowSpot;
	readonly floor: number;
}

export function playsCutScenes(_rules: { readonly cutScenes?: boolean }): boolean {
	return true;
}

export function windowCutOn(_cut: WindowCut | null | undefined, _clock: number): _cut is WindowCut {
	return false;
}

export function windowCutView(
	_cut: WindowCut | null | undefined,
	_clock: number
): { eye: Vec3; target: Vec3 } | null {
	return null;
}

type Windows = { readonly reach?: { readonly windows?: () => readonly WindowDoll[] } | null };

export function glintsNow(_run: { readonly foot: unknown }, _rules: Windows): Vec3[] {
	return [];
}

export function dollsShown(
	_run: { readonly foot: unknown },
	_rules: Windows
): readonly WindowDoll[] {
	return [];
}
