import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import type { ItemRef, KitId } from '../../core/city/kits';
import { turnedShaft } from '../../core/spacy/shaft';
import { proceduralSource, type KitItems } from './kitView';
import { createStrikeView, type StrikeFrame } from './strikeView';

const cached = new WeakMap<Scene, Map<KitId, KitItems>>();

function unitTri() {
	return {
		positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
		indices: new Uint32Array([0, 1, 2]),
		colors: new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1])
	};
}

vi.mock('./kitView', async (actual) => {
	const mod = await actual<typeof import('./kitView')>();
	return {
		...mod,
		loadKit: (scene: Scene, id: KitId): Promise<KitItems> => {
			let byKit = cached.get(scene);
			if (!byKit) cached.set(scene, (byKit = new Map()));
			let items = byKit.get(id);
			if (!items) {
				const map = new Map<ItemRef, ReturnType<typeof mod.proceduralSource>>();
				if (id === 'beacon') {
					map.set('beacon/beacon' as ItemRef, mod.proceduralSource(scene, 'src beacon', unitTri()));
				} else if (id === 'destroid') {
					for (const item of ['destroid/body', 'destroid/legA', 'destroid/legB'] as ItemRef[])
						map.set(item, mod.proceduralSource(scene, `src ${item}`, unitTri()));
				}
				items = map;
				byKit.set(id, items);
			}
			return Promise.resolve(items);
		}
	};
});

// Keep `proceduralSource` imported so TypeScript checks the module export shape.
void proceduralSource;

const activeFrame: StrikeFrame = {
	eye: { x: 0, y: 20, z: -20 },
	ms: 100,
	beacons: [{ x: 10, y: 0, z: 10, yaw: 0 }],
	lamp: { x: 10, y: 0, z: 10 },
	destroid: {
		pose: { at: { x: 0, y: 0, z: 0 }, yaw: 0, walked: 2, walking: 1, sinceShot: 120 },
		gait: {
			legs: [
				{ swing: 0.1, lift: 0.2 },
				{ swing: -0.1, lift: 0 }
			],
			rise: 0.1,
			sway: 0.02,
			recoil: 0.05,
			kick: 0.1
		}
	},
	rounds: [
		{ kind: 'shell', at: { x: 15, y: 20, z: 15 }, heading: { x: 1, y: 0, z: 0 } },
		{ kind: 'missile', at: { x: 18, y: 22, z: 12 }, heading: { x: 0, y: 0, z: 1 } }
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

const emptyFrame: StrikeFrame = {
	eye: { x: 0, y: 20, z: -20 },
	ms: 0,
	beacons: [],
	lamp: null,
	destroid: null,
	rounds: [],
	marks: [],
	hatch: null
};

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('StrikeView cleanup on leave and rebuild on return (#3654)', () => {
	it('clears thin-instanced beacon and Destroid meshes on empty frame, disposes all meshes, and rebuilds cleanly', async () => {
		const scene = new Scene(new NullEngine());
		const strike = createStrikeView(scene);
		await flush();
		strike.frame(activeFrame);

		const strikeMeshes = () => scene.meshes.filter((m) => m.name.startsWith('Strike:'));
		expect(strike.stats().drawCalls).toBeGreaterThan(0);
		expect(strikeMeshes().some((m) => m.name.startsWith('Strike: beacon') && m.isEnabled())).toBe(
			true
		);
		expect(strikeMeshes().some((m) => m.name.startsWith('Strike: Destroid') && m.isEnabled())).toBe(
			true
		);

		// Empty frame hides every Strike mesh including thin-instanced beacon/Destroid sets.
		strike.frame(emptyFrame);
		expect(strike.stats().drawCalls).toBe(0);
		expect(strikeMeshes().filter((m) => !m.isDisposed() && m.isEnabled())).toEqual([]);

		// Re-activate, then dispose (as arrivalFlow.leave does): nothing remains live in the scene.
		strike.frame(activeFrame);
		expect(strike.stats().drawCalls).toBeGreaterThan(0);
		strike.dispose();
		expect(strikeMeshes().filter((m) => !m.isDisposed())).toEqual([]);

		// Second arrival creates a fresh StrikeView reusing the scene's cached kits cleanly.
		const second = createStrikeView(scene);
		await flush();
		second.frame(activeFrame);
		expect(second.stats().drawCalls).toBeGreaterThan(0);
		expect(strikeMeshes().some((m) => m.name.startsWith('Strike: beacon') && m.isEnabled())).toBe(
			true
		);
		expect(strikeMeshes().some((m) => m.name.startsWith('Strike: Destroid') && m.isEnabled())).toBe(
			true
		);

		second.dispose();
		expect(strikeMeshes().filter((m) => !m.isDisposed())).toEqual([]);
		scene.dispose();
	});
});
