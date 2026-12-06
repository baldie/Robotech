/**
 * The comparison page's viewer.
 *
 * Not a debug tool. It is a **decision instrument for one person, used once**,
 * probably on a phone, per `CONSTITUTION.md` §7 — art direction and game feel
 * are David's channel, agents are near-blind to that category, and the protocol
 * is *take it as far as you can, then show him two*. If it takes more than a
 * glance per model to see the difference, it has failed even with every number
 * on it correct. That is the reason behind most of the choices below:
 *
 *  - **Every camera is one camera.** One shared orbit drives every canvas, so
 *    the models are always in the same pose and a difference between two of them
 *    is a difference in the model rather than in the viewpoint.
 *  - **Flat mode exists so silhouette can be judged apart from material.** A
 *    texture can carry a shape that the geometry has lost.
 *  - **Nothing is hover-only and nothing assumes a mouse.** Vertical drags
 *    scroll the page, horizontal drags turn the models, and tilt and zoom are
 *    sliders rather than gestures.
 *  - **Candidates load when they scroll into view.** The page is tens of
 *    megabytes of deliberately degraded copies; loading it all up front is a
 *    page he cannot open on a phone.
 *  - **One WebGL context for the whole page**, blitted into a 2D canvas per
 *    cell. See `theEngine` — a context per cell is what made two Queadluun-Rau
 *    cells render perfectly and display black.
 *  - **Decoders come from this origin, never a CDN** (`Decisions/0007`). The
 *    URLs arrive in the index so they cannot drift from what was copied, and an
 *    unexpected script URL is refused rather than fetched.
 *  - **A failure is shown, not swallowed.** A broken state on a page David is
 *    looking at wastes the one resource this page exists to save.
 */
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { appendSceneAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { SceneLoaderFlags } from '@babylonjs/core/Loading/sceneLoaderFlags.js';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLines } from '@babylonjs/core/Meshes/Builders/linesBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { DracoDecoder } from '@babylonjs/core/Meshes/Compression/dracoDecoder.js';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression.js';
import { Tools } from '@babylonjs/core/Misc/tools.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Material } from '@babylonjs/core/Materials/material.js';
// Registers the glTF 2.0 loader and its extensions, KHR_draco_mesh_compression
// and EXT_meshopt_compression among them. Side effect only.
import '@babylonjs/loaders/glTF/2.0/index.js';
// Side effect only, and belt to the braces below: without it a tree-shaken
// build throws "LoadingScreen needs to be imported before as it contains a side
// effect required by your code" the moment anything asks for one. Found by
// opening this page — the first candidate showed that message where a model
// should have been.
import '@babylonjs/core/Loading/loadingScreen.js';

/**
 * Babylon's own loading overlay, off.
 *
 * Two reasons, both found by opening the page rather than by reading the docs.
 * It is a hexagonal Babylon logo on a 1.5-second opacity transition, drawn over
 * the canvas and *under* nothing — on the first candidate it read as a large
 * translucent red shape sitting on the model, which is indistinguishable from
 * the asset being broken. And where `SVGSVGElement` is missing it sources that
 * logo from `cdn.babylonjs.com`, which Ruling 2 forbids. The cell prints its own
 * status line, so nothing is lost.
 */
SceneLoaderFlags.ShowLoadingScreen = false;

// ---------------------------------------------------------------------------
// The index this page is driven by
//
// Written by `tools/assets/compare/build.ts`. Declared again here rather than
// imported because `src/` must not reach into `tools/` — it is a fetched JSON
// contract, and the build writes an index.json that a browser either
// understands or visibly fails on.
// ---------------------------------------------------------------------------

interface Highlight {
	name: string;
	triangles: number;
	p95: number;
	max: number;
	marker: [number, number, number];
	markerRadius: number;
	markerHalfExtents: [number, number, number];
}

interface CandidateData {
	id: string;
	label: string;
	path: string;
	triangles: number;
	primitives: number;
	bytes: number;
	caption: string;
	shipsToday: boolean;
	highlights: Highlight[];
	/** Whether the distortion measurement was asked for. See `build.ts`. */
	distortionMeasured: boolean;
}

interface RowData {
	id: string;
	label: string;
	realWorldLength: number;
	sourceTriangles: number;
	dimension: 'triangles' | 'textures' | 'none';
	/** Measured context for the row; see `ROW_NOTES` in `tools/assets/compare/build.ts`. */
	note?: string;
	candidates: CandidateData[];
}

interface IndexData {
	decoderBase: string;
	decoders: {
		draco: { wasmUrl: string; wasmBinaryUrl: string; fallbackUrl: string };
		meshopt: { url: string };
	};
	rows: RowData[];
}

// ---------------------------------------------------------------------------
// Shared view state
// ---------------------------------------------------------------------------

/** What every canvas renders from. One orbit, one shading mode, for all of them. */
const view = {
	alpha: -Math.PI / 2 - 0.6,
	beta: Math.PI / 2 - 0.35,
	zoom: 1,
	flat: false,
	// Off by default. The page's first question is "does this rung look good
	// enough", and that has to be answerable without finding a toggle first.
	// David opened the page and read the orange markers — wireframe cages at the
	// time — as faults in the model, which is the worst outcome for a decoration
	// on a page whose only job is judging model quality. They are rings now, for
	// that reason, but the toggle still defaults off. Annotation is the
	// secondary mode.
	highlights: false
};

const DEFAULTS = { ...view };

