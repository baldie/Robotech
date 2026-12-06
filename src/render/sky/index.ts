// The space backdrop: point stars that hold a minimum on-screen size so they
// never alias, over an optional painted backdrop. Look chosen by `?stars=`
// (see looks.ts). Everything is generated at load; nothing is downloaded.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Scene } from '@babylonjs/core/scene';
import { BACKDROP_GROUP } from '../groups';
import { bakeCube } from './cube';
import { paintBackdrop, type Backdrop } from './backdrop';
import { pickLook, type SkyLook } from './looks';
import { generateStars, type Starfield } from './starfield';

const STAR_RADIUS = 5000;
// Low-frequency content sampled bilinearly: 64 px reads the same as 128 at a
// quarter of the load-time bake, which runs on the main thread (PR #59 review).
const BACKDROP_TEXELS = 64;
// Four vertices a star, addressed by 16-bit indices: devices without 32-bit
// index support (OES_element_index_uint) still draw the sky (#59 review).
const MAX_STARS = Math.floor(65535 / 4);
// Drawn before every other transparent mesh, so the additive stars never paint
// over an effect that happens to sort behind them (#59 review).
const SKY_ALPHA_INDEX = Number.MIN_SAFE_INTEGER;

const starVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute vec2 corner;
attribute vec2 star;
uniform mat4 worldViewProjection;
uniform vec2 pixel;
varying vec4 vColor;
varying vec2 vPx;
varying vec2 vStar;
void main() {
	vec4 clip = worldViewProjection * vec4(position, 1.0);
	float extent = max(star.x * 3.0, star.y);
	clip.xy += corner * extent * pixel * clip.w;
	gl_Position = clip;
	vPx = corner * extent;
	vStar = star;
	vColor = color;
}`;

const starFragment = /* glsl */ `
precision highp float;
varying vec4 vColor;
varying vec2 vPx;
varying vec2 vStar;
void main() {
	float i = exp(-1.6 * dot(vPx, vPx) / (vStar.x * vStar.x));
	if (vStar.y > 0.0) {
		vec2 a = abs(vPx);
		float sx = exp(-a.y * a.y / 0.45) * max(0.0, 1.0 - a.x / vStar.y);
		float sy = exp(-a.x * a.x / 0.45) * max(0.0, 1.0 - a.y / vStar.y);
		i += (sx * sx + sy * sy) * 0.9;
	}
	gl_FragColor = vec4(vColor.rgb * (vColor.a * i), 1.0);
}`;

const skyVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDirection;
void main() {
	gl_Position = worldViewProjection * vec4(position, 1.0);
	vDirection = position;
}`;

// The dither keeps the dark gradients from banding on 8-bit displays.
const skyFragment = /* glsl */ `
precision highp float;
uniform samplerCube sky;
varying vec3 vDirection;
void main() {
	vec3 c = textureCube(sky, normalize(vDirection)).rgb;
	float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
	gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

/** On-screen radius in pixels, at 800 px of render height. */
export function starRadius(brightness: number): number {
	return 0.9 + 1.9 * brightness * brightness;
}

/** Four-point glint length in pixels, or 0 for none. */
export function glintLength(brightness: number, look: SkyLook): number {
	if (look.glintAbove >= 1 || brightness <= look.glintAbove) return 0;
	return 7 + 16 * ((brightness - look.glintAbove) / (1 - look.glintAbove));
}

function buildStars(scene: Scene, field: Starfield, look: SkyLook): Mesh {
	const n = field.brightness.length;
	if (n > MAX_STARS) throw new Error(`${n} stars overflow 16-bit indices (max ${MAX_STARS})`);
	const positions = new Float32Array(n * 12),
		colors = new Float32Array(n * 16),
		corners = new Float32Array(n * 8),
		stars = new Float32Array(n * 8),
		indices = new Uint16Array(n * 6);
	const quad = [-1, -1, 1, -1, 1, 1, -1, 1];
	for (let i = 0; i < n; i++) {
		const b = field.brightness[i]!;
		const radius = starRadius(b),
			glint = glintLength(b, look),
			intensity = 0.38 + 0.62 * Math.pow(b, 0.9);
		for (let v = 0; v < 4; v++) {
			const k = i * 4 + v;
			for (let c = 0; c < 3; c++) {
				positions[k * 3 + c] = field.directions[i * 3 + c]! * STAR_RADIUS;
				colors[k * 4 + c] = field.colors[i * 3 + c]!;
			}
			colors[k * 4 + 3] = intensity;
			corners[k * 2] = quad[v * 2]!;
			corners[k * 2 + 1] = quad[v * 2 + 1]!;
			stars[k * 2] = radius;
			stars[k * 2 + 1] = glint;
		}
		indices.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
	}
	const mesh = new Mesh('stars', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, false, 3);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 4);
	mesh.setVerticesData('corner', corners, false, 2);
	mesh.setVerticesData('star', stars, false, 2);
	mesh.setIndices(indices);

	const material = new ShaderMaterial(
		'starlight',
		scene,
		{ vertexSource: starVertex, fragmentSource: starFragment },
		{
			attributes: ['position', 'color', 'corner', 'star'],
			uniforms: ['worldViewProjection', 'pixel'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ADD;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const pixel = new Vector2();
	material.onBindObservable.add(() => {
		const engine = scene.getEngine();
		const w = engine.getRenderWidth(),
			h = engine.getRenderHeight();
		// Stars keep their size relative to the screen, never below the 800 px
		// baseline, so high-DPI screens do not shrink them into aliasing.
		const scale = Math.max(1, h / 800);
		material.setVector2('pixel', pixel.set((2 * scale) / w, (2 * scale) / h));
	});
	mesh.material = material;
	mesh.infiniteDistance = true;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.alphaIndex = SKY_ALPHA_INDEX;
	mesh.renderingGroupId = BACKDROP_GROUP;
	mesh.isPickable = false;
	return mesh;
}

function buildBackdrop(scene: Scene, kind: Backdrop): Mesh {
	const texture = bakeCube(scene, paintBackdrop(kind, BACKDROP_TEXELS), BACKDROP_TEXELS);
	const material = new ShaderMaterial(
		'backdrop',
		scene,
		{ vertexSource: skyVertex, fragmentSource: skyFragment },
		{ attributes: ['position'], uniforms: ['worldViewProjection'], samplers: ['sky'] }
	);
	material.setTexture('sky', texture);
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const box = CreateBox('backdrop', { size: STAR_RADIUS * 2.4 }, scene);
	box.material = material;
	box.infiniteDistance = true;
	box.alwaysSelectAsActiveMesh = true;
	box.renderingGroupId = BACKDROP_GROUP;
	box.isPickable = false;
	return box;
}

function currentSearch(): string {
	return (globalThis as { location?: { search?: string } }).location?.search ?? '';
}

/** A fixed celestial sphere follows the camera in translation; banking rotates the star field. */
export function createStars(scene: Scene, look: SkyLook = pickLook(currentSearch())): Mesh {
	if (look.backdrop !== 'none') buildBackdrop(scene, look.backdrop);
	return buildStars(scene, generateStars(look), look);
}
