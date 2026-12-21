/**
 * Sight through the city's windows (#731). David, 2026-12-10: "the enemy
 * should be able to see into windows, but not through walls."
 *
 * Before this, every building was a solid box to the enemy's eyes, and a
 * pilot anywhere under a roof was hidden outright. Now a sight line may end
 * inside a building if it goes in through glass: it crosses the part's
 * outline where the facade is glazed (facade.ts `facadeGlass`, the table the
 * shader paints its windows from and the breaking glass breaks), below the
 * wall's top (never in through a roof), and on the storey it ends on (never
 * through a floor slab). Intact or broken makes no difference: glass does not
 * stop the eye. The inside's own partitions are not modelled: a pilot seen
 * in through a window is seen across the room behind it.
 *
 * Across a building (#2353): a line from one side to the other goes in
 * through glass on one wall and out through glass on another, on the one
 * storey (`acrossWindows`), so a pilot out beyond a glass building is seen
 * through it. A wall, a roof, a slab or a seam into another part still
 * stops it.
 *
 * Sight only: rounds and cover (#689) keep their solid boxes. The two
 * readers are guide/alert `sightLine` (the rules AI) and mind/world
 * `sightLine` (the learned mind's eyes). Cheap: nothing here runs unless the
 * target stands inside a part's box, and then it is a point-in-outline test
 * and one crossing against the part's few walls (four, eight, or a drum's
 * sixteen). `?windowsight=off` is the kill switch: every building is a solid
 * box again, and a pilot under a roof unseen.
 *
 * Engine-free and deterministic.
 */
import { facadeGlass } from './facade';
import { LIFT, STOREY } from './interior';
import type { CityLayout, Part } from './layout';
import { facetsOf, wallTopAt, type Facet } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/** Whether sight passes through windows: on, unless `?windowsight=off`. */
export function windowSightEnabled(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('windowsight') !== 'off';
}

/** One part of a building as sight reads its walls. */
export interface Glazed {
	readonly part: Part;
	/** The building's street: facade heights count from it (glass.ts does the same). */
	readonly ground: number;
	/** The building's ground part with a double-height lobby (#633): its two storeys are one. */
	readonly lobby: boolean;
	/** Its walls, worked out the first time a line ends inside it. */
	facets?: readonly Facet[];
}

/** Every building's parts, in layout order: `[building][part]`. */
export function glazingOf(layout: CityLayout): Glazed[][] {
	return layout.buildings.map((b) => {
		const ground = b.parts[0]?.y0 ?? 0;
		const lobby = hasTallLobby(b);
		return b.parts.map((part, i) => ({ part, ground, lobby: lobby && i === 0 }));
	});
}

const noStreets = () => false;
const facetsFor = (g: Glazed): readonly Facet[] => (g.facets ??= facetsOf(g.part, noStreets));

/** Whether (x, y, z) is inside the part: within its outline, between its floor and its roof. */
export function holds(g: Glazed, x: number, y: number, z: number): boolean {
	const p = g.part;
	if (x <= p.x0 || x >= p.x1 || z <= p.z0 || z >= p.z1 || y < p.y0 || y >= p.y1) return false;
	if (p.shape === 'box') return true;
	for (const f of facetsFor(g))
		if ((x - f.a[0]) * f.out[0] + (z - f.a[1]) * f.out[1] > 0) return false;
	return y < wallTopAt(p, x, z);
}

/** The storey a height is on, by the floor slabs' lines (interior.ts). */
function storey(g: Glazed, y: number): number {
	const k = Math.floor((y - LIFT) / STOREY);
	// The lobby's left-out floor: its first two storeys are one room.
	const first = Math.round(g.part.y0 / STOREY);
	return g.lobby && k === first + 1 ? first : k;
}

/**
 * Whether the line from `e` (outside the part) to `t` (inside it, `holds`)
 * goes in through its glass: across a wall where the facade is glazed, under
 * the wall's top, on the storey `t` is on.
 */