/** A cell that has been given a scene, and everything needed to drive it. */
interface Viewer {
	cell: HTMLElement;
	canvas: HTMLCanvasElement;
	/** Where this cell's frame is blitted to. See `theEngine` for why. */
	present: CanvasRenderingContext2D;
	camera: ArcRotateCamera;
	scene: Scene;
	sun: DirectionalLight;
	baseRadius: number;
	/** Textured materials by mesh, so flat mode is reversible. */
	original: Map<AbstractMesh, Material | null>;
	flatMaterial: StandardMaterial;
	markers: AbstractMesh[];
	/** Frames still owed. Rendering only when something changed keeps a phone cool. */
	frames: number;
	/** Frames spent waiting for `scene.isReady()`. Capped; see `READY_FRAME_CAP`. */
	readyWaits: number;
	visible: boolean;
	/** What it would take to build this viewer again, after it is recycled. */
	spec: Pending;
}

const viewers: Viewer[] = [];

/**
 * The live viewers, reachable from a console or an automated probe.
 *
 * `CONSTITUTION.md` §7: debug access stays available. It also buys something
 * specific here. A distortion marker's correctness is *not* visible to the eye
 * on this model — every part the measurement picks out sits on the centreline
 * or in a left/right pair, so a marker reflected in X lands on a part that looks
 * exactly like the right one. The only honest check is to ask whether the
 * marker's world position actually sits on the mesh it names, and that needs
 * the scene.
 * Exported rather than described, so the check is repeatable by anyone.
 */
declare global {
	interface Window {
		compareViewers?: Viewer[];
	}
}
window.compareViewers = viewers;

/**
 * **One WebGL context for the whole page.** Every cell's scene renders into this
 * one engine's offscreen canvas, and the frame is then blitted into the cell's
 * own 2D canvas.
 *
 * This is the third design for this and the first one that is correct, so the
 * reasoning is worth keeping.
 *
 * A context per cell was the obvious shape and it failed twice. First it had no
 * limit at all. Then it got a limit that could not work, because
 * `engine.dispose()` does **not** hand the context back: Babylon only calls
 * `WEBGL_lose_context.loseContext()` when the engine was constructed with
 * `loseContextOnDispose` (`thinEngine.pure.js:3485-3486`), which it was not.
 * Measured directly rather than argued: after `scene.dispose()` and
 * `engine.dispose()` the cell's canvas still returned a context with
 * `isContextLost() === false` that would still allocate GPU buffers. So the
 * browser's live-context count was one per canvas ever started — bounded by the
 * number of rungs, which is exactly the property the old comment denied.
 *
 * The symptom was not a crash. At eleven contexts the page ran at 3 fps and
 * two of the three Queadluun-Rau cells — including the one rung that ships —
 * displayed **solid black while rendering perfectly well**. `readPixels` found
 * 425,102 non-background pixels in a cell the screen showed as empty. Every
 * ordinary health check passed: context not lost, meshes enabled, materials
 * fine. The image existed in GL and never reached the compositor.
 *
 * Capping contexts could not fix that, because at desktop width all eleven
 * cells are legitimately on screen and this page exists to show them side by
 * side. Fewer contexts and a complete page are not reconcilable. One context is.
 *
 * What this costs: a `drawImage` per cell per frame, which is a GPU blit.
 * What it buys: the browser holds exactly one WebGL context no matter how many
 * rungs anyone adds later, and 2D canvases composite the way the compositor
 * expects. The failure is structurally gone rather than tuned out of range.
 */
let theEngine: Engine | null = null;
let theCanvas: HTMLCanvasElement | null = null;

/** The square the shared engine renders at, in device pixels. */
let renderSize = 0;
const MAX_RENDER_SIZE = 1024;

function sharedEngine(): Engine {
	if (theEngine) return theEngine;
	theCanvas = document.createElement('canvas');
	theCanvas.width = theCanvas.height = 512;
	// Antialiasing on. Every cell is square (`aspect-ratio: 1/1` in
	// compare.html), so one square render target serves all of them and the blit
	// never distorts.
	//
	// No `preserveDrawingBuffer`. The blit happens in the same synchronous task
	// as the render, so the back buffer is still intact without it, and the flag
	// defeats the discard optimisation on the tile-based GPUs every phone has —
	// which is the hardware this page has least evidence about.
	theEngine = new Engine(theCanvas, true, { stencil: false }, false);

	// A context loss used to blank the cell that lost it, which was ugly but
	// honest. With one context for the page, a loss freezes all eleven cells on
	// their last bitmap and they go on looking perfectly correct. Babylon
	// rebuilds its resources on restore, but nothing would ask for a frame, so
	// the stale pictures would stand indefinitely.
	theEngine.onContextLostObservable.add(() => {
		reportRenderFailure(new Error('the browser took the WebGL context away'));
	});
	theEngine.onContextRestoredObservable.add(() => {
		renderLoopBroken = false;
		for (const line of document.querySelectorAll('#rows > .fatal')) line.remove();
		// Babylon rebuilds what it loaded, but it cannot rebuild a texture whose
		// pixels only ever existed in a JavaScript array. `neutralEnvironment` is
		// a `RawCubeTexture` built in code, and after a restore it comes back
		// empty — so every physically based material reflects nothing, and
		// nothing is black. That is the Queadluun-Rau failure from round 1
		// returning by another door.
		//
		// Found by screenshot, not by probe, and the probe is the point: the
		// pixel *count* barely moved (176,300 lit pixels to 172,882) because a
		// black mirror still has specular highlights. Mean brightness of the model
		// pixels went from 97.6 to 9.8. A counting instrument said the page was
		// fine while it was showing three black blobs.
		for (const viewer of viewers) {
			viewer.scene.environmentTexture?.dispose();
			viewer.scene.environmentTexture = neutralEnvironment(viewer.scene);
		}
		invalidate();
	});
	return theEngine;
}

