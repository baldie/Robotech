// Contact shading on the ground (#334): a top-down distance field of what
// stands on it, baked once and read by the street's shader, so a dark band
// follows the foot of every building, car, tree and lamp without a single
// extra triangle. Red is the distance to the nearest building (and highway
// column), green to the nearest prop, each 0 at the foot and 1 at its reach.
// Engine-free: contact.test.ts checks it in node.
import type { CityLayout, Rect } from '../../core/city/layout';
import { levelsOf } from '../../core/city/levels';
import { isTreeItem, itemSize, type ItemRef } from '../../core/city/kits';

/** Metres a texel spans. The field is smooth, so bilinear reads stay clean at this size. */
export const CONTACT_TEXEL = 2;
/** Metres out from a building's wall the band reaches, and from a prop's edge. */
export const BUILDING_REACH = 7;
export const PROP_REACH = 2.2;

/** Square cells laid over a place's ground, row 0 at z0 (#2809). */
export interface Grid {
	readonly x0: number;
	readonly z0: number;
	/** Metres a cell spans. */
	readonly texel: number;
	readonly width: number;
	readonly height: number;
}

export function gridOver(ground: Rect, texel: number): Grid {
	return {
		x0: ground.x0,
		z0: ground.z0,
		texel,
		width: Math.ceil((ground.x1 - ground.x0) / texel),
		height: Math.ceil((ground.z1 - ground.z0) / texel)
	};
}

/**
 * The contact field's texels over `ground`. It takes 1 MB a square kilometre:
 * the hold 3.4 MB, and as much again for the copy the props are painted into.
 */
export const contactGrid = (ground: Rect): Grid => gridOver(ground, CONTACT_TEXEL);

/** Something standing on the ground: an oriented box (a circle when `round`). */
export interface Foot {
	readonly x: number;
	readonly z: number;
	/** Half the extent along local x and z. */
	readonly hx: number;
	readonly hz: number;
	readonly yaw: number;
	readonly round?: boolean;
}

export interface Standing {
	readonly item: ItemRef;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly scale: number;
}

/** How far a point is from a foot's edge, 0 inside it. */
export function distanceTo(f: Foot, x: number, z: number): number {
	const dx = x - f.x,
		dz = z - f.z;
	const c = Math.cos(f.yaw),
		s = Math.sin(f.yaw);
	// Into the foot's frame: the inverse of Babylon's yaw (x' = c x + s z, z' = -s x + c z).
	const lx = dx * c - dz * s,
		lz = dx * s + dz * c;
	if (f.round)
		return Math.max(
			0,
			Math.hypot(lx / f.hx, lz / f.hz) * Math.min(f.hx, f.hz) - Math.min(f.hx, f.hz)
		);
	return Math.hypot(Math.max(0, Math.abs(lx) - f.hx), Math.max(0, Math.abs(lz) - f.hz));
}

/** The buildings' and columns' feet: every part that touches the ground. */
export function buildingFeet(layout: CityLayout): Foot[] {
	const feet: Foot[] = [];
	for (const b of layout.buildings)
		for (const p of b.parts) {
			if (p.y0 > 1 || p.y1 <= p.y0) continue;
			feet.push({
				x: (p.x0 + p.x1) / 2,
				z: (p.z0 + p.z1) / 2,
				hx: (p.x1 - p.x0) / 2,
				hz: (p.z1 - p.z0) / 2,
				yaw: 0,
				round: p.shape === 'cylinder'
			});
		}
	for (const t of levelsOf(layout).terraces)
		if (t.kind === 'district')
			feet.push({
				x: (t.x0 + t.x1) / 2,
				z: (t.z0 + t.z1) / 2,
				hx: (t.x1 - t.x0) / 2,
				hz: (t.z1 - t.z0) / 2,
				yaw: 0
			});
	for (const p of layout.highway?.pylons ?? [])
		feet.push({ x: p.x, z: p.z, hx: 1.5, hz: 1.5, yaw: 0 });
	return feet;
}

/** The kit props' feet, from where they are placed and how big the pack's item is. */
export function propFeet(placements: readonly Standing[]): Foot[] {
	const feet: Foot[] = [];
	for (const p of placements) {
		if (p.y > 1) continue;
		const [w, h, d] = itemSize(p.item);
		// Only what stands up out of the street, not a crate a boot would hide.
		if (h < 0.7) continue;
		feet.push({
			x: p.x,
			z: p.z,
			hx: (w * p.scale) / 2,
			hz: (d * p.scale) / 2,
			yaw: p.yaw,
			round: isTreeItem(p.item) || w * 1.6 < d
		});
	}
	return feet;
}

/** Paints `feet` into one channel of a field: each texel keeps the nearest distance it has had. */
export function paintFeet(
	data: Uint8Array,
	feet: readonly Foot[],
	channel: number,
	reach: number,
	{ x0, z0, texel, width, height }: Grid
): void {
	for (const f of feet) {
		const r = Math.max(f.hx, f.hz) * (f.round ? 1 : Math.SQRT2) + reach;
		const i0 = Math.max(0, Math.floor((f.x - r - x0) / texel));
		const i1 = Math.min(width - 1, Math.ceil((f.x + r - x0) / texel));
		const k0 = Math.max(0, Math.floor((f.z - r - z0) / texel));
		const k1 = Math.min(height - 1, Math.ceil((f.z + r - z0) / texel));
		for (let k = k0; k <= k1; k++)
			for (let i = i0; i <= i1; i++) {
				const d = distanceTo(f, x0 + (i + 0.5) * texel, z0 + (k + 0.5) * texel);
				if (d >= reach) continue;
				const at = (k * width + i) * 4 + channel;
				const v = Math.round((d / reach) * 255);
				if (v < data[at]!) data[at] = v;
			}
	}
}

/**
 * The field over `grid` as RGBA8, row 0 at z0: red the building distance,
 * green the prop distance, 255 where nothing is near.
 */
export function contactField(
	buildings: readonly Foot[],
	props: readonly Foot[],
	grid: Grid
): Uint8Array {
	const data = new Uint8Array(grid.width * grid.height * 4).fill(255);
	paintFeet(data, buildings, 0, BUILDING_REACH, grid);
	paintFeet(data, props, 1, PROP_REACH, grid);
	return data;
}
