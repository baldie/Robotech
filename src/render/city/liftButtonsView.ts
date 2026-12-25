// The lift's floor buttons on the car's wall (#577): one quad, one draw call,
// its face a canvas painted as the floor grid looked on screen (#465, #514):
// a dark panel in a green frame, amber numbers, the car's floor filled green,
// and the button the reticle rests on filled white with black numbers, as the
// menus' focus is. Repainted only when what it shows changes. Unlit, like the
// indicator over the doors.
import { Color3 } from '@babylonjs/core/Maths/math';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { buttonCell, LIFT_BUTTONS, type ButtonPanel } from '../../core/city/liftButtons';
import { coplanar } from '../coplanar';
import { cityHaze } from './hazePlugin';
import { WORLD_GROUP } from '../groups';

/** The grid's colours on screen (ui/theme.css), painted on the wall. */
export const BUTTON_COLOURS = {
	fill: '#04150b',
	frame: '#2fbf5a',
	amber: '#ffb43c',
	here: '#8dffa8',
	aimed: '#ffffff'
} as const;

const CANVAS = { w: 512, h: 1024 } as const;
/** The panel's quad: what it takes out of the lobbies' cap. */
export const LIFT_BUTTON_TRIANGLES = 2;

/** What the panel shows: the buttons' labels, the car's floor, the one aimed at (-1 none). */
export interface ButtonFace {
	readonly labels: readonly string[];
	readonly here: number;
	readonly aimed: number;
	/** The car is moving: the panel waits, dimmed. */
	readonly moving: boolean;
}

export interface LiftButtonsView {
	/** The panel on the wall showing `face`, or put away (null). */
	frame(panel: ButtonPanel | null, face: ButtonFace | null): void;
	readonly triangles: number;
	/** The rendering group it draws in: WORLD_GROUP, or CAR_GROUP while a lift car rides (#634). */
	group(id: number): void;
	dispose(): void;
}

export function createLiftButtonsView(scene: Scene): LiftButtonsView {
	const positions = new Float32Array(12);
	const uvs = new Float32Array(8);
	const mesh = new Mesh('Lift buttons', scene);
	const data = new VertexData();
	data.positions = positions;
	data.uvs = uvs;
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh, true);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	const material = cityHaze(new StandardMaterial('Lift buttons', scene));
	material.disableLighting = true;
	material.emissiveColor = Color3.White();
	material.diffuseColor = Color3.Black();
	material.specularColor = Color3.Black();
	material.backFaceCulling = false;
	coplanar(material, 'liftButtons');
	mesh.material = material;
	const canvas =
		typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined'
			? null
			: new DynamicTexture('Lift buttons', { width: CANVAS.w, height: CANVAS.h }, scene, true);
	if (canvas) {
		// Blank until a lift is ridden, but uploaded now: a canvas texture never uploaded is
		// never ready, and the loading card waited its whole cap on this one (#3094).
		canvas.update(true);
		material.diffuseTexture = canvas;
	}
	let painted = '';

	/** Paints the buttons; returns the share of the canvas used, across and down. */
	function paint(p: ButtonPanel, face: ButtonFace): { u: number; v: number } {
		const cell = Math.floor(Math.min(CANVAS.w / p.cols, CANVAS.h / p.rows));
		const used = { u: (cell * p.cols) / CANVAS.w, v: (cell * p.rows) / CANVAS.h };
		const key = [p.cols, p.rows, face.labels.join(), face.here, face.aimed, face.moving].join('|');
		if (!canvas || key === painted) return used;
		painted = key;
		const g = canvas.getContext() as unknown as CanvasRenderingContext2D;
		g.clearRect(0, 0, CANVAS.w, CANVAS.h);
		g.fillStyle = BUTTON_COLOURS.fill;
		g.fillRect(0, 0, cell * p.cols, cell * p.rows);
		const inset = (cell * (LIFT_BUTTONS.pitch - LIFT_BUTTONS.face)) / LIFT_BUTTONS.pitch / 2;
		const side = cell - 2 * inset;
		g.lineWidth = Math.max(2, cell * 0.05);
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.font = `700 ${Math.round(side * 0.46)}px system-ui, sans-serif`;
		face.labels.forEach((label, i) => {
			const { col, row } = buttonCell(i, p.cols);
			const x = col * cell + inset;
			// The canvas runs down; the rows count up from the street.
			const y = (p.rows - 1 - row) * cell + inset;
			const here = i === face.here;
			const aimed = i === face.aimed;
			g.globalAlpha = face.moving && !here ? 0.45 : 1;
			g.fillStyle = aimed ? BUTTON_COLOURS.aimed : here ? BUTTON_COLOURS.here : BUTTON_COLOURS.fill;
			g.fillRect(x, y, side, side);
			g.strokeStyle = aimed
				? BUTTON_COLOURS.aimed
				: here
					? BUTTON_COLOURS.here
					: BUTTON_COLOURS.frame;
			g.strokeRect(x, y, side, side);
			g.fillStyle = aimed || here ? '#000' : BUTTON_COLOURS.amber;
			g.fillText(label, x + side / 2, y + side / 2 + side * 0.03);
		});
		g.globalAlpha = 1;
		canvas.update(true);
		return used;
	}

	return {
		triangles: LIFT_BUTTON_TRIANGLES,
		frame(p, face) {
			if (!p || !face) {
				mesh.setEnabled(false);
				return;
			}
			const used = paint(p, face);
			const [cx, cy, cz] = p.centre;
			const [rx, rz] = p.right;
			const hw = p.width / 2,
				hh = p.height / 2;
			positions.set([
				cx - rx * hw,
				cy - hh,
				cz - rz * hw,
				cx + rx * hw,
				cy - hh,
				cz + rz * hw,
				cx + rx * hw,
				cy + hh,
				cz + rz * hw,
				cx - rx * hw,
				cy + hh,
				cz - rz * hw
			]);
			// The DynamicTexture's v runs up from the canvas's foot: the painted part is its top.
			const v0 = 1 - used.v;
			uvs.set([0, v0, used.u, v0, used.u, 1, 0, 1]);
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
			mesh.updateVerticesData(VertexBuffer.UVKind, uvs);
			mesh.setEnabled(true);
		},
		group(id) {
			mesh.renderingGroupId = id;
		},
		dispose() {
			mesh.dispose();
			canvas?.dispose();
			material.dispose();
		}
	};
}
