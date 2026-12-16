/**
 * The barrage's red ring (#1618): a band of red light standing round the
 * Destroid's strike zone (core/beacon/barrage), bright at the street and
 * fading out upward, so it reads down a street on foot and as a circle from
 * the air. It pulses while the siren sounds, then holds steady while the
 * rounds land, and goes when the strike is spent.
 *
 * Render only: it draws the `BarrageView` the last step gave (main.ts), and
 * reads nothing else. A see-through marker in the world: it casts no shadow
 * (`noShadow`, 'ui'). The look is a taste:ui guess, not yet seen by David.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Scene } from '@babylonjs/core/scene';
import type { BarrageView } from '../../core/beacon/barrage';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';

export const BARRAGE_RING = {
	/** The band's height over the street (m): over a car, under a storey and a half. */
	height: 7,
	/** Its colour: an alarm red, lit by nothing. */
	colour: [1, 0.12, 0.08] as const,
	/** Its opacity at the street, steady and at a pulse's peak; it fades to none at the top. */
	alpha: 0.3,
	peak: 0.55,
	/** The pulse while the siren sounds (ms a beat). */
	beatMs: 700,
	/** Segments round the circle: smooth at 190 m from the air. */
	segments: 128
} as const;

export interface BarrageRing {
	/** Each frame: the last step's barrage (null hides it), the street's height, a clock for the pulse. */
	frame(view: BarrageView | null, street: number, ms: number): void;
	dispose(): void;
}

export function createBarrageRing(scene: Scene): BarrageRing {
	const t = BARRAGE_RING;
	// A unit band: radius 1, from y 0 to 1; scaled to the zone each frame.
	const mesh = CreateCylinder(
		'barrage ring',
		{
			height: 1,
			diameter: 2,
			tessellation: t.segments,
			cap: Mesh.NO_CAP,
			sideOrientation: Mesh.DOUBLESIDE
		},
		scene
	);
	// Opaque red at the street fading out up the band: alpha by each vertex's height.
	// The band's foot on the street (y 0), its top at 1.
	const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
	const colours: number[] = [];
	for (let i = 0; i < positions.length; i += 3) {
		const up = (positions[i + 1] ?? 0) + 0.5;
		positions[i + 1] = up;
		colours.push(1, 1, 1, 1 - up);
	}
	mesh.setVerticesData(VertexBuffer.PositionKind, positions);
	mesh.setVerticesData(VertexBuffer.ColorKind, colours);
	mesh.hasVertexAlpha = true;
	mesh.refreshBoundingInfo();
	const mat = new StandardMaterial('barrage ring', scene);
	mat.disableLighting = true;
	mat.emissiveColor = new Color3(...t.colour);
	mat.diffuseColor = Color3.Black();
	mat.specularColor = Color3.Black();
	mat.backFaceCulling = false;
	mat.alpha = t.alpha;
	mat.disableDepthWrite = true;
	mesh.material = mat;
	mesh.isPickable = false;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.setEnabled(false);
	noShadow([mesh], 'ui');
	return {
		frame(view, street, ms) {
			if (!view) {
				mesh.setEnabled(false);
				return;
			}
			mesh.setEnabled(true);
			mesh.position.set(view.at.x, street, view.at.z);
			mesh.scaling.set(view.radius, t.height, view.radius);
			const beat = view.warn ? 0.5 + 0.5 * Math.cos((ms / t.beatMs) * Math.PI * 2) : 0;
			mat.alpha = t.alpha + (t.peak - t.alpha) * beat;
		},
		dispose() {
			mesh.dispose();
			mat.dispose();
		}
	};
}
