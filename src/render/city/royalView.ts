// The Royal Command Battloids of the Earth town, drawn (#3432): the model (./royalModel)
// held as each one's core record says (./royalLive), and its missiles in the air. It
// changes nothing: where one is, what it does and what it hits are core's
// (core/earth/royal, royalStep), drawn between steps. The ball at its gun's mouth is
// handed on (`balls`), to be drawn with the other Invid's (./discView).
import type { Scene } from '@babylonjs/core/scene';
import type { SwarmMissile } from '../../core/earth/royalSwarm';
import type { Scout } from '../../core/earth/scout';
import type { Ball } from './discView';
import { loadRoyal } from './royalModel';

export interface RoyalView {
	/**
	 * The Royal Command Battloids among `invid` as they are `alpha` of the way through the
	 * step, and the `swarm` in the air. `clock`: the effects' own (ms), which stands still when the game does.
	 */
	frame(
		invid: readonly Scout[],
		swarm: readonly SwarmMissile[] | undefined,
		alpha: number,
		clock: number
	): void;
	/** The balls at their guns' mouths, as last drawn. */
	balls(): readonly Ball[];
	/** Settles once there is something to draw them with. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** `file` is a test's; the game fetches it. */
export function createRoyalView(_scene: Scene, file = loadRoyal(_scene, 'Sera')): RoyalView {
	return {
		ready: file.then(() => undefined),
		frame: () => undefined,
		balls: () => [],
		dispose: () => undefined
	};
}
