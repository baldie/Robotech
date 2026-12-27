// One building's inside on screen (#217): the arrays from interior.ts as two
// meshes, the cel shader for the skeleton and a faint pane for the glass.
// Made on demand and disposed when done; nothing in the city's boot calls it.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Interior } from '../../core/city/interior';
import type { Pane } from '../../core/city/glass';
import type { Building } from '../../core/city/layout';
import { trianglesIn, type ClearedGlass } from './clearedGlass';
import { IndexEditor } from './indexEditor';
import { cityMaterial, hasGeometry, toMesh, toMeshSteps } from './index';
import { buildInterior, LIGHT_VERTICES, WARM_STEP, type InteriorGeometry } from './interior';
import { Geo, P } from './geometry';
import type { LightState } from '../../core/city/ceilingLights';
import type { CityLook } from './looks';
import { SHOP_GLASS } from './shader';
import { WARM_DEFINE, WARM_THROUGH, WARM_TONE_GLSL } from './cityLights';
import { furnishInteriorSteps } from '../../core/city/furnish';
import { dayMapSteps, unlitDay } from './daylightView';
import { furnishView } from './furnishView';
import { officeView } from './officeView';
import { guardFrame } from '../frameGuard';
import { noShadow } from '../shadowPolicy';

export interface InteriorMeshes {
	readonly meshes: readonly Mesh[];
	readonly stats: { readonly triangles: number; readonly meshes: number };
	/** The furniture drawn this frame. */
	furnitureStats(): { drawCalls: number; triangles: number };
	/** In once its kits are loaded (or failed to). */
	readonly furnished: Promise<void>;
	dispose(): void;
}

/** One building's ceiling lights (#626, core/city/ceilingLights), bound to it. */
export interface InteriorLights {
	/** Brings them up to date with the harm: the version changes when what shows does. */
	update(): number;
	state(floor: number, index: number): LightState;
	phase(floor: number, index: number): number;
}

/**
 * A window's pane, both its sides (#650). Taste call (colour-lighting): every
 * number a guess, not yet seen by David (Taste.md).
 */
export const PANE_LOOK = {
	/** From the room: a faint pane with one cel glint, as #217 drew it. */
	room: 0.16,
	/**
	 * From the street (Every building inside, #629): the city's own glass
	 * tint (CityLook glass, curtain, the shopfronts'), this opaque head on so
	 * the rooms read through it, rising to `edge` as the eye slants along the
	 * wall, where it gives back the hold's daylight (`reflect` of the haze).
	 */
	street: 0.4,
	edge: 0.85,
	reflect: 0.6,
	/** How sharply the reflection rises toward the slant (Schlick's 5 is a real pane's; lower reads from further round). */
	power: 3,
	/** A lit window (#2443): how much of the pane is its light, and how opaque it is at least, the room still showing. */
	warm: 0.85,
	warmAlpha: 0.72
} as const;

/** The CPU's copy of PANE_FRAGMENT's street opacity, before the glint: `cosine` of the eye's angle off the pane's normal. */
export function streetPaneAlpha(cosine: number): number {
	const c = Math.min(Math.max(cosine, 0), 1);
	const fresnel = (1 - c) ** PANE_LOOK.power;
	return PANE_LOOK.street + (PANE_LOOK.edge - PANE_LOOK.street) * fresnel;
}

const glsl = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

