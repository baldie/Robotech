// The Flowers of Life's shapes (#3227): types and stubs for the tests.
import type { Patch } from '../../core/earth/flowers';
import { geometry, type Geometry } from './supplyView';

export interface Bloom {
	readonly at: readonly [number, number, number];
}

export interface BloomState {
	readonly open: number;
	readonly dull: number;
	readonly flare: number;
}

export const patchShape: (p: Patch, low: boolean) => { vines: Geometry; blooms: Bloom[] } = () => ({
	vines: geometry(),
	blooms: []
});
export const bloomShape: (blooms: readonly Bloom[], s: BloomState) => Geometry = () => geometry();
