/**
 * The frame's costs, for the city bench (#795, `npm run perf:city`). Debug
 * only: loaded on `?perf=on` (or `hold`), its own chunk, so a normal visit
 * never downloads it. It puts `__robotechPerf` on the page:
 *
 * - `reset()` starts a new sample; `sample()` reads it back: the wall-clock
 *   frame interval (what the FPS counter shows), the CPU the loop spent in the
 *   game's step and in `scene.render`, Babylon's own split of the render
 *   (active-mesh selection, render targets), the GPU frame time where the
 *   browser exposes a timer query, and the counts that do not depend on the
 *   machine's load: draw calls, active meshes, triangles, materials, render
 *   targets, post-processes.
 * - Each frame's draws and triangles are split (#1240) between the camera's
 *   pass and the render targets drawn before it (the city's shadow maps, the
 *   canopy's refraction pass): Babylon's counters add every pass, so a frame
 *   that also draws a target reads as more than the camera drew, and a target
 *   that refreshes every other frame makes the counts alternate frame to frame.
 *   The sample reports the camera's and the targets' apart, the most and least
 *   any frame drew, and how many frames drew a target at all. Each target is
 *   counted per frame, every pass of it summed (a cascaded map's layers), and
 *   reported as its mean draws a frame next to the frames it drew (#2039,
 *   render/perfTargets): a median flips with the parity of a short sample.
 * - `breakdown()` groups this frame's active meshes by material: draw calls
 *   (a mesh's sub-meshes), instances and triangles each, largest first.
 * - `hold(on)` freezes the run as a hit-stop does, so a flying pose holds still
 *   and every sample draws the same frame.
 * - `listen(f)` hands each frame's own numbers to `f` at the frame's end (the
 *   on-device capture, #1993, render/frameCapture): one object, reused, so the
 *   listener copies what it keeps.
 * - `play` writes how a fight went, a line a step (#3865, render/perfPlay): off
 *   until the nightly run turns it on.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
// The timer query EngineInstrumentation's GPU time needs (a side-effect import).
import '@babylonjs/core/Engines/AbstractEngine/abstractEngine.query';
import '@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery';
import '@babylonjs/core/Engines/Extensions/engine.query';
import { EngineInstrumentation } from '@babylonjs/core/Instrumentation/engineInstrumentation';
import { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { createPlayLog, type PlayLog } from './perfPlay';
import { targetTally, type TargetCount } from './perfTargets';

export interface PerfSample {
	readonly frames: number;
	/** Wall-clock ms between frames: mean, median, 95th percentile. */
	readonly intervalMs: { mean: number; p50: number; p95: number };
	readonly fps: number;
	/** CPU ms a frame: the whole loop callback, the game's step (all but `scene.render`), and `scene.render`. */
	readonly loopMs: number;
	readonly stepMs: number;
	readonly renderMs: number;
	/** Inside `scene.render`: choosing the active meshes, and drawing the render targets (shadow maps, canopy). */
	readonly activeMeshesMs: number;
	readonly renderTargetsMs: number;
	/** GPU ms a frame, or null with no timer query. */
	readonly gpuMs: number | null;
	readonly drawCalls: number;
	readonly activeMeshes: number;
	readonly triangles: number;
	readonly materials: number;
	readonly renderTargets: number;
	readonly postProcesses: number;
	readonly meshes: number;
	/** The least and most draws any frame of the sample made: far apart when a target draws on some frames only (#1240). */
	readonly drawCallsMin: number;
	readonly drawCallsMax: number;
	/** Median per frame, the camera's pass alone (#1240). */
	readonly cameraDraws: number;
	readonly cameraTriangles: number;
	/** Mean per frame, the render targets' (#2039: a median hides a target drawn every other frame). */
	readonly targetDraws: number;
	readonly targetTriangles: number;
	/** Frames of the sample that drew any render target, and the most `scene.render` calls one frame made (1 unless the loop renders twice). */
	readonly targetFrames: number;
	readonly rendersPerFrame: number;
	/** Each render target that drew in the sample (render/perfTargets, #2039): frames drawn, mean draws a frame and when drawn, mean triangles a frame. */
	readonly targets: Readonly<Record<string, TargetCount>>;
}

/** One frame's numbers, as `listen` hands them (#1993). */
export interface PerfFrame {
	/** Wall-clock ms since the last frame began; 0 on the first. */
	intervalMs: number;
	/** CPU ms of the whole loop callback, and of `scene.render` inside it. */
	loopMs: number;
	renderMs: number;
	/** GPU ms from the timer query, NaN without one (never an estimate). */
	gpuMs: number;
	drawCalls: number;
	activeMeshes: number;
}

export interface PerfGroup {
	readonly material: string;
	readonly meshes: number;
	readonly drawCalls: number;
	readonly instances: number;
	readonly triangles: number;
	readonly names: readonly string[];
}

