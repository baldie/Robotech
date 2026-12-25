/* eslint-disable @typescript-eslint/no-unused-vars -- stubs */
/** How much daylight reaches each spot of an abandoned house (#2892). Stub. */
import type { Interior } from './interior';

/** A house's daylight: `floors` grids of `w` by `h`, one after another, bytes 0 to 255. */
export interface Daylight {
	readonly x0: number;
	readonly z0: number;
	readonly w: number;
	readonly h: number;
	readonly floors: number;
	readonly data: Uint8Array;
}

export function daylightIn(_inside: Interior): Daylight | null {
	return { x0: 0, z0: 0, w: 0, h: 0, floors: 0, data: new Uint8Array() };
}

export function daylightAt(_d: Daylight, _x: number, _z: number, _k: number): number {
	return 0;
}
