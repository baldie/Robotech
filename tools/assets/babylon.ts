/**
 * Loading processed glTF through the real runtime, headlessly.
 *
 * The rest of the pipeline validates its output with `@gltf-transform`, which
 * is the library that wrote it: that proves self-consistency and nothing about
 * the runtime. This module is the other half — it puts the written file through
 * Babylon's own glTF loader on a `NullEngine`, so a file that round-trips
 * perfectly and then throws in the game is caught here instead of in the game.
 *
 * Three things stand between Babylon and a Node process, and all three are
 * solved locally, from `node_modules`:
 *
 *  - **No `XMLHttpRequest`.** The glTF loader fetches the `.gltf`, its `.bin`
 *    and every texture over XHR. `installFileXhr` supplies one that reads
 *    `file://` URLs off the disk.
 *  - **No DOM to hang a `<script>` off.** Babylon obtains both its Draco and
 *    its meshopt decoder with a script-tag loader, which in Node fails with
 *    `Cannot load script ... outside of a window or a worker`. Draco has a
 *    documented escape (`jsModule`); meshopt does not, so `Tools.LoadScript` is
 *    replaced by a registry of scripts we can satisfy from `node_modules`.
 *  - **CDN defaults.** Both decoder URLs default to `cdn.babylonjs.com`. The
 *    pipeline must run on a fresh clone with no network, so every decoder URL
 *    is overwritten before a load and anything unrecognised is refused rather
 *    than fetched. See the plan's standing ruling against the Draco CDN.
 */
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { appendSceneAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import type { IDracoCodecConfiguration } from '@babylonjs/core/Meshes/Compression/dracoCodec.js';
import { DracoDecoder } from '@babylonjs/core/Meshes/Compression/dracoDecoder.js';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression.js';
import { Logger } from '@babylonjs/core/Misc/logger.js';
import { Tools } from '@babylonjs/core/Misc/tools.js';
import { Scene } from '@babylonjs/core/scene.js';
// Registers the glTF 2.0 file loader and its extensions, KHR_draco_mesh_
// compression and EXT_meshopt_compression among them. Side effect only.
import '@babylonjs/loaders/glTF/2.0/index.js';
import draco3d from 'draco3dgltf';

const require = createRequire(import.meta.url);

/** Globals Babylon reaches for by bare name, with no way to inject them. */
const globals = globalThis as unknown as Record<string, unknown>;

// ---------------------------------------------------------------------------
// XMLHttpRequest over file://
//
// Ported from the probe shim the plan carries. Deliberately dependency-free: a
// jsdom-class package would pull a browser emulation into the pipeline to do
// what readFile already does.
// ---------------------------------------------------------------------------

type XhrEventKind = 'readystatechange' | 'load' | 'error' | 'loadend';
type XhrListener = (event: { target: FileXhr }) => void;

const noop = (): void => undefined;

class FileXhr {
	readyState = 0;
	status = 0;
	statusText = '';
	response: unknown = null;
	responseText = '';
	responseType = '';
	responseURL = '';
	timeout = 0;
	readonly upload = { addEventListener: noop, removeEventListener: noop };
	onreadystatechange: XhrListener | null = null;
	onload: XhrListener | null = null;
	onerror: XhrListener | null = null;
	onloadend: XhrListener | null = null;
	private readonly listeners = new Map<string, XhrListener[]>();
	private url = '';

	addEventListener(kind: string, fn: XhrListener): void {
		const existing = this.listeners.get(kind);
		if (existing) existing.push(fn);
		else this.listeners.set(kind, [fn]);
	}

	removeEventListener(kind: string, fn: XhrListener): void {
		const existing = this.listeners.get(kind);
		if (existing)
			this.listeners.set(
				kind,
				existing.filter((f) => f !== fn)
			);
	}

	open(_method: string, url: string): void {
		this.url = url;
		this.responseURL = url;
		this.readyState = 1;
	}

	setRequestHeader(): void {
		// Headers mean nothing to a filesystem read.
		return;
	}

	getAllResponseHeaders(): string {
		return '';
	}

	getResponseHeader(): string | null {
		return null;
	}

	abort(): void {
		// Reads are synchronous, so there is never anything in flight to cancel.
		return;
	}

	send(): void {
		this.readyState = 4;
		try {
			const bytes = readFileSyncAt(this.url);
			this.status = 200;
			if (this.responseType === 'arraybuffer') this.response = toArrayBuffer(bytes);
			else {
				this.responseText = bytes.toString('utf8');
				this.response = this.responseText;
			}
			this.emit('readystatechange');
			this.emit('load');
		} catch (error) {
			// 404 is what Babylon's file tools understand; statusText is what they
			// print, so the real reason reaches the finding rather than `undefined`.
			this.status = 404;
			this.statusText = messageOf(error);
			this.emit('readystatechange');
			this.emit('error');
		}
		this.emit('loadend');
	}

	private emit(kind: XhrEventKind): void {
		const event = { target: this };
		this[`on${kind}`]?.(event);
		for (const fn of this.listeners.get(kind) ?? []) fn(event);
	}
}

let xhrInstalled = false;

/**
 * Installs the `file://` XHR as a global, once per process. Babylon reaches for
 * `XMLHttpRequest` by bare name from inside its own module scope, so there is
 * no narrower seam than the global. It is left in place afterwards rather than
 * restored: the loader can still have reads in flight when a load settles, and
 * a half-removed XHR is a worse failure than a shim nothing else in `tools/`
 * uses.
 */
function installFileXhr(): void {
	if (xhrInstalled) return;
	xhrInstalled = true;
	globals.XMLHttpRequest = FileXhr;
}

// ---------------------------------------------------------------------------
// Decoders
// ---------------------------------------------------------------------------

export type DecoderName = 'draco' | 'meshopt';

/** Every decoder the pipeline can satisfy locally. */
export const ALL_DECODERS: readonly DecoderName[] = ['draco', 'meshopt'];

/**
 * The url Babylon is told to load the meshopt decoder from. Not a real url:
 * `Tools.LoadScript` is replaced below and resolves this one from
 * `node_modules`. Anything else it is handed is refused.
 */
const MESHOPT_SCRIPT = 'local:meshoptimizer/decoder';

/**
 * What Babylon is pointed at when meshopt is *not* among the decoders — an
 * unregistered url, so the attempt is refused by the same code path that
 * refuses a CDN url. That is what a missing `meshoptimizer` would look like,
 * and it is how the check's own failure path is tested.
 */
const MESHOPT_SCRIPT_ABSENT = 'missing:meshoptimizer/decoder';

const LOCAL_SCRIPTS: Record<string, () => Promise<void>> = {
	// Babylon reads the decoder off a bare global immediately after the script
	// load resolves, so the global has to be in place before onSuccess fires.
	// It then awaits `MeshoptDecoder.ready` itself.
	[MESHOPT_SCRIPT]: async () => {
		const { MeshoptDecoder } = await import('meshoptimizer/decoder');
		globals.MeshoptDecoder = MeshoptDecoder;
	}
};

const loadLocalScript: typeof Tools.LoadScript = (scriptUrl, onSuccess, onError) => {
	const local = LOCAL_SCRIPTS[scriptUrl];
	if (!local) {
		const message =
			`no local script is registered for ${scriptUrl}: this check loads decoders ` +
			`from node_modules only, never over the network`;
		onError?.(message, new Error(message));
		return;
	}
	local().then(
		() => onSuccess?.(),
		(error: unknown) => onError?.(messageOf(error), error)
	);
};

/**
 * Draco, configured to decode in this process with no url fetched.
 *
 * `draco3dgltf` — already a devDependency, for the encoder — exports the
 * emscripten factory Babylon wants as `jsModule`. With `jsModule` set and
 * `numWorkers: 0`, `dracoCodec.js` needs no url and creates no script tag.
 *
 * The two urls are set anyway because `_IsConfigurationAvailable` is
 * `wasmUrl && (wasmBinary || wasmBinaryUrl) && WebAssembly` and does not
 * consider `jsModule` — the line below it in Babylon's source is literally
 * `// TODO: Account for jsModule`. Without them `DracoDecoder.DefaultAvailable`
 * reads false and the glTF extension, which gates on it, disables itself. They
 * point at the local files for honesty; neither is ever read, and both are
 * `file://` so there is nothing for them to reach even if that changed.
 */
async function localDracoConfiguration(): Promise<IDracoCodecConfiguration> {
	const wasmBinaryPath = require.resolve('draco3dgltf/draco_decoder_gltf.wasm');
	const jsModulePath = require.resolve('draco3dgltf/draco_decoder_gltf_nodejs.js');
	return {
		jsModule: draco3d.createDecoderModule,
		numWorkers: 0,
		wasmUrl: pathToFileURL(jsModulePath).href,
		wasmBinaryUrl: pathToFileURL(wasmBinaryPath).href,
		wasmBinary: toArrayBuffer(await readFile(wasmBinaryPath))
	};
}

/**
 * The decoder set currently applied to Babylon's globals, as a sorted key, or
 * `null` when nothing coherent is applied. Only ever written by
 * `configureDecoders`, which treats it as a record of *completed* work.
 */
let applied: string | null = null;

/**
 * Points Babylon's decoders at `node_modules`, or at nothing.
 *
 * Both decoders are configured through process-wide statics, so this overwrites
 * them on every change of decoder set and drops the cached decoder instances
 * that were built from the old configuration. The CDN defaults never survive a
 * call: a decoder that is not in `decoders` is left genuinely unavailable.
 *
 * Two deliberate properties, because getting this wrong would mean a later
 * variant loading against `cdn.babylonjs.com` with the refusal guard uninstalled
 * — the one outcome the plan's ruling forbids:
 *
 *  - **The memo records only success.** `applied` is cleared on entry and set on
 *    the last line, so a throw anywhere in between leaves it `null` and the next
 *    call re-attempts the whole configuration. A half-configured Babylon must
 *    never be mistaken for a configured one. This is not hypothetical:
 *    `localDracoConfiguration` resolves two deep subpaths inside `draco3dgltf`,
 *    and the day that package publishes an `exports` map they stop resolving.
 *  - **The install is atomic.** The one fallible step happens first and is the
 *    only `await`; everything after it is synchronous and cannot throw, so the
 *    statics move from one coherent state to another with nothing interleaved.
 */
async function configureDecoders(decoders: readonly DecoderName[]): Promise<void> {
	const key = [...decoders].sort().join(',');
	if (key === applied) return;
	applied = null;
	const dracoConfiguration = decoders.includes('draco') ? await localDracoConfiguration() : {};

	// `skipDispose` — the argument reads backwards. Disposing would tear down the
	// previous default's worker pool, and with `numWorkers: 0` there is no pool
	// to tear down; what dispose would otherwise reach is the emscripten module,
	// which this process is about to build a fresh one of anyway.
	DracoDecoder.ResetDefault(true);
	DracoDecoder.DefaultConfiguration = dracoConfiguration;

	// Babylon offers `DracoDecoder.ResetDefault` but no meshopt equivalent, and
	// `MeshoptCompression.Default` caches its instance — and with it the result
	// of the decoder load — on first use. Clearing the cache is the only way a
	// changed configuration takes effect.
	(MeshoptCompression as unknown as { _Default: MeshoptCompression | null })._Default = null;
	MeshoptCompression.Configuration = {
		decoder: { url: decoders.includes('meshopt') ? MESHOPT_SCRIPT : MESHOPT_SCRIPT_ABSENT }
	};
	Tools.LoadScript = loadLocalScript;
	applied = key;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** What the runtime found in a file it loaded. */
export interface LoadedScene {
	meshes: number;
	vertices: number;
	/** Per mesh by name: the distinct first components of its second UV set (tint slot codes, #1043), rounded; none if it has none. */
	uv2: Record<string, number[]>;
}

function loaded(scene: Scene): LoadedScene {
	let vertices = 0;
	const uv2: Record<string, number[]> = {};
	for (const mesh of scene.meshes) {
		vertices += mesh.getTotalVertices();
		const data = mesh.getVerticesData('uv2');
		if (!data) continue;
		const codes = new Set<number>();
		for (let i = 0; i < data.length; i += 2) codes.add(Math.round(data[i]!));
		uv2[mesh.name] = [...codes].sort((a, b) => a - b);
	}
	return { meshes: scene.meshes.length, vertices, uv2 };
}

let quietened = false;

/**
 * Drops Babylon's message-level logging, which is otherwise a version banner
 * per engine and so a line per variant. Warnings and errors still print: they
 * are the part worth reading.
 */
function quietenBabylon(): void {
	if (quietened) return;
	quietened = true;
	Logger.LogLevels = Logger.WarningLogLevel | Logger.ErrorLogLevel;
}

/**
 * Loads `path` through Babylon's glTF loader on a headless engine and reports
 * what came back. Throws whatever the loader threw — `checkLoadsInBabylon` is
 * the caller that turns that into a finding.
 *
 * Only `decoders` may be used. Omitting one does not fall back to a url: it
 * makes that decoder unavailable, which is what the pipeline wants on a machine
 * where it cannot be satisfied locally.
 */
export async function loadInBabylon(
	path: string,
	decoders: readonly DecoderName[] = ALL_DECODERS
): Promise<LoadedScene> {
	installFileXhr();
	quietenBabylon();
	await configureDecoders(decoders);
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		await appendSceneAsync(pathToFileURL(path).href, scene);
		return loaded(scene);
	} finally {
		scene.dispose();
		engine.dispose();
	}
}

/**
 * `loadInBabylon` for a GLB held in memory: the path a sealed model takes in
 * the game (#280), bytes straight into the loader with no url at all.
 */
export async function loadGlbBytesInBabylon(
	bytes: Uint8Array,
	decoders: readonly DecoderName[] = ALL_DECODERS
): Promise<LoadedScene> {
	installFileXhr();
	quietenBabylon();
	await configureDecoders(decoders);
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		await appendSceneAsync(bytes, scene, { pluginExtension: '.glb' });
		return loaded(scene);
	} finally {
		scene.dispose();
		engine.dispose();
	}
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The message of anything that was thrown, including what was not an Error. */
export function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The bytes of a `file://` url, or of a plain path. */
function readFileSyncAt(url: string): Buffer {
	return readFileSync(url.startsWith('file:') ? fileURLToPath(url) : url);
}

/** A Node buffer's own bytes as a standalone `ArrayBuffer`. */
function toArrayBuffer(bytes: Buffer): ArrayBuffer {
	return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
