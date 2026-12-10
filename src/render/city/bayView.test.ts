import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { riseOf, SPARE } from '../../core/spare/spare';
import { BAY_LOOK, createBayView } from './bayView';
import { CITY_LOOK } from './looks';

describe('the spare’s bay doors, drawn (#451)', () => {
	const eye = { x: 0, y: 10, z: -40 };
	const bay = { at: { x: 100, y: 0, z: 50 }, atMs: 0 };

	it('draws nothing until a bay opens, then four calls and under 1k triangles', () => {
		const view = createBayView(new Scene(new NullEngine()), CITY_LOOK);
		view.frame(null, null, eye);
		expect(view.stats()).toEqual({ drawCalls: 0, triangles: 0 });
		view.frame(bay, riseOf(bay, SPARE.doorsMs + SPARE.riseMs), eye);
		const { drawCalls, triangles } = view.stats();
		expect(drawCalls).toBe(4);
		expect(triangles).toBeGreaterThan(0);
		expect(triangles).toBeLessThan(1000);
		view.frame(null, null, eye);
		expect(view.stats().drawCalls).toBe(0);
	});

	it('slides the leaves apart clear of the opening, and brings the deck up to the street', () => {
		const scene = new Scene(new NullEngine());
		const view = createBayView(scene, CITY_LOOK);
		const leaf = (name: string) => scene.getMeshByName(name)!;
		const deck = scene.getMeshByName('Bay: deck')!;
		view.frame(bay, riseOf(bay, 0), eye);
		expect(leaf('Bay: leaf -').position.x).toBeCloseTo(bay.at.x, 6);
		expect(deck.position.y).toBeCloseTo(bay.at.y - SPARE.depth, 6);
		view.frame(bay, riseOf(bay, SPARE.doorsMs + SPARE.riseMs), eye);
		const open = leaf('Bay: leaf +').position.x - bay.at.x;
		expect(open).toBeGreaterThanOrEqual(BAY_LOOK.opening / 2);
		expect(leaf('Bay: leaf -').position.x).toBeCloseTo(bay.at.x - open, 6);
		expect(deck.position.y).toBeCloseTo(bay.at.y, 6);
	});
});
