import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createShield, shieldLook } from '../core/collision/shield';
import { createHealth, DAMAGE } from '../core/combat/damage';
import { armFoe, FOE_SHIELDS, shootShielded, type Shielded } from '../core/combat/foeShield';
import type { Vec3 } from '../core/math';
import { createFoeShieldView, FOE_SHIELD_RADIUS } from './foeShields';

let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});

afterEach(() => engine.dispose());

const tuning = FOE_SHIELDS.shield;
const lit = () => scene.meshes.filter((m) => m.name.startsWith('Foe shield') && m.isEnabled());

/** A grunt's shield just hit by a round from -z, at `atMs`. */
function hitShield(atMs = 0) {
	const bare: Shielded & { position: Vec3 } = {
		health: createHealth('grunt'),
		position: { x: 0, y: 0, z: 0 }
	};
	const foe = armFoe(bare, FOE_SHIELDS);
	return shootShielded(foe, 1, DAMAGE.round, { x: 0, y: 0, z: -100 }, atMs, tuning).foe.shield!;
}

describe("the foes' shield bubbles (#796)", () => {
	it('draws nothing for a fight with no hits', () => {
		const view = createFoeShieldView(scene, tuning);
		view.frame([{ position: { x: 0, y: 0, z: 0 }, shield: createShield(), model: 'regult' }], 0);
		expect(lit()).toHaveLength(0);
	});

	it('lights a bubble around each foe hit, sized to its model, where it stands', () => {
		const view = createFoeShieldView(scene, tuning);
		const shield = hitShield();
		expect(shieldLook(shield, 0, tuning).flare).toBeGreaterThan(0);
		view.frame(
			[
				{ position: { x: 10, y: 20, z: 30 }, shield, model: 'regult' },
				{ position: { x: -5, y: 0, z: 0 }, shield, model: 'regult' },
				{ position: { x: 0, y: 0, z: 0 }, shield, model: 'queadluun' }
			],
			16
		);
		const on = lit();
		expect(on).toHaveLength(3);
		const regult = on.find((m) => m.position.x === 10)!;
		expect(regult.position.asArray()).toEqual([10, 20, 30]);
		expect(regult.getBoundingInfo().boundingBox.extendSize.x).toBeCloseTo(
			FOE_SHIELD_RADIUS.regult,
			0
		);
		// The next frame with one foe left: the others go dark, none is made anew.
		const made = scene.meshes.length;
		view.frame([{ position: { x: 0, y: 0, z: 0 }, shield, model: 'regult' }], 32);
		expect(lit()).toHaveLength(1);
		expect(scene.meshes.length).toBe(made);
		view.reset();
		expect(lit()).toHaveLength(0);
	});

	it('reuses one bubble a frame for every model, the Torrak too (#1872)', () => {
		const view = createFoeShieldView(scene, tuning);
		const shield = hitShield();
		for (const model of Object.keys(FOE_SHIELD_RADIUS) as (keyof typeof FOE_SHIELD_RADIUS)[]) {
			const named = () => scene.meshes.filter((m) => m.name.startsWith(`Foe shield ${model} `));
			view.frame([{ position: { x: 0, y: 0, z: 0 }, shield, model }], 16);
			view.frame([{ position: { x: 1, y: 0, z: 0 }, shield, model }], 32);
			expect(named(), `${model}'s pool`).toHaveLength(1);
		}
	});
});