/**
 * Sizes the shared target to the largest cell on the page.
 *
 * One `setSize` for the page rather than one per cell per frame: reallocating a
 * drawing buffer eleven times a frame would cost more than the contexts did.
 *
 * **The largest cell drives the target; every smaller cell is supersampled.**
 * Cells are not all one size and the earlier claim that they differ by "a few
 * percent" was wrong: with `repeat(auto-fit, minmax(165px, 1fr))` under a
 * 1400 px cap, a four-rung row is about 336 CSS px and a three-rung row about
 * 452 — some 35% apart. That is harmless in this direction, because downscaling
 * only adds detail.
 *
 * **What to watch is `MAX_RENDER_SIZE`.** Once the largest cell wants more than
 * 1024 device pixels the target stops following it and the big cells start
 * being *upscaled*, which is the one direction that loses silhouette — the
 * thing this page exists to judge. Raising the page's `max-width`, or adding a
 * two-rung row, is what would get there first.
 */
function sizeSharedTarget(): void {
	const engine = sharedEngine();
	let want = 0;
	for (const viewer of viewers) {
		want = Math.max(want, viewer.canvas.width, viewer.canvas.height);
	}
	want = Math.min(MAX_RENDER_SIZE, Math.max(256, want));
	if (want === renderSize) return;
	renderSize = want;
	engine.setSize(want, want);
}

/**
 * How many scenes stay loaded at once.
 *
 * No longer about WebGL contexts — there is one of those now, whatever this is
 * set to. This is a memory bound: eleven candidates are 26 MB of glTF with
 * their textures resident, and a phone should not have to hold all of it.
 *
 * Dropping an off-screen scene costs a reload on the way back. What makes that
 * invisible is `enforceSceneLimit` never taking a cell that is on screen — not,
 * as this comment claimed for two rounds, the cell keeping its last frame. It
 * does not: `start()` assigns `canvas.width` on the way back, which resets the
 * bitmap. See `recycle`.
 */
const MAX_SCENES = 8;

/**
 * Frames a cell may wait for its effects to link before it is drawn regardless.
 *
 * Two seconds at 60 Hz. `KHR_parallel_shader_compile` usually finishes in a
 * handful of frames; this is for the case where it never reports ready at all.
 */
const READY_FRAME_CAP = 120;

/** One resize listener for the page, not one per cell. */
const resizers = new Map<Viewer, () => void>();
addEventListener('resize', () => {
	for (const resize of resizers.values()) resize();
	sizeSharedTarget();
});

/** Asks every live viewer to draw again. Called whenever shared state moves. */
function invalidate(): void {
	for (const viewer of viewers) viewer.frames = 2;
}

/**
 * Has the render loop reported a failure already? One line, not one per frame.
 */
let renderLoopBroken = false;

/** Says so on the page when the loop throws, instead of freezing eleven cells. */
function reportRenderFailure(error: unknown): void {
	if (renderLoopBroken) return;
	renderLoopBroken = true;
	const host = document.getElementById('rows');
	host?.prepend(
		element(
			'p',
			'fatal',
			`Drawing failed: ${messageOf(error)}. Some pictures below may be the last ` +
				`frame drawn rather than the current one — reload before trusting them.`
		)
	);
}

/**
 * The page's single render loop.
 *
 * Renders each scene that owes a frame into the shared target and blits it to
 * that cell's 2D canvas, in the same task, so the back buffer is still intact.
 *
 * **`beginFrame`/`endFrame` are called by hand.** Dropping
 * `engine.runRenderLoop` dropped the only caller of them: they are reached only
 * from `_processFrame` (`abstractEngine.pure.js:473-500`), which only runs under
 * `runRenderLoop`. Without them `engine.frameId` never increments
 * (`abstractEngine.pure.js:439-442`) and Babylon's frame-scoped draw caches —
 * `Material._keepRecordedDrawReference` and `_getTexturesVersion`
 * (`material.pure.js:501-543,560`) — treat the entire session as one eternal
 * frame. That produced no visible defect, but a frame-scoped cache whose frame
 * never ends is the exact shape of an intermittent stale image, and the
 * secondary guard `_recordedDrawReferencesEpoch` only moves for sprites,
 * particles or observers, none of which this page has.
 *
 * It also froze `engine.getFps()` at 60 and `getDeltaTime()` at 0, since
 * `_measureFps` is reached only from `Engine.beginFrame`
 * (`engine.pure.js:283-286`). An instrument that cannot return a failing answer
 * is the mistake this page has now made twice, so it is worth naming: **no fps
 * figure in the report came from Babylon.** They were counted with a `rAF`
 * tick counter in the page.
 *
 * **The loop re-arms in a `finally`.** It is one loop for eleven cells, so a
 * throw used to stop the whole page while every cell kept its last bitmap and
 * went on looking correct — the failure mode this file's header says is not
 * allowed. Concentrating eleven failure domains into one is what the rewrite
 * bought; this is what it owes.
 */
