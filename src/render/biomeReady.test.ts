import { afterEach, describe, expect, it, vi } from 'vitest';
import { Observable } from '@babylonjs/core/Misc/observable';
import type { Scene } from '@babylonjs/core/scene';
import { biomeReady, MAX_PASSES, READY_FRAMES, WARM_FRAMES, type ReadyScene } from './biomeReady';
import { BACKDROP_SETTLED, CITY_PROPS_SETTLED, type SettledTarget } from './settle';

/** A scene that draws when told: `frame()` is one render, recording whether culling was off. */
function fakeScene() {
	const drawn: boolean[] = [];
	const scene = {
		meshes: [] as unknown[],
		materials: [] as unknown[],
		textures: [] as unknown[],
		skipFrustumClipping: false,
		ready: true,
		isReady() {
			return this.ready;
		},
		incrementRenderId: () => {},
		onAfterRenderObservable: new Observable<Scene>() as Scene['onAfterRenderObservable'],
		/** Hook run before each frame draws: what a draw can add (a late mesh, a shader asked for). */
		onDraw: () => {},
		frame() {
			this.onDraw();
			drawn.push(this.skipFrustumClipping);
			this.onAfterRenderObservable.notifyObservers(this as unknown as Scene);
		}
	};
	return { scene, drawn };
}

/** Drains pending microtasks between frames without burning a 15.6 ms Windows timer tick. */
async function flush() {
	for (let i = 0; i < 8; i++) await Promise.resolve();
}

/** Draws frames, letting the promises between them run, until `done` or `max` frames. */
async function drawUntil(
	scene: ReturnType<typeof fakeScene>['scene'],
	done: () => boolean,
	max = 100
) {
	for (let i = 0; i < max && !done(); i++) {
		scene.frame();
		await flush();
	}
}

const settledCity = (): SettledTarget => ({
	[BACKDROP_SETTLED]: true,
	[CITY_PROPS_SETTLED]: true
});

