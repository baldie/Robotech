// The lifts' indicators (#465, #571), beyond the doors' leaves themselves
// (shutterView, #420, #529): a box over the doors showing the floor the car is
// at, in a lift's own dot-matrix lettering, on the landing's face and again
// inside the car over the same doors. One mesh, one draw call, unlit and flat
// like the leaves. The characters count the floors as the car travels; amber
// while the doors are shut, green as they open: the car is here.
import { Color3 } from '@babylonjs/core/Maths/math';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { CORE_WALL } from '../../core/city/interior';
import type { DrawnShutter } from '../../core/city/shutters';
import { coplanar } from '../coplanar';
import { cityHaze } from './hazePlugin';
import { WORLD_GROUP } from '../groups';
import { SHUTTER_PROUD } from './shutterView';

/** The box over the head (m): this far over it, this wide and high; its characters this high, this far apart. */
export const INDICATOR = { over: 0.1, width: 0.36, height: 0.2, glyph: 0.15, gap: 0.02 } as const;
/** The characters stand this far proud of the box, so they never fight it. */
const GLYPH_PROUD = 0.004;

/** The box's dark and the characters' two colours (linear-ish sRGB, as painted). */
export const LIFT_COLOURS = {
	box: [0.05, 0.05, 0.06],
	waiting: [1, 0.62, 0.12],
	here: [0.35, 0.95, 0.45]
} as const;

/**
 * The characters a stop's label is drawn in: the digits and R (the roof), a
 * lift's 5 by 7 dot matrix, a string a row, top first, # lit.
 */
