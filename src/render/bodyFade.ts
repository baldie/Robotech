/**
 * The followed craft dissolved as the camera comes in on it (#1090,
 * core/camera/bodyFade). A screen door in each of its materials, not their
 * alpha: the parts stay opaque, so they sort as before, and the shadow passes,
 * which draw with their own depth shader, never see it, so the craft still
 * casts while it is hidden. At 1, the shader's branch is never taken: the
 * pixels are the same as without it.
 *
 * Each craft material gets the plugin as the craft is fitted (scene.ts fit),
 * so the shaders are compiled with it from the start, never on the first pull-in.
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRBaseMaterial } from '@babylonjs/core/Materials/PBR/pbrBaseMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { BODY_FADE, bodyFade, boxGap, easeFade } from '../core/camera/bodyFade';
import type { Vec3 } from '../core/math';

/** The 4x4 Bayer screen door, as render/city/propShader's dissolve. */
const FRAGMENT_BEGIN = /* glsl */ `
#ifdef BODYFADE
	if (bodyFade < 1.0) {
		vec2 bfC = mod(floor(gl_FragCoord.xy), 4.0);
		vec2 bfLo = mod(bfC, 2.0);
		vec2 bfHi = floor(bfC * 0.5);
		float bfT = (8.0 * abs(bfLo.x - bfLo.y) + 4.0 * bfLo.y + 2.0 * abs(bfHi.x - bfHi.y) + bfHi.x + 0.5) / 16.0;
		if (bodyFade <= bfT) discard;
	}
#endif
`;

class BodyFadeDefines extends MaterialDefines {
	BODYFADE = false;
}

export class BodyFadePlugin extends MaterialPluginBase {
	/** 1 whole .. 0 gone. */
	fade = 1;

	constructor(material: Material) {
		super(material, 'BodyFade', 320, { BODYFADE: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: BodyFadeDefines): void {
		defines.BODYFADE = true;
	}

	override getClassName(): string {
		return 'BodyFadePlugin';
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'bodyFade', size: 1, type: 'float' }],
			fragment: '#ifdef BODYFADE\nuniform float bodyFade;\n#endif'
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		uniformBuffer.updateFloat('bodyFade', this.fade);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		return shaderType === 'fragment' ? { CUSTOM_FRAGMENT_MAIN_BEGIN: FRAGMENT_BEGIN } : null;
	}
}

/** Beyond this many metres from the pivot the eye is never near the craft: no bounds are read. */
const CRAFT_REACH = 30;

export interface CraftFade {
	/** The craft's parts now: their materials take the screen door (the first craft, then a variant). */
	fit(meshes: readonly AbstractMesh[]): void;
	/**
	 * This frame, before the draw: `eye` the drawn eye, or null when the eye
	 * follows something else (on foot, a cutscene). `near` and `fov` are the
	 * lens's; `dtMs` the frame's.
	 */
	frame(eye: Vec3 | null, near: number, fov: number, dtMs: number): void;
	/** 1 .. 0: how much of the craft draws, for a headless check. */
	readonly shown: number;
}

export function createCraftFade(pivot: TransformNode): CraftFade {
	let parts = new Set<AbstractMesh>();
	let plugins: BodyFadePlugin[] = [];
	let shown: number | null = null;
	let set = 1;
	const lo = new Vector3();
	const hi = new Vector3();
	const want = (eye: Vec3, near: number, fov: number) => {
		const p = pivot.position;
		if (Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z) > CRAFT_REACH) return 1;
		// Close enough to matter: the parts' bounds as posed, read only now.
		lo.setAll(Infinity);
		hi.setAll(-Infinity);
		for (const m of parts) {
			if (!m.isEnabled() || m.isDisposed()) continue;
			m.computeWorldMatrix(true);
			const box = m.getBoundingInfo().boundingBox;
			lo.minimizeInPlace(box.minimumWorld);
			hi.maximizeInPlace(box.maximumWorld);
		}
		if (!Number.isFinite(lo.x)) return 1;
		const gap = boxGap(eye, {
			min: { x: lo.x, y: lo.y, z: lo.z },
			max: { x: hi.x, y: hi.y, z: hi.z }
		});
		return bodyFade(gap, near, fov, BODY_FADE.craft);
	};
	return {
		fit(meshes) {
			parts = new Set(meshes);
			const seen = new Set<Material>();
			plugins = [];
			for (const m of meshes) {
				const material = m.material;
				if (!material || seen.has(material)) continue;
				seen.add(material);
				if (!(material instanceof PBRBaseMaterial || material instanceof StandardMaterial))
					continue;
				const plugin =
					(material.pluginManager?.getPlugin('BodyFade') as BodyFadePlugin | null) ??
					new BodyFadePlugin(material);
				plugin.fade = set;
				plugins.push(plugin);
			}
			shown = null;
		},
		frame(eye, near, fov, dtMs) {
			shown = eye ? easeFade(shown, want(eye, near, fov), dtMs, BODY_FADE.craft) : null;
			const k = shown ?? 1;
			if (k === set) return;
			set = k;
			for (const p of plugins) p.fade = k;
		},
		get shown() {
			return shown ?? 1;
		}
	};
}
