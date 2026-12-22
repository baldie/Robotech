/**
 * The Miss Macross board and posters go with their buildings (#2542): a piece
 * is drawn while its building stands and not once it has fallen; the others stay.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { missMacross } from '../../core/city/billboard';
import { cityLayout } from '../../core/city/layout';
import { createBillboardView } from './billboardView';
import { CITY_LOOK } from './looks';

afterEach(() => vi.unstubAllGlobals());

describe('the billboard when its building falls', () => {
	it('drops only the fallen building’s piece, and brings it back on a reset', () => {
		const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
		vi.stubGlobal(
			'OffscreenCanvas',
			class {
				getContext() {
					return ctx;
				}
			}
		);
		const layout = cityLayout(5);
		const placed = missMacross(layout);
		const scene = new Scene(new NullEngine());
		const down = new Set<number>();
		const view = createBillboardView(scene, placed, CITY_LOOK, (b) => down.has(b));
		expect(view).not.toBeNull();
		const pieces = view!.pieces;
		const boardOf = pieces.find((p) => p.building === placed.billboard!.building)!;
		const drawn = () => pieces.filter((p) => p.mesh.isEnabled()).length;
		const tick = () => scene.onBeforeRenderObservable.notifyObservers(scene);
		tick();
		expect(drawn()).toBe(pieces.length);
		down.add(boardOf.building);
		tick();
		expect(boardOf.mesh.isEnabled()).toBe(false);
		expect(drawn()).toBe(pieces.length - 1);
		down.clear();
		tick();
		expect(drawn()).toBe(pieces.length);
		scene.dispose();
	});
});
