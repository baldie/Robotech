/**
 * When the biome is ready to be seen (#1756), for the biome card: every
 * decorative load in (settle.ts's flags: the backdrop, the city's prop kits),
 * every shader compiled and texture uploaded (Babylon's `whenReadyAsync`, after
 * a precompile pass for what those loads added), then everything drawn once
 * behind the black, so nothing compiles, uploads or pops on a visible frame.
 *
 * Drawn once means all of it, not only what the card's camera sees (#2021):
 * David still saw the city arrive in pieces (the street lights before the
 * street) as the camera turned onto what had never drawn. So the warm frames
 * draw with frustum culling off: every enabled mesh goes through the draw,
 * binds its textures and links its shader, whichever way the eye will look
 * after the fade. Drawing can add work (a mesh first drawn asks for its
 * shader; a kit fetched late lands), so the passes repeat until a pass ends
 * with the scene ready and nothing new in it.
 *
 * Capped: past `capMs` it answers false and the card fades in anyway, so a
 * load that stalls never strands the player in the black. The card's own
 * sim-time cap (core/biomeCard) is the second guard. A multiplayer join, where
 * the world does not wait, hands it `progress` instead (#3010): the cap then
 * counts only while nothing comes in, so a slow city is never flown half built.
 */
import type { Scene } from '@babylonjs/core/scene';
import {
	BACKDROP_SETTLED,
	CITY_PROPS_SETTLED,
	settleWhileMoving,
	settleWithin,
	type SettledTarget
} from './settle';
import { precompile } from './precompile';

/** Frames drawn behind the black, culling back on, once everything says ready. */
export const READY_FRAMES = 3;
/** Frames each warm pass draws with frustum culling off. */
export const WARM_FRAMES = 2;
/** Warm passes at most: a scene still changing after this many fades in on the cap's terms. */
export const MAX_PASSES = 6;

/** The scene's parts that drawing can add to: when none moves over a pass, it is all in. */
export interface ReadyScene {
	meshes: readonly unknown[];
	materials: readonly unknown[];
	textures: readonly unknown[];
	skipFrustumClipping: boolean;
	isReady(): boolean;
	whenReadyAsync(): Promise<void>;
	onAfterRenderObservable: Scene['onAfterRenderObservable'];
}

function afterFrames(
	scene: ReadyScene,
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

/** Warm passes running on each scene: culling comes back on only when the last ends. */
const warming = new WeakMap<ReadyScene, { count: number; culled: boolean }>();

/** Draws `frames` frames with frustum culling off, then puts it back as it was. */
async function warmDraw(scene: ReadyScene, frames: number): Promise<void> {
	const held = warming.get(scene) ?? { count: 0, culled: scene.skipFrustumClipping };
	if (held.count++ === 0) scene.skipFrustumClipping = true;
	warming.set(scene, held);
	try {
		await afterFrames(scene, frames);
	} finally {
		if (--held.count === 0) {
			scene.skipFrustumClipping = held.culled;
			warming.delete(scene);
		}
	}
}

const shape = (scene: ReadyScene) =>
	`${scene.meshes.length}:${scene.materials.length}:${scene.textures.length}`;

/** Wall-clock ms `firstFrames` waits for the scene to say ready before it takes what there is. */
const FIRST_FRAMES_CAP_MS = 3000;

/**
 * The first frames of a scene just changed, under a cover (#2876): `READY_FRAMES`
 * with all of it ready, or what there is after the cap. Always one drawn frame at
 * the least: a hidden page draws none, and would come back to the old picture.
 */
export async function firstFrames(
	scene: ReadyScene,
	capMs: number = FIRST_FRAMES_CAP_MS
): Promise<void> {
	await settleWithin(
		afterFrames(scene, READY_FRAMES, () => scene.isReady()),
		capMs
	);
	await afterFrames(scene, 1);
}

export interface ReadyOptions {
	/** The city's prop kits are part of it. */
	city: boolean;
	/** Run the precompile pass on what the late loads added (`?precompile=off` skips it). */
	precompile: boolean;
	/** Run once everything is in, before the warm passes: work whose shaders should compile in them. */
	arm?: () => Promise<void>;
	/** Wall-clock ms before it gives up; with `progress`, ms with nothing new come in. */
	capMs: number;
	/** Other loads that are part of it (a join's: the other players' craft, #3010). Failed counts as in. */
	loads?: readonly (Promise<unknown> | undefined)[];
	/**
	 * What has come in so far, in any form that changes when more does (#3010): the
	 * wait then lasts for as long as this, or the scene, keeps changing.
	 */
	progress?: () => unknown;
	target?: SettledTarget;
}

/** True once the biome is ready to be seen; false if `capMs` came first. Never rejects. */
export function biomeReady(scene: ReadyScene, opts: ReadyOptions): Promise<boolean> {
	const target = opts.target ?? (globalThis as SettledTarget);
	let loaded = !opts.loads?.length;
	if (!loaded) void Promise.allSettled(opts.loads!).then(() => (loaded = true));
	const settled = () =>
		loaded && !!target[BACKDROP_SETTLED] && (!opts.city || !!target[CITY_PROPS_SETTLED]);
	let gaveUp = false;
	/** The warm passes begun: each is progress too. */
	let passes = 0;
	const ready = (async () => {
		await afterFrames(scene, 1, settled);
		await opts.arm?.();
		for (let pass = 0; pass < MAX_PASSES && !gaveUp; pass++) {
			passes++;
			const before = shape(scene);
			if (opts.precompile) precompile(scene as unknown as Scene);
			await scene.whenReadyAsync();
			if (gaveUp) break;
			await warmDraw(scene, WARM_FRAMES);
			if (shape(scene) === before && scene.isReady()) break;
		}
		await afterFrames(scene, READY_FRAMES);
	})();
	const { progress } = opts;
	const waited = progress
		? settleWhileMoving(ready, opts.capMs, () => `${shape(scene)}:${passes}:${String(progress())}`)
		: settleWithin(ready, opts.capMs);
	return waited.then(async (inTime) => {
		if (!inTime) {
			gaveUp = true;
			return false;
		}
		// A failed load counts as settled (settle.ts); a ready check that threw does not.
		return ready.then(
			() => true,
			() => false
		);
	});
}
