import type { Vec3 } from '../math';
import type { Spot } from './openGround';
import type { Scout } from './scout';
import type { InvidKind } from './tremors';

export const ORDERS = {
	reach: 80,
	lastsMs: 30_000,
	callMs: 3000,
	lostMs: 1300,
	flank: 26,
	viaMs: 9000,
	leave: 8
} as const;
export const RANK: Readonly<Record<InvidKind, number>> = {
	scout: 0,
	shockTrooper: 0,
	enforcer: 0,
	soldier: 1,
	royalCommand: 2
};
export interface Order {
	readonly by: number;
	readonly rank: number;
	readonly at: Vec3;
	readonly leave: readonly Vec3[];
}
export interface Told {
	readonly by: number;
	readonly rank: number;
	readonly phase: 'call' | 'go' | 'lost';
	readonly ms: number;
	readonly at: Vec3;
	readonly via?: Spot;
	readonly leave: readonly Vec3[];
	readonly faced?: number;
}
export interface Caller {
	readonly id: number;
	readonly rank: number;
	readonly position: Vec3;
}
export const rankOf = (_s: Scout): number => -1;
export const call = (invid: readonly Scout[], _by: Caller): readonly Scout[] => invid;
export const give = (invid: readonly Scout[], _from: Caller, _order: Order): readonly Scout[] =>
	invid;
export const cutStrings = (invid: readonly Scout[], _by: number): readonly Scout[] => invid;
export const toldOn = (s: Scout, _dtMs: number): Scout => s;
