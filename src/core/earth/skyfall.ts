import type { Vec3 } from '../math';
import type { RunRules } from '../run';
import type { Spot } from './openGround';
import type { Scout } from './scout';
import type { InvidKind } from './tremors';

export interface Arrival {
	readonly ms: number;
	readonly light: number;
	readonly then: 'walks' | 'digs' | 'flies';
	readonly tough?: true;
	readonly aware?: true;
}
const NONE: Arrival = { ms: 0, light: 0, then: 'walks' };
export const ARRIVALS: Readonly<Record<InvidKind, Arrival>> = {
	scout: NONE,
	soldier: NONE,
	shockTrooper: NONE,
	enforcer: NONE,
	royalCommand: NONE
};
export const SKYFALL = { out: 400, apart: 9, clear: 90, sureMs: 3000 } as const;
/** Whether it is on its way down out of the sky. */
export const inSky = (_s: Scout): boolean => false;
/** Whether one could come down at `p`. */
export const openSand = (_rules: RunRules, _cars: readonly Spot[], _p: Spot): boolean => false;
/** Where `s` will come down; null once it has. */
export const landsAt = (_s: Scout): Spot | null => null;
/** How high over where it lands one is, this long before it does (m). */
export const heightAt = (_leftMs: number): number => 0;
export type { Vec3 };
