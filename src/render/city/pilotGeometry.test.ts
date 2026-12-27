import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PILOT_SLOTS, pilotParts, slotOf, toDisplay, type PilotPrimitive } from './pilotGeometry';

/** The shipped model's materials, from its glTF JSON chunk. */
function shippedMaterials(): string[] {
	const glb = readFileSync('public/assets/pilot/slice/pilot.glb');
	const length = glb.readUInt32LE(12);
	const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as {
		materials: { name: string }[];
	};
	return json.materials.map((m) => m.name);
}

/** One triangle, every corner on joint `joint`. */
function tri(material: string, color: [number, number, number], joint: number): PilotPrimitive {
	return {
		material,
		color,
		positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
		indices: [0, 1, 2],
		joints: [joint, 0, 0, 0, joint, 0, 0, 0, joint, 0, 0, 0],
		weights: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
	};
}

describe("the pilot's meshes (#421)", () => {
	it('keep accent and squadron each a slot of its own, for a player’s colours', () => {
		const materials = shippedMaterials();
		expect(materials).toContain('accent');
		expect(materials).toContain('squadron');
		expect(slotOf('accent')).toBe('accent');
		expect(slotOf('squadron')).toBe('squadron');
		// Red is fixed detail: never recoloured with the accent.
		expect(slotOf('red')).toBe('body');
		for (const m of materials.filter((m) => m !== 'accent' && m !== 'squadron'))
			expect(slotOf(m), m).toBe('body');
		expect(new Set(PILOT_SLOTS).size).toBe(3);
	});

	it('are inked at every crease, unless their picture has its lines drawn on (#3401)', () => {
		const least = (p: PilotPrimitive) => Math.min(...pilotParts([p])[0]!.bary);
		expect(least(tri('Suit', [1, 1, 1], 0))).toBe(0);
		const normals = [0, 0, 1, 0, 0, 1, 0, 0, 1];
		expect(least({ ...tri('Suit', [1, 1, 1], 0), normals, drawn: true })).toBeGreaterThanOrEqual(1);
	});

	it('keep the corners a drawn one shares: only ink needs each triangle its own (#3401)', () => {
		const quad: PilotPrimitive = {
			material: 'Suit',
			color: [1, 1, 1],
			positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0],
			normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
			uvs: [0, 0, 1, 0, 0, 1, 1, 1],
			indices: [0, 1, 2, 2, 1, 3],
			joints: [1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4, 0, 0, 0],
			weights: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
			drawn: true
		};
		// Two of them: the second's corners come after the first's.
		const [part] = pilotParts([quad, quad]);
		expect(part!.positions.length).toBe(8 * 3);
		expect([...part!.indices]).toEqual([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
		expect([...part!.joints.subarray(12, 16)]).toEqual([4, 0, 0, 0]);
		expect([...part!.uvs.subarray(6, 8)]).toEqual([1, 1]);
		expect([...part!.normals.subarray(0, 3)]).toEqual([0, 0, 1]);
		expect(pilotParts([{ ...quad, drawn: false }])[0]!.positions.length).toBe(6 * 3);
	});

	it('fold the model into one mesh a slot, colours on the body’s vertices and in the others’ tint', () => {
		const parts = pilotParts([
			tri('suit_white', [0.9, 0.9, 0.9], 1),
			tri('navy', [0.2, 0.25, 0.4], 2),
			tri('accent', [0.9, 0.2, 0.2], 3),
			tri('squadron', [1, 0.8, 0.1], 4),
			tri('red', [0.9, 0.2, 0.2], 5)
		]);
		expect(parts.map((p) => p.slot)).toEqual(['body', 'accent', 'squadron']);
		const [body, accent, squadron] = parts;
		expect(body!.indices.length).toBe(9);
		expect(body!.tint).toEqual([1, 1, 1]);
		expect([...body!.colors.subarray(12, 16)].map((c) => +c.toFixed(3))).toEqual([
			0.2, 0.25, 0.4, 1
		]);
		expect(accent!.tint).toEqual([0.9, 0.2, 0.2]);
		expect([...accent!.colors.subarray(0, 4)]).toEqual([1, 1, 1, 1]);
		expect(squadron!.tint).toEqual([1, 0.8, 0.1]);
	});

	it('carry each corner’s joints and weights through the inking', () => {
		const [body] = pilotParts([tri('suit_white', [1, 1, 1], 7), tri('black', [0, 0, 0], 9)]);
		expect(body!.joints.length).toBe(6 * 4);
		expect(body!.joints[0]).toBe(7);
		expect(body!.joints[3 * 4]).toBe(9);
		expect(body!.weights[3 * 4]).toBe(1);
		expect(body!.bary.length).toBe(6 * 3);
	});

	it('carry each corner’s UVs through the inking, for a textured model (#649)', () => {
		const textured = { ...tri('pilot', [1, 1, 1], 3), uvs: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6] };
		const [body] = pilotParts([textured]);
		expect([...body!.uvs].map((u) => +u.toFixed(3))).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
		// Untextured, every corner reads the middle of the white swatch.
		const [plain] = pilotParts([tri('suit_white', [1, 1, 1], 3)]);
		expect(plain!.uvs.length).toBe(3 * 2);
	});

	it('reads glTF’s linear colours in display values, as the city’s shader does', () => {
		expect(toDisplay(0)).toBe(0);
		expect(toDisplay(1)).toBeCloseTo(1, 6);
		expect(toDisplay(0.045)).toBeCloseTo(0.235, 2);
	});
});

describe('the stand-in (#222)', () => {
	it('is gone: the pilot is the model, not boxes', () => {
		const view = readFileSync('src/render/city/pilotView.ts', 'utf8');
		expect(view).not.toMatch(/from '\.\/geometry'/);
		expect(view).not.toMatch(/function (body|leg|arm)\(/);
		expect(view).toMatch(/PILOT_FILE/);
	});
});
