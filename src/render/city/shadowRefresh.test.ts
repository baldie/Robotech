import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { describe, expect, it } from 'vitest';
import { MapState, vertexEdited, type Drawn } from './shadowRefresh';

function mesh(over: Partial<{ enabled: boolean; visible: boolean; count: number }> = {}) {
	const m = { enabled: true, visible: true, count: 0, ...over };
	return {
		state: m,
		mesh: {
			isEnabled: () => m.enabled,
			get isVisible() {
				return m.visible;
			},
			get thinInstanceCount() {
				return m.count;
			}
		} as unknown as AbstractMesh
	};
}

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe('MapState (#795)', () => {
	it('draws the first frame, then only when an input changes', () => {
		const a = mesh();
		const b = mesh({ count: 3 });
		const world = [...I];
		const drawn: Drawn[] = [
			{ mesh: a.mesh, world: null },
			{ mesh: b.mesh, world }
		];
		const state = new MapState();
		const light = [...I];
		expect(state.changed(light, 0, drawn)).toBe(true);
		expect(state.changed(light, 0, drawn)).toBe(false);

		light[12] = 0.5;
		expect(state.changed(light, 0, drawn)).toBe(true);
		expect(state.changed(light, 0, drawn)).toBe(false);

		expect(state.changed(light, 1, drawn)).toBe(true);
		expect(state.changed(light, 1, drawn)).toBe(false);

		world[13] = 2;
		expect(state.changed(light, 1, drawn)).toBe(true);
		expect(state.changed(light, 1, drawn)).toBe(false);

		b.state.count = 4;
		expect(state.changed(light, 1, drawn)).toBe(true);
		a.state.visible = false;
		expect(state.changed(light, 1, drawn)).toBe(true);
		expect(state.changed(light, 1, drawn)).toBe(false);
	});

	it('redraws for a caster that rewrote its vertices, and only then (#3526)', () => {
		const a = mesh();
		const drawn: Drawn[] = [{ mesh: a.mesh, world: [...I] }];
		const state = new MapState();
		state.changed(I, 0, drawn);
		expect(state.changed(I, 0, drawn)).toBe(false);
		vertexEdited(a.mesh);
		expect(state.changed(I, 0, drawn)).toBe(true);
		expect(state.changed(I, 0, drawn)).toBe(false);
	});

	it('notices a mesh in, out, or swapped for another', () => {
		const a = mesh();
		const b = mesh();
		const state = new MapState();
		state.changed(I, 0, [{ mesh: a.mesh, world: null }]);
		expect(state.changed(I, 0, [{ mesh: a.mesh, world: null }])).toBe(false);
		expect(state.changed(I, 0, [{ mesh: b.mesh, world: null }])).toBe(true);
		expect(
			state.changed(I, 0, [
				{ mesh: b.mesh, world: null },
				{ mesh: a.mesh, world: null }
			])
		).toBe(true);
		expect(state.changed(I, 0, [{ mesh: b.mesh, world: null }])).toBe(true);
		expect(state.changed(I, 0, [])).toBe(true);
		expect(state.changed(I, 0, [])).toBe(false);
	});

	it('draws again after a reset', () => {
		const state = new MapState();
		state.changed(I, 0, []);
		state.reset();
		expect(state.changed(I, 0, [])).toBe(true);
	});
});
