// The pilot on foot (#222, #421, #649): David's own pilot, made with TRELLIS
// (assets/source/pilot-trellis, rigged by tools/pilot/rig.ts), an original
// generic UN Spacy-style pilot, not a canon character (Canon.md). 1.80 m to
// the top of the helmet, human scale beside a 14 m Battloid. `?pilot=old`
// (core/onfoot/pilotModel) draws #421's instead (assets/source/pilot). On Earth
// they wear CVR-3 armour (#3401, assets/source/earth-pilot), on the same joints.
//
// Loaded once, the first time on foot is built, and drawn in the city's look:
// the props' cel shader (propShader.ts: the city's key light in bands, its
// haze, ink on every crease) with the skin added (pilotGeometry). David's
// pilot is one draw, its texture an atlas; the old one is three, the body
// and `accent` and `squadron` on their own for a player's colours.
// The rig has no clips: core/onfoot/pilotRig poses its joints from the run
// cycle, the crouch, the crouch-walk and the jump, and keeps a foot on the floor.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Matrix, Quaternion, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { FloatArray } from '@babylonjs/core/types';
import '@babylonjs/core/Shaders/ShadersInclude/bonesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/bonesVertex';
import '../gltf';
import {
	PILOT_JOINTS,
	PILOT_REST,
	pilotBody,
	type PilotJoint,
	type WheelSpot
} from '../../core/onfoot/pilotRig';
import type { FootPoses } from '../../core/onfoot/footPoses';
import type { Working } from '../../core/onfoot/handJobs';
import type { Reacting } from '../../core/onfoot/reactions';
import type { PilotModel } from '../../core/onfoot/pilotModel';
import type { TumbleSeen } from '../../core/onfoot/tumble';
import { length, scale, sub, type Quat, type Vec3 } from '../../core/math';
import type { Waist } from './cellView';
import { contactShadow, FOOT_CONTACT } from '../../core/onfoot/shadow';
import { addRemoteCaster, pilotCaster, setPilotCaster, type PilotCaster } from '../casters';
import { coplanar } from '../coplanar';
import { castsAgain, noShadow } from '../shadowPolicy';
import { GAME_VARIANT, PILOT_FILE, PILOT_MODELS, variantRoot } from '../gameAssets';
import { WORLD_GROUP } from '../groups';
import type { CityLook } from './looks';
import {
	blasterPrimitives,
	GALLANT_MUZZLE,
	inHand,
	loadGallant,
	type GunFile
} from './blasterModel';
import {
	pilotParts,
	toDisplay,
	type PilotPart,
	type PilotPrimitive,
	type PilotSlot
} from './pilotGeometry';
import { PROP_BANDS } from './kitView';
import { dayToneAt } from './daylightView';
import { lampUniform, PILOT_LAMPS, PILOT_LIGHT_UNIFORMS, pilotFragment } from './pilotLight';
import { rigOf } from './shadowRig';
import { SHADOW_SAMPLERS, SHADOW_UNIFORMS } from './shadowShader';
import { coverMaterial, coverOptions } from './cover';
import { pilotLivery } from './pilotLivery';
import { EARTH_HELMET_ATTR, earthHelmetParts } from './earthHelmet';
import { bootedLegs, WALK_HELD } from './bootWalk';
import { loadFootBoots, SUIT_AT, type FootBoots } from './footBoots';
import { CLEAN, SMUDGE_UNIFORM, smudgesAt, wearSmudges } from './riderSmudges';
import { CVR3_SHELL, HELMET_STRIPE, type AtlasRegion, type Livery } from '../../core/livery/livery';

