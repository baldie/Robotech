// How hurt an Invid Scout is, worn on its shell (#4097): soot and torn paint that
// spread as its health goes, each tear wet with what it bleeds, and all of it dulled
// once it is dead, so one lying there is never taken for a live one. A function of
// its health in core and nothing else, so a mended or a new one is clean.
//
// A plugin on the one paint every Scout shares, not a paint each: what a Scout wears
// is bound with its own mesh. The marks lie in the shell's metres as it was made, so
// they stay on it however it moves, and `seed` moves them, so no two are hurt alike.
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { Scene } from '@babylonjs/core/scene';
import { healthFraction, type Health } from '../../core/combat/damage';

const NAME = 'ScoutHarm';

/** What a Scout's shell wears. */
export interface Harm {
	/** How much of the damage shows: 0 none .. 1 all there is. */
	readonly worn: number;
	/** How far its paint has gone dull: 0 alive .. 1 dead. */
	readonly dull: number;
	/** Which marks are its own. */
	readonly seed: number;
}
const WHOLE: Harm = { worn: 0, dull: 0, seed: 0 };

/** Linear colours and amounts (taste: materials), a guess not yet seen by David (Taste.md). */
export const HARM_LOOK = {
	soot: [0.02, 0.018, 0.018],
	/** The bare inside of a tear, and what runs in it. */
	torn: [0.006, 0.006, 0.007],
	wet: [0.012, 0.075, 0.016],
	/** How much of the paint soot hides. */
	cover: 0.88,
	/** Patches of soot a metre, and of tears. */
	patch: 2.6,
	tear: 4.2,
	/** The paint left on a dead one: its light, and how much of its colour. */
	dead: { light: 0.55, colour: 0.45 }
} as const;

/** The damage one with `health` wears: a first hit already shows, and it goes on spreading. `dull`: how far its body has gone out. */
export function harmOf(health: Health, id: number, dull = 0): Harm {
	return { worn: (1 - Math.min(1, healthFraction(health))) ** 0.6, dull, seed: id % 32 };
}

const worn = new WeakMap<AbstractMesh, Harm>();

/** Puts `harm` on `mesh`, whose paint is `harmable`. */
export const wearHarm = (mesh: AbstractMesh, harm: Harm): void => void worn.set(mesh, harm);
/** What `mesh` wears. */
export const harmOn = (mesh: AbstractMesh): Harm => worn.get(mesh) ?? WHOLE;

const f = (v: number) => v.toFixed(3);
const vec = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;

class ScoutHarmDefines extends MaterialDefines {
	SCOUTHARM = false;
}

class ScoutHarmPlugin extends MaterialPluginBase {
	constructor(material: Material) {
		// Before the cel bands (310), which light whatever paint this leaves.
		super(material, NAME, 300, { SCOUTHARM: false });
		// `hardBindForSubMesh`: one mesh after another in the same paint is bound no other way.
		this.registerForExtraEvents = true;
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: ScoutHarmDefines): void {
		defines.SCOUTHARM = true;
	}

	override getClassName(): string {
		return 'ScoutHarmPlugin';
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'scoutHarm', size: 3, type: 'vec3' }],
			fragment: '#ifdef SCOUTHARM\nuniform vec3 scoutHarm;\n#endif'
		};
	}

	override hardBindForSubMesh(
		uniformBuffer: UniformBuffer,
		_scene: Scene,
		_engine: AbstractEngine,
		subMesh: SubMesh
	): void {
		const harm = harmOn(subMesh.getMesh());
		uniformBuffer.updateFloat3('scoutHarm', harm.worn, harm.dull, harm.seed);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType === 'vertex')
			return {
				CUSTOM_VERTEX_DEFINITIONS: '#ifdef SCOUTHARM\nvarying vec3 vShell;\n#endif\n',
				CUSTOM_VERTEX_MAIN_END: '#ifdef SCOUTHARM\n\tvShell = position;\n#endif\n'
			};
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
#ifdef SCOUTHARM
varying vec3 vShell;
float harmHash(vec3 c) {
	c = fract(c * 0.3183099 + vec3(0.11, 0.17, 0.13));
	c *= 17.0;
	return fract(c.x * c.y * c.z * (c.x + c.y + c.z));
}
float harmNoise(vec3 p) {
	vec3 c = floor(p);
	vec3 k = p - c;
	k = k * k * (3.0 - 2.0 * k);
	vec2 o = vec2(0.0, 1.0);
	return mix(
		mix(mix(harmHash(c), harmHash(c + o.yxx), k.x), mix(harmHash(c + o.xyx), harmHash(c + o.yyx), k.x), k.y),
		mix(mix(harmHash(c + o.xxy), harmHash(c + o.yxy), k.x), mix(harmHash(c + o.xyy), harmHash(c + o.yyy), k.x), k.y),
		k.z
	);
}
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
#ifdef SCOUTHARM
	if (scoutHarm.x > 0.0) {
		vec3 harmAt = vShell + scoutHarm.z * vec3(3.7, 5.3, 2.9) + 20.0;
		// Hard edges, as the cel bands have.
		float harmFine = harmNoise(harmAt * 17.0);
		float harmSoot = 0.72 * harmNoise(harmAt * ${f(HARM_LOOK.patch)}) + 0.28 * harmFine;
		float harmTear = 0.75 * harmNoise(harmAt * ${f(HARM_LOOK.tear)} + 9.0) + 0.25 * harmFine;
		float harmSootAt = mix(0.78, 0.47, scoutHarm.x);
		float harmTearAt = mix(0.84, 0.6, scoutHarm.x);
		surfaceAlbedo = mix(surfaceAlbedo, ${vec(HARM_LOOK.soot)}, ${f(HARM_LOOK.cover)} * smoothstep(harmSootAt, harmSootAt + 0.05, harmSoot));
		surfaceAlbedo = mix(surfaceAlbedo, ${vec(HARM_LOOK.wet)}, smoothstep(harmTearAt - 0.045, harmTearAt - 0.03, harmTear));
		surfaceAlbedo = mix(surfaceAlbedo, ${vec(HARM_LOOK.torn)}, smoothstep(harmTearAt, harmTearAt + 0.015, harmTear));
	}
	if (scoutHarm.y > 0.0) {
		float harmGrey = dot(surfaceAlbedo, vec3(0.2126, 0.7152, 0.0722));
		surfaceAlbedo = mix(surfaceAlbedo, mix(vec3(harmGrey), surfaceAlbedo, ${f(HARM_LOOK.dead.colour)}) * ${f(HARM_LOOK.dead.light)}, scoutHarm.y);
	}
#endif
`
		};
	}
}

/** Lets `material` wear harm: once, and before it is ever drawn (#3428). */
export function harmable(material: Material): void {
	if (!material.pluginManager?.getPlugin(NAME)) new ScoutHarmPlugin(material);
}
