// The hold dressed as the inside of a ship (#670): core/city/holdDress's plan
// drawn into the hold's own mesh, in the city's cel shader, so it costs no
// draw call of its own. Engine-free, so the budget test counts it.
//
// Taste (silhouettes, colour-lighting): the colours below are guesses, not yet
// seen by David (Taste.md). The hold's own greys, a shade darker for what
// stands out of it; pipes in muted service colours; the lights as before.
import {
	BAY_LIGHTS,
	onWall,
	type BayLight,
	type HoldDress,
	type PipeTone,
	type WallBox,
	type WallRun
} from '../../core/city/holdDress';
import { CITY } from '../../core/city/layout';
import { Geo, P, rgb, scaleRGB, type FaceStyle, type Pattern, type RGB, type V3 } from './geometry';

const C = {
	wall: rgb('#9fada7'),
	girder: rgb('#6a7977'),
	housing: rgb('#7c8b8c'),
	transformer: rgb('#6c7f78'),
	junction: rgb('#929e98'),
	tray: rgb('#5a666b'),
	ledge: rgb('#8b9894'),
	insulator: rgb('#ece5d2'),
	ceilingBox: rgb('#738280'),
	drum: rgb('#7a888c'),
	vent: rgb('#4f5b5e'),
	dome: rgb('#8a9895'),
	light: rgb('#fffbe6')
} as const;

/** Pipes by service: bare steel, dark steel, ochre, a muted red, the awnings' teal, a slate blue. */
const PIPES: Record<PipeTone, RGB> = {
	0: rgb('#b4bebb'),
	1: rgb('#64737a'),
	2: rgb('#cba54f'),
	3: rgb('#b6604f'),
	4: rgb('#4f9c98'),
	5: rgb('#7189ab')
};

const style = (color: RGB, pattern: Pattern, seed = 0, ink = true): FaceStyle => ({
	color,
	pattern,
	seed,
	ink
});

/**
 * A ceiling bay's or a slab's light as the shader reads it: the kind in the
 * seed's quarter, the variant within it.
 */
export function lightSeed(light: BayLight, variant: number): number {
	const k = BAY_LIGHTS.indexOf(light);
	return (k + 0.05 + 0.9 * Math.min(Math.max(variant, 0), 1)) / BAY_LIGHTS.length;
}

/** A face turned to look along `out`, whichever way its corners run. */
function faceOut(g: Geo, a: V3, b: V3, c: V3, d: V3, out: V3, s: FaceStyle) {
	// quad() faces cross(d - a, b - a).
	const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]],
		v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const n = [
		u[1]! * v[2]! - u[2]! * v[1]!,
		u[2]! * v[0]! - u[0]! * v[2]!,
		u[0]! * v[1]! - u[1]! * v[0]!
	];
	if (n[0]! * out[0] + n[1]! * out[1] + n[2]! * out[2] >= 0) g.quad(a, b, c, d, s);
	else g.quad(b, a, d, c, s);
}

/**
 * A box standing off a wall, in the wall's own frame (s along, d out, y up):
 * any run, straight or (after #672) turned. Its back against the wall is left
 * out, and its bottom unless it stands clear of the ground.
 */
function wallBox(
	g: Geo,
	w: WallRun,
	b: WallBox,
	side: FaceStyle,
	front: FaceStyle,
	bottom: boolean,
	/** Its front alone: a plate barely proud of the wall, whose edges nobody sees. */
	frontOnly = false
) {
	const at = (s: number, d: number, y: number): V3 => {
		const p = onWall(w, s, d);
		return [p.x, y, p.z];
	};
	const inward: V3 = [w.inward.x, 0, w.inward.z];
	const along: V3 = [w.along.x, 0, w.along.z];
	const { s0, s1, y0, y1, d0, d1 } = b;
	faceOut(g, at(s0, d1, y0), at(s1, d1, y0), at(s1, d1, y1), at(s0, d1, y1), inward, front);
	if (frontOnly) return;
	faceOut(g, at(s1, d1, y0), at(s1, d0, y0), at(s1, d0, y1), at(s1, d1, y1), along, side);
	faceOut(
		g,
		at(s0, d0, y0),
		at(s0, d1, y0),
		at(s0, d1, y1),
		at(s0, d0, y1),
		[-along[0], 0, -along[2]],
		side
	);
	if (!b.toCeiling)
		faceOut(g, at(s0, d0, y1), at(s1, d0, y1), at(s1, d1, y1), at(s0, d1, y1), [0, 1, 0], side);
	if (bottom)
		faceOut(g, at(s0, d1, y0), at(s1, d1, y0), at(s1, d0, y0), at(s0, d0, y0), [0, -1, 0], side);
	if (d0 > 0)
		faceOut(
			g,
			at(s1, d0, y0),
			at(s0, d0, y0),
			at(s0, d0, y1),
			at(s1, d0, y1),
			[-inward[0], 0, -inward[2]],
			side
		);
}

