/**
 * The Earth rider's smudges (#4072): how hurt they are, worn on the suit in
 * place of a bar. Whole, the suit is clean; hurt, brown smudges come up on it,
 * and past about half their health red ones beside them. They are a function
 * of the harm core says and nothing else, so they fade in reverse as the rider
 * mends: the red first, then the brown.
 *
 * Drawn over the rider's own picture, which is as it was, by both of the
 * rider's models: on foot (`pilotView.ts`, the props' shader, display colour)
 * and in the saddle (`cycloneModel.ts`, a `PBRMaterial` plugin, linear). They
 * lie in the suit's own metres as it was made, so they stay on it however it
 * moves. In the Cyclone's armour there are none: they go as it closes.
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Vector2 } from '@babylonjs/core/Maths/math.vector';
import { smoothstep } from '../../core/math';

const NAME = 'RiderSmudges';
/** The uniform both shaders read: how much brown, how much red. */
export const SMUDGE_UNIFORM = 'riderSmudges';

/** On a mesh that is only partly the rider's (#4277: the armour, whose boots are): 1 for each corner that takes smudges. Absent: all do. */
export const SMUDGED_ATTR = 'riderSmudged';

/** How much of each kind of mark shows: 0 none .. 1 all there is. */
export interface Smudges {
	readonly brown: number;
	readonly red: number;
}

export const CLEAN: Smudges = { brown: 0, red: 0 };

/** Taste: materials, a guess. The harm over which each comes up, its colour (sRGB) and how much of the paint it hides. */
export const SMUDGE_LOOK = {
	brown: { from: 0, to: 0.45, colour: [0.34, 0.23, 0.13], cover: 0.8 },
	red: { from: 0.45, to: 0.8, colour: [0.52, 0.07, 0.06], cover: 0.88 }
} as const;

/** What a rider hurt by `harm` (0 .. 1, core pilotHarm) wears, `armoured` of the way into the armour. */
export function smudgesAt(harm: number, armoured = 0): Smudges {
	const seen = 1 - Math.min(1, Math.max(0, armoured));
	if (!(harm > 0) || !seen) return CLEAN;
	const { brown, red } = SMUDGE_LOOK;
	return {
		brown: seen * smoothstep(brown.from, brown.to, harm),
		red: seen * smoothstep(red.from, red.to, harm)
	};
}

const vec3 = (rgb: readonly number[]) => `vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;

/** `smudged(c, p, worn)`: colour `c` (display values) at `p`, a point of the suit as made (m). */
const SMUDGE_GLSL = /* glsl */ `
float smudgeHash(vec3 c) {
	c = fract(c * 0.3183099 + vec3(0.11, 0.17, 0.13));
	c *= 17.0;
	return fract(c.x * c.y * c.z * (c.x + c.y + c.z));
}
float smudgeNoise(vec3 p) {
	vec3 c = floor(p);
	vec3 f = p - c;
	f = f * f * (3.0 - 2.0 * f);
	vec2 o = vec2(0.0, 1.0);
	return mix(
		mix(mix(smudgeHash(c), smudgeHash(c + o.yxx), f.x), mix(smudgeHash(c + o.xyx), smudgeHash(c + o.yyx), f.x), f.y),
		mix(mix(smudgeHash(c + o.xxy), smudgeHash(c + o.yxy), f.x), mix(smudgeHash(c + o.xyy), smudgeHash(c + o.yyy), f.x), f.y),
		f.z
	);
}
// Patches a hand across with ragged edges, spreading as 'much' goes up from nothing; the lower 'least', the more in the end.
float smudgePatch(vec3 p, float much, float least) {
	float n = 0.6 * smudgeNoise(p * 10.0) + 0.4 * smudgeNoise(p * vec3(38.0, 24.0, 38.0));
	float edge = mix(0.8, least, much);
	return smoothstep(edge, edge + 0.17, n) * min(1.0, much * 4.0);
}
vec3 smudged(vec3 c, vec3 p, vec2 worn) {
	if (worn.x > 0.0)
		c = mix(c, ${vec3(SMUDGE_LOOK.brown.colour)}, ${SMUDGE_LOOK.brown.cover.toFixed(2)} * smudgePatch(p + 4.0, worn.x, 0.5));
	if (worn.y > 0.0)
		c = mix(c, ${vec3(SMUDGE_LOOK.red.colour)}, ${SMUDGE_LOOK.red.cover.toFixed(2)} * smudgePatch(p + 11.0, worn.y, 0.56));
	return c;
}
`;

/** The pilot fragment's part (pilotLight.ts): its declarations, and the albedo's line with the marks after it. */
export const SMUDGE_DECL = /* glsl */ `#ifdef SMUDGES
varying vec3 vSuit;
uniform vec2 ${SMUDGE_UNIFORM};
${SMUDGE_GLSL}
#endif
`;
export const SMUDGE_ALBEDO = /* glsl */ `	albedo *= vColor.rgb;
#ifdef SMUDGES
	albedo = smudged(albedo, vSuit, ${SMUDGE_UNIFORM});
