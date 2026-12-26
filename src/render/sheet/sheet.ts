// What the check sheet's page (./page) and its command (tools/shot/sheet.ts) say to each
// other (#3246).
import type { PreviewFile } from '../city/modelPreviews';

/** Its box, m: lowest corner, then highest. */
export type Box = readonly [number, number, number, number, number, number];
export interface SheetModel {
	readonly poses: PreviewFile['poses'];
	readonly box: Box;
	readonly triangles: number;
	/** Meshes drawn: a draw each, or more if one has many paints. */
	readonly draws: number;
}
export interface SheetView {
	/** Toward the eye from the model, any length: +z its front, -x its left. */
	readonly from: readonly [number, number, number];
	readonly pose?: readonly [act: string, k: number];
	/** What the picture is centred on, and how much of the world is across it, m. */
	readonly middle: readonly [number, number, number];
	readonly across: number;
}
