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
 * - `breakdown()` groups this frame's active meshes by material: draw calls
 *   (a mesh's sub-meshes), instances and triangles each, largest first.
 * - `hold(on)` freezes the run as a hit-stop does, so a flying pose holds still
 *   and every sample draws the same frame.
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
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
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
	let last = 0;
	let begin = 0;
	engine.onBeginFrameObservable.add(() => {
		begin = performance.now();
		if (last) intervals.push(begin - last);
		last = begin;
	});
	engine.onEndFrameObservable.add(() => {
		loops.push(performance.now() - begin);
		renders.push(sceneIns.frameTimeCounter.current);
		actives.push(sceneIns.activeMeshesEvaluationTimeCounter.current);
		targets.push(sceneIns.renderTargetsRenderTimeCounter.current);
		draws.push(sceneIns.drawCallsCounter.current);
		const gpu = engineIns.gpuFrameTimeCounter.current;
		if (gpu > 0) gpus.push(gpu * 1e-6);
	});
	const probe: PerfProbe = {
		held,
		reset() {
			intervals = [];
			loops = [];
			renders = [];
			actives = [];
			targets = [];
			gpus = [];
			draws = [];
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
				triangles: Math.round(scene.getActiveIndices() / 3),
				materials: materials.size,
				renderTargets: scene.customRenderTargets.length + (camera?.customRenderTargets.length ?? 0),
				postProcesses: camera?._postProcesses.filter((p) => !!p).length ?? 0,
				meshes: scene.meshes.length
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
		}
	};
	(globalThis as { __robotechPerf?: PerfProbe }).__robotechPerf = probe;
	return probe;
}
