/**
 * When the biome is ready to be seen (#1756), for the biome card: every
 * decorative load in (settle.ts's flags: the backdrop, the city's prop kits),
 * every shader compiled and texture uploaded (the scene's `isReady`, after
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
 *
 * A wait that gives up takes everything of its own off the scene (#3028). Asking a
 * scene whether it is ready compiles whatever is missing, on the spot: asked on
 * after the card had gone, it froze the game under a player already flying.
 */
import type { Scene } from '@babylonjs/core/scene';
import {
	BACKDROP_SETTLED,
	CITY_PROPS_SETTLED,
	settleSeen,
	settleWhileMoving,
	settleWithin,
	type SeenPage,
	type SettledTarget
} from './settle';
import { askAsDrawn, precompile } from './precompile';

/** Frames drawn behind the black, culling back on, once everything says ready. */
export const READY_FRAMES = 3;
/** Frames each warm pass draws with frustum culling off. */
export const WARM_FRAMES = 2;
/** Warm passes at most: a scene still changing after this many fades in on the cap's terms. */
export const MAX_PASSES = 6;

/** The scene's parts that drawing can add to: when none moves over a pass, it is all in. */
export interface ReadyScene {
	meshes: Parameters<typeof askAsDrawn>[0];
	materials: readonly unknown[];
	textures: readonly unknown[];
	skipFrustumClipping: boolean;
	isReady(checkRenderTargets?: boolean): boolean;
	incrementRenderId(): void;
	onAfterRenderObservable: Scene['onAfterRenderObservable'];
}

/** Whether all of it is ready, its empty pools asked as they will draw (#3412). */
const allReady = (scene: ReadyScene, renderTargets?: boolean) =>
	askAsDrawn(scene.meshes, () => scene.isReady(renderTargets));

/** Resolves once `frames` frames have drawn with `until` true, or as `stop` aborts: then off the scene at once. */
function afterFrames(
	scene: ReadyScene,
	frames: number,
	until: () => boolean = () => true,
	stop?: AbortSignal
): Promise<void> {
	return new Promise((resolve) => {
		if (stop?.aborted) return resolve();
		let drawn = 0;
		const end = () => {
			scene.onAfterRenderObservable.remove(watch);
			stop?.removeEventListener('abort', end);
			resolve();
		};
		const watch = scene.onAfterRenderObservable.add(() => {
			if (stop?.aborted || !until()) return;
			if (++drawn >= frames) end();
		});
		stop?.addEventListener('abort', end);
	});
}

/** How often `sceneReady` asks: Babylon's own pace. */
const ASK_MS = 100;

/**
 * Babylon's `whenReadyAsync`, but one that can be stopped (#3028): its own asks every
 * 100 ms until the answer is yes, with no way to call it off.
 */
function sceneReady(scene: ReadyScene, stop: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const end = () => {
			clearTimeout(timer);
			stop.removeEventListener('abort', end);
			resolve();
		};
		const ask = () => {
			// Without the render targets, as `whenReadyAsync` asks.
			if (stop.aborted || allReady(scene, false)) return end();
			timer = setTimeout(() => {
				// As Babylon does: a material answers once per render id, and would repeat itself.
				scene.incrementRenderId();
				ask();
			}, ASK_MS);
		};
		stop.addEventListener('abort', end);
		ask();
	});
}

/** Warm passes running on each scene: culling comes back on only when the last ends. */
const warming = new WeakMap<ReadyScene, { count: number; culled: boolean }>();

