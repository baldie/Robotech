/** The Flowers of Life (#3227): types and stubs for the tests. */
import type { CityLayout, Rect } from '../city/layout';
import type { Box } from '../collision/proxy';

export const FLOWERS = {
	pod: 0,
	reach: 0,
	callMs: 0,
	thrown: 0,
	growMs: 0,
	near: 0,
	level: 0
};
export type FlowerTuning = { readonly [K in keyof typeof FLOWERS]: number };

export const PATCH = {
	spread: 0,
	half: 0,
	tall: [0, 0] as readonly [number, number],
	heart: 0,
	start: 0
};

export type PatchKind = 'street' | 'yard' | 'ruins';

export interface Stalk {
	readonly x: number;
	readonly z: number;
	readonly tall: number;
}

export interface Patch {
	readonly kind: PatchKind;
	readonly x: number;
	readonly z: number;
	readonly seed: number;
	readonly stalks: readonly Stalk[];
}

export interface Flowers {
	readonly torn: readonly (number | null)[];
}

export interface FlowerTown extends Pick<
	CityLayout,
	'seed' | 'streets' | 'props' | 'land' | 'garages' | 'trucks'
> {
	readonly roads: readonly Rect[];
	readonly houses: readonly Rect[];
	readonly start: { readonly x: number; readonly z: number };
}

type State = [f: Flowers | undefined, patch: number, clock: number, t?: FlowerTuning];
export const ripeFlowers: (n: number) => Flowers = () => ({ torn: [] });
export const grown: (...s: State) => number = () => 0;
export const crying: (...s: State) => boolean = () => false;
export const patchBoxes: (p: Patch) => Box[] = () => [];
export const atFlowers: (
	patches: readonly Patch[] | undefined,
	x: number,
	z: number,
	by?: number
) => boolean = () => false;
export const layFlowers: (town: FlowerTown) => Patch[] = () => [];
export const pickFlowers: (search: string) => boolean = () => true;
export const pickShotFlower: (
	search: string
) => {
	readonly kind: 'flower';
	readonly patch: number;
	readonly tornMs: number | null;
} | null = () => null;