function renderAll(): void {
	try {
		// `theEngine`, not `sharedEngine()`: the loop must not be what forces a
		// WebGL context into existence. Doing that eagerly at boot meant a device
		// without WebGL threw inside the first rAF callback and killed the loop
		// before any cell had asked for anything.
		const engine = theEngine;
		if (engine && viewers.length > 0) {
			engine.beginFrame();
			try {
				for (const viewer of viewers) {
					if (!viewer.visible || viewer.frames <= 0) continue;
					// A scene whose effects are still compiling renders as bare
					// background. Spending the frame budget on it would leave a cell
					// showing nothing with its status line already removed, which is
					// indistinguishable from a cell that is simply empty. Wait instead
					// — but only for so long. Waiting without a cap just trades a
					// partial model for a permanently blank one, which is the worse
					// of the two failures: a partial model still shows something is
					// wrong, and a blank cell with no label shows nothing at all.
					//
					// That argument only held while crossing the cap produced a
					// *labelled* partial model. It did not: `start` removes the status
					// line on a successful load, so a scene whose effects never link
					// drew bare background with nothing written on it — the exact
					// blank unlabelled cell this comment says must not happen. So the
					// label goes back on, once, at the moment the cap is crossed.
					if (!viewer.scene.isReady()) {
						if (viewer.readyWaits++ < READY_FRAME_CAP) continue;
						if (viewer.readyWaits === READY_FRAME_CAP + 1) {
							note(viewer.cell, 'shaders never reported ready: this cell may be incomplete', true);
						}
					}
					viewer.frames--;
					applyView(viewer);
					viewer.scene.render();
					const { width, height } = viewer.canvas;
					if (width > 0 && height > 0 && theCanvas) {
						viewer.present.clearRect(0, 0, width, height);
						viewer.present.drawImage(theCanvas, 0, 0, renderSize, renderSize, 0, 0, width, height);
					}
				}
			} finally {
				engine.endFrame();
			}
		}
	} catch (error) {
		reportRenderFailure(error);
	} finally {
		requestAnimationFrame(renderAll);
	}
}

/**
 * Drops a scene and queues its cell to load again.
 *
 * `recycle` itself leaves the cell's 2D canvas alone, but do not read that as
 * "a recycled cell keeps its picture", which is what this comment used to claim
 * and is not true where it would matter. Coming back, `start()` assigns
 * `canvas.width`, and per the HTML spec that resets the bitmap even when the
 * value is unchanged — so the picture survives only while the cell is off
 * screen and nobody is looking at it, then goes blank with a `loading…` label
 * exactly as before.
 *
 * What actually makes recycling safe is `enforceSceneLimit`: it never takes a
 * cell that is on screen, and its limit allows for everything currently
 * visible, so the reload happens where it cannot be seen.
 */
function recycle(viewer: Viewer): void {
	const at = viewers.indexOf(viewer);
	if (at >= 0) viewers.splice(at, 1);
	resizers.delete(viewer);
	viewer.scene.dispose();
	// Only the lines this viewer put there. `buildCell` may have added a
	// permanent warning — "distortion measurement produced nothing" — and
	// deleting that on the first recycle would quietly undo the fix that put it
	// there, in precisely the case it exists for.
	for (const extra of viewer.cell.querySelectorAll('.status:not(.permanent)')) extra.remove();
	viewer.spec.status.textContent = 'not loaded yet';
	viewer.spec.status.classList.remove('bad');
	viewer.cell.insertBefore(viewer.spec.status, viewer.canvas.nextSibling);
	pending.set(viewer.cell, viewer.spec);
}

/**
 * Drops off-screen scenes, oldest first, until the page is back under the limit.
 *
 * The limit is `MAX_SCENES` **or two more than are currently on screen**,
 * whichever is larger. The flat version thrashed: a 2560 px desktop shows ten
 * cells at once, so scrolling down evicted the hero row and scrolling back up
 * reloaded all four of it — caught by screenshotting the page after a scroll
 * and finding the hero's first cell empty with a `loading…` label. Nothing was
 * broken, but a reader comparing rungs would have watched models disappear and
 * come back for no reason they could see, which on this page is the same thing.
 *
 * A phone shows two cells, so there the limit stays at `MAX_SCENES` and the
 * memory bound does its job. The headroom is spent where it is free.
 */
function enforceSceneLimit(): void {
	const onScreen = viewers.filter((viewer) => viewer.visible).length;
	const limit = Math.max(MAX_SCENES, onScreen + 2);
	while (viewers.length > limit) {
		const victim = viewers.find((candidate) => !candidate.visible);
		// Everything live is on screen. Holding the memory is better than showing
		// a stale frame in a cell someone is comparing against.
		if (!victim) return;
		recycle(victim);
	}
}

// ---------------------------------------------------------------------------
// Decoders, from this origin only
// ---------------------------------------------------------------------------

/**
 * Points Babylon's two decoder configurations at our own copies and refuses
 * anything else.
 *
 * The refusal is the part that matters. Pointing the configuration at local
 * files is enough to stop the CDN being used *today*; `Tools.ScriptPreprocessUrl`
 * throwing on an unexpected URL is what stops a future Babylon, or a path that
 * was never configured, reaching the network without anyone noticing. A throw
 * here surfaces in the cell as a load failure, which is the loud outcome.
 */
function configureDecoders(index: IndexData): void {
	DracoDecoder.ResetDefault(true);
	DracoDecoder.DefaultConfiguration = { ...index.decoders.draco };
	MeshoptCompression.Configuration = { decoder: { ...index.decoders.meshopt } };
	// Trailing slash deliberately: a bare prefix match would also admit
	// `/decoders-anything/x.js`, and this is the block most likely to be lifted
	// into the game, where the host it runs on is not ours to reason about.
	const base = new URL(index.decoderBase, document.baseURI).href;
	const allowed = base.endsWith('/') ? base : `${base}/`;
	Tools.ScriptPreprocessUrl = (url: string) => {
		if (new URL(url, document.baseURI).href.startsWith(allowed)) return url;
		throw new Error(
			`refused to load '${url}': this page serves its decoders from ${index.decoderBase} ` +
				`and never from a CDN`
		);
	};

	// The guard is the whole of the no-CDN claim, so it is exercised rather than
	// assumed. Babylon resolves every decoder URL through `GetBabylonScriptURL`
	// on this thread — including the one it hands to its decode workers, where a
	// fetch would otherwise be invisible to this page's network panel — so a
	// refusal here is a refusal everywhere.
	const resolves = (url: string) => {
		try {
			Tools.GetBabylonScriptURL(url, true);
			return true;
		} catch {
			return false;
		}
	};
	if (resolves('https://cdn.babylonjs.com/draco_wasm_wrapper_gltf.js')) {
		throw new Error('the decoder guard is inert: a CDN URL still resolves');
	}
	if (!resolves(index.decoders.draco.wasmUrl)) {
		throw new Error(`the decoder guard refuses its own path: ${index.decoders.draco.wasmUrl}`);
	}
	console.info(
		`compare: decoders restricted to ${allowed} — the Babylon CDN is refused, not merely unused`
	);
}