export interface PilotPose {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** The body's heading (radians, 0 faces +z, turning toward +x). */
	readonly facing: number;
	readonly stride: number;
	readonly gait: number;
	/** 0 standing .. 1 crouched (#416): down on one knee, the other foot planted ahead. */
	readonly crouch?: number;
	/** 0 on the ground .. 1 in the air (#416), eased by the stage. */
	readonly air?: number;
	/** m/s up: a rising jump tucks, a fall reaches for the ground. */
	readonly vy?: number;
	/** 0 still .. 1 moving on the ground (#521), eased by the stage: crouched, kneel or crouch-walk. */
	readonly moving?: number;
	/** Which way it moves against the way it faces (#521, pilotRig travelOf): 0 ahead. */
	readonly travel?: number;
	/** The ground speed (m/s), eased: the lean in from the hips (#659, pilotRig leanAt). 0 upright. */
	readonly pace?: number;
	/** 0 empty-handed .. 1 the repair kit in the right fist (#862, pilotRig CARRY_ARM). */
	readonly carry?: number;
	/** Breaths so far (#1001, pilotRig stepBreath): with `idle`, the breathing idle. */
	readonly breath?: number;
	/** 0 moving .. 1 stood still a moment (#1001): how much it breathes. Absent: not at all. */
	readonly idle?: number;
	/** 0 .. 1 into the MIA guard (#1102, pilotRig GUARD): arms up before the helmet. Absent: none. */
	readonly guard?: number;
	/** 0 .. 1 into the suit's radar button (#1158, pilotRig BUTTON_POSE): the hand on the cuff. Absent: none. */
	readonly press?: number;
	/** 0 .. 1 into the slide off the Cyclone (#4042, pilotRig SLIDE_POSE): the hand without the gun on the ground. Absent: none. */
	readonly slide?: number;
	/** In the tuck and roll off the Cyclone (#4093, core/onfoot/tumble). Absent: not. */
	readonly tumble?: TumbleSeen;
	/** 0 .. 1 into lying where a throw left them (#4073, pilotRig SPRAWL), and on which side. Absent: not. */
	readonly lying?: { readonly k: number; readonly side: 'back' | 'front' };
	/** The lean the way it goes, the look round and the brake (#4080, core/onfoot/footPoses). Absent: none. */
	readonly poses?: FootPoses;
	/** What the body does for a claw, a window, a big drop or a blast (#4082, core/onfoot/reactions). Absent: nothing. */
	readonly reacts?: Reacting;
	/** What the hands are at (#4083, core/onfoot/handJobs). Absent: nothing. */
	readonly work?: readonly Working[];
	/** The hand blaster (#2896): which hand holds it. Absent: neither, and none is drawn. */
	readonly blaster?: 'L' | 'R';
	/** 0 .. 1 into holding it out (pilotRig BLASTER_POSE), along `aimPitch` (radians up). Absent: at the side. */
	readonly aim?: number;
	/** 0 .. 1 into the shooting stance (#4081, pilotRig GUN_STANCE), the gun in the right hand, along `aimPitch`. Absent: one-handed, from the hip. */
	readonly brace?: number;
	readonly aimPitch?: number;
	/**
	 * The floor under the feet (m, core/onfoot/shadow floorUnder): the contact
	 * shadow lies on it (#935). Null or absent: none, the pilot off every floor.
	 */
	readonly floor?: number | null;
	/** Sat in a car (#1333, pilotRig SEATED): the whole pose, at the wheel or beside it. Absent: on its feet. */
	readonly seat?: 'driver' | 'passenger';
	/** The steering wheel from the pose's floor (#2461, pilotRig wheelArms): the driver's hands go to its rim. */
	readonly wheel?: WheelSpot;
	/** In a saddle (#2894, pilotRig ASTRIDE): the hips this far over the pose's floor (m). Absent: in a car's seat. */
	readonly astride?: number;
	/** The whole turn of the body, tipped with the car it sits in (#2461). Absent: upright, by `facing`. */
	readonly turn?: Quat;
}

/** Sat inside a car, its body round them: not a bike's saddle. */
const inCabin = (pose: PilotPose) => !!pose.seat && pose.astride === undefined;

export interface PilotViewOptions {
	/** The pilot casts (#935): the city's sun shadow and the contact shadow. `?pilotshadow=off` is false. */
	readonly shadow?: boolean;
	/**
	 * Another player's pilot (#1620, #1645): loads its own model, leaving the
	 * scene's preload to the local pilot, and casts as a remote caster
	 * (casters.ts), never in the local pilot's one slot.
	 */
	readonly remote?: boolean;
	/**
	 * The player's colour on the helmet stripe (#1578, core/livery/livery):
	 * red, today's, by default.
	 */
	readonly livery?: Livery;
	/** The Earth pilot in the Cyclone armour's boots (#4277, ./bigBoots `pickBigBoots`), once those are in. */
	readonly bigBoots?: boolean;
}

/** A fist in the scene: its middle (m), and the way its thumb's side points (a unit vector). */
export interface Palm {
	readonly at: Vec3;
	readonly up: Vec3;
}

export interface PilotView {
	show(pose: PilotPose | null): void;
	/**
	 * The right fist's centre in the scene (m) as last shown (#862): where a
	 * carried kit hangs. Null with the pilot hidden or not yet loaded.
	 */
	grip(): Vec3 | null;
	/** ...and the way the thumb's side of it points (#4083): what is gripped stands along that. Null as `grip` is. */
	palm(): Palm | null;
	/** The hips' joint in the scene (m) as last shown (#3436): the belt is there. Null as `grip` is. */
	hips(): Waist | null;
	/** The hand blaster's muzzle in the scene (m) as last shown (#3245). Null with none drawn. */
	muzzle(): Vec3 | null;
	/**
	 * How much of the model draws (#1090), 1 all .. 0 none, dissolved by the
	 * screen door: the camera pulled in to it. The cast and contact shadows stay.
	 */
	fade(k: number): void;
	/** How hurt the Earth rider is (#4072, core pilotHarm), 0 .. 1: the smudges on their suit. Nothing on another's model. */
	hurt(harm: number): void;
	/** Settles once the model is in; `show` before then draws nothing. */
	readonly ready: Promise<void>;
	/** The pilot's materials by slot, once loaded: `accent` and `squadron` take a player's colours. */
	readonly materials: ReadonlyMap<PilotSlot | 'blaster' | 'boots', ShaderMaterial>;
	dispose(): void;
}

