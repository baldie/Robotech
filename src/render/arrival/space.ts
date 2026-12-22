// Space through the doors (#834): what shows in the doors high on the end wall
// (#594) and in every hole a raid blasts, instead of a black void. A small
// diorama of outside the ship: the deep blue-black of space, its stars, the
// distant battle flashing and its beams crossing, and a sliver of torn hull
// plating along the foot of the opening, the reverse of the city seen through
// the hull's breach from space (#195, #301).
//
// Drawn on a closed box behind the opening, `DIORAMA.depth` deep (#1398,
// core/arrival/diorama), the hold's wall cut out in its mouth: the fighter
// and every wave fly in out of real distance, never through a backdrop's
// face. The shader looks out along the eye's ray, so space stays at
// infinity whatever face of the box a pixel lies on, and the hull's sliver,
// a plane a way behind the opening, slides against it.
//
// Standard (it replaces a black void); `?doorspace=off` is the kill switch.
// Taste call (taste:colour-lighting): the look is a guess, not yet seen by David.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CeilingBreach } from '../../core/arrival/arrival';
import { diorama, dioramaCorners } from '../../core/arrival/diorama';
import { SPACE } from '../sky/backdrop';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { HAZE_GLSL, HAZE_UNIFORMS, setHaze } from '../city/haze';

/** The hull's sliver: a plane this far out behind the opening, metres. */
const HULL_DEPTH = 55;

