// Scrap as it is drawn (#3438).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import type { ScrapShown } from '../../core/earth/scrapStep';
import { createScrapView, SHINE, shineAt } from './scrapView';

const EYE = { x: 0, y: 1.6, z: 5 };
const car = (place: number, shines = true): ScrapShown => ({
	place,
	shines,
	part: { kind: 'car', x: place, y: 0.7, z: 0, yaw: 0, floor: 0 }
});

describe('the shine (#3438)', () => {
	it('crosses each part once every few seconds, neighbours out of step', () => {
		const lit = Array.from({ length: SHINE.everyMs / 10 }, (_, k) => shineAt(3, k * 10));
		expect(lit.filter((k) => k !== null)).toHaveLength(SHINE.crossMs / 10);
		expect(shineAt(3, 50)).toBe(shineAt(3, 50 + SHINE.everyMs));
		const starts = [0, 1, 2].map(
			(n) => (SHINE.everyMs - ((n * 1373) % SHINE.everyMs)) % SHINE.everyMs
		);
		expect(new Set(starts).size).toBe(3);
	});

	it('is on the part while there is one, and an emptied one has only its hole', () => {
		const scene = new Scene(new NullEngine());
		const view = createScrapView(scene);
		const on = () =>
			scene.meshes
				.filter((m) => m.isEnabled())
				.map((m) => m.name)
				.sort();
		view.frame([], [], 0, EYE);
		expect(on()).toEqual([]);
		view.frame([car(0)], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual(['Scrap: engine', 'Scrap: hole', 'Scrap: shine']);
		view.frame([car(0)], [], SHINE.crossMs + 1, EYE);
		expect(on()).toEqual(['Scrap: engine', 'Scrap: hole']);
		view.frame([car(0, false)], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual(['Scrap: hole']);
		view.dispose();
		expect(scene.meshes).toEqual([]);
	});
});
