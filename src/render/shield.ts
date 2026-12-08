/**
 * The graze shield's bubble (#190): a shell around the fighter that lights on
 * a graze, flares at the contact and fades once the scrape ends. When it
 * lights comes from src/core/collision/shield.ts; this only draws it.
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
import { defaultGrazeTuning, type Contact } from '../core/collision/graze';
import {
	createShield,
	shieldLook,
	touchShield,
	type ShieldHit,
	type ShieldLook,
	type ShieldStyle,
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

const fragment = /* glsl */ `
precision highp float;
uniform vec3 eye;
uniform vec3 toward;
uniform float shell;
uniform float flare;
uniform vec3 tint;
uniform vec3 hot;
uniform float banded;
uniform vec2 spotAt; // from, peak: see spotWindow
varying vec3 vNormal;
varying vec3 vPosition;
// Flat bands, as a cel shader steps its light.
float bands(float x, float n) {
	if (banded < 0.5) return clamp(x, 0.0, 1.0);
	return floor(clamp(x, 0.0, 0.999) * n + 0.5) / n;
}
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
	/** Every graze contact; returns the hit when one fires (sound it). */
	contact(contact: Contact): ShieldHit | null;
	/**
	 * Draws the contacts since the last frame, places the bubble on the
	 * fighter, then advances it `dtMs`. Returns what it drew.
	 */
	frame(position: Vec3, dtMs: number): ShieldLook;
	reset(): void;
}

/** The colours: a cool blue shell, white-hot where it was hit. */
const TINT = new Color3(0.3, 0.7, 1);
const HOT = new Color3(0.85, 0.95, 1);

export function createShieldBubble(
	scene: Scene,
	tuning: ShieldTuning,
	grazeRadius: number,
	style: ShieldStyle = 'banded'
): ShieldBubble {
	let shield = createShield();
	let clock = 0;
	const mesh = CreateSphere(
		'Graze shield',
		{ diameter: 2 * shieldRadius(grazeRadius), segments: 24 },
		scene
	);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.receiveShadows = false;
	mesh.setEnabled(false);
	const material = new ShaderMaterial(
		'Graze shield',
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
				'banded',
				'spotAt'
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ONEONE;
	// Both faces: a hit on the far side shows through, behind the fighter.
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	material.setColor3('tint', TINT);
	material.setColor3('hot', HOT);
	material.setFloat('banded', style === 'banded' ? 1 : 0);
	const spot = spotWindow(grazeRadius);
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
		contact(contact) {
			const touched = touchShield(shield, contact, clock, tuning);
			shield = touched.shield;
			return touched.hit;
		},
		frame(position, dtMs) {
			// Drawn at the clock the frame's contacts were stamped with, so a
			// hit shows at full flare on its first frame (#232 review).
			const look = shieldLook(shield, clock, tuning);
			clock += dtMs;
			const lit = look.shell > DARK || look.flare > DARK;
			mesh.setEnabled(lit);
			if (!lit) return look;
			mesh.position.set(position.x, position.y, position.z);
			toward.set(look.direction.x, look.direction.y, look.direction.z);
			material.setVector3('toward', toward);
			material.setFloat('shell', look.shell);
			material.setFloat('flare', look.flare);
			return look;
		},
		reset() {
			shield = createShield();
			mesh.setEnabled(false);
		}
	};
}
