import type { Noise } from '../guide/alert';
import type { Vec3 } from '../math';
import type { Order } from './invidOrders';
import type { Spot } from './openGround';
import { scoutAt, type Scout, type ScoutQuarry, type ScoutStep, type ScoutWorld } from './scout';

export const SOLDIER = {
	size: { x: 1.26, y: 2.28, z: 0.8 },
	eye: 2.05,
	walk: 1.9,
	health: 0.4,
	point: { raiseMs: 1100, dropMs: 350, restMs: 5000, anew: 12 },
	laser: { reach: 16, aimMs: 900, lockMs: 250, restMs: 1800, range: 45 }
} as const;
export type Bigger = 'off' | 'waves' | 'soldier';
export const pickBigger = (_search: string): Bigger => 'off';
export interface Pointing {
	readonly phase: 'raise' | 'drop';
	readonly ms: number;
	readonly at: Vec3;
}
export interface Lasing {
	readonly phase: 'aim' | 'rest';
	readonly ms: number;
	readonly at: Vec3;
}
export interface SoldierMind {
	readonly point: Pointing | null;
	readonly restMs: number;
	readonly said: Vec3 | null;
	readonly laser: Lasing | null;
}
export interface SoldierSenses {
	readonly noise?: readonly Noise[];
	readonly others?: readonly Scout[];
	readonly lures?: readonly Vec3[];
	readonly fallen?: (building: number) => boolean;
}
export interface SoldierStep extends ScoutStep {
	readonly calls?: true;
	readonly order?: Order;
	readonly beam?: { readonly from: Vec3; readonly dir: Vec3 };
}
export const soldierAt = (w: ScoutWorld, spot: Spot, heading: number, id = 1): Scout =>
	scoutAt(w, spot, heading, id);
export const stepSoldier = (
	was: Scout,
	_quarry: ScoutQuarry | null,
	_w: ScoutWorld,
	_dtMs: number,
	_senses: SoldierSenses = {}
): SoldierStep => ({ scout: was });
