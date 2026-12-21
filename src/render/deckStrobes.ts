/**
 * Amber-green runway guide strobes flanking the Prometheus catapult lane (#2142).
 *
 * One additive quad-strip mesh (18 pairs = 36 quads = 72 triangles, 1 draw call,
 * no shadows, hidden inside Macross City) at `PROMETHEUS_DECK.top + 0.08`, driven
 * by `run.intro.phase` and `run.intro.phaseMs`:
 * - `title` / `deck`: slow rhythmic bow-ward wave
 * - `launch`: rapid chase ripple ahead of the nose
 * - `flight` / `null` (or `prefers-reduced-motion`): steady dim markers
 */
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { PROMETHEUS_DECK, type IntroPhase } from '../core/intro/launch';
import { coplanar } from './coplanar';
import { WORLD_GROUP } from './groups';

/**
 * The look, in one place (#2142; standard since #2250). Spacing and the pulse
 * rhythm per phase are named here; a look can be passed to `deckStrobeUniforms`
 * / `createDeckStrobes` (tests do). Metres, seconds, normalized lane units
 * (0 = island, 1 = bow).
 */
export interface DeckStrobeLook {
	/** Port/starboard strobe pairs along the launch lane (18 pairs = 72 tris). */
	readonly pairs: number;
	/** Lateral half-width flanking the catapult centerline. */
	readonly laneHalfWidth: number;
	/** Each marker's half-size along X (runway) and Z (lateral). */
	readonly markerHalfX: number;
	readonly markerHalfZ: number;
	/** The slow bow-ward wave on the title and the deck. */
	readonly deck: DeckStrobePulse;
	/** The rapid chase ripple ahead of the nose at launch. */
	readonly launch: DeckStrobePulse;
	/** Steady dim markers once airborne, or with reduced motion. */
	readonly steadyBase: number;
}

/** One phase's rhythm: the wave front runs `rate` lane-lengths a second, repeating every `cycle`. */
export interface DeckStrobePulse {
	readonly rate: number;
	/** Wrap length in lane units: the pulse interval is `cycle / rate` seconds. */
	readonly cycle: number;
	/** Where the front starts (slightly behind the island). */
	readonly lead: number;
	readonly waveWidth: number;
	readonly pulse: number;
	readonly base: number;
}

// Moderate spacing, David's verdict on card #2269 (#2339): 25 % less space
// between pairs and 25 % less time between pulses (the wave rates run 1 / 0.75
// faster than the first look's 0.55 and 2.1). The first look laid 16 pairs over
// 1,215 m (76 m apart); Moderate is ~57 m apart, so the lane, which now ends
// where the level deck does (`deckEndX`, 1,000 m from the island), holds 18.
export const DECK_STROBE_LOOK: DeckStrobeLook = {
	pairs: 18,
	laneHalfWidth: 14,
	markerHalfX: 2.4,
	markerHalfZ: 1.1,
	// ~2.5 s per sweep.
	deck: { rate: 0.7333, cycle: 1.4, lead: 0.2, waveWidth: 0.22, pulse: 0.85, base: 0.18 },
	// ~0.6 s per sweep.
	launch: { rate: 2.8, cycle: 1.25, lead: 0.12, waveWidth: 0.14, pulse: 1.0, base: 0.22 },
	steadyBase: 0.3
};

/** Number of port/starboard strobe pairs along the launch lane in the shipped look. */
export const STROBE_PAIRS = DECK_STROBE_LOOK.pairs;

/** Height above the deck surface to avoid z-fighting on the carrier proxy. */
const DECK_OFFSET_Y = 0.08;

export interface DeckStrobeUniforms {
	/** Normalized wave front position along the lane (0 = island, 1 = bow). */
	readonly wavePos: number;
	/** Half-width of the glowing pulse in normalized lane units. */
	readonly waveWidth: number;
	/** Peak additive pulse amplitude (0 when steady). */
	readonly pulse: number;
	/** Steady baseline brightness (0..1). */
	readonly base: number;
}