// ---------------------------------------------------------------------------
// Building the page
// ---------------------------------------------------------------------------

const kb = (bytes: number) => `${Math.round(bytes / 1024).toLocaleString('en-GB')} KB`;
const count = (n: number) => n.toLocaleString('en-GB');
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** A marker is only drawn where the part actually moved: 0.1% of the model's length. */
const VISIBLE_DEVIATION = 0.001;

function element<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
	text?: string
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function buildRow(row: RowData): HTMLElement {
	const section = element('section', 'row');
	const head = element('header', 'row-head');
	head.append(element('h2', undefined, row.label));
	const dimension =
		row.dimension === 'triangles'
			? 'triangle budget'
			: row.dimension === 'textures'
				? 'texture resolution'
				: 'shipping settings only';
	head.append(
		element(
			'p',
			'row-note',
			`${count(row.sourceTriangles)} triangles in the source · varying ${dimension}`
		)
	);
	// A finding that no single cell's numbers state, so it goes next to the cells
	// it is about rather than into a report David would have to open separately.
	if (row.note) head.append(element('p', 'row-note finding', row.note));
	section.append(head);

	const grid = element('div', 'rungs');
	// A one-rung row (veritech, by Ruling 4) would otherwise stretch its single
	// square canvas across the whole page and stand 800 px tall — the least
	// interesting model given the most screen. Observed, then capped.
	grid.dataset['rungs'] = String(row.candidates.length);
	for (const candidate of row.candidates) grid.append(buildCell(row, candidate));
	section.append(grid);
	return section;
}

function buildCell(row: RowData, candidate: CandidateData): HTMLElement {
	const cell = element('div', 'cell');
	if (candidate.shipsToday) cell.classList.add('ships');

	const canvas = element('canvas', 'canvas');
	cell.append(canvas);

	const status = element('p', 'status', 'not loaded yet');
	cell.append(status);

	const title = element('p', 'cell-title');
	title.append(element('strong', undefined, candidate.caption));
	if (candidate.shipsToday) title.append(element('span', 'badge', 'ships today'));
	cell.append(title);

	cell.append(
		element(
			'p',
			'numbers',
			`${count(candidate.triangles)} triangles · ${kb(candidate.bytes)} · ` +
				`${count(candidate.primitives)} draw calls`
		)
	);

	const shown = candidate.highlights.filter((h) => h.p95 >= VISIBLE_DEVIATION);
	// Only the rows that asked for a distortion measurement say anything about
	// one. A row that asked and got nothing back says so out loud rather than
	// going quiet, because quiet here is indistinguishable from the other rows.
	if (candidate.distortionMeasured && candidate.highlights.length === 0) {
		cell.append(
			// `permanent` keeps `recycle` from deleting it. It is a fact about the
			// candidate, not about this viewer's lifetime.
			element(
				'p',
				'status bad permanent',
				'distortion measurement produced nothing — treat the absence of markers here as unknown, not as clean'
			)
		);
	} else if (candidate.highlights.length > 0) {
		const worst = element('p', 'worst');
		if (shown.length === 0) {
			worst.textContent = 'no part moved measurably';
		} else {
			worst.append(element('span', 'worst-label', 'Look here:'));
			worst.append(
				document.createTextNode(' ' + shown.map((h) => `${h.name} (${pct(h.p95)})`).join(', '))
			);
		}
		cell.append(worst);
	}

	// The canvas is kept out of the page's scroll gesture vertically only, so a
	// drag down the screen still scrolls while a drag across it turns the model.
	canvas.style.touchAction = 'pan-y';
	observer.observe(cell);
	pending.set(cell, { row, candidate, canvas, status });
	return cell;
}

interface Pending {
	row: RowData;
	candidate: CandidateData;
	canvas: HTMLCanvasElement;
	status: HTMLElement;
}

const pending = new Map<Element, Pending>();

/**
 * Creates scenes as cells approach the viewport and stops rendering the ones
 * that have left it. `rootMargin` gives a screen of warning so a model is
 * usually there by the time it is looked at.
 */
const observer = new IntersectionObserver(
	(entries) => {
		for (const entry of entries) {
			const waiting = pending.get(entry.target);
			if (entry.isIntersecting && waiting) {
				pending.delete(entry.target);
				void start(entry.target as HTMLElement, waiting);
			}
			for (const viewer of viewers) {
				if (viewer.cell === entry.target) {
					viewer.visible = entry.isIntersecting;
					if (entry.isIntersecting) viewer.frames = 2;
				}
			}
		}
		// A cell leaving the viewport is the moment its memory can be given back.
		enforceSceneLimit();
	},
	{ rootMargin: '400px 0px' }
);

