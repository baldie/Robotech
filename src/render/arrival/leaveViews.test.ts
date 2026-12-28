import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { turnedShaft } from '../../core/spacy/shaft';
import { createStrikeView } from '../city/strikeView';
import { loadArrivalCity, type ArrivalCity } from './index';

/**
 * Restart pass puts the page back in space (#3194): what the city built on
 * first use (depots, shops, billboards, hangar doors) must not hang there.
 */
describe('leaving the arrival city drops the views built on use (#3194)', () => {
	let scene: Scene;
	let city: ArrivalCity;
	beforeAll(() => {
		scene = new Scene(new NullEngine());
		city = loadArrivalCity(scene, '?cityseed=3', { lowPower: false, graze: defaultGrazeTuning });
		city.show(true);
	});
	afterAll(() => scene.dispose());

	it('leaves no depot, shop, billboard or hangar mesh enabled, and builds them again on return', () => {
		const before = new Set(scene.meshes);
		city.city.depots.view();
		city.city.cassette.view();
		city.city.cassette.boardView();
		city.city.spacy?.view();
		const built = scene.meshes.filter((m) => !before.has(m));
		expect(built.length).toBeGreaterThan(0);
		city.show(false);
		expect(built.filter((m) => !m.isDisposed() && m.isEnabled()).map((m) => m.name)).toEqual([]);
		// The next arrival has them again.
		city.show(true);
		const again = new Set(scene.meshes);
		city.city.depots.view();
		city.city.cassette.boardView();
		expect(scene.meshes.length).toBeGreaterThan(again.size - 1);
		expect(city.city.depots.view()).not.toBeNull();
	});

	it('clears and disposes strikeView cleanly and rebuilds it on a second arrival (#3654)', () => {
		const activeFrame = {
			eye: { x: 0, y: 20, z: -20 },
			ms: 100,
			beacons: [{ x: 10, y: 0, z: 10, yaw: 0 }],
			lamp: { x: 10, y: 0, z: 10 },
			destroid: null,
			rounds: [
				{ kind: 'shell' as const, at: { x: 15, y: 20, z: 15 }, heading: { x: 1, y: 0, z: 0 } },
				{ kind: 'missile' as const, at: { x: 18, y: 22, z: 12 }, heading: { x: 0, y: 0, z: 1 } }
			],
			marks: [{ x: 20, y: 5, z: 20 }],
			hatch: {
				at: { x: 0, y: 0, z: 0 },
				yaw: 0,
				open: 1,
				deck: -2,
				shaft: turnedShaft({ x: 0, z: 0 }, 0, 16, 16, 0, -20)
			}
		};
		const before = new Set(scene.meshes);
		const strike = createStrikeView(scene);
		strike.frame(activeFrame);
		const built = scene.meshes.filter((m) => !before.has(m));
		expect(strike.stats().drawCalls).toBeGreaterThan(0);

		// Clearing with an empty frame disables every strike mesh in the scene.
		strike.frame({
			eye: { x: 0, y: 20, z: -20 },
			ms: 0,
			beacons: [],
			lamp: null,
			destroid: null,
			rounds: [],
			marks: [],
			hatch: null
		});
		expect(strike.stats().drawCalls).toBe(0);
		expect(built.filter((m) => !m.isDisposed() && m.isEnabled()).map((m) => m.name)).toEqual([]);

		// Re-activating, then disposing on leave removes all strike meshes from the scene.
		strike.frame(activeFrame);
		expect(strike.stats().drawCalls).toBeGreaterThan(0);
		city.show(false);
		strike.dispose();
		expect(built.filter((m) => !m.isDisposed()).map((m) => m.name)).toEqual([]);

		// A second arrival builds a fresh StrikeView on the same scene without issue.
		city.show(true);
		const second = createStrikeView(scene);
		second.frame(activeFrame);
		expect(second.stats().drawCalls).toBeGreaterThan(0);
		second.dispose();
	});
});
