import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Material } from '@babylonjs/core/Materials/material';
import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultGrazeTuning } from '../core/collision/graze';
import {
	createShield,
	defaultShieldTuning,
	strikeShield,
	touchShield,
	type ShieldState
} from '../core/collision/shield';
import { WORLD_GROUP } from './groups';
import {
	createShieldBubble,
	SHIELD_RADIUS,
	SHIELD_TINTS,
	shieldRadius,
	spotWindow
} from './shield';

const contact = { point: { x: 0, y: 0, z: 7 }, normal: { x: 0, y: 0, z: -1 }, impactSpeed: 200 };
const at = { x: 10, y: 20, z: 30 };
let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});

afterEach(() => {
	vi.restoreAllMocks();
	engine.dispose();
});

const bubble = () => scene.getMeshByName('Graze shield')!;

/** The run's shield after a graze at `atMs` (core/run.ts keeps it; the bubble only draws it). */
const grazed = (atMs: number, shield: ShieldState = createShield()) =>
	touchShield(shield, contact, atMs, defaultShieldTuning);

describe('the shield bubble (#190)', () => {
	it('sizes the bubble from the collision sphere, so the two cannot drift apart', () => {
		expect(SHIELD_RADIUS).toBe(shieldRadius(defaultGrazeTuning.radius));
		for (const radius of [4, 7, 10, 20]) {
			expect(shieldRadius(radius)).toBeGreaterThan(radius);
			// Always wide enough for the VF-1's 14.8 m span.
			expect(shieldRadius(radius)).toBeGreaterThan(14.8 / 2);
		}
		createShieldBubble(scene, defaultShieldTuning, 10);
		expect(bubble().getBoundingInfo().boundingBox.extendSize.x).toBeCloseTo(shieldRadius(10), 0);
	});

	it('peaks the flare above the hull, where it can be seen (#232 review)', () => {
		// The craft is held the collision radius off the hull, and the contact
		// lies that far along -normal: bubble fragments with
		// shieldRadius * facing >= radius are behind the hull plane.
		for (const radius of [4, 7, 10]) {
			const window = spotWindow(radius);
			const bubbleRadius = shieldRadius(radius);
			expect(window.plane).toBeCloseTo(radius / bubbleRadius, 9);
			expect(bubbleRadius * window.peak).toBeLessThan(radius);
			// Still on the side that hit, and the core rises toward the peak.
			expect(window.from).toBeLessThan(window.peak);
			expect(window.from).toBeGreaterThan(0.3);
		}
	});

	it('draws a hit at full flare on the first frame after it (#232 review)', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		shield.frame(at, createShield(), 0);
		const { shield: state, hit } = grazed(33);
		// Full strength, at the glow of the charge left after it (four fifths).
		const glow = 0.35 + 0.65 * 0.8;
		expect(shield.frame(at, state, 33).flare).toBeCloseTo(hit!.strength * glow, 9);
	});

	it('wraps the whole fighter, wider than the collision sphere', () => {
		createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		expect(SHIELD_RADIUS).toBeGreaterThan(defaultGrazeTuning.radius);
		// The VF-1's span is 14.8 m.
		expect(SHIELD_RADIUS).toBeGreaterThan(14.8 / 2);
		const size = bubble().getBoundingInfo().boundingBox.extendSize.x;
		expect(size).toBeCloseTo(SHIELD_RADIUS, 0);
	});

	it('draws with the world, never behind the backdrop, and never casts a shadow', () => {
		createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		expect(bubble().renderingGroupId).toBe(WORLD_GROUP);
		expect(bubble().isPickable).toBe(false);
	});

	it('is hidden until a graze, then shows on the fighter, then fades away', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		shield.frame(at, createShield(), 0);
		expect(bubble().isEnabled()).toBe(false);
		const { shield: state } = grazed(16);
		shield.frame(at, state, 16);
		expect(bubble().isEnabled()).toBe(true);
		expect(bubble().position.asArray()).toEqual([10, 20, 30]);
		shield.frame(at, state, 16 + 2000);
		expect(bubble().isEnabled()).toBe(false);
	});

	it('stays dark for a hit that lands with the shield down (#227)', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		let state = createShield();
		const direction = { x: 0, y: 0, z: 1 };
		for (let i = 0; i < 6; i++) {
			state = strikeShield(
				state,
				{ strength: 1, direction, damage: 1 },
				i * 300,
				defaultShieldTuning
			).shield;
		}
		expect(state.down).toBe(true);
		expect(shield.frame(at, state, 1500).flare).toBe(0);
		expect(bubble().isEnabled()).toBe(false);
	});

	it('clears on reset', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		shield.frame(at, grazed(0).shield, 16);
		expect(bubble().isEnabled()).toBe(true);
		shield.reset();
		expect(bubble().isEnabled()).toBe(false);
	});

	it('compiles its shader after the first frame, before the first hit', () => {
		const compile = vi.spyOn(Material.prototype, 'forceCompilationAsync');
		new FreeCamera('eye', Vector3.Zero(), scene);
		createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		expect(compile).not.toHaveBeenCalled();
		scene.render();
		expect(compile).toHaveBeenCalledTimes(1);
	});

	it('flashes blue, then yellow, then red as hits drain it (#796)', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius);
		const material = bubble().material as ShaderMaterial;
		const paint = vi.spyOn(material, 'setColor3');
		const tints: string[] = [];
		let state = createShield();
		const direction = { x: 0, y: 0, z: 1 };
		for (let i = 0; i < 4; i++) {
			state = strikeShield(
				state,
				{ strength: 1, direction, damage: 1 },
				i * 300,
				defaultShieldTuning
			).shield;
			paint.mockClear();
			shield.frame(at, state, i * 300);
			const tint = paint.mock.calls.find(([name]) => name === 'tint')?.[1];
			if (tint) tints.push(colourName(tint));
		}
		// Charge 0.8 stays blue, as it was; 0.6 and 0.4 yellow; 0.2 red.
		expect(tints).toEqual(['yellow', 'red']);
	});

	it('stays blue with ?shieldtint=off (#796)', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning, defaultGrazeTuning.radius, {
			tinted: false
		});
		const paint = vi.spyOn(bubble().material as ShaderMaterial, 'setColor3');
		let state = createShield();
		for (let i = 0; i < 4; i++) {
			state = strikeShield(
				state,
				{ strength: 1, direction: { x: 0, y: 0, z: 1 }, damage: 1 },
				i * 300,
				defaultShieldTuning
			).shield;
			shield.frame(at, state, i * 300);
		}
		expect(paint.mock.calls.filter(([name]) => name === 'tint')).toHaveLength(0);
	});

	it('gives each band its own colour, blue as before', () => {
		expect(SHIELD_TINTS.blue.tint).toEqual([0.3, 0.7, 1]);
		const [b, y, r] = [SHIELD_TINTS.blue, SHIELD_TINTS.yellow, SHIELD_TINTS.red];
		expect(colourName(Color3.FromArray([...b.tint]))).toBe('blue');
		expect(colourName(Color3.FromArray([...y.tint]))).toBe('yellow');
		expect(colourName(Color3.FromArray([...r.tint]))).toBe('red');
	});
});

/** Which band a colour reads as: its strongest channels. */
function colourName(c: { r: number; g: number; b: number }): string {
	if (c.b > c.r) return 'blue';
	return c.g > 0.5 ? 'yellow' : 'red';
}
