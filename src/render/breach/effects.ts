// Smoke and sparks at the breach's lip (#195): a fresh wound, still venting.
// Babylon's CPU particles, asleep unless the camera is within EFFECTS_RANGE
// (core/breach/look.ts): out there they would be a pixel at most.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Color4, Vector3 } from '@babylonjs/core/Maths/math';
import '@babylonjs/core/Particles/particleSystemComponent';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import { effectsAwake, type BreachBudget } from '../../core/breach/look';
import { breachFrame, LIP_DEPTH, type Point2 } from '../../core/breach/tear';
import type { Breach } from '../../core/mission/breach';
import { WORLD_GROUP } from '../groups';

/** A soft round sprite, `size` pixels square: white, alpha falling off from the middle. */
function puff(scene: Scene, name: string, size: number, power: number): RawTexture {
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const r = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
			const a = Math.max(0, 1 - r) ** power;
			const k = (y * size + x) * 4;
			data[k] = data[k + 1] = data[k + 2] = 255;
			data[k + 3] = Math.round(a * 255);
		}
	}
	const texture = RawTexture.CreateRGBATexture(data, size, size, scene, true);
	texture.name = name;
	return texture;
}

export function createBreachEffects(
	scene: Scene,
	breach: Breach,
	outline: readonly Point2[],
	budget: BreachBudget
): { enable(on: boolean): void; burst(): void } {
	const frame = breachFrame(breach);
	const { normal, up } = breach;
	const n = new Vector3(normal.x, normal.y, normal.z);
	const centre = frame.at(0, 0, 0);
	const origin = new Vector3(centre.x, centre.y, centre.z);
	// A point on the lip, a little proud of the hull, and the way out from it.
	const lip = (i: number, out: Vector3, toward: Vector3) => {
		const p = outline[i % outline.length]!;
		const at = frame.at(p.u, p.v, LIP_DEPTH - 2);
		out.set(at.x, at.y, at.z);
		const r = Math.hypot(p.u, p.v);
		const side = frame.at(p.u / r, p.v / r, 0);
		toward.set(side.x - centre.x, side.y - centre.y, side.z - centre.z);
	};
	const radial = new Vector3();

	// Smoke: air venting out of the wound, lit warm from inside.
	const smoke = new ParticleSystem('Breach smoke', budget.smoke, scene);
	smoke.particleTexture = puff(scene, 'Breach smoke puff', 64, 1.6);
	smoke.emitter = origin.clone();
	smoke.renderingGroupId = WORLD_GROUP;
	smoke.blendMode = ParticleSystem.BLENDMODE_STANDARD;
	// Lifetimes in seconds and speeds in metres a second (Babylon's default is per frame/100).
	smoke.updateSpeed = 1 / 60;
	smoke.minLifeTime = 4;
	smoke.maxLifeTime = 8;
	smoke.emitRate = budget.smoke / 6;
	smoke.minEmitPower = 5;
	smoke.maxEmitPower = 14;
	smoke.addSizeGradient(0, 18, 30);
	smoke.addSizeGradient(1, 80, 130);
	smoke.color1 = new Color4(0.26, 0.22, 0.19, 0.8);
	smoke.color2 = new Color4(0.16, 0.155, 0.15, 0.7);
	smoke.colorDead = new Color4(0.06, 0.06, 0.07, 0);
	smoke.minInitialRotation = 0;
	smoke.maxInitialRotation = Math.PI * 2;
	smoke.minAngularSpeed = -0.25;
	smoke.maxAngularSpeed = 0.25;
	smoke.startPositionFunction = (_m, position) => {
		lip(Math.floor(Math.random() * outline.length), position, radial);
	};
	smoke.startDirectionFunction = (_m, direction) => {
		direction.copyFrom(n).scaleInPlace(0.8 + 0.4 * Math.random());
		direction.addInPlace(radial.scale(0.25 + 0.3 * Math.random()));
		direction.addInPlaceFromFloats(up.x * 0.25, up.y * 0.25, up.z * 0.25);
		direction.normalize();
	};
	smoke.preWarmCycles = 120;
	smoke.preWarmStepOffset = 4;

	// Sparks: short bright bursts from a few hot spots on the lip.
	const sparks = new ParticleSystem('Breach sparks', budget.sparks, scene);
	sparks.particleTexture = puff(scene, 'Breach spark', 16, 1.2);
	sparks.emitter = origin.clone();
	sparks.renderingGroupId = WORLD_GROUP;
	sparks.blendMode = ParticleSystem.BLENDMODE_ONEONE;
	sparks.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
	sparks.updateSpeed = 1 / 60;
	sparks.minLifeTime = 0.3;
	sparks.maxLifeTime = 0.9;
	// Bursts below, or a steady trickle under reduced motion.
	sparks.emitRate = budget.sparkBursts ? 0 : budget.sparkRate;
	sparks.minEmitPower = 30;
	sparks.maxEmitPower = 90;
	sparks.minSize = 0.6;
	sparks.maxSize = 1.4;
	sparks.minScaleY = 4;
	sparks.maxScaleY = 8;
	sparks.color1 = new Color4(1, 0.92, 0.65, 1);
	sparks.color2 = new Color4(1, 0.62, 0.25, 1);
	sparks.colorDead = new Color4(0.5, 0.12, 0, 0);
	// A few hot spots, the same ones all along.
	const spots = [3, 11, 19, 26, 34, 41].filter((i) => i < outline.length);
	let spot = 0;
	sparks.startPositionFunction = (_m, position) => {
		// A trickle wanders between the hot spots; a burst comes from one.
		const at = budget.sparkBursts ? spot : Math.floor(Math.random() * spots.length);
		lip(spots[at]! + (Math.random() < 0.5 ? 0 : 1), position, radial);
	};
	sparks.startDirectionFunction = (_m, direction) => {
		direction.copyFrom(n).scaleInPlace(0.6 + 0.6 * Math.random());
		direction.addInPlace(radial.scale(0.2 + 0.8 * Math.random()));
		direction.addInPlaceFromFloats(
			(Math.random() - 0.5) * 0.8,
			(Math.random() - 0.5) * 0.8,
			(Math.random() - 0.5) * 0.8
		);
		direction.normalize();
	};

	let awake = false;
	let untilBurst = 0;
	// A torn hole vents hard at first (#390), then settles to the lip's own smoke.
	let heavy = 0;
	const HEAVY_S = 3;
	// Off while the breach is put away (inside the city, #215): the camera can be
	// within range of the wound there, through the hold's walls.
	let enabled = true;
	scene.onBeforeRenderObservable.add(() => {
		const eye = scene.activeCamera?.globalPosition;
		const now = enabled && !!eye && effectsAwake(eye, breach);
		if (now !== awake) {
			awake = now;
			if (awake) {
				smoke.start();
				sparks.start();
			} else {
				smoke.stop();
				sparks.stop();
			}
		}
		if (heavy > 0) {
			heavy = Math.max(0, heavy - scene.getEngine().getDeltaTime() / 1000);
			const k = heavy / HEAVY_S;
			smoke.emitRate = (budget.smoke / 6) * (1 + 5 * k * k);
			smoke.maxEmitPower = 14 + 20 * k;
		}
		if (!awake || !budget.sparkBursts) return;
		untilBurst -= scene.getEngine().getDeltaTime() / 1000;
		if (untilBurst <= 0) {
			spot = Math.floor(Math.random() * spots.length);
			sparks.manualEmitCount = Math.round(budget.sparks * (0.15 + 0.25 * Math.random()));
			untilBurst = 0.25 + Math.random() * 0.9;
		}
	});
	return {
		enable(on) {
			enabled = on;
		},
		burst() {
			heavy = HEAVY_S;
			// A cloud at once, and a shower of sparks, whatever the camera range: asleep ones start now.
			smoke.manualEmitCount = Math.round(budget.smoke * 0.5);
			sparks.manualEmitCount = Math.round(budget.sparks * 0.6);
		}
	};
}