/** Brings one cell to life: scene, camera, lights, model, markers. The engine is shared. */
async function start(
	cell: HTMLElement,
	{ row, candidate, canvas, status }: Pending
): Promise<void> {
	status.textContent = 'loading…';
	let engine: Engine;
	let present: CanvasRenderingContext2D;
	try {
		engine = sharedEngine();
		// The device pixel ratio is respected here rather than by the engine: a
		// jagged edge is indistinguishable from a lost bevel, and silhouette is
		// half of what this page is asking about.
		const ratio = Math.min(2, devicePixelRatio || 1);
		canvas.width = Math.round(canvas.clientWidth * ratio) || 512;
		canvas.height = Math.round(canvas.clientHeight * ratio) || 512;
		const context = canvas.getContext('2d');
		if (!context) throw new Error('no 2d context');
		present = context;
	} catch (error) {
		status.textContent = `cannot draw here: ${messageOf(error)}`;
		status.classList.add('bad');
		return;
	}

	const scene = new Scene(engine);
	// Not black: a black silhouette against black hides exactly what this page is
	// for. Mid-dark grey keeps dark panels readable.
	scene.clearColor = new Color4(0.09, 0.1, 0.12, 1);
	scene.environmentTexture = neutralEnvironment(scene);
	scene.environmentIntensity = 0.85;

	const radius = row.realWorldLength * 1.15;
	const camera = new ArcRotateCamera('cam', view.alpha, view.beta, radius, Vector3.Zero(), scene);
	// The orbit is shared, so the per-canvas inputs are removed rather than
	// synchronised: two sources of truth for one camera is a camera that drifts.
	camera.inputs.clear();
	camera.minZ = row.realWorldLength / 500;
	camera.maxZ = row.realWorldLength * 40;

	const sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
	sky.intensity = 0.55;
	const sun = new DirectionalLight('sun', new Vector3(0, 0, 1), scene);
	sun.intensity = 1.1;

	const flatMaterial = new StandardMaterial('flat', scene);
	flatMaterial.diffuseColor = new Color3(0.68, 0.7, 0.73);
	flatMaterial.specularColor = new Color3(0.05, 0.05, 0.05);

	const viewer: Viewer = {
		cell,
		canvas,
		present,
		camera,
		scene,
		sun,
		baseRadius: radius,
		original: new Map(),
		flatMaterial,
		markers: [],
		frames: 2,
		readyWaits: 0,
		visible: true,
		spec: { row, candidate, canvas, status }
	};
	viewers.push(viewer);
	enforceSceneLimit();
	sizeSharedTarget();

	resizers.set(viewer, () => {
		const ratio = Math.min(2, devicePixelRatio || 1);
		canvas.width = Math.round(canvas.clientWidth * ratio) || 512;
		canvas.height = Math.round(canvas.clientHeight * ratio) || 512;
		viewer.frames = 2;
	});

	try {
		await appendSceneAsync(`./compare/${candidate.path}`, scene);
	} catch (error) {
		if (!viewers.includes(viewer)) return;
		status.textContent = `failed to load: ${messageOf(error)}`;
		status.classList.add('bad');
		return;
	}

	// The cell may have left the viewport during that await and been recycled,
	// in which case this viewer's scene is already disposed and its status line
	// has been restored to "not loaded yet". Carrying on would build markers on
	// a dead scene and delete the label `recycle` just put back, leaving a blank
	// cell with nothing written on it.
	if (!viewers.includes(viewer)) return;

	for (const mesh of scene.meshes) viewer.original.set(mesh, mesh.material);

	// Markers are positioned in the glTF's own coordinates, which are NOT the
	// coordinates the model is drawn in: loading a glTF into a left-handed scene
	// makes Babylon wrap everything in a `__root__` node carrying
	// rotation [0,1,0,0] and scale [1,1,-1], and the two compose to a mirror in
	// X. Parenting the marker to that same node is what makes the two frames one
	// frame — no arithmetic to get wrong, and whatever a future Babylon does to
	// the root applies to the marker too. The ring itself is round and
	// billboarded, so the mirror no longer distorts it; its *position* still
	// comes through this node, which is what the parenting is for.
	//
	// Caught in review, not by looking: the hero's worst parts come in
	// left/right pairs (Object_236 at x +5.09, Object_200 at x -4.99), so an
	// unparented marker lands squarely on the *other* one, ten metres away and on a
	// part that looks much the same. A highlight pointing at the wrong part is
	// worse than no highlight, and this page is the recorded mitigation for the
	// per-part collapse detection `CutList.md` cut, so it was carrying that load
	// pointing the wrong way.
	// Ask for the node by name rather than for "the only parentless mesh". The
	// two happen to be the same here only because this glTF's own top node,
	// `AssetRoot`, carries no mesh of its own; a file that put geometry there
	// would silently change which node this picked, and the wrong parent is the
	// exact failure this block exists to prevent. `AssetRoot` would also be the
	// wrong answer: it carries a 0.7276 scale and an offset that the marker
	// coordinates already account for, so parenting to it would apply both
	// twice and push the marker off the airframe.
	const modelRoot = scene.meshes.find((mesh) => mesh.name === '__root__' && mesh.parent === null);
	if (candidate.highlights.length > 0 && !modelRoot) {
		// Rather than guess a frame.
		const roots = scene.meshes.filter((mesh) => mesh.parent === null);
		note(
			cell,
			`markers withheld: the loader left no __root__ node (${roots.length} root meshes), ` +
				'so their frame is not known',
			true
		);
	} else {
		for (const highlight of candidate.highlights) {
			if (highlight.p95 < VISIBLE_DEVIATION) continue;
			viewer.markers.push(marker(scene, highlight, modelRoot!, row.realWorldLength));
		}
	}
	applyShading(viewer);
	status.remove();
	viewer.frames = 2;
}

/** Adds a line of explanation to a cell, for a state the numbers cannot show. */
function note(cell: HTMLElement, text: string, bad = false): void {
	const line = element('p', bad ? 'status bad' : 'status', text);
	cell.append(line);
}

/**
 * A plain sky-and-ground cube for the physically based materials to reflect.
 *
 * Not decoration. Without an environment texture a PBR material with white
 * reflectivity reflects nothing, and nothing is **black** — which is exactly
 * how the Queadluun-Rau rendered the first time this page was opened. Its
 * material is `KHR_materials_pbrSpecularGlossiness` with specular 1 and
 * glossiness 1, so it is a mirror, and a mirror in an empty room is a silhouette
 * in ink. Giving the scene something to reflect shows the material for what it
 * is instead of hiding it.
 *
 * Built in code rather than loaded, so the page still needs no file it does not
 * already have. Eight pixels a face is plenty for a gradient.
 */
