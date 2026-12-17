/**
 * When the biome is ready to be seen (#1756), for the biome card: every
 * decorative load in (settle.ts's flags: the backdrop, the city's prop kits),
 * every shader compiled and texture uploaded (Babylon's `whenReadyAsync`, after
 * one more precompile pass for what those loads added), then a few frames
 * drawn behind the black so nothing compiles or pops on the first visible one.
 *
 * Capped: past `capMs` it answers false and the card fades in anyway, so a
 * load that stalls never strands the player in the black. The card's own
 * sim-time cap (core/biomeCard) is the second guard.
 */
import type { Scene } from '@babylonjs/core/scene';
import { BACKDROP_SETTLED, CITY_PROPS_SETTLED, settleWithin, type SettledTarget } from './settle';
import { precompile } from './precompile';

/** Frames drawn behind the black once everything says ready. */
export const READY_FRAMES = 3;

function afterFrames(
	scene: Scene,
	frames: number,
	until: () => boolean = () => true
): Promise<void> {
	return new Promise((resolve) => {
		let drawn = 0;
		const watch = scene.onAfterRenderObservable.add(() => {
			if (!until()) return;
			if (++drawn < frames) return;
			scene.onAfterRenderObservable.remove(watch);
			resolve();
		});
	});
}

export interface ReadyOptions {
	/** The city's prop kits are part of it. */
	city: boolean;
	/** Run the precompile pass on what the late loads added (`?precompile=off` skips it). */
	precompile: boolean;
	/** Wall-clock ms before it gives up. */
	capMs: number;
	target?: SettledTarget;
}

/** True once the biome is ready to be seen; false if `capMs` came first. Never rejects. */
export function biomeReady(scene: Scene, opts: ReadyOptions): Promise<boolean> {
	const target = opts.target ?? (globalThis as SettledTarget);
	const settled = () => !!target[BACKDROP_SETTLED] && (!opts.city || !!target[CITY_PROPS_SETTLED]);
	const ready = (async () => {
		await afterFrames(scene, 1, settled);
		if (opts.precompile) precompile(scene);
		await scene.whenReadyAsync();
		await afterFrames(scene, READY_FRAMES);
	})();
	return settleWithin(ready, opts.capMs).then(async (inTime) => {
		if (!inTime) return false;
		// A failed load counts as settled (settle.ts); a ready check that threw does not.
		return ready.then(
			() => true,
			() => false
		);
	});
}