describe('biomeReady (#1756, #2021)', () => {
	afterEach(() => vi.useRealTimers());
	it('draws everything once with culling off, then puts culling back and draws a few frames as the eye sees', async () => {
		const { scene, drawn } = fakeScene();
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			capMs: 10_000,
			target: settledCity()
		}).then((a) => (answer = a));
		await flush();
		await drawUntil(scene, () => answer !== null);
		expect(answer).toBe(true);
		// The settle frame, the warm frames unculled, then the ready frames culled.
		expect(drawn).toEqual([
			false,
			...Array<boolean>(WARM_FRAMES).fill(true),
			...Array<boolean>(READY_FRAMES).fill(false)
		]);
		expect(scene.skipFrustumClipping).toBe(false);
	});

	it('arms late shaders once everything is in, before the first warm frame (#2756)', async () => {
		const { scene, drawn } = fakeScene();
		let drawnAtArm = -1;
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			arm: () => Promise.resolve(void (drawnAtArm = drawn.length)),
			capMs: 10_000,
			target: settledCity()
		}).then((a) => (answer = a));
		await flush();
		await drawUntil(scene, () => answer !== null);
		expect(drawnAtArm).toBe(1);
		expect(drawn.indexOf(true)).toBeGreaterThanOrEqual(drawnAtArm);
	});

	it('does not run out on a tab nobody can see: a hidden page draws nothing (#3304)', async () => {
		vi.useFakeTimers();
		const { scene } = fakeScene();
		const page = Object.assign(new EventTarget(), { hidden: true });
		const show = (hidden: boolean) => {
			page.hidden = hidden;
			page.dispatchEvent(new Event('visibilitychange'));
		};
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			capMs: 40,
			target: settledCity(),
			page: page as never
		}).then((a) => (answer = a));
		await vi.advanceTimersByTimeAsync(120);
		expect(answer, 'gave up while hidden, with nothing drawn').toBe(null);
		show(false);
		await drawUntil(scene, () => answer !== null);
		expect(answer).toBe(true);
	});

	it('still gives up once it has been seen for that long, hidden in between or not (#3304)', async () => {
		vi.useFakeTimers();
		const { scene } = fakeScene();
		const page = Object.assign(new EventTarget(), { hidden: false });
		const show = (hidden: boolean) => {
			page.hidden = hidden;
			page.dispatchEvent(new Event('visibilitychange'));
		};
		scene.ready = false;
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			capMs: 40,
			target: settledCity(),
			page: page as never
		}).then((a) => (answer = a));
		await vi.advanceTimersByTimeAsync(20);
		expect(answer).toBe(null);
		show(true);
		await vi.advanceTimersByTimeAsync(200);
		expect(answer, 'counted time while hidden').toBe(null);
		show(false);
		await vi.advanceTimersByTimeAsync(15);
		expect(answer).toBe(null);
		await vi.advanceTimersByTimeAsync(10);
		expect(answer).toBe(false);
	});

	it('waits for the city props before it starts', async () => {
		const { scene, drawn } = fakeScene();
		const target: SettledTarget = { [BACKDROP_SETTLED]: true };
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			capMs: 10_000,
			target
		}).then((a) => (answer = a));
		await drawUntil(scene, () => false, 5);
		expect(drawn.every((off) => !off)).toBe(true);
		target[CITY_PROPS_SETTLED] = true;
		await drawUntil(scene, () => answer !== null);
		expect(answer).toBe(true);
		expect(drawn.some((off) => off)).toBe(true);
	});

	it('warms again while a draw adds to the scene, and ends once a pass adds nothing', async () => {
		const { scene, drawn } = fakeScene();
		// The first two warm passes each bring in a mesh (a kit landing, a mesh first drawn).
		let added = 0;
		scene.onDraw = () => {
			if (
				scene.skipFrustumClipping &&
				added < 2 &&
				drawn.filter(Boolean).length % WARM_FRAMES === 0
			) {
				scene.meshes.push({});
				added++;
			}
		};
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: false,
			precompile: false,
			capMs: 10_000,
			target: settledCity()
		}).then((a) => (answer = a));
		await drawUntil(scene, () => answer !== null);
		expect(answer).toBe(true);
		expect(drawn.filter(Boolean).length).toBe(3 * WARM_FRAMES);
		expect(scene.skipFrustumClipping).toBe(false);
	});

	it('stops warming after its last pass even if the scene never settles', async () => {
		const { scene, drawn } = fakeScene();
		scene.onDraw = () => {
			if (scene.skipFrustumClipping) scene.meshes.push({});
		};
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: false,
			precompile: false,
			capMs: 10_000,
			target: settledCity()
		}).then((a) => (answer = a));
		await drawUntil(scene, () => answer !== null, 200);
		expect(answer).toBe(true);
		expect(drawn.filter(Boolean).length).toBe(MAX_PASSES * WARM_FRAMES);
	});

	it('answers false at the cap, and keeps culling as it was', async () => {
		const { scene } = fakeScene();
		scene.ready = false;
		const answer = biomeReady(scene as ReadyScene, {
			city: false,
			precompile: false,
			capMs: 20,
			target: settledCity()
		});
		scene.frame();
		expect(await answer).toBe(false);
		expect(scene.skipFrustumClipping).toBe(false);
	});

	it('waits for the loads it is handed before it warms anything (#3010)', async () => {
		const { scene, drawn } = fakeScene();
		let land!: () => void;
		const model = new Promise<void>((resolve) => (land = resolve));
		const failed = Promise.reject(new Error('404'));
		failed.catch(() => {});
		let answer: boolean | null = null;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			capMs: 10_000,
			loads: [model, failed],
			target: settledCity()
		}).then((a) => (answer = a));
		await drawUntil(scene, () => answer !== null, 30);
		expect(answer, 'ready with a model still to come').toBe(null);
		expect(drawn.some(Boolean)).toBe(false);
		land();
		await drawUntil(scene, () => answer !== null);
		expect(answer).toBe(true);
		expect(drawn.some(Boolean)).toBe(true);
	});

	it('with progress to watch, a city still coming in outlasts the cap (#3010)', async () => {
		const { scene } = fakeScene();
		const target: SettledTarget = { [BACKDROP_SETTLED]: true };
		let answer: boolean | null = null;
		let fetched = 0;
		void biomeReady(scene as ReadyScene, {
			city: true,
			precompile: false,
			capMs: 60,
			progress: () => fetched,
			target
		}).then((a) => (answer = a));
		// Files land, then meshes: either is the city still on its way.
		for (let i = 0; i < 20; i++) {
			if (i < 10) fetched++;
			else scene.meshes.push({});
			scene.frame();
			await new Promise((r) => setTimeout(r, 15));
		}
		expect(answer, 'dropped into a half-built city').toBe(null);
		target[CITY_PROPS_SETTLED] = true;
		await drawUntil(scene, () => answer !== null);
		expect(answer).toBe(true);
	});
});