export function intoWindow(
	g: Glazed,
	ex: number,
	ey: number,
	ez: number,
	tx: number,
	ty: number,
	tz: number
): boolean {
	const p = g.part;
	for (const f of facetsFor(g)) {
		const se = (ex - f.a[0]) * f.out[0] + (ez - f.a[1]) * f.out[1];
		const st = (tx - f.a[0]) * f.out[0] + (tz - f.a[1]) * f.out[1];
		if (!(se > 0 && st <= 0)) continue;
		const k = se / (se - st);
		const x = ex + (tx - ex) * k;
		const z = ez + (tz - ez) * k;
		const dx = f.b[0] - f.a[0];
		const dz = f.b[1] - f.a[1];
		const length = Math.hypot(dx, dz);
		const s = ((x - f.a[0]) * dx + (z - f.a[1]) * dz) / length;
		// Its line crosses this wall's, but beyond the wall's ends: another wall is the way in.
		if (s < -1e-6 || s > length + 1e-6) continue;
		const y = ey + (ty - ey) * k;
		// In over the wall's top is in through the roof.
		if (y < p.y0 || y >= wallTopAt(p, x, z)) return false;
		if (storey(g, y) !== storey(g, ty)) return false;
		return facadeGlass(
			p.facade,
			p.shops,
			f.u0 + s * f.uScale,
			y - g.ground,
			f.faceTop - g.ground,
			g.lobby,
			f.uEnd
		);
	}
	// It crosses no wall: in from above or below, through the roof or the floor.
	return false;
}

/**
 * Whether the line from `e` to `t`, both outside the part, crosses it through
 * its glass (#2353): in across one wall and out across another, each where the
 * facade is glazed and under the wall's top, both on the one storey (so never
 * through a slab, the line being straight between them). A line that misses
 * the part's outline, or meets it only over a roof or under its floor, is not
 * one it lets through: the caller asks only of a part its line meets. `solid`,
 * if given, says whether a point just outside either crossing is in something
 * else solid: a part that abuts this one there is a seam, never a window.
 * Convex outlines only, as `holds` reads them.
 */
export function acrossWindows(
	g: Glazed,
	ex: number,
	ey: number,
	ez: number,
	tx: number,
	ty: number,
	tz: number,
	solid?: (x: number, y: number, z: number) => boolean
): boolean {
	// The span of the line inside the outline, and the walls it crosses at either end.
	let kIn = 0;
	let kOut = 1;
	let fIn: Facet | null = null;
	let fOut: Facet | null = null;
	for (const f of facetsFor(g)) {
		const se = (ex - f.a[0]) * f.out[0] + (ez - f.a[1]) * f.out[1];
		const st = (tx - f.a[0]) * f.out[0] + (tz - f.a[1]) * f.out[1];
		if (se > 0 && st > 0) return false;
		if (se > 0) {
			const k = se / (se - st);
			if (k >= kIn) {
				kIn = k;
				fIn = f;
			}
		} else if (st > 0) {
			const k = se / (se - st);
			if (k <= kOut) {
				kOut = k;
				fOut = f;
			}
		}
	}
	if (!fIn || !fOut || kIn >= kOut) return false;
	const yIn = ey + (ty - ey) * kIn;
	const yOut = ey + (ty - ey) * kOut;
	if (storey(g, yIn) !== storey(g, yOut)) return false;
	if (!glazedAt(g, fIn, ex, ez, tx, tz, kIn, yIn)) return false;
	if (!glazedAt(g, fOut, ex, ez, tx, tz, kOut, yOut)) return false;
	if (!solid) return true;
	// Just outside each crossing: open air, not the next part's wall.
	const span = Math.hypot(tx - ex, ty - ey, tz - ez);
	const nudge = span > 1e-9 ? SEAM / span : 0;
	const at = (k: number) => solid(ex + (tx - ex) * k, ey + (ty - ey) * k, ez + (tz - ez) * k);
	return !at(kIn - nudge) && !at(kOut + nudge);
}

/** How far (m) past a crossing `acrossWindows` looks for a part abutting it. */
const SEAM = 0.05;

/** Whether the line from `e` to `t` meets wall `f` at `k` of its length, at height `y`, where it is glazed. */
function glazedAt(
	g: Glazed,
	f: Facet,
	ex: number,
	ez: number,
	tx: number,
	tz: number,
	k: number,
	y: number
): boolean {
	const p = g.part;
	const x = ex + (tx - ex) * k;
	const z = ez + (tz - ez) * k;
	const dx = f.b[0] - f.a[0];
	const dz = f.b[1] - f.a[1];
	const length = Math.hypot(dx, dz);
	const s = ((x - f.a[0]) * dx + (z - f.a[1]) * dz) / length;
	if (s < -1e-6 || s > length + 1e-6) return false;
	if (y < p.y0 || y >= wallTopAt(p, x, z)) return false;
	return facadeGlass(
		p.facade,
		p.shops,
		f.u0 + s * f.uScale,
		y - g.ground,
		f.faceTop - g.ground,
		g.lobby,
		f.uEnd
	);
}
