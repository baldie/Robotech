/**
 * The followed craft dissolved as the camera comes in on it (#1090,
 * core/camera/bodyFade). A screen door in each of its materials, not their
 * alpha: the parts stay opaque, so they sort as before, and the shadow passes,
 * which draw with their own depth shader, never see it, so the craft still
 * casts while it is hidden. At 1, the shader's branch is never taken: the
 * pixels are the same as without it.
 *
 * The plugin is its own chunk (bodyFadePlugin), fetched as the craft is
 * fitted: in the first screen's bundle it moved the visual check's deck shot
 * (#1111). The craft's materials take it, and compile once for it, while the
 * biome card is black (`arm`, render/biomeReady): left to the first pull-in,
 * that compile was two long frames as the craft hit a building. With no card
 * they still take it the first time the craft fades.
 */
import type { Material } from '@babylonjs/core/Materials/material';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { BODY_FADE, bodyFade, boxGap, easeFade } from '../core/camera/bodyFade';
import type { Vec3 } from '../core/math';
import type { BodyFadePlugin } from './bodyFadePlugin';

/** The materials the plugin takes, by class name (no import of the classes: see bodyFadePlugin). */
const FADES = new Set([
	'PBRMaterial',
	'PBRMetallicRoughnessMaterial',
	'PBRSpecularGlossinessMaterial',
	'StandardMaterial'
]);

type PluginModule = typeof import('./bodyFadePlugin');

/** Beyond this many metres from the pivot the eye is never near the craft: no bounds are read. */
const CRAFT_REACH = 30;

export interface CraftFade {
	/** The craft's parts now: their materials take the screen door (the first craft, then a variant). */
	fit(meshes: readonly AbstractMesh[]): void;
	/**
	 * Puts the screen door in the craft's materials now, fully open, so its shaders compile
	 * with the next draw and not on the first pull-in. A craft fitted later takes it at once.
	 */
	arm(): Promise<void>;
	/**
	 * This frame, before the draw: `eye` the drawn eye, or null when the eye
	 * follows something else (on foot, a cutscene). `near` and `fov` are the
	 * lens's; `dtMs` the frame's. `hide` forces the craft hidden at once
	 * (first-person view, #3396) while keeping its shadow and bone matrices.
	 */
	frame(eye: Vec3 | null, near: number, fov: number, dtMs: number, hide?: boolean): void;
	/** 1 .. 0: how much of the craft draws, for a headless check. */
	readonly shown: number;
}

export function createCraftFade(pivot: TransformNode): CraftFade {
	let parts = new Set<AbstractMesh>();
	let materials: Material[] = [];
	let plugins: BodyFadePlugin[] | null = null;
	let load: Promise<unknown> | null = null;
	let code: PluginModule | null = null;
	let shown: number | null = null;
	let set = 1;
	let armed = false;
	const attach = ({ BodyFadePlugin }: PluginModule) =>
		(plugins ??= materials.map(
			(material) =>
				(material.pluginManager?.getPlugin('BodyFade') as BodyFadePlugin | null) ??
				new BodyFadePlugin(material)
		));
	const invPivot = new Matrix();
	const localEye = new Vector3();
	const corner = new Vector3();
	const lo = new Vector3();
	const hi = new Vector3();
	const want = (eye: Vec3, near: number, fov: number) => {
		const p = pivot.position;
		if (Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z) > CRAFT_REACH) return 1;
		// Close enough to matter: measure in the craft's own frame so diagonal
		// headings do not inflate a world AABB into phantom corners (#4579).
		pivot.computeWorldMatrix(true);
		pivot.getWorldMatrix().invertToRef(invPivot);
		localEye.set(eye.x, eye.y, eye.z);
		Vector3.TransformCoordinatesToRef(localEye, invPivot, localEye);
		lo.setAll(Infinity);
		hi.setAll(-Infinity);
		for (const m of parts) {
			if (!m.isEnabled() || m.isDisposed()) continue;
			m.computeWorldMatrix(true);
			for (const v of m.getBoundingInfo().boundingBox.vectorsWorld) {
				Vector3.TransformCoordinatesToRef(v, invPivot, corner);
				lo.minimizeInPlace(corner);
				hi.maximizeInPlace(corner);
			}
		}
		if (!Number.isFinite(lo.x)) return 1;
		const gap = boxGap(localEye, {
			min: { x: lo.x, y: lo.y, z: lo.z },
			max: { x: hi.x, y: hi.y, z: hi.z }
		});
		return bodyFade(gap, near, fov, BODY_FADE.craft);
	};
	return {
		fit(meshes) {
			parts = new Set(meshes);
			const seen = new Set<Material>();
			materials = [];
			for (const m of meshes) {
				const material = m.material;
				if (!material || seen.has(material)) continue;
				seen.add(material);
				if (FADES.has(material.getClassName())) materials.push(material);
			}
			plugins = null;
			// Fetched now, attached only on the first fade.
			load ??= import('./bodyFadePlugin')
				.then((m) => (code = m))
				.catch((error: unknown) => console.error('The craft fade could not load', error));
			shown = null;
			set = 1;
			if (armed && code) attach(code);
		},
		async arm() {
			armed = true;
			await load;
			if (code) attach(code);
		},
		frame(eye, near, fov, dtMs, hide = false) {
			shown = hide
				? easeFade(shown, 0, dtMs, BODY_FADE.craft)
				: eye
					? easeFade(shown, want(eye, near, fov), dtMs, BODY_FADE.craft)
					: null;
			const k = shown ?? 1;
			if (k === set || !code) return;
			set = k;
			// Unless armed, attached the first time the craft fades: a craft never pulled in
			// draws with its materials as they were (the visual baselines, which have no card).
			for (const p of attach(code)) p.fade = k;
		},
		get shown() {
			return shown ?? 1;
		}
	};
}