const vertex = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
varying vec3 vWorld;
void main() {
	vWorld = position;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform vec3 eye;
uniform vec3 centre;
uniform vec3 axisU;
uniform vec3 axisV;
uniform vec3 inward;
uniform vec2 halfSize;
uniform float time;
uniform float pixelAngle;
uniform float seed;
uniform vec3 space;
${HAZE_GLSL}

float hash(vec3 p) {
	p = fract((p + seed * 0.1373) * vec3(0.1031, 0.1030, 0.0973));
	p += dot(p, p.yzx + 33.33);
	return fract((p.x + p.y) * p.z);
}
vec3 hash3(vec3 p) {
	return vec3(hash(p), hash(p + 19.19), hash(p + 47.47));
}
// Stars on a lattice of directions: one at most a cell, held to a pixel or so.
vec3 stars(vec3 d, float scale, float share) {
	vec3 p = d * scale;
	vec3 cell = floor(p);
	if (hash(cell + 3.1) > share) return vec3(0.0);
	// Kept off the cell's walls, so no star is cut by its neighbour's.
	vec3 at = cell + 0.25 + 0.5 * hash3(cell);
	float r = max(0.05, pixelAngle * scale * 1.2);
	float k = exp(-dot(p - at, p - at) / (r * r));
	float b = 0.35 + 0.65 * hash(cell + 7.7);
	vec3 tint = mix(vec3(1.0, 0.86, 0.7), vec3(0.75, 0.85, 1.0), hash(cell + 11.3));
	return tint * b * k;
}
float glow(vec3 d, vec3 at, float size) {
	float a = acos(clamp(dot(d, normalize(at)), -1.0, 1.0));
	return exp(-(a * a) / (size * size));
}
float beam(vec3 d, vec3 a, vec3 b, float t, float width) {
	// A short bolt sliding from a to b: distance from the ray to the segment, by angle.
	vec3 head = normalize(mix(a, b, t));
	vec3 tail = normalize(mix(a, b, max(0.0, t - 0.18)));
	vec3 n = normalize(cross(head, tail));
	float off = abs(dot(d, n));
	float inSpan = step(0.0, dot(d - tail, head - tail)) * step(0.0, dot(d - head, tail - head));
	return exp(-(off * off) / (width * width)) * inSpan;
}
void main() {
	vec3 d = normalize(vWorld - eye);
	vec3 out_ = -inward;
	// Space: deep blue-black, a faint haze toward the battle below the opening's line.
	vec3 col = space * 0.85;
	float toward = pow(max(0.0, dot(d, normalize(out_ - axisV * 0.25))), 6.0);
	col += vec3(0.05, 0.06, 0.11) * toward;
	col += stars(d, 140.0, 0.035);
	col += stars(d, 320.0, 0.012) * 0.6;
	// The distant battle: flashes off out there, each on its own beat.
	for (int i = 0; i < 6; i++) {
		float fi = float(i);
		vec3 at = out_ + axisU * (sin(fi * 2.3 + seed) * 0.45) + axisV * (cos(fi * 1.7) * 0.22 - 0.05);
		float beat = fract(time * (0.13 + 0.05 * fi) + fi * 0.37);
		float flare = exp(-beat * 9.0) * step(0.0, beat);
		vec3 hot = mix(vec3(1.0, 0.55, 0.2), vec3(1.0, 0.95, 0.85), fract(fi * 0.61));
		col += hot * flare * glow(d, at, 0.012 + 0.03 * flare) * 1.6;
		col += hot * flare * glow(d, at, 0.09) * 0.12;
	}
	// ...and its beams crossing.
	for (int i = 0; i < 3; i++) {
		float fi = float(i);
		vec3 a = out_ + axisU * (-0.6 + fi * 0.4) + axisV * (0.25 - fi * 0.15);
		vec3 b = out_ + axisU * (0.5 - fi * 0.3) + axisV * (-0.2 + fi * 0.1);
		float t = fract(time * (0.21 + fi * 0.07) + fi * 0.41) * 1.6;
		vec3 c = fi == 1.0 ? vec3(1.0, 0.45, 0.35) : vec3(0.55, 0.85, 1.0);
		col += c * beam(d, a, b, t, 0.0035) * 1.4;
	}
	// The torn hull's sliver along the foot: a plane out behind the opening.
	float facing = dot(d, out_);
	if (facing > 1e-3) {
		float s = (${HULL_DEPTH.toFixed(1)} - dot(vWorld - centre, out_)) / facing;
		vec3 p = vWorld + d * s - centre;
		float u = dot(p, axisU) / halfSize.x;
		float v = dot(p, axisV) / halfSize.y;
		float rag = 0.12 * sin(u * 9.0 + seed) + 0.07 * sin(u * 23.0 + 1.3) + 0.05 * sin(u * 51.0);
		float edge = -0.9 + 0.35 * (0.5 + 0.5 * sin(u * 1.7 + 0.4)) + rag;
		if (v < edge) {
			float panel = step(0.94, fract(u * 4.0)) + step(0.94, fract(v * 3.0));
			vec3 plate = vec3(0.16, 0.18, 0.22) * (0.75 + 0.25 * fract(sin(floor(u * 4.0) * 12.9) * 43.7));
			plate *= 1.0 - 0.35 * clamp(panel, 0.0, 1.0);
			// Lit from above by the battle, and hot along the torn edge.
			plate += vec3(1.0, 0.45, 0.12) * smoothstep(edge - 0.05, edge, v) * 0.8;
			col = plate;
		}
	}
	// Hazed as the wall around the opening is (#1134), at the opening and not
	// the box's far faces: a far hole is a faint dark patch.
	float mouth = facing > 1e-3 ? dot(centre - eye, out_) / facing : length(vWorld - eye);
	gl_FragColor = vec4(cityHaze(col, clamp(mouth, 0.0, length(vWorld - eye))), 1.0);
}`;

/**
 * The diorama behind a wall's opening (#1398): a box `DIORAMA.depth` deep
 * behind `breach`, its mouth the doorway inside the doors' frame (`framed`)
 * or a raid's whole hole, `seed` setting each opening's sky apart.
 */
export function spaceDiorama(
	scene: Scene,
	name: string,
	breach: CeilingBreach,
	framed: boolean,
	seed = 0
): Mesh {
	const box = diorama(breach, framed);
	const v3 = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
	const centre = v3(box.centre);
	const mesh = new Mesh(name, scene);
	// Space through the hold's doorway: the far scenery (#1650).
	noShadow([mesh], 'sky');
	const data = new VertexData();
	data.positions = dioramaCorners(box).flatMap((c) => [c.x, c.y, c.z]);
	// Its four sides and far end; the mouth (0-3) is open.
	data.indices = [
		[0, 1, 5, 4],
		[1, 2, 6, 5],
		[2, 3, 7, 6],
		[3, 0, 4, 7],
		[4, 5, 6, 7]
	].flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
	data.applyToMesh(mesh, false);
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: vertex, fragmentSource: fragment },
		{
			attributes: ['position'],
			uniforms: [
				'viewProjection',
				'eye',
				'centre',
				'axisU',
				'axisV',
				'inward',
				'halfSize',
				'time',
				'pixelAngle',
				'seed',
				'space',
				...HAZE_UNIFORMS
			]
		}
	);
	// Seen from inside: the hold looks into the box through its mouth.
	material.backFaceCulling = false;
	material.setVector3('centre', centre);
	material.setVector3('axisU', v3(box.across));
	material.setVector3('axisV', v3(box.up));
	material.setVector3('inward', v3(box.inward));
	material.setVector2('halfSize', new Vector2(box.u, box.v));
	material.setFloat('seed', seed);
	material.setVector3('space', new Vector3(SPACE[0], SPACE[1], SPACE[2]));
	setHaze(material);
	// The battle's clock: the engine's frame delta (render/frameClock), once a frame.
	let time = 0;
	const tick = scene.onBeforeRenderObservable.add(() => {
		time += scene.getEngine().getDeltaTime() / 1000;
	});
	mesh.onDisposeObservable.add(() => scene.onBeforeRenderObservable.remove(tick));
	material.onBindObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		material.setVector3('eye', camera.globalPosition);
		material.setFloat('time', time);
		const height = scene.getEngine().getRenderHeight() || 800;
		material.setFloat('pixelAngle', (camera.fov || 0.8) / height);
	});
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	return mesh;
}