/** Draws `frames` frames with frustum culling off, then puts it back as it was. */
async function warmDraw(scene: ReadyScene, frames: number, stop: AbortSignal): Promise<void> {
	const held = warming.get(scene) ?? { count: 0, culled: scene.skipFrustumClipping };
	if (held.count++ === 0) scene.skipFrustumClipping = true;
	warming.set(scene, held);
	try {
		await afterFrames(scene, frames, undefined, stop);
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
 * Frames a joined world plays under its cover once ready (#3221): a page's first frames in
 * a new world run code for the first time, each of them long. Counted in frames, as that
 * is what wears it off; a slow machine stops at the cap, so nobody is long in a world unseen.
 */
export const WORLD_FRAMES = 20;
const WORLD_FRAMES_CAP_MS = 1000;

/**
 * The first frames of a scene just changed, under a cover (#2876): `READY_FRAMES`
 * with all of it ready, or what there is after the cap. Always one drawn frame at
 * the least: a hidden page draws none, and would come back to the old picture.
 * `more` are drawn after those, without asking again whether the scene is ready.
 */
export async function firstFrames(
	scene: ReadyScene,
	capMs: number = FIRST_FRAMES_CAP_MS,
	more = 0
): Promise<void> {
	const giveUp = new AbortController();
	await settleWithin(
		afterFrames(scene, READY_FRAMES, () => allReady(scene), giveUp.signal),
		capMs
	);
	giveUp.abort();
	if (more > 0) {
		const enough = new AbortController();
		await settleWithin(afterFrames(scene, more, undefined, enough.signal), WORLD_FRAMES_CAP_MS);
		enough.abort();
	}
	await afterFrames(scene, 1);
}

export interface ReadyOptions {
	/** The city's prop kits are part of it. */
	city: boolean;
	/** Run the precompile pass on what the late loads added (`?precompile=off` skips it). */
	precompile: boolean;
	/** Run once everything is in, before the warm passes: work whose shaders should compile in them. */
	arm?: () => Promise<void>;
	/** Ms the page is seen before it gives up; with `progress`, ms with nothing new come in. */
	capMs: number;
	/** Other loads that are part of it (a join's: the other players' craft, #3010). Failed counts as in. */
	loads?: readonly (Promise<unknown> | undefined)[];
	/**
	 * What has come in so far, in any form that changes when more does (#3010): the
	 * wait then lasts for as long as this, or the scene, keeps changing.
	 */
	progress?: () => unknown;
	target?: SettledTarget;
	/** The page, for whether anybody can see it: hidden, the cap waits (#3304). */
	page?: SeenPage;
}

/** True once the biome is ready to be seen; false if `capMs` came first. Never rejects. */
export function biomeReady(scene: ReadyScene, opts: ReadyOptions): Promise<boolean> {
	const target = opts.target ?? (globalThis as SettledTarget);
	let loaded = !opts.loads?.length;
	if (!loaded) void Promise.allSettled(opts.loads!).then(() => (loaded = true));
	const settled = () =>
		loaded && !!target[BACKDROP_SETTLED] && (!opts.city || !!target[CITY_PROPS_SETTLED]);
	const giveUp = new AbortController();
	const stop = giveUp.signal;
	/** The warm passes begun: each is progress too. */
	let passes = 0;
	const ready = (async () => {
		await afterFrames(scene, 1, settled, stop);
		if (stop.aborted) return;
		await opts.arm?.();
		for (let pass = 0; pass < MAX_PASSES && !stop.aborted; pass++) {
			passes++;
			const before = shape(scene);
			if (opts.precompile) precompile(scene as unknown as Scene);
			await sceneReady(scene, stop);
			if (stop.aborted) return;
			await warmDraw(scene, WARM_FRAMES, stop);
			if (stop.aborted) return;
			if (shape(scene) === before && allReady(scene)) break;
		}
		await afterFrames(scene, READY_FRAMES, undefined, stop);
	})();
	const { progress } = opts;
	const waited = progress
		? settleWhileMoving(ready, opts.capMs, () => `${shape(scene)}:${passes}:${String(progress())}`)
		: settleSeen(ready, opts.capMs, opts.page);
	return waited.then(async (inTime) => {
		if (!inTime) {
			giveUp.abort();
			return false;
		}
		// A failed load counts as settled (settle.ts); a ready check that threw does not.
		return ready.then(
			() => true,
			() => false
		);
	});
}