/** The props' vertex stage (propShader.ts) with the skin: Babylon's bones includes move each corner. */
const pilotVertex = (full: boolean) => /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec2 uv;
attribute vec3 bary;
#ifdef EARTH_HELMET
attribute float ${EARTH_HELMET_ATTR};
#endif
#include<bonesDeclaration>
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec3 tint;
uniform float fade;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
varying vec4 vColor;
varying vec3 vBary;
varying vec2 vFade;${full ? '\nvarying float vBase;' : ''}
#ifdef EARTH_HELMET
varying float vEarthHelmet;
#endif
#ifdef SMUDGES
varying vec3 vSuit;
#endif
#ifdef ARMOUR_BOOTS
attribute vec3 ${SUIT_AT};
#endif
void main() {
	mat4 finalWorld = world;
#include<bonesVertex>
	vec4 p = finalWorld * vec4(position, 1.0);
	vPos = p.xyz;
	vNormal = normalize(mat3(finalWorld) * normal);
	vUV = uv;
	vColor = vec4(color.rgb * tint, color.a);
	vBary = bary;
#ifdef EARTH_HELMET
	vEarthHelmet = ${EARTH_HELMET_ATTR};
#endif
#ifdef ARMOUR_BOOTS
	vSuit = ${SUIT_AT};
#elif defined(SMUDGES)
	vSuit = position;
#endif
	// The camera close in (#1090): the screen door dissolves the pilot, 1 whole .. 0 gone.
	vFade = vec2(fade, 1.0);${full ? '\n\t// No contact band at the feet: they have a shadow on the ground (#935).\n\tvBase = 1.0;' : ''}
	gl_Position = viewProjection * p;
}`;

/** The contact shadow (#935): a flat disc, darkest in the middle, gone at its rim. */
const CONTACT_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec2 vUV;
void main() {
	vUV = uv * 2.0 - 1.0;
	gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const CONTACT_FRAGMENT = /* glsl */ `
precision highp float;
uniform float alpha;
varying vec2 vUV;
void main() {
	float r = length(vUV);
	float a = alpha * (1.0 - smoothstep(0.15, 1.0, r));
	gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

/** The disc's lift off its floor (m): clear of the slab, never seen floating. */
const CONTACT_LIFT = 0.015;

function contactDisc(scene: Scene): { mesh: Mesh; material: ShaderMaterial } {
	const mesh = new Mesh('Pilot contact shadow', scene);
	const data = new VertexData();
	const r = FOOT_CONTACT.radius;
	data.positions = [-r, 0, -r, r, 0, -r, r, 0, r, -r, 0, r];
	data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
	data.indices = [0, 2, 1, 0, 3, 2];
	data.applyToMesh(mesh, false);
	const material = new ShaderMaterial(
		'Pilot contact shadow',
		scene,
		{ vertexSource: CONTACT_VERTEX, fragmentSource: CONTACT_FRAGMENT },
		{
			attributes: ['position', 'uv'],
			uniforms: ['worldViewProjection', 'alpha'],
			needAlphaBlending: true
		}
	);
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	material.alphaMode = Constants.ALPHA_COMBINE;
	// Drawn over the floor it lies on, wherever the depth buffer's precision runs out.
	coplanar(material, 'pilotContact');
	material.setFloat('alpha', FOOT_CONTACT.alpha);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	return { mesh, material };
}

function pilotMaterial(
	scene: Scene,
	name: string,
	look: CityLook,
	tint: readonly [number, number, number],
	map: BaseTexture,
	livery: Livery,
	helmet: AtlasRegion,
	earthHelmet = false,
	/** The armour's boots (#4277), their picture as it is read. */
	boots: Pick<FootBoots, 'linear'> | null = null
): ShaderMaterial {
	// On foot in the tunnel, under its roof (#1085, cover.ts).
	const cover = coverOptions(scene);
	// The helmet stripe in the player's colour (#1578): nothing added for red.
	const paint = pilotLivery(livery, helmet);
	// The city's shadows, as the props take them (#3016), and the street lamps' light.
	const rig = rigOf(scene);
	const mode = rig?.mode ?? 'off';
	const full = mode === 'full';
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: pilotVertex(full), fragmentSource: pilotFragment(mode) },
		{
			attributes: [
				'position',
				'normal',
				'color',
				'uv',
				'bary',
				...(earthHelmet ? [EARTH_HELMET_ATTR] : []),
				...(boots ? [SUIT_AT] : [])
			],
			uniforms: [
				'world',
				'viewProjection',
				'tint',
				'fade',
				'eye',
				'key',
				'haze',
				'hazeRange',
				'ink',
				'bands',
				...PILOT_LIGHT_UNIFORMS,
				...(full ? SHADOW_UNIFORMS : []),
				...cover.uniforms,
				...paint.uniforms,
				...(earthHelmet || boots ? [SMUDGE_UNIFORM] : [])
			],
			samplers: full ? ['map', ...SHADOW_SAMPLERS] : ['map'],
			defines: [
				...cover.defines,
				...paint.defines,
				...(earthHelmet ? ['#define EARTH_HELMET', '#define SMUDGES'] : []),
				...(boots ? ['#define ARMOUR_BOOTS', '#define SMUDGES'] : []),
				...(boots?.linear ? ['#define BOOTS_LINEAR'] : [])
			]
		}
	);
	if (rig && full) {
		rig.receive(m, 'prop');
		// Not the pilots' own fine map: the body in it is this one.
		m.setVector4('shadowInfo2', new Vector4(1, 1, 0, 0));
	}
	if (earthHelmet || boots) wearSmudges(m, CLEAN);
	m.setFloat('openAir', 1);
	m.setVector3('roomTone', Vector3.One());
	m.setArray4('lampAt', new Array<number>(PILOT_LAMPS * 4).fill(0));
	if (paint.uniforms.length) {
		m.setFloat('liveryShift', paint.shift);
		m.setVector4('liveryRegion', new Vector4(...paint.region));
	}
	coverMaterial(scene, m, PROP_BANDS[1] / look.bands[2]);
	m.setTexture('map', map);
	m.setColor3('tint', new Color3(...tint));
	m.setFloat('fade', 1);
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('bands', new Vector3(look.bands[0], ...PROP_BANDS));
	// Every corner its own normal, turned to the eye by the shader: no winding to get wrong.
	m.backFaceCulling = false;
	m.alphaMode = Constants.ALPHA_DISABLE;
	return m;
}

