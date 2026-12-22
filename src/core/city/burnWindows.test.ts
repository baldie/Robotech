// The windows a hurt building burns from: its facade's real panes (#1710).
import { describe, expect, it } from 'vitest';
import { burnWindows, BURN_WINDOWS, fireWindows } from './burnWindows';
import { facadeGlass } from './facade';
import { macrossCity } from './levels';
import { facetsOf } from './stairFrame';
import { hasTallLobby } from './tallLobby';
import { STAGE_SMOKE } from '../smoke/stageSmoke';

const layout = macrossCity(5, { avenue: false, hull: false });
const standing = layout.buildings
	.map((b, id) => ({ b, id }))
	.filter(({ b }) => b.parts.length && !b.bunker && !b.depot && !b.prefab);

describe('burning windows (#1710)', () => {
	it('lie on real panes: glass where the facade paints it, inside its wall', () => {
		let checked = 0;
		for (const { b, id } of standing.slice(0, 60)) {
			for (const w of burnWindows(layout, id, STAGE_SMOKE.windows.lastLeg)) {
				// Its spot stands off the pane's middle by the offset, low in the opening.
				expect(w.at.x).toBeCloseTo(w.x + w.out[0] * BURN_WINDOWS.off, 6);
				expect(w.at.z).toBeCloseTo(w.z + w.out[1] * BURN_WINDOWS.off, 6);
				expect(w.at.y).toBeGreaterThan(w.sill);
				expect(w.at.y).toBeLessThan(w.head);
				expect(w.left).toBeLessThanOrEqual(-w.half + 1e-6);
				expect(w.right).toBeGreaterThanOrEqual(w.half - 1e-6);
				// The facade is glass there: find its wall and ask the shader's own table.
				const hit = b.parts.some((p, k) =>
					facetsOf(p, () => false).some((f) => {
						const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
						const s = (w.x - f.a[0]) * w.along[0] + (w.z - f.a[1]) * w.along[1];
						const off = (w.x - f.a[0]) * f.out[0] + (w.z - f.a[1]) * f.out[1];
						if (Math.abs(off) > 1e-3 || s < 0 || s > len) return false;
						if (Math.abs(f.out[0] - w.out[0]) + Math.abs(f.out[1] - w.out[1]) > 1e-6) return false;
						const ground = Math.min(...b.parts.map((q) => q.y0));
						const y = (w.sill + w.head) / 2 - ground;
						return facadeGlass(
							p.facade,
							p.shops,
							f.u0 + s * f.uScale,
							y,
							f.faceTop - ground,
							k === 0 && hasTallLobby(b),
							f.uEnd
						);
					})
				);
				expect(hit).toBe(true);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(100);
	});

	it("are the same every run, and the heavy stage's few are the last leg's first", () => {
		const id = standing[Math.floor(standing.length / 2)]!.id;
		const a = burnWindows(layout, id, STAGE_SMOKE.windows.lastLeg);
		expect(burnWindows(macrossCity(5, { avenue: false, hull: false }), id, a.length)).toEqual(a);
		expect(burnWindows(layout, id, STAGE_SMOKE.windows.heavy)).toEqual(
			a.slice(0, STAGE_SMOKE.windows.heavy)
		);
	});

	it('spread round the walls and up the floors at the last leg', () => {
		// A row building can open on one side only (its others against its neighbours).
		let tall = 0,
			round = 0;
		for (const { b, id } of standing) {
			const ground = Math.min(...b.parts.map((p) => p.y0));
			const top = Math.max(...b.parts.map((p) => p.y1));
			if (top - ground < 14) continue;
			const ws = burnWindows(layout, id, STAGE_SMOKE.windows.lastLeg);
			if (ws.length < STAGE_SMOKE.windows.lastLeg) continue;
			tall++;
			const faces = new Set(ws.map((w) => `${w.out[0].toFixed(2)},${w.out[1].toFixed(2)}`));
			const floors = new Set(ws.map((w) => Math.floor((w.sill - ground) / BURN_WINDOWS.storey)));
			if (faces.size >= 2) round++;
			expect(floors.size).toBeGreaterThanOrEqual(2);
		}
		expect(tall).toBeGreaterThan(5);
		expect(round / tall).toBeGreaterThan(0.6);
	});

	it('fall back to spots off the walls for a building with no panes', () => {
		for (const { id } of standing.slice(0, 80)) {
			const spots = fireWindows(layout, id, 4);
			expect(spots.length).toBeGreaterThan(0);
		}
	});
});
