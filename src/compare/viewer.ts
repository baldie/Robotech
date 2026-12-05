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
 *    megabytes of deliberately degraded copies; loading it all up front would be
 *    a page he cannot open on a phone, and nine WebGL contexts created at once
 *    is close to a browser's limit.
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
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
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
	highlights: true
};

const DEFAULTS = { ...view };

/** A canvas that has been given an engine, and everything needed to drive it. */
interface Viewer {
	cell: HTMLElement;
	canvas: HTMLCanvasElement;
	engine: Engine;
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
 * exactly like the right one. The only honest check is to ask whether the cage's
 * world position actually encloses the mesh it names, and that needs the scene.
 * Exported rather than described, so the check is repeatable by anyone.
 */
declare global {
	interface Window {
		compareViewers?: Viewer[];
	}
}
window.compareViewers = viewers;

/**
 * How many WebGL contexts the page keeps for cells that have scrolled away.
 *
 * Read the limit precisely, because the loose version of this claim was wrong
 * once already: the page holds **at most `MAX_ENGINES` off-screen contexts, plus
 * however many cells are on screen.** `enforceEngineLimit` will not blank a cell
 * the reader is looking at to meet a number, so on a desktop wide enough to show
 * ten cells at once the live count measured ten, which is correct behaviour and
 * not the cap failing. What the cap does guarantee is that the count is bounded
 * by the *viewport*, not by how many rungs exist — which is the property that
 * matters, since browsers start silently dropping the oldest context somewhere
 * around sixteen and the hero has measurements at 110,000 and 175,000 triangles
 * that nobody has put on a rung yet. Adding rungs must not be the edit that
 * makes models vanish.
 */
const MAX_ENGINES = 8;

/** One resize listener for the page, not one per engine. */
const resizers = new Map<Viewer, () => void>();
addEventListener('resize', () => {
	for (const resize of resizers.values()) resize();
});

/** Asks every live viewer to draw again. Called whenever shared state moves. */
function invalidate(): void {
	for (const viewer of viewers) viewer.frames = 2;
}

/**
 * Gives a viewer's WebGL context back and queues its cell to load again.
 *
 * Scrolling back to a recycled cell rebuilds it from `spec`, so the only cost of
 * being over the limit is a reload, never a blank canvas.
 */
function recycle(viewer: Viewer): void {
	const at = viewers.indexOf(viewer);
	if (at >= 0) viewers.splice(at, 1);
	resizers.delete(viewer);
	viewer.scene.dispose();
	viewer.engine.dispose();
	for (const extra of viewer.cell.querySelectorAll('.status')) extra.remove();
	viewer.spec.status.textContent = 'not loaded yet';
	viewer.spec.status.classList.remove('bad');
	viewer.cell.insertBefore(viewer.spec.status, viewer.canvas.nextSibling);
	pending.set(viewer.cell, viewer.spec);
}

/** Drops off-screen viewers, oldest first, until the page is back under the limit. */
function enforceEngineLimit(): void {
	while (viewers.length > MAX_ENGINES) {
		const victim = viewers.find((candidate) => !candidate.visible);
		// Everything live is on screen. Holding more contexts is better than
		// blanking something the reader is looking at.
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
			element(
				'p',
				'status bad',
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
 * Creates engines as cells approach the viewport and stops rendering the ones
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
		// A cell leaving the viewport is the moment a context can be given back.
		enforceEngineLimit();
	},
	{ rootMargin: '400px 0px' }
);

/** Brings one cell to life: engine, scene, camera, lights, model, markers. */
async function start(
	cell: HTMLElement,
	{ row, candidate, canvas, status }: Pending
): Promise<void> {
	status.textContent = 'loading…';
	let engine: Engine;
	try {
		// Antialiasing on and the device pixel ratio respected: a jagged edge is
		// indistinguishable from a lost bevel, and silhouette is half of what this
		// page is asking about.
		engine = new Engine(canvas, true, { stencil: false }, true);
	} catch (error) {
		status.textContent = `no WebGL: ${messageOf(error)}`;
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
		engine,
		camera,
		scene,
		sun,
		baseRadius: radius,
		original: new Map(),
		flatMaterial,
		markers: [],
		frames: 2,
		visible: true,
		spec: { row, candidate, canvas, status }
	};
	viewers.push(viewer);
	enforceEngineLimit();

	engine.runRenderLoop(() => {
		if (!viewer.visible || viewer.frames <= 0) return;
		viewer.frames--;
		applyView(viewer);
		scene.render();
	});
	resizers.set(viewer, () => {
		engine.resize();
		viewer.frames = 2;
	});

	try {
		await appendSceneAsync(`./compare/${candidate.path}`, scene);
	} catch (error) {
		status.textContent = `failed to load: ${messageOf(error)}`;
		status.classList.add('bad');
		return;
	}

	for (const mesh of scene.meshes) viewer.original.set(mesh, mesh.material);

	// Markers are positioned in the glTF's own coordinates, which are NOT the
	// coordinates the model is drawn in: loading a glTF into a left-handed scene
	// makes Babylon wrap everything in a `__root__` node carrying
	// rotation [0,1,0,0] and scale [1,1,-1], and the two compose to a mirror in
	// X. Parenting the cage to that same node is what makes the two frames one
	// frame — no arithmetic to get wrong, and whatever a future Babylon does to
	// the root applies to the cage too.
	//
	// Caught in review, not by looking: the hero's worst parts come in
	// left/right pairs (Object_236 at x +5.09, Object_200 at x -4.99), so an
	// unparented cage lands squarely on the *other* one, ten metres away and on a
	// part that looks much the same. A highlight pointing at the wrong part is
	// worse than no highlight, and this page is the recorded mitigation for the
	// per-part collapse detection `CutList.md` cut, so it was carrying that load
	// pointing the wrong way.
	const roots = scene.meshes.filter((mesh) => mesh.parent === null);
	const modelRoot = roots.length === 1 ? roots[0]! : null;
	if (candidate.highlights.length > 0 && !modelRoot) {
		// Rather than guess a frame. A cage in the wrong place is the failure this
		// whole block exists to prevent, so say so instead of drawing one.
		note(
			cell,
			`markers withheld: the loader left ${roots.length} root meshes, so their frame is not known`,
			true
		);
	} else {
		for (const highlight of candidate.highlights) {
			if (highlight.p95 < VISIBLE_DEVIATION) continue;
			viewer.markers.push(marker(scene, highlight, modelRoot!));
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
 * A wireframe cage around a part worth looking at, in the model's own frame.
 *
 * `parent` is the node the glTF loader wrapped the model in. Everything about
 * converting glTF coordinates into scene coordinates lives on that node, so the
 * cage inherits the conversion instead of repeating it.
 */
function marker(scene: Scene, highlight: Highlight, parent: AbstractMesh): AbstractMesh {
	// A cube of the part's own diagonal: big enough to find on a phone, small
	// enough to point at one part rather than a region.
	const size = Math.max(highlight.markerRadius * 1.6, 0.05);
	const box = CreateBox(`look-${highlight.name}`, { size }, scene);
	box.parent = parent;
	box.position = new Vector3(...highlight.marker);
	box.isPickable = false;
	const material = new StandardMaterial(`look-mat-${highlight.name}`, scene);
	material.wireframe = true;
	material.disableLighting = true;
	material.emissiveColor = new Color3(1, 0.68, 0.1);
	box.material = material;
	return box;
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
	for (const box of viewer.markers) box.setEnabled(view.highlights);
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
}

void boot().catch((error: unknown) => {
	const host = document.getElementById('rows');
	if (host) host.append(element('p', 'fatal', messageOf(error)));
});
