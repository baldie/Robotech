// What goes where on a check sheet (`npm run sheet`, ./sheet.ts), apart from the browser
// so a test can read it.
import type { SheetModel, SheetView } from '../../src/render/sheet/sheet.ts';

export type Manifest = readonly { id: string; variant: string; outputs: readonly string[] }[];

/** The eight places a model is seen from: its front is +z, its left -x, as the game holds it (a file's own x is the other way). */
export const SIDES: readonly (readonly [label: string, from: SheetView['from']])[] = [
	['Front', [0, 0, 1]],
	['Its left side', [-1, 0, 0]],
	['Back', [0, 0, -1]],
	['Its right side', [1, 0, 0]],
	['Front three-quarter', [0.7, 0.35, 0.8]],
	['Back three-quarter', [-0.7, 0.35, -0.8]],
	['Straight above', [0, 1, 0]],
	['Straight below', [0, -1, 0]]
];
/** The two each pose is seen from. */
const POSED: readonly SheetView['from'][] = [
	[0.62, 0.22, 0.8],
	[1, 0.03, 0]
];

const CELL = 460;
const GAP = 8;
const HEAD = 56;
const LABEL = 26;
const COLUMNS = 4;

/** What the page loads: a preview's word as it is, a file's own path, or a model id's file; null for none. */
export function modelUrl(
	named: string,
	words: readonly string[],
	manifest: Manifest,
	file: string | null
): string | null {
	if (words.includes(named)) return named;
	if (file && !file.startsWith('..')) return `/${file.replace(/^public\//, '')}`;
	const made = manifest.find((m) => m.id === named);
	const glb = made?.outputs.find((o) => o.endsWith('.glb'));
	return made && glb ? `/assets/${made.id}/${made.variant}/${glb}` : null;
}

export interface Cell {
	readonly view: SheetView;
	readonly left: number;
	readonly top: number;
}
export interface SheetPlan {
	readonly name: string;
	readonly title: string;
	readonly width: number;
	readonly height: number;
	readonly cell: number;
	readonly cells: readonly Cell[];
	/** Every word and measure on it, as an SVG to lay over. */
	readonly words: string;
}

export function layout(name: string, { box, poses, triangles, draws }: SheetModel): SheetPlan {
	const [x0, y0, z0, x1, y1, z1] = box;
	const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
	const middle = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] as const;
	const small = Math.max(w, h, d) < 1;
	const m = (x: number) => x.toFixed(small ? 3 : 2);
	// Room round its longest line for a three-quarter view, and more where it moves.
	const across = Math.max(w, h, d) * 1.32;
	const posed = Math.max(w, h, d) * 1.55;
	const cells: Cell[] = [];
	const words: string[] = [];
	const text = (x: number, y: number, size: number, say: string, colour = '#e8eaee') =>
		`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="sans-serif" font-size="${size}" fill="${colour}">${say.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
	const put = (n: number, top: number, view: SheetView, label: string) => {
		const left = GAP + (n % COLUMNS) * (CELL + GAP);
		const y = top + Math.floor(n / COLUMNS) * (CELL + LABEL + GAP);
		words.push(text(left + 4, y + 19, 17, label));
		cells.push({ view, left, top: y + LABEL });
		// A metre, bottom left of each; 10 cm for what is smaller than one (#3245).
		const bar = (small ? 0.1 : 1) * (CELL / view.across);
		const [bx, by] = [left + 12, y + LABEL + CELL - 12];
		words.push(
			`<path d="M${bx} ${by - 5}V${by}H${(bx + bar).toFixed(1)}V${by - 5}" fill="none" stroke="#111" stroke-width="2"/>`,
			text(bx + 4, by - 5, 13, small ? '10 cm' : '1 m', '#111')
		);
	};
	SIDES.forEach(([label, from], n) => put(n, HEAD, { from, middle, across }, label));
	const below = HEAD + Math.ceil(SIDES.length / COLUMNS) * (CELL + LABEL + GAP);
	poses.forEach(([label, act, k, ahead = 0], n) =>
		POSED.forEach((from, side) =>
			put(
				n * POSED.length + side,
				below,
				{ from, pose: [act, k], middle: [0, posed * 0.42, ahead], across: posed },
				side === 0 ? label : ''
			)
		)
	);
	const rows = Math.ceil((poses.length * POSED.length) / COLUMNS);
	const width = GAP + COLUMNS * (CELL + GAP);
	const height = below + rows * (CELL + LABEL + GAP);
	const title = `${name}: ${m(h)} m high, ${m(w)} wide, ${m(d)} deep; ${triangles.toLocaleString('en')} triangles, ${draws} draws`;
	words.unshift(text(GAP + 4, 37, 25, title));
	return {
		name,
		title,
		width,
		height,
		cell: CELL,
		cells,
		words: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${words.join('')}</svg>`
	};
}