const PANE_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec4 color;
attribute vec4 face;
#ifdef WARM
attribute vec2 uv2;
varying float vWarm;
#endif
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
varying vec3 vColor;
varying vec4 vFace;
void main() {
	vec4 p = world * vec4(position, 1.0);
	vPos = p.xyz;
	// Laid out in world space (toMesh): the world matrix only places it, never turns it.
	vNormal = normal;
	vUV = uv;
	vColor = color.rgb;
	vFace = face;
#ifdef WARM
	vWarm = uv2.y;
#endif
	gl_Position = viewProjection * p;
}`;

const PANE_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
varying vec3 vColor;
varying vec4 vFace;
uniform float alpha;
uniform vec3 eye;
uniform vec3 glassTint;
uniform vec3 curtainTint;
uniform vec3 shopTint;
uniform vec3 haze;
uniform vec3 hazeRange;
#ifdef WARM
varying float vWarm;
${WARM_TONE_GLSL}
#endif
void main() {
	vec3 n = normalize(vNormal);
	vec3 toEye = eye - vPos;
	float d = max(length(toEye), 1e-3);
	float facing = dot(toEye, n) / d;
	if (facing >= 0.0) {
		// From the room (the pane faces in): a faint pane with one cel glint across it.
		float s = fract((vUV.x + vUV.y * 0.8) / 3.0);
		float glint = step(0.1, s) * step(s, 0.18);
		gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.6 * glint), alpha + 0.2 * glint);
		return;
	}
	// From the street (#650): the glass the city painted here, made translucent.
	float pattern = floor(vFace.z + 0.5);
	bool shop = mod(floor(vFace.w + 0.5), 2.0) > 0.5;
	vec3 tint = shop ? shopTint : (pattern > 3.5 && pattern < 4.5 ? curtainTint : glassTint);
	float fresnel = pow(1.0 - clamp(-facing, 0.0, 1.0), ${glsl(PANE_LOOK.power)});
	// The city glass's slanting band of glint (shader.ts), along the wall and up it.
	float u = dot(vPos.xz, vec2(-n.z, n.x));
	float s = fract((u + vPos.y * 0.7) / 23.0) * 23.0;
	float glint = step(2.0, s) * step(s, 3.4) + 0.6 * step(4.2, s) * step(s, 4.9);
	vec3 c = mix(tint, haze, ${glsl(PANE_LOOK.reflect)} * fresnel);
	c = mix(c, vec3(0.92, 0.97, 1.0), 0.55 * glint);
	float a = mix(${glsl(PANE_LOOK.street)}, ${glsl(PANE_LOOK.edge)}, fresnel) + 0.3 * glint;
	float h = smoothstep(hazeRange.x, hazeRange.y, d) * hazeRange.z;
#ifdef WARM
	// City lights (#2443): lit as the facade's own window is (interior.ts, WARM_STEP a tone).
	float lit = floor(vWarm / ${glsl(WARM_STEP)} + 0.5);
	if (lit > 0.5) {
		c = mix(c, warmTone(lit - 1.0), ${glsl(PANE_LOOK.warm)});
		a = max(a, ${glsl(PANE_LOOK.warmAlpha)});
		h *= 1.0 - ${glsl(WARM_THROUGH)};
	}
#endif
	gl_FragColor = vec4(mix(c, haze, h), clamp(a, 0.0, 1.0));
}`;

export interface InteriorViewOptions {
	readonly offices?: boolean;
	readonly leaves?: boolean;
	/** Laid out already, a slice at a time (#410, buildInteriorSteps). */
	readonly geometry?: InteriorGeometry;
	/** Its furniture: the default. A lobby seen through a door (#410) goes without. */
	readonly furnish?: boolean;
	/** Whether the building is badly hurt now (#531): its offices wrecked. Absent, never. */
	readonly wrecked?: () => boolean;
	/** The pilot's head's height (#1862): which office floor is drawn. Absent, the camera's. */
	readonly standing?: () => number | null;
	/** Its ceiling lights as its harm leaves them (#626). Absent, all lit. */
	readonly lights?: InteriorLights;
	/** The windows with no glass left in them (#3389): their panes are not drawn. Absent, none ever. */
	readonly cleared?: ClearedGlass;
	/**
	 * Its panes seen from the street too (#650): with Every building inside
	 * (#629) the city leaves its windows clear, and the panes stand in for
	 * the glass. Absent, only from the room, as ever.
	 */
	readonly street?: boolean;
}

/** A room's panes (#650): faint from the room, the city's glass from the street when `street`. */
function paneMaterial(scene: Scene, name: string, look: CityLook, street: boolean): ShaderMaterial {
	const pane = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: PANE_VERTEX, fragmentSource: PANE_FRAGMENT },
		{
			attributes: ['position', 'normal', 'uv', 'color', 'face', ...(look.lights ? ['uv2'] : [])],
			defines: look.lights ? [WARM_DEFINE] : [],
			uniforms: [
				'world',
				'viewProjection',
				'alpha',
				'eye',
				'glassTint',
				'curtainTint',
				'shopTint',
				'haze',
				'hazeRange'
			],
			needAlphaBlending: true
		}
	);
	pane.setFloat('alpha', PANE_LOOK.room);
	pane.setVector3('glassTint', new Vector3(...look.glass));
	pane.setVector3('curtainTint', new Vector3(...look.curtain));
	pane.setVector3('shopTint', new Vector3(...SHOP_GLASS));
	pane.setVector3('haze', new Vector3(...look.haze));
	pane.setVector3('hazeRange', new Vector3(...look.hazeRange));
	pane.alphaMode = Constants.ALPHA_COMBINE;
	// Seen from both sides only where the city's window in front is left clear.
	pane.backFaceCulling = !street;
	return pane;
}

