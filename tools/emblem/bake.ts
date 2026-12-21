// Bakes the UN Spacy emblem (#2346): reads UN_Spacy_Logo.svg and writes the
// flattened outlines the game draws as vertex-coloured geometry. Run with
// `npx tsx tools/emblem/bake.ts`; emblem.test.ts fails if the data drifts from the SVG.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SVG_PATH = fileURLToPath(
	new URL('../../src/render/city/emblem/UN_Spacy_Logo.svg', import.meta.url)
);
export const DATA_PATH = fileURLToPath(
	new URL('../../src/render/city/emblem/unSpacyEmblem.data.ts', import.meta.url)
);

type Pt = [number, number];
const CURVE_STEPS = 8;

/** The path's points, flattened: relative `m`, `c`, `z` and the `l` / `M` / `L` the logo may use. */
function flatten(d: string): Pt[] {
	const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
	const pts: Pt[] = [];
	let i = 0;
	let cmd = '';
	let cur: Pt = [0, 0];
	const num = () => Number(tokens[i++]);
	while (i < tokens.length) {
		if (/[a-zA-Z]/.test(tokens[i]!)) cmd = tokens[i++]!;
		const rel = cmd === cmd.toLowerCase();
		const base: Pt = rel ? cur : [0, 0];
		if (cmd === 'z' || cmd === 'Z') continue;
		if (cmd === 'm' || cmd === 'M' || cmd === 'l' || cmd === 'L') {
			cur = [base[0] + num(), base[1] + num()];
			pts.push(cur);
			if (cmd === 'm') cmd = 'l';
			if (cmd === 'M') cmd = 'L';
		} else if (cmd === 'c' || cmd === 'C') {
			const p1: Pt = [base[0] + num(), base[1] + num()];
			const p2: Pt = [base[0] + num(), base[1] + num()];
			const p3: Pt = [base[0] + num(), base[1] + num()];
			for (let k = 1; k <= CURVE_STEPS; k++) {
				const t = k / CURVE_STEPS,
					u = 1 - t;
				pts.push([
					u * u * u * cur[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
					u * u * u * cur[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
				]);
			}
			cur = p3;
		} else throw new Error(`unsupported path command ${cmd}`);
	}
	return pts;
}

type M = [number, number, number, number, number, number];
const IDENT: M = [1, 0, 0, 1, 0, 0];
function parseTransform(s: string | undefined): M {
	if (!s) return IDENT;
	const m = /matrix\(([^)]*)\)/.exec(s);
	if (m) return m[1]!.split(/[ ,]+/).map(Number) as M;
	const t = /translate\(([^)]*)\)/.exec(s);
	if (t) {
		const [x, y] = t[1]!.split(/[ ,]+/).map(Number);
		return [1, 0, 0, 1, x!, y ?? 0];
	}
	throw new Error(`unsupported transform ${s}`);
}
/** `a` applied after `b`. */
function compose(a: M, b: M): M {
	return [
		a[0] * b[0] + a[2] * b[1],
		a[1] * b[0] + a[3] * b[1],
		a[0] * b[2] + a[2] * b[3],
		a[1] * b[2] + a[3] * b[3],
		a[0] * b[4] + a[2] * b[5] + a[4],
		a[1] * b[4] + a[3] * b[5] + a[5]
	];
}
const apply = (m: M, [x, y]: Pt): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

export function bakeData(svg = readFileSync(SVG_PATH, 'utf8')) {
	const tags = svg.match(/<(?:g|path)\b[^>]*>|<\/g>/g) ?? [];
	// Walk the tags, keeping the group transforms in force.
	const stack: M[] = [IDENT];
	const paths: { id: string; d: string; m: M; stroke: number; fill: string }[] = [];
	for (const tag of tags) {
		if (tag === '</g>') {
			stack.pop();
			continue;
		}
		const m = compose(stack[stack.length - 1]!, parseTransform(attr(tag, 'transform')));
		if (tag.startsWith('<g')) {
			if (!tag.endsWith('/>')) stack.push(m);
			continue;
		}
		const style = attr(tag, 'style') ?? '';
		paths.push({
			id: attr(tag, 'id')!,
			d: attr(tag, 'd')!,
			m,
			stroke: Number(/stroke-width:([\d.]+)/.exec(style)?.[1] ?? 0),
			fill: /fill:(#[0-9a-f]+|none)/.exec(style)?.[1] ?? 'none'
		});
	}
	const find = (id: string) => {
		const p = paths.find((q) => q.id === id);
		if (!p) throw new Error(`UN_Spacy_Logo.svg: no path ${id}`);
		return p;
	};
	// The roundel is an arc path: its middle and radius from sodipodi:cx / rx, under its matrix.
	const arcTag = /<path\b[^>]*id="path3772"[^>]*>/.exec(svg)![0];
	const arc = find('path3772');
	const centre = apply(arc.m, [
		Number(attr(arcTag, 'sodipodi:cx')),
		Number(attr(arcTag, 'sodipodi:cy'))
	]);
	const scale = arc.m[0];
	const radius = Number(attr(arcTag, 'sodipodi:rx')) * scale;
	const strokeW = arc.stroke * scale;
	const outer = radius + strokeW / 2;
	const toUnit = ([x, y]: Pt): Pt => [
		round((x - centre[0]) / outer),
		round(-(y - centre[1]) / outer)
	];
	const kite = find('path3604');
	const axis = find('path3807');
	const kitePts = flatten(kite.d).map((p) => toUnit(apply(kite.m, p)));
	// A closed path ends where it began.
	const first = kitePts[0]!,
		last = kitePts[kitePts.length - 1]!;
	if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) kitePts.pop();
	const axisPts = flatten(axis.d).map((p) => toUnit(apply(axis.m, p)));
	const data = {
		ringInner: round((radius - strokeW / 2) / outer),
		kiteStroke: round(kite.stroke / outer),
		axisStroke: round(axis.stroke / outer),
		kite: kitePts,
		axis: axisPts
	};
	return data;
}

export function bake(): string {
	return `// Generated by tools/emblem/bake.ts from UN_Spacy_Logo.svg (#2346): do not edit.
// Unit space: the emblem's outer outline has radius 1, centred on 0, +y toward the kite's tip.
export const EMBLEM_DATA = ${JSON.stringify(bakeData(), null, '\t')} as const;
`;
}
const round = (n: number) => Math.round(n * 1e5) / 1e5 + 0; // + 0: no -0

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	writeFileSync(DATA_PATH, bake());
	console.log(`wrote ${DATA_PATH}`);
}
