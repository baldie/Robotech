import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PEEK, peekLit } from '../../core/earth/peek';
import { floorSpots, HOUSE, peeker, peekOn, plain, world } from '../../core/earth/peek.checks';
import { peekLight, type Scout } from '../../core/earth/scout';
import { dayMapSteps, dayToneAt } from './daylightView';
import { cityMaterial } from './index';
import { CITY_LOOK } from './looks';
import { createSearchLight, SEARCH_DECL, SEARCH_DEFINE } from './searchLight';

const scenes: Scene[] = [];
const newScene = () => {
	const scene = new Scene(new NullEngine());
	scenes.push(scene);
	return scene;
};
afterEach(() => {
	for (const s of scenes.splice(0)) s.dispose();
});

const inside = world.peek!.inside(HOUSE);
const opened = (): Scout =>
	peekOn(peeker(), 1, null, { until: (s) => s.scout.mind.peek !== undefined }).at(-1)!.scout;

/** The house's material as its rooms are drawn, and what it was made with. */
function roomOf(scene: Scene): { defines: string[]; m: ShaderMaterial } {
	const steps = dayMapSteps(scene, inside);
	let r = steps.next();
	while (!r.done) r = steps.next();
	const m = cityMaterial(scene, 'room', CITY_LOOK, { day: r.value });
	return { defines: m.options.defines, m };
}

describe('the searching eye’s light on the walls (#3237)', () => {
	it('is in the rooms’ shader from the start, dark, and only with the toggle on', () => {
		const lit = newScene();
		const light = createSearchLight(lit);
		const { defines } = roomOf(lit);
		expect(defines).toContain(SEARCH_DEFINE);
		expect(light.strength).toBe(0);
		// No light made (the toggle off): the shader is the one it was.
		expect(roomOf(newScene()).defines).not.toContain(SEARCH_DEFINE);
	});

	it('comes on with the Scout’s eye, in the pilot’s own house only, and goes with it', () => {
		const scene = newScene();
		const light = createSearchLight(scene);
		const s = opened();
		const at = (scouts: readonly Scout[], w = world, house = HOUSE) => {
			light.frame(scouts, w, house, 1);
			return light.strength;
		};
		expect(at([s])).toBe(1);
		expect(at([s], world, HOUSE + 1), 'the pilot is elsewhere').toBe(0);
		expect(at([s], world, -1), 'the pilot is outdoors').toBe(0);
		expect(at([s])).toBe(1);
		expect(at([{ ...s, health: { ...s.health, left: 0 } }]), 'shot down').toBe(0);
		expect(at([s], plain)).toBe(0);
		expect(at([])).toBe(0);
	});

	it('draws what core says is lit, and lays it on the pilot too', () => {
		const scene = newScene();
		const light = createSearchLight(scene);
		roomOf(scene);
		light.frame([opened()], world, HOUSE, 1);
		expect(light.fan?.data.length).toBe(PEEK.fan.rays * 8);
		let on = 0;
		// Moments through its sweep, a third of a second apart.
		const steps = peekOn(opened(), 4, null).filter((_, k) => k % 20 === 0);
		for (const { scout: s } of steps) {
			light.frame([s], world, HOUSE, 1);
			const l = peekLight(s, world)!;
			for (const p of floorSpots(inside)) {
				const chest = { ...p, y: p.y + 1.1 };
				const lit = peekLit(l, chest);
				expect(light.at(chest.x, chest.y, chest.z)).toBe(lit ? 1 : 0);
				if (!lit) continue;
				on++;
				const [r, g] = dayToneAt(scene, p.x, p.y, p.z);
				expect(r).toBeGreaterThan(2 * g);
			}
		}
		expect(on).toBeGreaterThan(40);
	});

	it('stays on the ground floor, in the shader as in core, whatever is upstairs', () => {
		const scene = newScene();
		const light = createSearchLight(scene);
		const { m } = roomOf(scene);
		const set = vi.spyOn(m, 'setVector2');
		// A house of two storeys.
		const id = 5;
		const s = peekOn(peeker(id), 1, null, {
			until: (x) => x.scout.mind.peek !== undefined
		}).at(-1)!.scout;
		light.frame([s], world, id, 1);
		expect(light.strength).toBe(1);
		const [ground, above] = world.peek!.inside(id).floors;
		const room = set.mock.calls.filter(([name]) => name === 'eyeRoom').at(-1)![1];
		// Its own floor and ceiling are lit; the floor over them, and all that stands on it, is not.
		expect(room.x).toBeLessThan(ground!.y);
		expect(room.y).toBeGreaterThan(ground!.ceiling);
		expect(room.y).toBeLessThan(above!.y);
		expect(m.options.uniforms).toContain('eyeRoom');
		expect(SEARCH_DECL).toMatch(/pos\.y < eyeRoom\.x \|\| pos\.y > eyeRoom\.y\) return 0\.0/);
		// Core's eyes agree, right up the middle of the beam.
		const l = peekLight(s, world)!;
		for (const p of floorSpots(l.inside)) {
			const up = { ...p, y: above!.y + 0.5 };
			const yaw = Math.atan2(up.x - l.eye.x, up.z - l.eye.z);
			expect(peekLit({ ...l, yaw }, up)).toBe(false);
		}
	});
});