/**
 * The model's primitives as plain arrays, colours in display values, and the
 * texture they share, if any (#649: David's pilot is one atlas). `drawn` for
 * the Earth pilot (#3401): smooth, with its lines on its picture.
 */
function primitives(
	container: AssetContainer,
	drawn: boolean
): {
	prims: PilotPrimitive[];
	from: AbstractMesh[];
	map: BaseTexture | null;
} {
	const prims: PilotPrimitive[] = [];
	const from: AbstractMesh[] = [];
	let map: BaseTexture | null = null;
	for (const mesh of container.meshes) {
		const positions = mesh.getVerticesData('position');
		const indices = mesh.getIndices();
		const joints = mesh.getVerticesData('matricesIndices');
		const weights = mesh.getVerticesData('matricesWeights');
		if (!positions || !indices || !joints || !weights || !mesh.material) continue;
		const material = mesh.material as { albedoColor?: Color3; albedoTexture?: BaseTexture | null };
		const base = material.albedoColor ?? Color3.White();
		map ??= material.albedoTexture ?? null;
		prims.push({
			material: mesh.material.name,
			color: [toDisplay(base.r), toDisplay(base.g), toDisplay(base.b)],
			positions,
			indices,
			joints,
			weights,
			uvs: material.albedoTexture ? mesh.getVerticesData('uv') : null,
			...(drawn ? { drawn, normals: mesh.getVerticesData('normal') } : {})
		});
		from.push(mesh);
	}
	return { prims, from, map };
}

/** A load started ahead of the first time on foot (`preloadPilot`), not yet taken. */
const preloads = new WeakMap<Scene, { model: PilotModel; load: Promise<AssetContainer> }>();

const loadPilot = (scene: Scene, model: PilotModel) =>
	LoadAssetContainerAsync(
		`${variantRoot(PILOT_MODELS[model], GAME_VARIANT)}${PILOT_FILE}`,
		scene,
		// The shader reads colour in display values, as the kits' does (kitView.ts): an sRGB
		// buffer hands it linear ones, too dark. David's pilots are as he has seen them (#2911).
		model === 'cvr3' ? { pluginOptions: { gltf: { useSRGBBuffers: false } } } : undefined
	);

/**
 * Starts fetching the pilot with the city (140 KB; the old one 71 KB), so it
 * is in by the time the pilot gets out. The next `createPilotView` on the
 * scene takes it; one after that loads its own (each view disposes what it
 * took). The same `model` as the views', or a view loads its own.
 */
export function preloadPilot(scene: Scene, model: PilotModel = 'trellis'): void {
	if (preloads.has(scene)) return;
	// On Earth they are armed (#3245): the gun comes with them. A failure is reported where it is held.
	if (model === 'cvr3') loadGallant(scene).catch(() => undefined);
	const load = loadPilot(scene, model);
	// Nobody may ever take it: a failure is reported when it is taken.
	load.catch(() => undefined);
	preloads.set(scene, { model, load });
}