/**
 * The shaders every building's inside draws with, compiled ahead (#2955): one
 * room and one pane, each on a mesh of one quad that never draws, made with the
 * city so the biome card's readiness pass (render/biomeReady) compiles them
 * behind the black. Babylon keeps a compiled program only while a material uses
 * it, so these hold it for the city's life: the first building flown near, and
 * each after the last was let go of, finds it compiled.
 */
export function warmInteriorShaders(
	scene: Scene,
	look: CityLook,
	{ street = false, abandoned = false }: { street?: boolean; abandoned?: boolean } = {}
): { dispose(): void } {
	const quad = () => {
		const g = new Geo();
		g.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], { color: [1, 1, 1], pattern: P.plain });
		return g;
	};
	const room = toMesh(quad(), 'Inside shaders, warm: room', scene);
	// A house with no power (#2892) draws with the daylight variant alone.
	const day = abandoned ? unlitDay(scene) : null;
	room.material = cityMaterial(scene, 'Inside shaders, warm: room', look, { day });
	const glass = toMesh(quad(), 'Inside shaders, warm: pane', scene);
	glass.material = paneMaterial(scene, 'Inside shaders, warm: pane', look, street);
	const meshes = [room, glass];
	// Never drawn: only its shader is wanted (precompile and the scene's ready check reach it off).
	for (const m of meshes) m.setEnabled(false);
	noShadow(meshes, 'interior-only');
	return {
		dispose() {
			for (const m of meshes) {
				m.material?.dispose();
				m.dispose();
			}
			day?.dispose();
		}
	};
}

