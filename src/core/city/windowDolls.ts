/**
 * Window dolls (#1483): one or two protoculture dolls a run just behind a
 * second-floor window, glinting to the Veritech. Stubs for the tests: the
 * shapes only, nothing placed yet.
 */
import type { Vec3 } from '../math';
import type { CityLayout } from './layout';
import type { Pickup } from './protoculture';

export const WINDOW_DOLLS = { inset: 1.1, slack: 0.7 } as const;

export const WINDOW_GLINT = {
	shape: 'star' as string,
	periodMs: 0,
	minPx: 0,
	pulse(_at: number): number {
		return 0;
	}
};

export interface WindowSpot {
	readonly pane: string;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly out: readonly [number, number];
	readonly width: number;
	readonly height: number;
}

export interface WindowDoll extends Pickup {
	readonly window: WindowSpot;
	readonly eye: Vec3;
}

export function pickWindowDolls(_search: string): boolean {
	return false;
}

export function windowDolls(
	_layout: CityLayout,
	_options: { readonly offices?: boolean } = {}
): readonly WindowDoll[] {
	return [];
}

export function glintAt(d: WindowDoll): Vec3 {
	return { x: d.window.x, y: d.window.y, z: d.window.z };
}

export function windowGlints(
	_dolls: readonly WindowDoll[],
	_collected: ReadonlySet<string>,
	_afoot: boolean
): Vec3[] {
	return [];
}