/** The pipes' arc: what of a pipe shows, round from the way it faces, and in how many steps. */
const ARC = 1.95;

/**
 * The ceiling's bays, each a face of its own with its light (#670), in place
 * of the one flat plate: the girders and ribs hang over their seams.
 */
export function holdCeiling(g: Geo, dress: HoldDress, color: RGB) {
	const y = CITY.ceiling;
	for (const b of dress.bays)
		g.quad(
			[b.x0, y, b.z1],
			[b.x1, y, b.z1],
			[b.x1, y, b.z0],
			[b.x0, y, b.z0],
			style(color, P.holdCeiling, lightSeed(b.light, b.seed))
		);
}

/** Everything that stands out of the walls and hangs from the ceiling. */
export function drawHoldDress(g: Geo, dress: HoldDress, lowPower: boolean) {
	// Four steps round what shows of a pipe: smooth normals do the rest.
	const sides = 4;
	const { ceiling } = CITY;
	for (const b of dress.wallBoxes) {
		const w = dress.walls[b.wall]!;
		if (lowPower && b.kind === 'junction') continue;
		const raised = b.y0 > 1 && b.kind !== 'buttress' && b.kind !== 'rib';
		switch (b.kind) {
			case 'buttress':
			case 'rib': {
				const s = style(scaleRGB(C.wall, b.kind === 'rib' ? 0.9 : 0.95), P.plating);
				wallBox(g, w, b, s, s, false);
				break;
			}
			case 'housing':
				wallBox(g, w, b, style(C.housing, P.plain), style(C.housing, P.grille), raised);
				break;
			case 'transformer':
				wallBox(g, w, b, style(C.transformer, P.plain), style(C.transformer, P.grille), raised);
				break;
			case 'junction':
				// No bottom: a small box, mostly seen from level or above.
				wallBox(g, w, b, style(C.junction, P.plain), style(C.junction, P.plain), false);
				break;
			case 'hatch': {
				const s = style(C.junction, P.hazard);
				wallBox(g, w, b, s, s, false, true);
				break;
			}
			case 'tray':
				wallBox(g, w, b, style(C.tray, P.plain), style(C.tray, P.plain), true);
				break;
			case 'ledge':
				wallBox(g, w, b, style(C.ledge, P.plain), style(C.ledge, P.plating), true);
				break;
		}
	}
	if (!lowPower)
		for (const p of dress.posts) {
			const w = dress.walls[p.wall]!;
			const at = onWall(w, p.s, p.d);
			g.cylinder(at.x, at.z, p.r, p.r, p.y0, p.y1, 4, style(C.insulator, P.plain, 0, false), null);
		}
	for (const p of dress.wallPipes) {
		const w = dress.walls[p.wall]!;
		const inward: V3 = [w.inward.x, 0, w.inward.z];
		const s = style(PIPES[p.tone], P.plain, 0, false);
		const a = onWall(w, p.s0, p.d),
			b = onWall(w, p.s1, p.d);
		g.tube([a.x, p.y0, a.z], [b.x, p.y1, b.z], p.r, sides, s, inward, -ARC, ARC);
	}
	for (const p of dress.pipes) {
		const s = style(PIPES[p.tone], P.plain, 0, false);
		const a: V3 = p.axis === 'x' ? [p.from, p.y, p.at] : [p.at, p.y, p.from];
		const b: V3 = p.axis === 'x' ? [p.to, p.y, p.at] : [p.at, p.y, p.to];
		g.tube(a, b, p.r, sides, s, [0, -1, 0], -ARC, ARC);
	}
	for (const b of dress.boxes) {
		const sideColor =
			b.kind === 'housing' ? C.housing : b.kind === 'slab' ? C.ceilingBox : C.girder;
		const side = style(sideColor, b.kind === 'slab' ? P.plating : P.plain);
		const under =
			b.kind === 'slab'
				? style(C.ceilingBox, P.holdCeiling, lightSeed(b.light ?? 'dark', b.seed))
				: b.kind === 'housing'
					? style(scaleRGB(C.housing, 0.92), b.seed < 0.5 ? P.grille : P.plain)
					: side;
		g.box(b.x0, b.x1, b.y0, ceiling, b.z0, b.z1, side, side, { top: false, bottom: true, under });
	}
	for (const r of dress.rounds) {
		if (r.kind === 'dome') {
			g.blob(r.x, ceiling, r.z, r.r, ceiling - r.y0, style(C.dome, P.plain, 0, false), 0);
			continue;
		}
		const under =
			r.kind === 'lamp'
				? style(C.light, P.light, 0, false)
				: r.kind === 'vent'
					? style(C.vent, P.grille, 0, false)
					: style(scaleRGB(C.drum, 0.9), P.plain, 0, false);
		g.cylinder(
			r.x,
			r.z,
			r.r,
			r.r,
			r.y0,
			ceiling,
			8,
			style(r.kind === 'vent' ? C.ceilingBox : C.drum, P.plain),
			null,
			0,
			under
		);
	}
}
