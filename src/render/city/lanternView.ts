// The swinging paper lanterns (#1056), drawn: core/city/lanterns swings them on
// the fixed step; this writes each swinging lantern's matrix into the props'
// own thin instances (props.ts, kitView.ts), pivoted at its hook. No mesh, no
// material, no draw call of its own: a still lantern is drawn as it always was,
// and only a swinging one's instances are written again.
//
// A lantern whose building has fallen (#454) goes with it, as its awning does
// (render/city/build): drawn as a point at its hook, no triangles to see.
import type { Placement } from '../../core/city/dressing';
import {
	hookOf,
	isLantern,
	LANTERN_ITEM,
	lanternHeight,
	lanternOwners,
	LanternSwing,
	type LanternCause
} from '../../core/city/lanterns';
import type { ItemRef } from '../../core/city/kits';
import type { CityLayout } from '../../core/city/layout';
import type { Vec3 } from '../../core/math';
import type { CityProps } from './props';

export interface LanternView {
	/** A shake at `at` (a hit on the street or a building, a foot coming down), `delayMs` on. */
	kick(cause: LanternCause, at: Vec3, weight?: number, delayMs?: number): void;
	/** A hit on the hull outside (#743), over (x, z). */
	shipHit(x: number, z: number): void;
	/** Every fixed step (#813): `dtMs` of game time (0 once MIA freezes or paused). */
	step(dtMs: number): void;
	/** A new run: every lantern still and hung. */
	reset(): void;
	/** The swing itself, for the tests and a headless check. */
	readonly swing: LanternSwing;
	/** How many lanterns hang in the city. */
	readonly count: number;
}

const ITEMS: ReadonlySet<ItemRef> = new Set<ItemRef>([LANTERN_ITEM]);

/**
 * Writes a lantern's matrix into `out` slot `at`: turned by its yaw, swung by
 * `tilt` (radians, as its foot's push on the ground plane) about its hook.
 * Babylon's row layout: each row the image of a local axis, then the origin.
 */
export function swungMatrix(
	out: Float32Array,
	at: number,
	p: Placement,
	hook: Vec3,
	height: number,
	tx: number,
	tz: number
): void {
	const angle = Math.hypot(tx, tz);
	const c = Math.cos(p.yaw) * p.scale,
		s = Math.sin(p.yaw) * p.scale;
	// The rotation that takes straight down toward (tx, 0, tz): about (-tz, 0, tx).
	let r00 = 1,
		r01 = 0,
		r02 = 0,
		r10 = 0,
		r11 = 1,
		r12 = 0,
		r20 = 0,
		r21 = 0,
		r22 = 1;
	if (angle > 1e-9) {
		const kx = -tz / angle,
			kz = tx / angle;
		const ca = Math.cos(angle),
			sa = Math.sin(angle),
			t = 1 - ca;
		// Rodrigues, axis (kx, 0, kz): R v = v ca + (k × v) sa + k (k·v) t.
		r00 = ca + kx * kx * t;
		r01 = -kz * sa;
		r02 = kx * kz * t;
		r10 = kz * sa;
		r11 = ca;
		r12 = -kx * sa;
		r20 = kx * kz * t;
		r21 = kx * sa;
		r22 = ca + kz * kz * t;
	}
	const rot = (x: number, y: number, z: number): [number, number, number] => [
		r00 * x + r01 * y + r02 * z,
		r10 * x + r11 * y + r12 * z,
		r20 * x + r21 * y + r22 * z
	];
	const ax = rot(c, 0, -s);
	const ay = rot(0, p.scale, 0);
	const az = rot(s, 0, c);
	// The lantern's origin (its foot) hangs `height` below the hook, swung.
	const o = rot(0, -height * p.scale, 0);
	out.set(
		[
			ax[0],
			ax[1],
			ax[2],
			0,
			ay[0],
			ay[1],
			ay[2],
			0,
			az[0],
			az[1],
			az[2],
			0,
			hook.x + o[0],
			hook.y + o[1],
			hook.z + o[2],
			1
		],
		at * 16
	);
}

/** Drawn as a point at its hook: gone with its building. */
function hiddenMatrix(out: Float32Array, at: number, hook: Vec3): void {
	out.set([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, hook.x, hook.y, hook.z, 1], at * 16);
}

export function createLanternView(
	props: CityProps,
	layout: CityLayout,
	{
		on,
		fallen = () => false
	}: {
		/** Off (`?lanterns=off`, reduced motion): they hang still. */
		on: boolean;
		/** Whether a building has come down (#454): its lanterns go with it. */
		fallen?: ((building: number) => boolean) | undefined;
	}
): LanternView {
	const lanterns = props.placements.filter(isLantern);
	const index = new Map<Placement, number>(lanterns.map((p, i) => [p, i]));
	const hooks = lanterns.map(hookOf);
	const owners = lanternOwners(layout, lanterns);
	const height = lanternHeight();
	const swing = new LanternSwing(lanterns, layout.seed, on);
	const gone = new Set<number>();
	let drawn = false;
	props.setSwing((p, out, at) => {
		const i = index.get(p);
		if (i === undefined) return false;
		if (gone.size && gone.has(i)) {
			hiddenMatrix(out, at, hooks[i]!);
			return true;
		}
		if (!swing.swinging().has(i)) return false;
		const [tx, tz] = swing.tilt(i);
		swungMatrix(out, at, p, hooks[i]!, height, tx, tz);
		return true;
	});
	const view: LanternView = {
		swing,
		count: lanterns.length,
		kick: (cause, at, weight, delayMs) => swing.kick(cause, at, weight, delayMs),
		shipHit: (x, z) => swing.shipHit(x, z),
		step(dtMs) {
			if (!lanterns.length) return;
			swing.step(dtMs / 1000);
			let changed = false;
			for (let i = 0; i < owners.length; i++) {
				const b = owners[i]!;
				if (b >= 0 && !gone.has(i) && fallen(b)) {
					gone.add(i);
					changed = true;
				}
			}
			// Written again while any swings, and once more as the last comes to rest.
			const moving = swing.swinging().size > 0;
			if (moving || drawn || changed) props.refresh(ITEMS);
			drawn = moving;
		},
		reset() {
			swing.reset();
			const had = gone.size > 0 || drawn;
			gone.clear();
			drawn = false;
			if (had) props.refresh(ITEMS);
		}
	};
	// A headless check's hand on them (tools): shake them, read them. Dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(globalThis as { __robotechLanterns?: LanternView }).__robotechLanterns = view;
	return view;
}