/** The fist's centre in the right hand joint's frame (m): toward the knuckles, under the palm. */
const FIST = { x: -0.05, y: -0.025, z: 0.01 } as const;
/** The CVR-3 glove's (#3401), sculpted shut: the middle of the fist. */
const CVR3_FIST = { x: -0.07, y: -0.021, z: -0.01 } as const;
/** Where the hand blaster's own middle goes in the glove (#3245, ./blasterModel): its bar in the fist, the knuckles in its frame. */
const CVR3_GUN = { x: -0.07, y: -0.021, z: -0.015 } as const;

type Triple = [number, number, number];

export function createPilotView(
	scene: Scene,
	look: CityLook,
	model: PilotModel = 'trellis',
	{ shadow = true, remote = false, livery = 'red', bigBoots = false }: PilotViewOptions = {}
): PilotView {
	const root = new TransformNode('Pilot', scene);
	root.rotationQuaternion = Quaternion.Identity();
	root.setEnabled(false);
	const helmet = model === 'cvr3' ? CVR3_SHELL : HELMET_STRIPE;
	const GRIP = model === 'cvr3' ? CVR3_FIST : FIST;
	const GUN = model === 'cvr3' ? CVR3_GUN : FIST;
	const materials = new Map<PilotSlot | 'blaster' | 'boots', ShaderMaterial>();
	const meshes: Mesh[] = [];
	let container: AssetContainer | null = null;
	let white: RawTexture | null = null;
	const whiteMap = () =>
		(white ??= RawTexture.CreateRGBATexture(
			new Uint8Array([255, 255, 255, 255]),
			1,
			1,
			scene,
			false
		));
	/** The hand blaster in each hand (#2896), made the first time one is held. */
	const blasters: { L?: Mesh; R?: Mesh } = {};
	let gun: GunFile | null = null;
	let gunAsked = false;
	/** The rig its meshes hang on, once loaded. */
	let rigged: Pick<Mesh, 'skeleton' | 'parent'> | null = null;
	let joints: Partial<Record<PilotJoint, TransformNode>> = {};
	let disposed = false;
	let wanted: PilotPose | null = null;
	let fist: Vec3 | null = null;
	let waist: Waist | null = null;
	let muzzle: Vec3 | null = null;
	/** How much of the model draws (#1090): materials made later take it too. */
	let faded = 1;
	/** How hurt they are (#4072): the suit, once it is in, wears it. */
	let harm = 0;
	const smudge = () => {
		if (model !== 'cvr3') return;
		for (const slot of ['body', 'boots'] as const) {
			const suit = materials.get(slot);
			if (suit) wearSmudges(suit, smudgesAt(harm));
		}
	};
	const gripAt = new Vector3();
	const gripLocal = new Vector3(GRIP.x, GRIP.y, GRIP.z);
	const thumbward = new Vector3(GRIP.x, GRIP.y, GRIP.z + 0.1);
	const contact = shadow ? contactDisc(scene) : null;
	/** Another player's pilot casts as a remote caster (#1645), its meshes added once built. */
	const remoteCaster = shadow && remote ? addRemoteCaster(scene) : null;
	/** What this view put in the scene's one pilot slot, if it holds it: only that is cleared (#1620). */
	let owned: PilotCaster | null = null;
	const release = () => {
		if (owned && pilotCaster(scene) === owned) setPilotCaster(scene, null);
		owned = null;
	};
	/** Counts the poses shown, each one that differs from the last (#935): the shadow map redraws on a change. */
	let poseStamp = 0;
	let lastPose: PilotPose | null = null;

	/** A mesh on the pilot's rig, drawn with `material`. */
	function skinned(
		name: string,
		part: PilotPart,
		material: ShaderMaterial,
		earthHelmet = false
	): Mesh {
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = part.positions;
		data.normals = part.normals;
		data.colors = part.colors;
		data.uvs = part.uvs;
		data.indices = part.indices;
		data.applyToMesh(mesh);
		mesh.setVerticesData('bary', part.bary, false, 3);
		if (earthHelmet)
			mesh.setVerticesData(EARTH_HELMET_ATTR, earthHelmetParts(part.uvs, part.indices), false, 1);
		mesh.setVerticesData('matricesIndices', part.joints, false, 4);
		mesh.setVerticesData('matricesWeights', part.weights, false, 4);
		mesh.parent = rigged?.parent ?? null;
		mesh.skeleton = rigged?.skeleton ?? null;
		mesh.numBoneInfluencers = 4;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		// Skinned, its bounds are the bind pose's: never culled by them.
		mesh.alwaysSelectAsActiveMesh = true;
		material.setFloat('fade', faded);
		mesh.material = material;
		meshes.push(mesh);
		return mesh;
	}

	/** The armour's boots, once they are in and on. */
	let worn: FootBoots | null = null;
	/** Puts them on, in place of the pilot's own: those faces stay in the file, undrawn. */
	function putOn(from: FootBoots) {
		const body = meshes.find((m) => m.name === 'Pilot body');
		const feet = (['L', 'R'] as const).map((side) => ({
			side,
			node: joints[`foot_${side}`],
			bone: rigged?.skeleton?.bones.find((b) => b.name === `foot_${side}`)
		}));
		if (!body || feet.some((f) => !f.node || !f.bone)) return;
		const mine = new Set(feet.map((f) => f.bone!.getIndex()));
		const [by, much] = ['matricesIndices', 'matricesWeights'].map((kind) =>
			body.getVerticesData(kind)!
		) as [FloatArray, FloatArray];
		const ofFoot = (v: number) => {
			let most = 0;
			for (let k = 1; k < 4; k++) if (much[v * 4 + k]! > much[v * 4 + most]!) most = k;
			return mine.has(by[v * 4 + most]!);
		};
		const index = body.getIndices()!;
		const left: number[] = [];
		for (let i = 0; i < index.length; i += 3) {
			const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
			if (+ofFoot(a) + +ofFoot(b) + +ofFoot(c) < 2) left.push(a, b, c);
		}
		body.setIndices(left, body.getTotalVertices());
		const material = pilotMaterial(
			...([scene, 'Pilot boots', look, [1, 1, 1], from.map, 'red', helmet, false, from] as const)
		);
		materials.set('boots', material);
		const suitAt: number[] = [];
		const prims = feet.map(({ side, node, bone }): PilotPrimitive => {
			const { positions, normals, uvs, indices, suitAt: at } = from.parts[side];
			suitAt.push(...at);
			// Held higher up the shin than the ankle.
			node!.position.scaleInPlace(WALK_HELD);
			const { x, y, z } = Matrix.Invert(bone!.getAbsoluteInverseBindMatrix()).getTranslation();
			const count = positions.length / 3;
			return {
				...{ material: 'boots', color: [1, 1, 1], drawn: true, normals, uvs, indices },
				positions: positions.map((v, i) => v + [x, y, z][i % 3]!),
				joints: Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : bone!.getIndex())),
				weights: Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 1))
			};
		});
		skinned('Pilot boots', pilotParts(prims)[0]!, material).setVerticesData(
			SUIT_AT,
			suitAt,
			false,
			3
		);
		worn = from;
		// Another shape than the one last cast.
		lastPose = null;
		smudge();
		apply(wanted);
	}

	/** `side`'s hand in the skin: its joint there, not its place in the loader's list (the two differ), and its frame in the bind pose. */
	function handOf(side: 'L' | 'R') {
		const bone = rigged?.skeleton?.bones.find((b) => b.name === `hand_${side}`);
		if (!bone) return null;
		const toHand = bone.getAbsoluteInverseBindMatrix();
		return { joint: bone.getIndex(), toHand, toBind: Matrix.Invert(toHand) };
	}

	/** The hand blaster drawn in `side`'s fist (#2896), or in neither. */
	function holdBlaster(side: 'L' | 'R' | undefined) {
		if (side && !gunAsked) {
			gunAsked = true;
			loadGallant(scene)
				.then((file) => {
					gun = file;
					if (!disposed) apply(wanted);
				})
				.catch((error: unknown) => console.error('The hand blaster could not load', error));
		}
		const hand = side && gun && !blasters[side] ? handOf(side) : null;
		if (side && gun && hand) {
			const out = side === 'R' ? -1 : 1;
			const [part] = pilotParts(
				blasterPrimitives(
					gun,
					[-out * GUN.x, GUN.y, GUN.z],
					out,
					hand.joint,
					(p) => Vector3.TransformCoordinates(new Vector3(...p), hand.toBind).asArray() as Triple,
					(d) => Vector3.TransformNormal(new Vector3(...d), hand.toBind).asArray() as Triple
				)
			);
			let material = materials.get('blaster');
			if (!material) {
				// No livery on it: the red it would look for is the pilot's own.
				material = pilotMaterial(scene, 'Pilot blaster', look, part!.tint, gun.map, 'red', helmet);
				materials.set('blaster', material);
			}
			blasters[side] = skinned(`Pilot blaster ${side}`, part!, material);
		}
		blasters.L?.setEnabled(side === 'L');
		blasters.R?.setEnabled(side === 'R');
	}

	function build(loaded: AssetContainer) {
		container = loaded;
		const { prims, from, map } = primitives(loaded, model === 'cvr3');
		const texture = map ?? whiteMap();
		const skeleton = from[0]?.skeleton ?? null;
		const parent = from[0]?.parent ?? null;
		rigged = { skeleton, parent };
		for (const part of pilotParts(prims)) {
			const earthHelmet = model === 'cvr3' && part.slot === 'body';
			const material = pilotMaterial(
				scene,
				`Pilot ${part.slot}`,
				look,
				part.tint,
				texture,
				livery,
				helmet,
				earthHelmet
			);
			materials.set(part.slot, material);
			skinned(`Pilot ${part.slot}`, part, material, earthHelmet);
		}
		smudge();
		remoteCaster?.add(meshes);
		// The loader's own meshes and their PBR materials are not drawn.
		for (const m of from) {
			m.material?.dispose();
			m.dispose();
		}
		loaded.addAllToScene();
		// The loader's root (glTF to the scene's frame) under the pilot's own.
		const top = loaded.meshes.find((m) => m.name === '__root__');
		if (top) top.parent = root;
		for (const bone of skeleton?.bones ?? []) {
			const node = bone.getTransformNode();
			if (node && bone.name in PILOT_REST) {
				node.rotationQuaternion ??= Quaternion.Identity();
				joints[bone.name as PilotJoint] = node;
			}
		}
		for (const name of PILOT_JOINTS)
			if (!joints[name]) console.warn(`Pilot: the model has no joint ${name}`);
		apply(wanted);
	}

	// Another player's pilot loads its own (#1620): the preload is the local pilot's.
	const preloaded = remote ? undefined : preloads.get(scene);
	if (!remote) preloads.delete(scene);
	if (preloaded && preloaded.model !== model)
		void preloaded.load.then((c) => c.dispose()).catch(() => undefined);
	const load = preloaded?.model === model ? preloaded.load : loadPilot(scene, model);
	const booting =
		bigBoots && model === 'cvr3'
			? loadFootBoots(scene).catch((error: unknown) => {
					console.error('The big boots could not load: the pilot keeps their own', error);
					return null;
				})
			: null;
	const ready = load
		.then(async (loaded) => {
			if (disposed) return loaded.dispose();
			build(loaded);
			const boots = await booting;
			if (boots && !disposed) putOn(boots);
		})
		.catch((error: unknown) => console.error('The pilot could not load', error));

	// The eye uniform follows the camera, for the ink's fade and the haze.
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		for (const m of materials.values()) m.setVector3('eye', camera.globalPosition);
	});

	/** The right fist in the scene. */
	function findGrip(): Vec3 | null {
		return inScene(joints.hand_R, gripLocal);
	}

	/** A point `local` of `hand`'s frame, in the scene, the rig's chain worked down from the pilot's root. */
	function inScene(hand: TransformNode | undefined, local: Vector3): Vec3 | null {
		if (!hand) return null;
		const chain: TransformNode[] = [];
		for (let n: TransformNode | null = hand; n; n = n.parent as TransformNode | null) chain.push(n);
		for (let i = chain.length - 1; i >= 0; i--) chain[i]!.computeWorldMatrix(true);
		Vector3.TransformCoordinatesToRef(local, hand.getWorldMatrix(), gripAt);
		return { x: gripAt.x, y: gripAt.y, z: gripAt.z };
	}

	/** The contact shadow under the feet and the cast one's registration (#935). */
	function shade(pose: PilotPose | null) {
		if (!shadow) return;
		const drawn = !!pose && meshes.length > 0;
		const under =
			drawn && pose.floor !== undefined && pose.floor !== null
				? contactShadow(pose.y - pose.floor)
				: null;
		if (contact) {
			contact.mesh.setEnabled(!!under);
			if (under && pose && pose.floor !== undefined && pose.floor !== null) {
				contact.mesh.position.set(pose.x, pose.floor + CONTACT_LIFT, pose.z);
				contact.mesh.scaling.set(under.scale, 1, under.scale);
				contact.material.setFloat('alpha', under.alpha);
			}
		}
		// A remote pilot casts through its remote caster: hidden, its meshes draw in no
		// pass; shown, it stands on the caster for the pilot's fine map (#2344).
		if (remoteCaster) {
			if (!pose || !drawn || inCabin(pose)) {
				lastPose = null;
				remoteCaster.place(null);
				return;
			}
			if (!lastPose || !samePose(lastPose, pose)) poseStamp++;
			lastPose = pose;
			remoteCaster.place({ meshes, x: pose.x, y: pose.y, z: pose.z, pose: poseStamp });
			return;
		}
		// Sat in a car (#1333, core's run.drive.seat), the car casts and the
		// pilot does not (#1492): back on their feet, the shadow comes back.
		// On a bike (#2894) nothing hides them: they cast as on foot.
		if (!pose || inCabin(pose)) {
			lastPose = null;
			release();
			// In the car's cabin, inside its shadow (#1650): lifted once they stand.
			if (pose) noShadow(meshes, 'interior-only');
			return;
		}
		castsAgain(meshes);
		if (!lastPose || !samePose(lastPose, pose)) poseStamp++;
		lastPose = pose;
		owned = { meshes, x: pose.x, y: pose.y, z: pose.z, pose: poseStamp };
		setPilotCaster(scene, owned);
	}

	/** The light where the pilot stands (#3016): the sun's shadows in the open, and the lamps over them. */
	function lightAt(pose: PilotPose) {
		const open = rigOf(scene)?.openAir(pose.x, pose.y, pose.z) ?? 1;
		// Sat in a car, its roof is between them and the lamp.
		const over = lampUniform(scene, inCabin(pose) ? null : pose);
		const roomTone = new Vector3(...dayToneAt(scene, pose.x, pose.y, pose.z));
		for (const m of materials.values()) {
			m.setFloat('openAir', open);
			m.setArray4('lampAt', over);
			m.setVector3('roomTone', roomTone);
		}
	}

	function apply(pose: PilotPose | null) {
		root.setEnabled(!!pose && meshes.length > 0);
		fist = null;
		waist = null;
		muzzle = null;
		if (pose && meshes.length) holdBlaster(pose.blaster);
		shade(pose);
		if (!pose || !meshes.length) return;
		lightAt(pose);
		root.position.set(pose.x, pose.y, pose.z);
		const q = pose.turn;
		if (q) root.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
		else root.rotationQuaternion!.set(0, Math.sin(pose.facing / 2), 0, Math.cos(pose.facing / 2));
		const body = pilotBody({
			stride: pose.stride,
			gait: pose.gait,
			crouch: pose.crouch ?? 0,
			air: pose.air ?? 0,
			vy: pose.vy ?? 0,
			...(pose.moving === undefined ? {} : { moving: pose.moving }),
			travel: pose.travel ?? 0,
			pace: pose.pace ?? 0,
			carry: pose.carry ?? 0,
			...(pose.idle ? { breath: { phase: pose.breath ?? 0, idle: pose.idle } } : {}),
			...(pose.guard ? { guard: pose.guard } : {}),
			...(pose.press ? { press: pose.press } : {}),
			...(pose.slide ? { slide: pose.slide } : {}),
			...(pose.tumble ? { tumble: pose.tumble } : {}),
			...(pose.lying ? { lying: pose.lying } : {}),
			...(pose.poses ? { poses: pose.poses } : {}),
			...(pose.reacts ? { reacts: pose.reacts } : {}),
			...(pose.work ? { work: pose.work } : {}),
			...(pose.blaster && pose.aim
				? { aim: { k: pose.aim, pitch: pose.aimPitch ?? 0, side: pose.blaster } }
				: {}),
			...(pose.brace
				? { brace: { k: pose.brace, pitch: pose.aimPitch ?? 0, side: 'R' as const } }
				: {}),
			...(pose.seat ? { seat: pose.seat } : {}),
			...(pose.wheel ? { wheel: pose.wheel } : {}),
			...(pose.astride !== undefined ? { astride: pose.astride } : {})
		});
		const turns = worn ? { ...body.joints, ...bootedLegs(body, worn.boots) } : body.joints;
		for (const name of PILOT_JOINTS) {
			const node = joints[name];
			if (!node) continue;
			const q = turns[name];
			if (q) node.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			else node.rotationQuaternion!.set(0, 0, 0, 1);
		}
		const hips = joints.hips;
		if (hips) {
			const rest = PILOT_REST.hips.at;
			hips.position.set(rest.x + body.lift.x, rest.y + body.lift.y, rest.z + body.lift.z);
		}
		fist = findGrip();
		const at = inScene(joints.hips, Vector3.Zero());
		const { x, y, z, w } = root.rotationQuaternion!;
		waist = at && { at, turn: { x, y, z, w } };
		const side = pose.blaster;
		if (side && blasters[side]) {
			const out = side === 'R' ? -1 : 1;
			const at = inHand([-out * GUN.x, GUN.y, GUN.z], out, GALLANT_MUZZLE);
			muzzle = inScene(joints[`hand_${side}`], new Vector3(...at));
		}
	}

	return {
		ready: ready.then(() => undefined),
		materials,
		show(pose) {
			wanted = pose;
			apply(pose);
		},
		grip: () => fist,
		palm() {
			const over = fist && inScene(joints.hand_R, thumbward);
			if (!fist || !over) return null;
			const d = sub(over, fist);
			return { at: fist, up: scale(d, 1 / Math.max(length(d), 1e-6)) };
		},
		hips: () => waist,
		muzzle: () => muzzle,
		fade(k) {
			if (k === faded) return;
			faded = k;
			for (const m of materials.values()) m.setFloat('fade', k);
		},
		hurt(k) {
			if (k === harm) return;
			harm = k;
			smudge();
		},
		dispose() {
			disposed = true;
			scene.onBeforeRenderObservable.remove(follow);
			// Only its own shadow goes (#1620): never the local pilot's for a remote copy's.
			remoteCaster?.remove();
			release();
			contact?.mesh.dispose();
			contact?.material.dispose();
			for (const m of meshes) m.dispose();
			for (const m of materials.values()) m.dispose();
			white?.dispose();
			void booting?.then((boots) => boots?.release());
			container?.dispose();
			container = null;
			joints = {};
			root.dispose();
		}
	};
}

/** Whether two poses draw the same body in the same place: every field the same. */
function samePose(a: PilotPose, b: PilotPose): boolean {
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof PilotPose>;
	for (const k of keys) if (a[k] !== b[k]) return false;
	return true;
}