export const GLYPHS: Readonly<Record<string, readonly string[]>> = {
	'0': [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
	'1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
	'2': [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
	'3': ['#####', '   # ', '  #  ', '   # ', '    #', '#   #', ' ### '],
	'4': ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
	'5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
	'6': ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
	'7': ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
	'8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
	'9': [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
	R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #']
};

/** The atlas: cell 0 solid (the box), then each glyph in GLYPHS' order. */
const CELLS = ['', ...Object.keys(GLYPHS)];
const CELL = { w: 40, h: 64 } as const;
const ATLAS = { w: 512, h: 64 } as const;

/** The atlas cells `label` is drawn in, two characters at most. Unknown ones are left out. */
export function labelCells(label: string): number[] {
	return [...label]
		.slice(0, 2)
		.map((c) => CELLS.indexOf(c))
		.filter((i) => i > 0);
}

/** The character atlas cell `cell` stands for, or '' for the box's solid cell. */
export function cellChar(cell: number): string {
	return CELLS[cell] ?? '';
}

export interface LiftView {
	/** These lift doors' indicators (at most the view's slots), showing `label`, or none. */
	frame(doors: readonly DrawnShutter[], label: string): void;
	/** What the indicators drew last: the characters' cells, for a headless check. */
	readonly shown: readonly number[];
	readonly triangles: number;
	/** The rendering group it draws in: WORLD_GROUP, or CAR_GROUP while a lift car rides (#634). */
	group(id: number): void;
	dispose(): void;
}

/** Quads per slot: outside and in, a box and two characters. */
const QUADS = 2 * 3;

function atlasTexture(scene: Scene): DynamicTexture | null {
	if (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined') return null;
	const texture = new DynamicTexture(
		'Lift indicator',
		{ width: ATLAS.w, height: ATLAS.h },
		scene,
		true
	);
	const g = texture.getContext() as unknown as CanvasRenderingContext2D;
	g.fillStyle = '#000';
	g.fillRect(0, 0, ATLAS.w, ATLAS.h);
	g.fillStyle = '#fff';
	g.fillRect(2, 2, CELL.w - 4, CELL.h - 4);
	const pitch = CELL.w / 5;
	const top = (CELL.h - pitch * 7) / 2;
	CELLS.forEach((c, i) => {
		const rows = GLYPHS[c];
		if (!rows) return;
		rows.forEach((row, y) => {
			for (let x = 0; x < 5; x++) {
				// The unlit dots faintly there, as a real matrix's are.
				g.fillStyle = row[x] === '#' ? '#fff' : '#1c1c1c';
				g.beginPath();
				g.arc(i * CELL.w + (x + 0.5) * pitch, top + (y + 0.5) * pitch, pitch * 0.4, 0, Math.PI * 2);
				g.fill();
			}
		});
	});
	texture.update(true);
	return texture;
}

export function createLiftView(scene: Scene, slots: number): LiftView {
	const quads = slots * QUADS;
	const positions = new Float32Array(quads * 4 * 3);
	const colors = new Float32Array(quads * 4 * 4).fill(1);
	const uvs = new Float32Array(quads * 4 * 2);
	const indices: number[] = [];
	for (let q = 0; q < quads; q++) {
		const i = q * 4;
		indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
	}
	const mesh = new Mesh('Lifts', scene);
	const data = new VertexData();
	data.positions = positions;
	data.colors = colors;
	data.uvs = uvs;
	data.indices = indices;
	data.applyToMesh(mesh, true);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	const material = cityHaze(new StandardMaterial('Lifts', scene));
	material.disableLighting = true;
	material.emissiveColor = Color3.White();
	material.diffuseColor = Color3.Black();
	material.specularColor = Color3.Black();
	material.backFaceCulling = false;
	const atlas = atlasTexture(scene);
	if (atlas) material.diffuseTexture = atlas;
	// A few centimetres off its wall: past a kilometre that is under a depth step (#486).
	coplanar(material, 'liftGlyph');
	mesh.material = material;
	let shown: number[] = [];

	/**
	 * Quad `q`: centred at (x, y, z), `w` wide along (rx, rz) and `h` high,
	 * sampling atlas cell `cell` in colour `c`. Corners from the viewer's
	 * lower left, anticlockwise, so the cell reads the right way round.
	 */
	const quad = (
		q: number,
		[x, y, z]: readonly [number, number, number],
		[rx, rz]: readonly [number, number],
		w: number,
		h: number,
		cell: number,
		c: readonly number[]
	) => {
		const hw = w / 2,
			hh = h / 2;
		positions.set(
			[
				x - rx * hw,
				y - hh,
				z - rz * hw,
				x + rx * hw,
				y - hh,
				z + rz * hw,
				x + rx * hw,
				y + hh,
				z + rz * hw,
				x - rx * hw,
				y + hh,
				z - rz * hw
			],
			q * 12
		);
		// The DynamicTexture's v runs up from the canvas's foot.
		const u0 = (cell * CELL.w) / ATLAS.w,
			u1 = ((cell + 1) * CELL.w) / ATLAS.w;
		uvs.set([u0, 0, u1, 0, u1, 1, u0, 1], q * 8);
		for (let k = 0; k < 4; k++) {
			const o = (q * 4 + k) * 4;
			colors[o] = c[0]!;
			colors[o + 1] = c[1]!;
			colors[o + 2] = c[2]!;
			colors[o + 3] = 1;
		}
	};

	return {
		triangles: quads * 2,
		get shown() {
			return shown;
		},
		frame(doors, label) {
			const n = Math.min(doors.length, slots);
			if (!n) {
				shown = [];
				mesh.setEnabled(false);
				return;
			}
			positions.fill(0);
			const cells = labelCells(label);
			shown = cells;
			const gw = (INDICATOR.glyph * CELL.w) / CELL.h;
			const span = cells.length * gw + Math.max(0, cells.length - 1) * INDICATOR.gap;
			for (let s = 0; s < n; s++) {
				const { door, open } = doors[s]!;
				const [ox, oz] = door.out;
				const mx = (door.a[0] + door.b[0]) / 2,
					mz = (door.a[1] + door.b[1]) / 2;
				const y = door.y1 + INDICATOR.over + INDICATOR.height / 2;
				const c = open > 0 ? LIFT_COLOURS.here : LIFT_COLOURS.waiting;
				// Outside on the landing, as proud as the shutter; inside the car, off its wall's inner face.
				const faces = [
					{ d: SHUTTER_PROUD, f: 1 },
					{ d: -CORE_WALL - SHUTTER_PROUD, f: -1 }
				];
				faces.forEach(({ d, f }, side) => {
					const q = s * QUADS + side * 3;
					// The viewer looks along -f·out: their right is that turned a right angle.
					const right = [-oz * f, ox * f] as const;
					const bx = mx + ox * d,
						bz = mz + oz * d;
					quad(q, [bx, y, bz], right, INDICATOR.width, INDICATOR.height, 0, LIFT_COLOURS.box);
					const gx = bx + ox * f * GLYPH_PROUD,
						gz = bz + oz * f * GLYPH_PROUD;
					cells.forEach((cell, k) => {
						const off = -span / 2 + gw / 2 + k * (gw + INDICATOR.gap);
						const at = [gx + right[0] * off, y, gz + right[1] * off] as const;
						quad(q + 1 + k, at, right, gw, INDICATOR.glyph, cell, c);
					});
				});
			}
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
			mesh.updateVerticesData(VertexBuffer.UVKind, uvs);
			mesh.setEnabled(true);
		},
		group(id) {
			mesh.renderingGroupId = id;
		},
		dispose() {
			mesh.dispose();
			atlas?.dispose();
			material.dispose();
		}
	};
}
