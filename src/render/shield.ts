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
import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Scene } from '@babylonjs/core/scene';
import type { Contact } from '../core/collision/graze';
import {
	createShield,
	shieldLook,
	touchShield,
	type ShieldHit,
	type ShieldStyle,
	type ShieldTuning
} from '../core/collision/shield';
import type { Vec3 } from '../core/math';
import { WORLD_GROUP } from './groups';

/**
 * The bubble's radius, metres: the collision sphere (7 m, core/collision/graze)
 * plus room for the VF-1's 14.8 m span, so it wraps the whole fighter.
 */
export const SHIELD_RADIUS = 8.5;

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
	// The contact: a hot core and a wider ring around it, on the side that hit.
	float facing = dot(n, toward);
	float spot = smoothstep(0.55, 1.0, facing);
	float ring = smoothstep(0.25, 0.6, facing) * (1.0 - smoothstep(0.6, 0.85, facing));
	float k = shell * bands(rim, 4.0) + flare * (bands(spot, 3.0) * 1.25 + ring * 0.4);
	if (k <= 0.003) discard;
	vec3 colour = mix(tint, hot, clamp(flare * spot * 1.4, 0.0, 1.0));
	gl_FragColor = vec4(colour * k, 1.0);
}`;

export interface ShieldBubble {
	/** Every graze contact; returns the hit when one fires (sound it). */
	contact(contact: Contact): ShieldHit | null;
	/** Advances the bubble a display frame and places it on the fighter. */
	frame(position: Vec3, dtMs: number): void;
	reset(): void;
}

/** The colours: a cool blue shell, white-hot where it was hit. */
const TINT = new Color3(0.3, 0.7, 1);
const HOT = new Color3(0.85, 0.95, 1);

export function createShieldBubble(
	scene: Scene,
	tuning: ShieldTuning,
	style: ShieldStyle = 'banded'
): ShieldBubble {
	let shield = createShield();
	let clock = 0;
	const mesh = CreateSphere('Graze shield', { diameter: 2 * SHIELD_RADIUS, segments: 24 }, scene);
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
				'banded'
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
			clock += dtMs;
			const look = shieldLook(shield, clock, tuning);
			const lit = look.shell > DARK || look.flare > DARK;
			mesh.setEnabled(lit);
			if (!lit) return;
			mesh.position.set(position.x, position.y, position.z);
			toward.set(look.direction.x, look.direction.y, look.direction.z);
			material.setVector3('toward', toward);
			material.setFloat('shell', look.shell);
			material.setFloat('flare', look.flare);
		},
		reset() {
			shield = createShield();
			mesh.setEnabled(false);
		}
	};
}
