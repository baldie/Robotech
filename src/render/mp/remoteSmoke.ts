/**
 * The smoke of the other players' damaged Veritechs (#3038), flown or left
 * parked: the trail this page's own damaged hull wears (#441), from where each
 * is drawn. Render only reads: whether one smokes comes with its pose.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import type { RemotePlayer } from '../../core/net/mp/client';
import {
	clearPuffs,
	createPuffs,
	emitPuff,
	type Puffs,
	type SmokeTuning
} from '../../core/smoke/puffs';
import { createSmokeView, type SmokeView } from '../smoke';

/** Where each smoking Veritech of `remotes` is, by its seat. */
export function smokeSources(
	remotes: readonly RemotePlayer[]
): { readonly id: number; readonly at: Vec3 }[] {
	return remotes.flatMap(({ id, pose }) => {
		const craft = pose.body === 'craft' ? pose : pose.parked;
		return craft?.smokes ? [{ id, at: { x: craft.x, y: craft.y, z: craft.z } }] : [];
	});
}

export interface RemoteSmoke {
	/** This frame's players: puffs laid at `clock` while the page is `live`, and all drawn at `fxClock` (ms). */
	frame(remotes: readonly RemotePlayer[], clock: number, fxClock: number, live: boolean): void;
	/** A new run: every puff gone. */
	clear(): void;
}

export function createRemoteSmoke(scene: Scene, tuning: SmokeTuning): RemoteSmoke {
	/** A cloud for each seat that smokes: one draw call while it has puffs. One faded is the next seat's to use. */
	const clouds: { seat: number; readonly puffs: Puffs; readonly view: SmokeView }[] = [];
	const cloudOf = (seat: number) => {
		const own = clouds.find((c) => c.seat === seat);
		if (own) return own;
		const idle = clouds.find((c) => c.puffs.count === 0);
		if (idle) {
			clearPuffs(idle.puffs);
			idle.seat = seat;
			return idle;
		}
		const puffs = createPuffs(tuning);
		const made = { seat, puffs, view: createSmokeView(scene, puffs) };
		clouds.push(made);
		return made;
	};
	return {
		frame(remotes, clock, fxClock, live) {
			if (live)
				for (const { id, at } of smokeSources(remotes)) emitPuff(cloudOf(id).puffs, at, clock);
			for (const { view } of clouds) view.frame(fxClock);
		},
		clear() {
			for (const { puffs } of clouds) clearPuffs(puffs);
		}
	};
}