/**
 * Computes the shader uniforms for the current intro phase and elapsed phase time.
 * Respects `prefers-reduced-motion` by returning steady dim markers with no chase flash.
 */
export function deckStrobeUniforms(
	phase: IntroPhase | null,
	phaseMs: number,
	reducedMotion: boolean,
	look: DeckStrobeLook = DECK_STROBE_LOOK
): DeckStrobeUniforms {
	if (reducedMotion || phase === null || phase === 'flight') return steadyUniforms(look);
	// 'title' or 'deck' run the slow wave; 'launch' the rapid chase.
	const p = phase === 'launch' ? look.launch : look.deck;
	const sec = Math.max(0, phaseMs) / 1000;
	return {
		wavePos: ((sec * p.rate) % p.cycle) - p.lead,
		waveWidth: p.waveWidth,
		pulse: p.pulse,
		base: p.base
	};
}

function steadyUniforms(look: DeckStrobeLook): DeckStrobeUniforms {
	return { wavePos: -1, waveWidth: 0.2, pulse: 0, base: look.steadyBase };
}

const vertexSource = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
uniform mat4 worldViewProjection;
varying vec2 vUv;
varying float vLane;
void main() {
	vUv = uv;
	vLane = uv2.x;
	gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const fragmentSource = /* glsl */ `
precision highp float;
uniform float wavePos;
uniform float waveWidth;
uniform float pulse;
uniform float base;
varying vec2 vUv;
varying float vLane;
void main() {
	// Soft elliptical glow inside each deck marker quad.
	vec2 d = (vUv - 0.5) * 2.0;
	float r2 = dot(d, d);
	if (r2 > 1.0) discard;
	float shape = pow(1.0 - r2, 1.6);

	// Forward-running wave along the lane (island = 0 -> bow = 1).
	float dist = abs(vLane - wavePos);
	float crest = pulse * smoothstep(waveWidth, 0.0, dist);

	// Amber at rest, shifting to phosphor-green at the chase crest.
	vec3 amber = vec3(1.0, 0.72, 0.18);
	vec3 phosphor = vec3(0.35, 1.0, 0.58);
	float energy = base + crest;
	vec3 col = mix(amber, phosphor, clamp(crest * 1.15, 0.0, 1.0)) * energy;

	gl_FragColor = vec4(col * shape, shape * clamp(energy, 0.0, 1.0));
}`;

/** One strobe marker's footprint on the deck (world metres, flat quad). */
export interface DeckStrobeMarker {
	readonly cx: number;
	readonly minX: number;
	readonly maxX: number;
	readonly minZ: number;
	readonly maxZ: number;
}

/** The strobe lane along X: from the island's forward face to where the level deck ends. */
export const STROBE_LANE = {
	startX: PROMETHEUS_DECK.islandX,
	endX: PROMETHEUS_DECK.deckEndX
} as const;

/**
 * Whether a marker lies wholly on the visible Prometheus deck (#2339): between
 * the island's face and the level deck's forward end (`deckEndX`, not the bow
 * tip, which lies below the deck past it), and between its side edges.
 */
export function onPrometheusDeck(m: DeckStrobeMarker): boolean {
	return (
		m.minX >= PROMETHEUS_DECK.islandX &&
		m.maxX <= PROMETHEUS_DECK.deckEndX &&
		m.minZ >= PROMETHEUS_DECK.portZ &&
		m.maxZ <= PROMETHEUS_DECK.starboardZ
	);
}

/**
 * Where every strobe sits, derived from the Prometheus deck (#2339): the pairs
 * are spread evenly along `STROBE_LANE`, each half a spacing in from its ends,
 * and the port/starboard rows flank the centerline but are pulled in to the
 * deck's side edges if a wider look would put them past it. A marker that
 * would still not fit wholly on the deck is dropped, never drawn off it.
 */
export function deckStrobeMarkers(look: DeckStrobeLook = DECK_STROBE_LOOK): DeckStrobeMarker[] {
	const spanX = STROBE_LANE.endX - STROBE_LANE.startX;
	const reachZ = Math.min(
		look.laneHalfWidth,
		PROMETHEUS_DECK.z - PROMETHEUS_DECK.portZ - look.markerHalfZ,
		PROMETHEUS_DECK.starboardZ - PROMETHEUS_DECK.z - look.markerHalfZ
	);
	const markers: DeckStrobeMarker[] = [];
	for (let i = 0; i < look.pairs; i++) {
		const cx = STROBE_LANE.startX + ((i + 0.5) / look.pairs) * spanX;
		for (const side of [-reachZ, reachZ]) {
			const cz = PROMETHEUS_DECK.z + side;
			const m = {
				cx,
				minX: cx - look.markerHalfX,
				maxX: cx + look.markerHalfX,
				minZ: cz - look.markerHalfZ,
				maxZ: cz + look.markerHalfZ
			};
			if (onPrometheusDeck(m)) markers.push(m);
		}
	}
	return markers;
}

export interface DeckStrobesView {
	readonly mesh: Mesh;
	update(phase: IntroPhase | null, phaseMs: number): void;
	dispose(): void;
}

/**
 * Builds the single-draw-call additive quad-strip mesh flanking the Prometheus
 * catapult lane (`STROBE_LANE`: the island to the level deck's end).
 */
export function createDeckStrobes(
	scene: Scene,
	reducedMotion: boolean,
	look: DeckStrobeLook = DECK_STROBE_LOOK
): DeckStrobesView {
	const positions: number[] = [];
	const uvs: number[] = [];
	const uvs2: number[] = [];
	const indices: number[] = [];

	const y = PROMETHEUS_DECK.top + DECK_OFFSET_Y;
	const startX = STROBE_LANE.startX;
	const spanX = STROBE_LANE.endX - STROBE_LANE.startX;

	let vert = 0;
	for (const m of deckStrobeMarkers(look)) {
		positions.push(m.minX, y, m.minZ, m.maxX, y, m.minZ, m.maxX, y, m.maxZ, m.minX, y, m.maxZ);
		const lane = (m.cx - startX) / spanX;
		uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
		uvs2.push(lane, 0, lane, 0, lane, 0, lane, 0);
		indices.push(vert, vert + 1, vert + 2, vert, vert + 2, vert + 3);
		vert += 4;
	}

	const mesh = new Mesh('deck strobes', scene);
	const data = new VertexData();
	data.positions = positions;
	data.uvs = uvs;
	data.uvs2 = uvs2;
	data.indices = indices;
	data.applyToMesh(mesh);

	const material = new ShaderMaterial(
		'deck strobes',
		scene,
		{ vertexSource, fragmentSource },
		{
			attributes: ['position', 'uv', 'uv2'],
			uniforms: ['worldViewProjection', 'wavePos', 'waveWidth', 'pulse', 'base'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ADD;
	material.disableDepthWrite = true;
	// On the deck, 0.08 m up: the coplanar rule pulls it over the deck (#2276).
	coplanar(material, 'deckStrobe');
	material.backFaceCulling = false;

	mesh.material = material;
	mesh.isPickable = false;
	mesh.receiveShadows = false;
	mesh.renderingGroupId = WORLD_GROUP;

	const apply = (u: DeckStrobeUniforms) => {
		material.setFloat('wavePos', u.wavePos);
		material.setFloat('waveWidth', u.waveWidth);
		material.setFloat('pulse', u.pulse);
		material.setFloat('base', u.base);
	};
	apply(steadyUniforms(look));

	return {
		mesh,
		update(phase, phaseMs) {
			apply(deckStrobeUniforms(phase, phaseMs, reducedMotion, look));
		},
		dispose() {
			mesh.dispose(false, true);
		}
	};
}