/** One building's inside, whole, there and then: `createInteriorSteps` drained. */
export function createInteriorView(
	scene: Scene,
	inside: Interior,
	building: Building,
	look: CityLook,
	options: InteriorViewOptions = {}
): InteriorMeshes {
	const steps = createInteriorSteps(scene, inside, building, look, options);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/**
 * `createInteriorView` a slice a `next()` (#2704): a material or one of a
 * mesh's buffers each, for work spread over frames. Nothing of it draws until
 * the last slice shows it all; given up on (`return()`), it leaves nothing behind.
 */
export function* createInteriorSteps(
	scene: Scene,
	inside: Interior,
	building: Building,
	look: CityLook,
	options: InteriorViewOptions = {}
): Generator<void, InteriorMeshes, void> {
	const made: { dispose(): void }[] = [];
	let whole = false;
	try {
		const view = yield* interiorSteps(scene, inside, building, look, options, made);
		whole = true;
		return view;
	} finally {
		if (!whole) for (const m of made) m.dispose();
	}
}

/** Takes the panes of building `id`'s windows that have lost all their glass (#3389) out of `mesh`, as `cleared` changes. */
function clearing(mesh: Mesh, geo: Geo, cleared: ClearedGlass, id: number): () => void {
	const editor = new IndexEditor(mesh, geo.indices);
	let shown: readonly Pane[] = [];
	let version = -1;
	return () => {
		if (cleared.version === version) return;
		version = cleared.version;
		const now = cleared.of(id);
		if (now === shown || (!now.length && !shown.length)) return;
		shown = now;
		editor.restore();
		for (const start of trianglesIn(geo.positions, geo.indices, now)) editor.write(start, 3);
		editor.flush();
	};
}

/** `createInteriorSteps`, noting in `made` what to let go of if it never finishes. */
function* interiorSteps(
	scene: Scene,
	inside: Interior,
	building: Building,
	look: CityLook,
	options: InteriorViewOptions,
	made: { dispose(): void }[]
): Generator<void, InteriorMeshes, void> {
	const geometry =
		options.geometry ??
		buildInterior(inside, building, {
			palette: look.palette,
			lights: look.lights,
			leaves: options.leaves ?? true
		});
	// An abandoned house (#2892) is seen by its daylight alone.
	const day = yield* dayMapSteps(scene, inside);
	if (day) made.push(day);
	const material = cityMaterial(scene, `Interior ${inside.id}`, look, { day });
	made.push(material);
	yield;
	// An inside with nothing laid out (#1384) makes no mesh: never one from empty data.
	const drawn = hasGeometry(geometry.solid);
	const lights = drawn && options.lights && geometry.lights.length ? options.lights : null;
	const solid = drawn
		? yield* toMeshSteps(geometry.solid, `Interior ${inside.id}`, scene, false, !!lights)
		: null;
	const meshes: Mesh[] = [];
	if (solid) {
		// Off until the glass is in too: a room is never seen without its panes.
		solid.setEnabled(false);
		made.push(solid);
		solid.material = material;
		// Inside, where the sun never reaches; its building's hull casts outside (#1650).
		noShadow([solid], 'interior-only');
		meshes.push(solid);
		yield;
	}
	let panes: ShaderMaterial | null = null;
	let clearNow: (() => void) | null = null;
	if (hasGeometry(geometry.glass)) {
		const glass = yield* toMeshSteps(
			geometry.glass,
			`Interior ${inside.id} glass`,
			scene,
			!!options.cleared
		);
		glass.setEnabled(false);
		made.push(glass);
		if (options.cleared) clearNow = clearing(glass, geometry.glass, options.cleared, inside.id);
		yield;
		const pane = paneMaterial(scene, `Interior ${inside.id} glass`, look, !!options.street);
		made.push(pane);
		panes = pane;
		glass.material = pane;
		meshes.push(glass);
		yield;
	}
	// Its furniture: offices from the office pack (#317, Options > Experimental >
	// Office interiors), or the living-room pieces, boxes and vending machines
	// (#318), when the kits are in.
	const furnish = options.furnish ?? true;
	// A depot bunker's room (#1214, core/city/bunkerDress): its pipes, gear and rack, as they are given.
	const dress = inside.floors.flatMap((f) => f.dress ?? []);
	const offices = furnish && !!options.offices && !dress.length;
	const pieces =
		!furnish || offices ? [] : dress.length ? dress : yield* furnishInteriorSteps(inside);
	// The offices of the floor the eye is on, planned and made in slices too (#3162).
	const office = offices
		? officeView(scene, inside, look, options.wrecked, options.standing, day)
		: null;
	if (office) {
		made.push(office);
		yield* office.prepare();
	}
	// The last slice, all at once from here: what is made below is let go of by the view itself.
	const eye = new Vector3();
	// The lights' panels as last drawn (#626): rewritten in place when the harm changes them.
	// Version 0 is every light on, as they were built.
	let shown = 0;
	const runs = geometry.lights;
	const most = runs.reduce((n, r) => Math.max(n, r.count), 0);
	const patch = new Float32Array(most * LIGHT_VERTICES * 4);
	const lightsNow = () => {
		if (!lights) return;
		const v = lights.update();
		if (v === shown) return;
		shown = v;
		const buffer = solid?.getVertexBuffer('face');
		if (!buffer) return;
		for (const run of runs) {
			for (let j = 0; j < run.count; j++) {
				const state = lights.state(run.floor, j);
				const pattern =
					state === 'out' ? P.lightOut : state === 'flicker' ? P.lightFlicker : P.light;
				const phase = state === 'flicker' ? lights.phase(run.floor, j) : 0;
				for (let v4 = 0; v4 < LIGHT_VERTICES; v4++) {
					const o = (j * LIGHT_VERTICES + v4) * 4;
					// A flat face: no size for the ink, no ink (flag 2).
					patch[o] = phase;
					patch[o + 1] = 0;
					patch[o + 2] = pattern;
					patch[o + 3] = 2;
				}
			}
			buffer.updateDirectly(patch.subarray(0, run.count * LIGHT_VERTICES * 4), run.start * 4);
		}
	};
	lightsNow();
	clearNow?.();
	// One building's inside never stops the game (#1380): a throw hides it, logged once.
	const follow = scene.onBeforeRenderObservable.add(
		guardFrame(
			`Building ${inside.id}'s inside`,
			() => {
				lightsNow();
				clearNow?.();
				if (lights) material.setFloat('clock', (performance.now() / 1000) % 600);
				const camera = scene.activeCamera;
				if (!camera) return;
				eye.copyFrom(camera.globalPosition);
				material.setVector3('eye', eye);
				panes?.setVector3('eye', eye);
			},
			() => {
				scene.onBeforeRenderObservable.remove(follow);
				for (const m of meshes) m.setEnabled(false);
			}
		)
	);
	const furniture = furnish
		? (office ?? furnishView(scene, pieces, look, day))
		: { ready: Promise.resolve(), dispose() {} };
	for (const m of meshes) m.setEnabled(true);
	const triangles = meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
	return {
		meshes,
		stats: { triangles, meshes: meshes.length },
		furnitureStats: () => office?.stats() ?? { drawCalls: 0, triangles: 0 },
		furnished: furniture.ready,
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			furniture.dispose();
			for (const m of meshes) {
				m.material?.dispose();
				m.dispose();
			}
			if (!solid) material.dispose();
			day?.dispose();
		}
	};
}