#endif`;

/** What each material that can wear them has on. */
const worn = new WeakMap<Material, Smudges>();

/** Puts `smudges` on `material`: the pilot's own shader's (made with `SMUDGES`), or one `smudgeable`. */
export function wearSmudges(material: Material, smudges: Smudges): void {
	if (material instanceof ShaderMaterial)
		material.setVector2(SMUDGE_UNIFORM, new Vector2(smudges.brown, smudges.red));
	else if (!material.pluginManager?.getPlugin(NAME)) return;
	worn.set(material, smudges);
}

/** What `material` is wearing: null for one that takes no smudges. */
export function smudgesOn(material: Material | null): Smudges | null {
	return (material && worn.get(material)) ?? null;
}

class RiderSmudgesDefines extends MaterialDefines {
	RIDERSMUDGES = false;
	SMUDGEDPART = false;
}

/** The marks on a `PBRMaterial`: after the helmet's paint (290), before the cel bands (310). */
class RiderSmudgesPlugin extends MaterialPluginBase {
	private readonly on: Material;

	constructor(material: Material) {
		super(material, NAME, 295, { RIDERSMUDGES: false, SMUDGEDPART: false });
		this.on = material;
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: RiderSmudgesDefines, _: Scene, mesh: AbstractMesh): void {
		defines.RIDERSMUDGES = true;
		defines.SMUDGEDPART = mesh.isVerticesDataPresent(SMUDGED_ATTR);
	}

	override getAttributes(attributes: string[], _: Scene, mesh: AbstractMesh): void {
		if (mesh.isVerticesDataPresent(SMUDGED_ATTR)) attributes.push(SMUDGED_ATTR);
	}

	override getClassName(): string {
		return 'RiderSmudgesPlugin';
	}

	override getUniforms() {
		return {
			ubo: [{ name: SMUDGE_UNIFORM, size: 2, type: 'vec2' }],
			fragment: `#ifdef RIDERSMUDGES\nuniform vec2 ${SMUDGE_UNIFORM};\n#endif`
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		const { brown, red } = worn.get(this.on) ?? CLEAN;
		uniformBuffer.updateFloat2(SMUDGE_UNIFORM, brown, red);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType === 'vertex')
			return {
				CUSTOM_VERTEX_DEFINITIONS: `#ifdef RIDERSMUDGES
varying vec3 vSuit;
#endif
#ifdef SMUDGEDPART
attribute float ${SMUDGED_ATTR};
varying float vSmudged;
#endif
`,
				CUSTOM_VERTEX_MAIN_END: `#ifdef RIDERSMUDGES
	vSuit = position;
#endif
#ifdef SMUDGEDPART
	vSmudged = ${SMUDGED_ATTR};
#endif
`
			};
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
#ifdef RIDERSMUDGES
varying vec3 vSuit;
${SMUDGE_GLSL}
#endif
#ifdef SMUDGEDPART
varying float vSmudged;
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
#ifdef RIDERSMUDGES
	if (${SMUDGE_UNIFORM}.x > 0.0) {
#ifdef SMUDGEDPART
		if (vSmudged > 0.5)
#endif
		{
		vec3 suitPaint = pow(max(surfaceAlbedo, vec3(0.0)), vec3(1.0 / 2.2));
		surfaceAlbedo = pow(smudged(suitPaint, vSuit, ${SMUDGE_UNIFORM}), vec3(2.2));
		}
	}
#endif
`
		};
	}
}

/** Lets `material` wear smudges, clean to begin with. Before it is ever drawn: a paint takes no plugin after (#3428). */
export function smudgeable(material: Material): void {
	if (!material.pluginManager?.getPlugin(NAME)) new RiderSmudgesPlugin(material);
	worn.set(material, CLEAN);
}
