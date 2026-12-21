/**
 * Amber-green runway guide strobes flanking the Prometheus catapult lane (#2142).
 *
 * One additive quad-strip mesh (16 pairs = 32 quads = 64 triangles, 1 draw call,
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

/** Number of port/starboard strobe pairs along the launch lane (16 pairs = 64 tris < 100). */
export const STROBE_PAIRS = 16;

/** Height above the deck surface to avoid z-fighting on the carrier proxy. */
const DECK_OFFSET_Y = 0.08;
/** Lateral half-width flanking the catapult centerline (metres). */
const LANE_HALF_WIDTH = 14;
/** Each strobe marker's dimensions along X (runway) and Z (lateral), metres. */
const MARKER_HALF_X = 2.4;
const MARKER_HALF_Z = 1.1;

/**
 * `?deckstrobes=on` enables the Prometheus runway guide strobes (#2142, `view`).
 * Off by default until promoted out of Experimental.
 */
export function pickDeckStrobes(search: string): boolean {
	// `view` switch (#2142): visual-only deck markers, no simulation effect.
	const raw = new URLSearchParams(search).get('deckstrobes')?.trim().toLowerCase();
	return raw === 'on';
}

/** Spacing and pulse rhythm of the strobes (#2276, card #2269). */
export type DeckStrobeSpacing = 'current' | 'moderate' | 'dense';

/**
 * Fraction of today's gap (between pairs and between pulses) each spacing keeps:
 * Moderate is 25 % less, Dense is half.
 */
export const STROBE_SPACING_SCALE: Readonly<Record<DeckStrobeSpacing, number>> = {
	current: 1,
	moderate: 0.75,
	dense: 0.5
};

/**
 * `?strobespacing=moderate|dense` (#2276, `view`): the strobe spacing and pulse
 * rhythm for card #2269. Anything else is today's (`current`).
 */
export function pickDeckStrobeSpacing(search: string): DeckStrobeSpacing {
	// `view` switch (#2276): visual-only marker spacing and pulse rhythm.
	const raw = new URLSearchParams(search).get('strobespacing')?.trim().toLowerCase();
	return raw === 'moderate' || raw === 'dense' ? raw : 'current';
}

/** Pairs along the lane for a spacing: the gap between pairs shrinks by its scale. */
export function strobePairsFor(spacing: DeckStrobeSpacing): number {
	return Math.round(STROBE_PAIRS / STROBE_SPACING_SCALE[spacing]);
}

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

const STEADY_UNIFORMS: DeckStrobeUniforms = {
	wavePos: -1,
	waveWidth: 0.2,
	pulse: 0,
	base: 0.3
};

/**
 * Computes the shader uniforms for the current intro phase and elapsed phase time.
 * Respects `prefers-reduced-motion` by returning steady dim markers with no chase flash.
 */
export function deckStrobeUniforms(
	phase: IntroPhase | null,
	phaseMs: number,
	reducedMotion: boolean,
	spacing: DeckStrobeSpacing = 'current'
): DeckStrobeUniforms {
	if (reducedMotion || phase === null || phase === 'flight') {
		return STEADY_UNIFORMS;
	}
	// A shorter pulse interval is the same wave run faster (sim time, #2276).
	const sec = Math.max(0, phaseMs) / 1000 / STROBE_SPACING_SCALE[spacing];
	if (phase === 'launch') {
		// Rapid bow-ward chase ripple (~0.55 s per sweep).
		const cycle = 1.25;
		const wavePos = ((sec * 2.1) % cycle) - 0.12;
		return {
			wavePos,
			waveWidth: 0.14,
			pulse: 1.0,
			base: 0.22
		};
	}
	// 'title' or 'deck': slow rhythmic bow-ward wave (~2.4 s per sweep).
	const cycle = 1.4;
	const wavePos = ((sec * 0.55) % cycle) - 0.2;
	return {
		wavePos,
		waveWidth: 0.22,
		pulse: 0.85,
		base: 0.18
	};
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

export interface DeckStrobesView {
	readonly mesh: Mesh;
	update(phase: IntroPhase | null, phaseMs: number): void;
	dispose(): void;
}

/**
 * Builds the single-draw-call additive quad-strip mesh flanking the Prometheus
 * catapult lane (`PROMETHEUS_DECK.islandX` to `PROMETHEUS_DECK.bowX`).
 */
export function createDeckStrobes(
	scene: Scene,
	reducedMotion: boolean,
	spacing: DeckStrobeSpacing = 'current'
): DeckStrobesView {
	const pairs = strobePairsFor(spacing);
	const positions: number[] = [];
	const uvs: number[] = [];
	const uvs2: number[] = [];
	const indices: number[] = [];

	const y = PROMETHEUS_DECK.top + DECK_OFFSET_Y;
	const startX = PROMETHEUS_DECK.islandX;
	const spanX = PROMETHEUS_DECK.bowX - PROMETHEUS_DECK.islandX;
	const sides = [-LANE_HALF_WIDTH, LANE_HALF_WIDTH] as const;

	let vert = 0;
	for (let i = 0; i < pairs; i++) {
		const lane = (i + 0.5) / pairs;
		const cx = startX + lane * spanX;
		for (const side of sides) {
			const cz = PROMETHEUS_DECK.z + side;
			// Four corners of the flat deck marker quad (facing +Y).
			positions.push(
				cx - MARKER_HALF_X,
				y,
				cz - MARKER_HALF_Z,
				cx + MARKER_HALF_X,
				y,
				cz - MARKER_HALF_Z,
				cx + MARKER_HALF_X,
				y,
				cz + MARKER_HALF_Z,
				cx - MARKER_HALF_X,
				y,
				cz + MARKER_HALF_Z
			);
			uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
			uvs2.push(lane, 0, lane, 0, lane, 0, lane, 0);
			indices.push(vert, vert + 1, vert + 2, vert, vert + 2, vert + 3);
			vert += 4;
		}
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
	apply(STEADY_UNIFORMS);

	return {
		mesh,
		update(phase, phaseMs) {
			apply(deckStrobeUniforms(phase, phaseMs, reducedMotion, spacing));
		},
		dispose() {
			mesh.dispose(false, true);
		}
	};
}