function neutralEnvironment(scene: Scene): RawCubeTexture {
	const size = 8;
	// Face order is +X, -X, +Y, -Y, +Z, -Z.
	const faces = [0, 1, 2, 3, 4, 5].map((face) => {
		const pixels = new Uint8Array(size * size * 4);
		for (let y = 0; y < size; y++) {
			// Up on the top face, down on the bottom, a gradient on the sides.
			const up = face === 2 ? 1 : face === 3 ? 0 : 1 - y / (size - 1);
			const level = 38 + up * 180;
			for (let x = 0; x < size; x++) {
				const i = (y * size + x) * 4;
				pixels[i] = level * 0.94;
				pixels[i + 1] = level * 0.97;
				pixels[i + 2] = level;
				pixels[i + 3] = 255;
			}
		}
		return pixels;
	});
	const texture = new RawCubeTexture(
		scene,
		faces,
		size,
		Engine.TEXTUREFORMAT_RGBA,
		Engine.TEXTURETYPE_UNSIGNED_BYTE,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE
	);
	texture.gammaSpace = true;
	return texture;
}

/**
 * A billboarded ring marking a part worth looking at, in the model's own frame.
 *
 * `parent` is the node the glTF loader wrapped the model in. Everything about
 * converting glTF coordinates into scene coordinates lives on that node, so the
 * ring inherits the conversion instead of repeating it.
 *
 * It was a wireframe cage until `9a748ca`; see the reasoning in the body for
 * why it is not one any more.
 */
function marker(
	scene: Scene,
	highlight: Highlight,
	parent: AbstractMesh,
	modelLength: number
): AbstractMesh {
	// A ring facing the reader, not a box around the part.
	//
	// Three designs got here. A cube sized from the part's half-diagonal was
	// what David saw, and he read the orange as faults *in the mesh* — on a page
	// whose only job is judging mesh quality, which is the worst available
	// outcome. Fitting the box to the part's real extents was the obvious fix
	// and it did not work: measured, the fitted boxes are no smaller, because
	// these parts genuinely are 2-3 m on a 14.23 m aircraft (`Object_77` is
	// 2.98 x 0.44 x 2.04 m). Screenshotting it showed the deeper problem —
	// Babylon's `wireframe` draws *triangle* edges, so every face carries a
	// diagonal X, and a cluster of those over an airframe reads exactly like
	// shattered geometry.
	//
	// A ring cannot be mistaken for part of a mech. Nothing on a Veritech is a
	// thin circle that always faces you; it reads as a targeting reticle, which
	// is both unambiguous as annotation and at home on this subject. It is a
	// true polyline, so there are no triangle diagonals, and being round it is
	// immune to the `__root__` mirror that the cages had to be parented through.
	// A floor of 1.5% of the model, not a fixed distance in metres: the smallest
	// highlighted parts are ~0.11 m half-extent, which on a phone is a ring a
	// few pixels across and effectively invisible. The ring is a "look here",
	// not a measurement of the damage — the exact figure is in the text under
	// the cell — so making a small one findable costs nothing. Relative to the
	// model because these range from a 14 m fighter to a 1,200 m battle
	// fortress.
	const radius = Math.max(
		Math.max(...highlight.markerHalfExtents) * 1.15 + 0.04,
		modelLength * 0.015
	);
	const segments = 48;
	const points: Vector3[] = [];
	for (let i = 0; i <= segments; i++) {
		const t = (i / segments) * Math.PI * 2;
		points.push(new Vector3(Math.cos(t) * radius, Math.sin(t) * radius, 0));
	}
	const ring = CreateLines(`look-${highlight.name}`, { points }, scene);
	ring.parent = parent;
	ring.position = new Vector3(...highlight.marker);
	ring.isPickable = false;
	// Always square to the reader, so it is a ring rather than an ellipse that
	// could be read as a shape sitting in the scene.
	ring.billboardMode = TransformNode.BILLBOARDMODE_ALL;
	ring.color = new Color3(1, 0.68, 0.1);
	// Drawn *over* the mech rather than through it. As ordinary depth-tested
	// geometry the marker was half-buried in the airframe, which is most of what
	// made it look like structure instead of annotation.
	ring.renderingGroupId = 1;
	if (ring.material) {
		ring.material.disableDepthWrite = true;
		ring.material.depthFunction = Constants.ALWAYS;
	}
	return ring;
}

// ---------------------------------------------------------------------------
// Driving the shared view
// ---------------------------------------------------------------------------

function applyView(viewer: Viewer): void {
	viewer.camera.alpha = view.alpha;
	viewer.camera.beta = view.beta;
	viewer.camera.radius = viewer.baseRadius / view.zoom;
	// A headlight, so the light is where the viewer is on every canvas at once.
	// A world-fixed light would leave half the models looking at their own
	// shadow side at any given orbit.
	viewer.sun.direction = viewer.camera.getTarget().subtract(viewer.camera.position).normalize();
}

function applyShading(viewer: Viewer): void {
	for (const [mesh, material] of viewer.original) {
		mesh.material = view.flat ? viewer.flatMaterial : material;
	}
	for (const ring of viewer.markers) ring.setEnabled(view.highlights);
	viewer.frames = 2;
}

