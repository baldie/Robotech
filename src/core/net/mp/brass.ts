/** Other players' spent brass (#3007): typed stubs, for the failing tests. */
import { createCasingPool, type CasingPool, type FloorAt, type Pod } from '../../gun/casings';
import type { Vec3 } from '../../math';
import type { RemotePlayer } from './client';
import type { SeatId } from './messages';

export const OTHERS_BRASS = { piles: 7, range: 250 } as const;

export interface RoundsFired {
	readonly id: SeatId;
	readonly rounds: number;
	readonly carry: Vec3;
}

export interface SpentRounds extends RoundsFired {
	readonly pod: Pod;
}

export interface RoundsHeard {
	step(remotes: readonly Pick<RemotePlayer, 'id' | 'pose'>[]): readonly RoundsFired[];
}

export function createRoundsHeard(): RoundsHeard {
	return { step: () => [] };
}

export interface OthersBrass {
	fire(spent: readonly SpentRounds[], floorAt: FloorAt, eye: Vec3): void;
	step(dtS: number, floorAt: FloorAt, floorsMove?: boolean, gravityScale?: number): void;
	readonly pools: readonly CasingPool[];
	clear(): void;
}

export function createOthersBrass(cap: number): OthersBrass {
	return { fire() {}, step() {}, pools: [createCasingPool(cap)], clear() {} };
}
