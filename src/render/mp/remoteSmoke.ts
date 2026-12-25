/**
 * The smoke of the other players' damaged Veritechs (#3038), flown or left
 * parked: the trail this page's own damaged hull wears (#441). Render only
 * reads: whether one smokes comes with its pose.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { SmokeTuning } from '../../core/smoke/puffs';

/** Where each smoking Veritech of `remotes` is, by its seat. */
export function smokeSources(
	_remotes: readonly RemotePlayer[]
): { readonly id: number; readonly at: Vec3 }[] {
	return [];
}

export interface RemoteSmoke {
	/** This frame's players: puffs laid at `clock` while the page is `live`, and all drawn at `fxClock` (ms). */
	frame(remotes: readonly RemotePlayer[], clock: number, fxClock: number, live: boolean): void;
	/** A new run: every puff gone. */
	clear(): void;
}

export function createRemoteSmoke(_scene: Scene, _tuning: SmokeTuning): RemoteSmoke {
	return { frame() {}, clear() {} };
}