function applyShadingAll(): void {
	for (const viewer of viewers) applyShading(viewer);
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

/** One orbit's worth of drag across the narrow side of the screen. */
const DRAG_SENSITIVITY = 2 * Math.PI;
const BETA_MIN = 0.05;
const BETA_MAX = Math.PI - 0.05;

function installDragging(root: HTMLElement): void {
	let pointer: number | null = null;
	let lastX = 0;
	let lastY = 0;
	let touch = false;

	root.addEventListener('pointerdown', (event) => {
		if (!(event.target instanceof HTMLCanvasElement) || pointer !== null) return;
		pointer = event.pointerId;
		lastX = event.clientX;
		lastY = event.clientY;
		touch = event.pointerType === 'touch';
		if (!touch) event.target.setPointerCapture(event.pointerId);
	});

	root.addEventListener('pointermove', (event) => {
		if (event.pointerId !== pointer) return;
		const width = Math.max(240, Math.min(innerWidth, innerHeight));
		view.alpha -= ((event.clientX - lastX) / width) * DRAG_SENSITIVITY;
		// On touch, up and down belong to the page: `touch-action: pan-y` means a
		// vertical drag is a scroll, so claiming it here would fight the browser.
		// Tilt has a slider instead, which also beats a gesture for discovery.
		if (!touch) {
			view.beta = clamp(view.beta - ((event.clientY - lastY) / width) * DRAG_SENSITIVITY);
			tilt.value = String(view.beta);
		}
		lastX = event.clientX;
		lastY = event.clientY;
		invalidate();
	});

	const release = (event: PointerEvent) => {
		if (event.pointerId === pointer) pointer = null;
	};
	root.addEventListener('pointerup', release);
	root.addEventListener('pointercancel', release);

	// No wheel handler, deliberately. Zooming on the wheel means calling
	// preventDefault over a canvas, and with nine canvases filling the page that
	// turns an ordinary scroll into a trap — found by scrolling this page and
	// going nowhere. Zoom is the slider, which behaves the same on a phone.
}

const clamp = (beta: number) => Math.min(BETA_MAX, Math.max(BETA_MIN, beta));
const clampZoom = (z: number) => Math.min(6, Math.max(0.35, z));

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const tilt = document.createElement('input');
const zoom = document.createElement('input');

function buildControls(host: HTMLElement): void {
	const shading = element('button', 'toggle');
	const setShadingLabel = () => {
		shading.textContent = view.flat ? 'Flat shading' : 'Textured';
		shading.setAttribute('aria-pressed', String(view.flat));
	};
	shading.addEventListener('click', () => {
		view.flat = !view.flat;
		setShadingLabel();
		applyShadingAll();
	});
	setShadingLabel();

	const highlights = element('button', 'toggle');
	const setHighlightLabel = () => {
		highlights.textContent = view.highlights ? 'Markers on' : 'Markers off';
		highlights.setAttribute('aria-pressed', String(view.highlights));
	};
	highlights.addEventListener('click', () => {
		view.highlights = !view.highlights;
		setHighlightLabel();
		applyShadingAll();
	});
	setHighlightLabel();

	const slider = (
		input: HTMLInputElement,
		label: string,
		min: number,
		max: number,
		value: number,
		onInput: (v: number) => void
	) => {
		const wrap = element('label', 'slider');
		wrap.append(element('span', undefined, label));
		input.type = 'range';
		input.min = String(min);
		input.max = String(max);
		input.step = String((max - min) / 200);
		input.value = String(value);
		input.addEventListener('input', () => {
			onInput(Number(input.value));
			invalidate();
		});
		wrap.append(input);
		return wrap;
	};

	const reset = element('button', 'toggle', 'Reset view');
	reset.addEventListener('click', () => {
		Object.assign(view, { alpha: DEFAULTS.alpha, beta: DEFAULTS.beta, zoom: DEFAULTS.zoom });
		tilt.value = String(view.beta);
		zoom.value = String(view.zoom);
		invalidate();
	});

	host.append(
		shading,
		highlights,
		slider(tilt, 'Tilt', BETA_MIN, BETA_MAX, view.beta, (v) => (view.beta = clamp(v))),
		slider(zoom, 'Zoom', 0.35, 6, view.zoom, (v) => (view.zoom = clampZoom(v))),
		reset
	);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function boot(): Promise<void> {
	const rowsHost = document.getElementById('rows');
	const controlsHost = document.getElementById('controls');
	const summaryHost = document.getElementById('summary');
	if (!rowsHost || !controlsHost || !summaryHost)
		throw new Error('compare.html is missing its hosts');

	let index: IndexData;
	try {
		const response = await fetch('./compare/index.json');
		if (!response.ok) throw new Error(`index.json: HTTP ${response.status}`);
		index = (await response.json()) as IndexData;
	} catch (error) {
		// The one failure that would otherwise show as a blank page: the
		// candidates were never built, or never committed.
		rowsHost.append(
			element(
				'p',
				'fatal',
				`No candidates found (${messageOf(error)}). Run \`npm run assets:compare\` and ` +
					`make sure public/compare/ is committed — Vercel builds from the branch.`
			)
		);
		return;
	}

	configureDecoders(index);
	buildControls(controlsHost);

	const candidates = index.rows.flatMap((row) => row.candidates);
	const bytes = candidates.reduce((sum, c) => sum + c.bytes, 0);
	summaryHost.textContent =
		`${candidates.length} candidates across ${index.rows.length} models · ` +
		`${kb(bytes)} in total, loaded as you scroll · drag across a model to turn them all`;

	for (const row of index.rows) rowsHost.append(buildRow(row));
	installDragging(rowsHost);
	// One loop for the page, started once. It idles at nearly no cost while
	// every viewer's frame budget is spent.
	requestAnimationFrame(renderAll);
}

void boot().catch((error: unknown) => {
	const host = document.getElementById('rows');
	if (host) host.append(element('p', 'fatal', messageOf(error)));
});
