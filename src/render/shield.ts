/**
 * The graze shield's bubble (#190): a shell around the fighter that lights on
 * a graze, flares at the contact and fades once the scrape ends. It also
 * shows the player's health (#227): fainter as it drains, flickering when
 * low, dark when down. The state is the run's (core/run.ts, from
 * core/collision/shield.ts); this only draws it.
 *
 * Drawn like the plumes (exhaust/index.ts): additive, no depth write, never a
 * shadow caster, outside the scene's image processing. Its brightness is cut
 * into a few flat bands rather than a smooth ramp, so it reads as a drawn
 * energy shell, and its middle stays clear: the chase camera looks at the
 * fighter through it, and only the rim and the contact are bright.
 */
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../core/collision/graze';
import {
	shieldLook,
	shieldTint,
	type ShieldLook,
	type ShieldState,
	type ShieldTint,
	type ShieldTuning
} from '../core/collision/shield';
import type { Vec3 } from '../core/math';
import { WORLD_GROUP } from './groups';

/** Half the VF-1's 14.8 m span, metres. */
const HALF_SPAN = 7.4;
/** How far the bubble stands off the larger of the collision sphere and the wings, metres. */
const CLEARANCE = 1.1;

/**
 * The bubble's radius for a collision sphere of `grazeRadius` metres
 * (core/collision/graze GrazeTuning.radius): just outside it and the wing
 * tips, so it wraps the whole fighter and follows the sphere if it is retuned.
 */
export function shieldRadius(grazeRadius: number): number {
	return Math.max(grazeRadius, HALF_SPAN) + CLEARANCE;
}

/** The bubble at the default collision sphere: 8.5 m. */
export const SHIELD_RADIUS = shieldRadius(defaultGrazeTuning.radius);

/**
 * Where on the bubble the flare's hot core sits, as `facing` (the cosine from
 * the contact direction). The graze holds the craft `grazeRadius` off the
 * hull, so bubble fragments past `plane` are behind it and never drawn (#232
 * review). The core rises from `from` to full at `peak`, just short of the
 * hull, so it reads as the shell pressed against the surface.
 */
export function spotWindow(grazeRadius: number): { from: number; peak: number; plane: number } {
	const plane = grazeRadius / shieldRadius(grazeRadius);
	const peak = plane - 0.04;
	return { from: Math.max(0.35, plane - 0.2), peak, plane };
}

/** Below this the bubble is invisible, so it is not drawn. */
const DARK = 0.004;

const vertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vNormal;
varying vec3 vPosition;
void main() {
	vec4 p = world * vec4(position, 1.0);
	vPosition = p.xyz;
	vNormal = normalize(mat3(world) * normal);
	gl_Position = viewProjection * p;
}`;

/** Flat bands, as a cel shader steps its light: the shield's, and the SDF-1's barrier's (#265). */
export const BANDS_GLSL = /* glsl */ `
float bands(float x, float n) {
	return floor(clamp(x, 0.0, 0.999) * n + 0.5) / n;
}`;

const fragment = /* glsl */ `
precision highp float;
uniform vec3 eye;
uniform vec3 toward;
uniform float shell;
uniform float flare;
uniform vec3 tint;
uniform vec3 hot;
uniform vec2 spotAt; // from, peak: see spotWindow
varying vec3 vNormal;
varying vec3 vPosition;
${BANDS_GLSL}
void main() {
	vec3 n = normalize(vNormal);
	vec3 v = normalize(eye - vPosition);
	// Bright at the silhouette, clear in the middle: the fighter stays in view.
	float rim = pow(1.0 - abs(dot(n, v)), 2.5);
	// The contact: a hot core up against the hull and a wider ring around it.
	float facing = dot(n, toward);
	float spot = smoothstep(spotAt.x, spotAt.y, facing);
	float ring = smoothstep(spotAt.x - 0.3, spotAt.x, facing) * (1.0 - spot);
	float k = shell * bands(rim, 4.0) + flare * (bands(spot, 3.0) * 1.25 + ring * 0.4);
	if (k <= 0.003) discard;
	vec3 colour = mix(tint, hot, clamp(flare * spot * 1.4, 0.0, 1.0));
	gl_FragColor = vec4(colour * k, 1.0);
}`;

export interface ShieldBubble {
	/**
	 * Draws the run's shield as it is at `atMs` (the run's clock, which its
	 * hits are stamped with, so a hit shows at full flare on its first frame,
	 * #232 review), on the fighter at `position`. Returns what it drew.
	 */
	frame(position: Vec3, shield: ShieldState, atMs: number): ShieldLook;
	/** Hides it until the next frame that lights it. */
	reset(): void;
}

/**
 * The colours by charge (#796, core/collision/shield shieldTint): the shell,
 * and the hot core where it was hit, paler. Blue is the shield's colour since
 * #190; yellow and red are a ui guess, not yet seen by David. Additive, so
 * each reads as light on the fighter, never as paint.
 */
export const SHIELD_TINTS: Readonly<
	Record<ShieldTint, { readonly tint: readonly number[]; readonly hot: readonly number[] }>
> = {
	blue: { tint: [0.3, 0.7, 1], hot: [0.85, 0.95, 1] },
	yellow: { tint: [1, 0.78, 0.12], hot: [1, 0.96, 0.75] },
	red: { tint: [1, 0.16, 0.1], hot: [1, 0.72, 0.6] }
};

export interface ShieldBubbleOptions {
	/** Colour it by charge (#796); false (`?shieldtint=off`), always blue. */
	readonly tinted?: boolean;
	/** The bubble's radius, metres: by default the fighter's (shieldRadius). */
	readonly radius?: number;
	/** Where the flare's core sits (spotWindow): by default the fighter's on its graze. */
	readonly spot?: { readonly from: number; readonly peak: number };
	/** The mesh's name. */
	readonly name?: string;
}

export function createShieldBubble(
	scene: Scene,
	tuning: ShieldTuning,
	grazeRadius: number,
	options: ShieldBubbleOptions = {}
): ShieldBubble {
	const name = options.name ?? 'Graze shield';
	const tinted = options.tinted ?? true;
	const mesh = CreateSphere(
		name,
		{ diameter: 2 * (options.radius ?? shieldRadius(grazeRadius)), segments: 24 },
		scene
	);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.receiveShadows = false;
	mesh.setEnabled(false);
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: vertex, fragmentSource: fragment },
		{
			attributes: ['position', 'normal'],
			uniforms: [
				'world',
				'viewProjection',
				'eye',
				'toward',
				'shell',
				'flare',
				'tint',
				'hot',
				'spotAt'
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ONEONE;
	// Both faces: a hit on the far side shows through, behind the fighter.
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const colours = Object.fromEntries(
		Object.entries(SHIELD_TINTS).map(([band, c]) => [
			band,
			{ tint: Color3.FromArray(c.tint as number[]), hot: Color3.FromArray(c.hot as number[]) }
		])
	) as Record<ShieldTint, { tint: Color3; hot: Color3 }>;
	let shown: ShieldTint | null = null;
	const paint = (band: ShieldTint) => {
		if (band === shown) return;
		shown = band;
		material.setColor3('tint', colours[band].tint);
		material.setColor3('hot', colours[band].hot);
	};
	paint('blue');
	const spot = options.spot ?? spotWindow(grazeRadius);
	material.setVector2('spotAt', new Vector2(spot.from, spot.peak));
	mesh.material = material;
	const toward = new Vector3(0, 0, 1);
	scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (camera && mesh.isEnabled()) material.setVector3('eye', camera.globalPosition);
	});
	// Compile once the first frame is out, so the first hit does not stall on it.
	scene.onAfterRenderObservable.addOnce(() => {
		void material.forceCompilationAsync(mesh).catch(() => undefined);
	});

	return {
		frame(position, shield, atMs) {
			const look = shieldLook(shield, atMs, tuning);
			const lit = look.shell > DARK || look.flare > DARK;
			mesh.setEnabled(lit);
			if (!lit) return look;
			mesh.position.set(position.x, position.y, position.z);
			toward.set(look.direction.x, look.direction.y, look.direction.z);
			material.setVector3('toward', toward);
			material.setFloat('shell', look.shell);
			material.setFloat('flare', look.flare);
			if (tinted) paint(shieldTint(look.charge));
			return look;
		},
		reset() {
			mesh.setEnabled(false);
		}
	};
}