export interface PerfProbe {
	reset(): void;
	sample(): PerfSample;
	breakdown(): PerfGroup[];
	hold(on: boolean): void;
	readonly held: boolean;
	listen(f: (frame: Readonly<PerfFrame>) => void): void;
	readonly play: PlayLog;
}

/** A render target as the probe hooks it (a face of RenderTargetTexture, kept loose). */
interface TargetLike {
	readonly name: string;
	readonly onBeforeRenderObservable?: { add(f: () => void): unknown };
	readonly onAfterRenderObservable?: { add(f: () => void): unknown };
}

/** The most frames a sample keeps (five minutes at 60 Hz) before it starts over: the bench samples far fewer. */
const SAMPLE_CAP = 60 * 300;

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round1 = (x: number) => Math.round(x * 10) / 10;
function quantile(xs: readonly number[], q: number): number {
	if (!xs.length) return 0;
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
}

export function installPerfProbe(engine: AbstractEngine, scene: Scene, held: boolean): PerfProbe {
	const sceneIns = new SceneInstrumentation(scene);
	sceneIns.captureFrameTime = true;
	sceneIns.captureRenderTime = true;
	sceneIns.captureActiveMeshesEvaluationTime = true;
	sceneIns.captureRenderTargetsRenderTime = true;
	const engineIns = new EngineInstrumentation(engine);
	try {
		// Without the time query on the engine, turning it on would throw every frame.
		if (
			typeof (engine as { getGPUFrameTimeCounter?: unknown }).getGPUFrameTimeCounter === 'function'
		)
			engineIns.captureGPUFrameTime = true;
	} catch (error) {
		// No timer query on this engine: the sample's GPU time stays null.
		console.warn('No GPU frame time', error);
	}
	let intervals: number[] = [];
	let loops: number[] = [];
	let renders: number[] = [];
	let actives: number[] = [];
	let targets: number[] = [];
	let gpus: number[] = [];
	let draws: number[] = [];
	let tris: number[] = [];
	let targetDraws: number[] = [];
	let targetTris: number[] = [];
	let targetFrames = 0;
	let rendersMax = 0;
	let last = 0;
	let begin = 0;
	let interval = 0;
	const listeners: ((frame: Readonly<PerfFrame>) => void)[] = [];
	const frame: PerfFrame = {
		intervalMs: 0,
		loopMs: 0,
		renderMs: 0,
		gpuMs: Number.NaN,
		drawCalls: 0,
		activeMeshes: 0
	};
	// This frame's passes (#1240): Babylon notifies before and after each batch
	// of render targets (the scene's, then each camera's), so what is drawn
	// between the two is the targets'; the rest is the camera's.
	let scenePasses = 0;
	let drawsAt = 0;
	let trisAt = 0;
	let frameTargetDraws = 0;
	let frameTargetTris = 0;
	scene.onBeforeAnimationsObservable.add(() => scenePasses++);
	// Each target by name (#2039): hooked the first time it is seen in the scene's
	// textures, each pass summed into its frame (a cascaded map fires one pass a
	// layer, a readiness check one with no draw).
	const perTarget = targetTally(() => ({
		draws: engine._drawCalls.current,
		indices: scene.getActiveIndices()
	}));
	const hooked = new WeakSet<object>();
	const hookTargets = () => {
		for (const t of scene.textures as unknown as TargetLike[]) {
			if (hooked.has(t) || !t.onBeforeRenderObservable || !t.onAfterRenderObservable) continue;
			if (!('renderList' in t)) continue;
			hooked.add(t);
			t.onBeforeRenderObservable.add(() => perTarget.before(t.name));
			t.onAfterRenderObservable.add(() => perTarget.after(t.name));
		}
	};
	scene.onBeforeRenderTargetsRenderObservable.add(() => {
		hookTargets();
		drawsAt = engine._drawCalls.current;
		trisAt = scene.getActiveIndices();
	});
	scene.onAfterRenderTargetsRenderObservable.add(() => {
		frameTargetDraws += engine._drawCalls.current - drawsAt;
		frameTargetTris += scene.getActiveIndices() - trisAt;
	});
	engine.onBeginFrameObservable.add(() => {
		// Left on (the Dev toggle, #1993, #2122), the sample would grow all session: it starts over instead.
		if (intervals.length >= SAMPLE_CAP) probe.reset();
		begin = performance.now();
		interval = last ? begin - last : 0;
		if (last) intervals.push(interval);
		last = begin;
		scenePasses = frameTargetDraws = frameTargetTris = 0;
	});
	engine.onEndFrameObservable.add(() => {
		loops.push(performance.now() - begin);
		renders.push(sceneIns.frameTimeCounter.current);
		actives.push(sceneIns.activeMeshesEvaluationTimeCounter.current);
		targets.push(sceneIns.renderTargetsRenderTimeCounter.current);
		draws.push(sceneIns.drawCallsCounter.current);
		tris.push(scene.getActiveIndices() / 3);
		targetDraws.push(frameTargetDraws);
		targetTris.push(frameTargetTris / 3);
		if (frameTargetDraws > 0) targetFrames++;
		rendersMax = Math.max(rendersMax, scenePasses);
		perTarget.endFrame();
		const gpu = engineIns.gpuFrameTimeCounter.current;
		if (gpu > 0) gpus.push(gpu * 1e-6);
		if (!listeners.length) return;
		frame.intervalMs = interval;
		frame.loopMs = loops[loops.length - 1]!;
		frame.renderMs = renders[renders.length - 1]!;
		frame.gpuMs = gpu > 0 ? gpu * 1e-6 : Number.NaN;
		frame.drawCalls = draws[draws.length - 1]!;
		frame.activeMeshes = scene.getActiveMeshes().length;
		for (const f of listeners) f(frame);
	});
	const probe: PerfProbe = {
		held,
		play: createPlayLog(),
		reset() {
			intervals = [];
			loops = [];
			renders = [];
			actives = [];
			targets = [];
			gpus = [];
			draws = [];
			tris = [];
			targetDraws = [];
			targetTris = [];
			targetFrames = rendersMax = 0;
			perTarget.reset();
		},
		sample() {
			const active = scene.getActiveMeshes();
			const materials = new Set<unknown>();
			for (let i = 0; i < active.length; i++) {
				const m = active.data[i]!;
				if (m.material) materials.add(m.material);
			}
			const loopMs = mean(loops);
			const renderMs = mean(renders);
			const p50 = quantile(intervals, 0.5);
			const camera = scene.activeCamera;
			return {
				frames: intervals.length,
				intervalMs: { mean: mean(intervals), p50, p95: quantile(intervals, 0.95) },
				fps: p50 > 0 ? 1000 / p50 : 0,
				loopMs,
				stepMs: Math.max(0, loopMs - renderMs),
				renderMs,
				activeMeshesMs: mean(actives),
				renderTargetsMs: mean(targets),
				gpuMs: gpus.length ? mean(gpus) : null,
				drawCalls: Math.round(quantile(draws, 0.5)),
				activeMeshes: active.length,
				// The median frame, not the last one: the counts alternate when a target draws every other frame (#1240).
				triangles: Math.round(tris.length ? quantile(tris, 0.5) : scene.getActiveIndices() / 3),
				materials: materials.size,
				renderTargets: scene.customRenderTargets.length + (camera?.customRenderTargets.length ?? 0),
				postProcesses: camera?._postProcesses.filter((p) => !!p).length ?? 0,
				meshes: scene.meshes.length,
				drawCallsMin: draws.length ? Math.min(...draws) : 0,
				drawCallsMax: draws.length ? Math.max(...draws) : 0,
				cameraDraws: Math.round(
					quantile(
						draws.map((d, i) => d - targetDraws[i]!),
						0.5
					)
				),
				cameraTriangles: Math.round(
					quantile(
						tris.map((t, i) => t - targetTris[i]!),
						0.5
					)
				),
				targetDraws: round1(mean(targetDraws)),
				targetTriangles: Math.round(mean(targetTris)),
				targetFrames,
				rendersPerFrame: rendersMax,
				targets: perTarget.summary()
			};
		},
		breakdown() {
			const groups = new Map<string, PerfGroup & { names: string[] }>();
			const active = scene.getActiveMeshes();
			for (let i = 0; i < active.length; i++) {
				const m: AbstractMesh = active.data[i]!;
				const key = m.material?.name ?? '(none)';
				let g = groups.get(key);
				if (!g) {
					g = { material: key, meshes: 0, drawCalls: 0, instances: 0, triangles: 0, names: [] };
					groups.set(key, g);
				}
				const inst =
					(m as { thinInstanceCount?: number }).thinInstanceCount ||
					((m as { instances?: unknown[] }).instances?.length ?? 0) + 1;
				const w = g as { meshes: number; drawCalls: number; instances: number; triangles: number };
				w.meshes++;
				w.drawCalls += m.subMeshes?.length ?? 1;
				w.instances += inst;
				w.triangles += Math.round((m.getTotalIndices() / 3) * inst);
				if (g.names.length < 6) g.names.push(m.name);
			}
			return [...groups.values()].sort((a, b) => b.drawCalls - a.drawCalls);
		},
		hold(on) {
			(probe as { held: boolean }).held = on;
		},
		listen(f) {
			listeners.push(f);
		}
	};
	(globalThis as { __robotechPerf?: PerfProbe }).__robotechPerf = probe;
	return probe;
}
