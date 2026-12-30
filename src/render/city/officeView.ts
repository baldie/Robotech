// A building's offices on screen (#317): core/city/office's floors, from the
// office kit, built a floor at a time as the eye reaches it and drawn one
// floor at a time (with what shows through the stair hole), so the biggest
// tower costs a floor's furnishing at the door, not all forty.
//
// If the office kit does not load (a build without it, a failed fetch) the
// building is furnished as before (furnishView, core/city/furnish), with no
// error but a console note.
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import { hasFloors, type Interior } from '../../core/city/interior';
import type { ItemRef } from '../../core/city/kits';
import {
	OFFICE_SLACK,
	officeDrawReach,
	officeKits,
	planOfficeWithin
} from '../../core/city/office';
import { officeFloor } from '../../core/city/wreck';
import { planShopFitWithin, shopFitOf } from '../../core/city/shopFit';
import { furnishInterior } from '../../core/city/furnish';
import { InstanceSet, loadedKit, loadKit, proceduralSource, type KitItems } from './kitView';
import { furnishView } from './furnishView';
import { unlitDay, type DayMap } from './daylightView';
import type { CityLook } from './looks';
import { tvsIn } from '../../core/city/tvs';
import { createTvView, type TvView } from './tvView';
import { LANTERN_ITEM, LanternSwing, pickLanterns } from '../../core/city/lanterns';
import { CORD_ITEM, hungOf } from '../../core/city/whiteDragon';
import { cordGeometry } from './build';
import { swungMatrix } from './lanternView';
import { roomLanterns } from './roomLanterns';
import { prefersReducedMotion } from '../motes';
import { floorFor } from '../../core/city/roomShell';
import { isLowPower } from '../devices/phone';
import { guardFrame } from '../frameGuard';

/**
 * Metres past an item's reach it is still uploaded, and how far the eye moves
 * before the near detail is gathered again (#364): the small things on a desk
 * come in as the eye walks toward them.
 */
const REGATHER = OFFICE_SLACK * 0.66;
/** How far past the stair hole's edge another floor's pieces show through it. */
const THROUGH_HOLE = 3;

/**
 * The floor a height is on: switching half a metre under the next floor. Read
 * at the pilot's head (#1862), that is halfway up the stair.
 */
export function floorAt(inside: Interior, y: number): number {
	let k = 0;
	for (let i = 1; i < inside.floors.length; i++) if (y >= inside.floors[i]!.y - 0.5) k = i;
	return k;
}

/** The floors a frame draws, as placements: the eye's floor, and its neighbours by the stair hole. */
export function visiblePlacements(
	inside: Interior,
	k: number,
	floorOf: (k: number) => readonly Placement[] | undefined
): Placement[] {
	const out: Placement[] = [...(floorOf(k) ?? [])];
	const hole = inside.floors[k]!.floorHole ?? inside.floors[k]!.ceilingHole;
	if (!hole) return out;
	for (const j of [k - 1, k + 1]) {
		const list = j >= 0 && j < inside.floors.length ? floorOf(j) : undefined;
		if (!list) continue;
		for (const p of list)
			if (
				p.x > hole.x0 - THROUGH_HOLE &&
				p.x < hole.x1 + THROUGH_HOLE &&
				p.z > hole.z0 - THROUGH_HOLE &&
				p.z < hole.z1 + THROUGH_HOLE
			)
				out.push(p);
	}
	return out;
}

/** A floor's offices and its shop fixtures (#1218), as one list: the offices' own when there are none. */
function withFit(office: readonly Placement[], fit: readonly Placement[]): readonly Placement[] {
	return fit.length ? [...office, ...fit] : office;
}

/** The lanterns' and their cords' items alone: what a swing writes again. */
const LANTERNS_ONLY: ReadonlySet<ItemRef> = new Set<ItemRef>([LANTERN_ITEM, CORD_ITEM]);

/** A floor's pieces less the flats' floor tiles (#1313): what low power draws. */
export function withoutTiles(list: readonly Placement[]): readonly Placement[] {
	return list.some((p) => FLOOR_TILE_ITEMS.has(p.item))
		? list.filter((p) => !FLOOR_TILE_ITEMS.has(p.item))
		: list;
}
const FLOOR_TILE_ITEMS: ReadonlySet<ItemRef> = new Set([floorFor('kitchen'), floorFor('living')]);

/** Milliseconds a frame for planning the floors two off the eye's (#795). */
const AHEAD_MS = 2;

export interface OfficeView {
	readonly ready: Promise<void>;
	/** Triangles drawn this frame, for the budget check. */
	stats(): { drawCalls: number; triangles: number };
	/**
	 * The eye's floor and its neighbours, planned and their meshes made, a slice a
	 * `next()` (#3162), for a building not shown yet: nothing of it draws until it is
	 * done or given up on. Kits still loading, there is nothing to make ahead.
	 */
	prepare(): Generator<void, void, void>;
	dispose(): void;
}

/** The kits every house and the corporate office in the Earth town draw from (#3095, #3444). */
export const TOWN_KITS = officeKits({ home: true, shop: '', tvs: false, abandoned: true });

/**
 * The furniture in the Earth town's houses, ahead (#3095). They stand a few steps from
 * the start, so their kits come in with the town, behind the biome card, not mid-run as
 * the pilot first nears a door. And their shader: one piece that never draws, for the
 * readiness pass to compile and to keep compiled, as `warmInteriorShaders` does the rooms'.
 */
export async function warmTownFurniture(scene: Scene, look: CityLook): Promise<void> {
	const kits = await Promise.all(TOWN_KITS.map((id) => loadKit(scene, id)));
	const [item, source] = [...kits[0]!].find(([, s]) => s.parts.every((part) => !part.glass))!;
	new InstanceSet(
		scene,
		new Map([[item, source]]),
		[{ item, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 }],
		{
			name: 'Office shader, warm',
			shadow: 'interior-only',
			look,
			parent: null,
			reach: officeDrawReach,
			charrable: () => true,
			ownGeometry: true,
			day: unlitDay(scene)
		}
	);
}

export function officeView(
	scene: Scene,
	inside: Interior,
	look: CityLook,
	/**
	 * With Building destruction on (#531): whether the building is badly hurt
	 * now, its offices wrecked and scorched. Absent, never: drawn as before.
	 */
	wrecked?: () => boolean,
	/**
	 * The pilot's head's height (#1862): the floor drawn is the one it is on.
	 * Null (or absent) when no pilot is on foot: the camera's. Never the
	 * camera's while the pilot stands here: looking down, the shoulder camera
	 * stops just under the ceiling, right where the next floor begins, and a
	 * few degrees of turn swapped every piece on the floor for the one above's.
	 */
	standing?: () => number | null,
	/** The daylight the rooms are seen by (#2892): an abandoned house's. */
	day: DayMap | null = null
): OfficeView {
	// A sealed building (#1380: a prefab or landmark tower) has no floor to furnish: nothing to draw.
	if (!hasFloors(inside))
		return {
			ready: Promise.resolve(),
			stats: () => ({ drawCalls: 0, triangles: 0 }),
			*prepare() {},
			dispose() {}
		};
	let set: InstanceSet | null = null;
	// TVs left on (#1059): the break rooms' TVs come from the furniture kit, their screens lit.
	const tvs = tvsIn(inside);
	let screens: TvView | null = null;
	let fallback: ReturnType<typeof furnishView> | null = null;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	let disposed = false;
	/** The White Dragon's lanterns' swing (#1318), and how to let the hub go of it. */
	let swing: LanternSwing | null = null;
	let letGo: (() => void) | null = null;
	let swung = false;
	const floors = new Map<number, readonly Placement[]>();
	const floorOf = (k: number) => floors.get(k);
	let wreck = wrecked?.() ?? false;
	// Low power (#1313): the flats' floors stay the building's own, no kit tiles.
	const bare = isLowPower();
	const furnish = (k: number) => {
		// The shop units' fixtures (#1218) with the floor's offices: none off a shop floor.
		if (!floors.has(k)) {
			const office = officeFloor(inside, k, wreck);
			floors.set(k, withFit(bare ? withoutTiles(office) : office, shopFitOf(inside, k)));
		}
		return floors.get(k)!;
	};
	/** Held while `prepare` makes the first floor ready. */
	let held = false;
	const start = (loaded: readonly KitItems[]) => {
		if (tvs) {
			screens = createTvView(scene);
			if (wreck) screens?.kill(false);
		}
		/** What the frame draws: the pieces, and the screens of the TVs among them. */
		const show = (list: readonly Placement[]) => {
			set?.replace(list);
			screens?.show(list);
		};
		const sources = new Map(loaded.flatMap((k) => [...k]));
		// The White Dragon's lantern cords (#1318): built in code, not a kit's.
		if (inside.dragon) sources.set(CORD_ITEM, proceduralSource(scene, CORD_ITEM, cordGeometry()));
		// Every item the kits have may be drawn; its group is made with the first floor that has it.
		const catalogue: Placement[] = [...sources.keys()].map((item: ItemRef) => ({
			item,
			x: 0,
			y: 0,
			z: 0,
			yaw: 0,
			scale: 1,
			prop: -1
		}));
		set = new InstanceSet(scene, sources, catalogue, {
			name: 'Offices',
			lazy: true,
			// Indoors, where the sun never reaches (#1650).
			shadow: 'interior-only',
			look,
			parent: null,
			// Twice the detail reach (#1861): the far side of a room is furnished as the pilot looks.
			reach: officeDrawReach,
			slack: OFFICE_SLACK,
			// Scorched in a wreck (#531): only where a building can be hurt.
			// ...and in a house with no power (#2892), whose lamps are dead bulbs.
			...(wrecked || day ? { charrable: () => true } : {}),
			day
		});
		if (wrecked || day) set.setCharrer((p) => p.char ?? 0);
		// The White Dragon's paper lanterns (#1318): swung by the city's shakes, as the street's (#1056).
		// Each swings from the ceiling over it, its cord with it, in a tall room.
		const hung = inside.dragon ? hungOf(shopFitOf(inside, 0)) : [];
		if (hung.length) {
			const index = new Map<Placement, number>();
			hung.forEach((h, i) => {
				index.set(h.lantern, i);
				if (h.cord) index.set(h.cord, i);
			});
			swing = new LanternSwing(
				hung.map((h) => h.lantern),
				inside.seed,
				pickLanterns(globalThis.location?.search ?? '', prefersReducedMotion())
			);
			const s = swing;
			letGo = roomLanterns.adopt(s);
			set.setPoser((p, out, at) => {
				const i = index.get(p);
				if (i === undefined || !s.swinging().has(i)) return false;
				const h = hung[i]!;
				const [tx, tz] = s.tilt(i);
				// The cord's own length is its scale: a metre unscaled.
				swungMatrix(out, at, p, h.hook, p === h.cord ? 1 : h.drop, tx, tz);
				return true;
			});
		}
		set.replace([]);
		const eye = new Vector3();
		let shown = -1;
		const gathered = new Vector3();
		// Neighbouring floors are furnished ahead of the eye, one a frame.
		const ahead: number[] = [];
		// One building's offices never stop the game (#1380): a throw drops them, logged once.
		const frame = guardFrame(
			`Building ${inside.id}'s offices`,
			() => {
				const camera = scene.activeCamera;
				if (!camera || !set || held) return;
				eye.copyFrom(camera.globalPosition);
				set.setEye(eye);
				const k = floorAt(inside, standing?.() ?? eye.y);
				// Badly hurt while it is drawn (#531): every floor again, wrecked.
				if (wrecked && wrecked() !== wreck) {
					wreck = !wreck;
					// The power dies with it (#1059): the TVs roll, show static and go dark.
					if (wreck) screens?.kill(true);
					else screens?.revive();
					floors.clear();
					shown = -1;
				}
				if (k !== shown) {
					furnish(k);
					shown = k;
					show(visiblePlacements(inside, k, floorOf));
					set.updateFixed(eye);
					gathered.copyFrom(eye);
					ahead.length = 0;
					for (const j of [k + 1, k - 1, k + 2, k - 2])
						if (j >= 0 && j < inside.floors.length && !floors.has(j)) ahead.push(j);
					return;
				}
				if (Vector3.DistanceSquared(eye, gathered) > REGATHER * REGATHER) {
					set.updateFixed(eye);
					gathered.copyFrom(eye);
				} else if (swing) {
					// The lanterns written again while any swings, and once more as the last comes to rest.
					const moving = swing.swinging().size > 0;
					if (moving || swung) set.updateFixed(gathered, LANTERNS_ONLY);
					swung = moving;
				}
				const next = ahead[0];
				// Two floors off, out of sight through the stair hole: planned a slice at a
				// time (#795), so a floor's plan never takes a frame. One off, at once.
				const sliced = next !== undefined && Math.abs(next - k) > 1;
				if (sliced && !planOfficeWithin(inside, next, performance.now() + AHEAD_MS)) return;
				if (next !== undefined) {
					ahead.shift();
					furnish(next);
					// A neighbour shows through the stair hole: redraw with it.
					if (Math.abs(next - k) === 1) {
						show(visiblePlacements(inside, k, floorOf));
						set.updateFixed(eye);
					}
				}
			},
			() => {
				if (observer) scene.onBeforeRenderObservable.remove(observer);
				observer = null;
				set?.replace([]);
				screens?.show([]);
			}
		);
		observer = scene.onBeforeRenderObservable.add(frame);
	};
	const ids = officeKits(inside);
	const load = (id: (typeof ids)[number]) =>
		id === 'shopfit' || id === 'rooms' || id === 'venue' || id === 'jsprops'
			? // The shop fixtures (#1218), the flats' furniture (#1290), the shops' and
				// lobbies' (#1313) and the White Dragon's lanterns (#1318): if they do not
				// load, the rest is drawn without them.
				loadKit(scene, id).catch((error: unknown): KitItems => {
					console.warn(`The ${id} kit did not load: drawn without it.`, error);
					return new Map();
				})
			: loadKit(scene, id);
	// All in already (#3162): made there and then, so `prepare` has a set to fill.
	const have = ids.map((id) => loadedKit(scene, id));
	const kits = have.every((k) => k !== null)
		? new Promise<void>((done) => {
				start(have);
				done();
			})
		: Promise.all(ids.map(load)).then((loaded) => {
				if (!disposed) start(loaded);
			});
	const ready = kits.catch((error: unknown) => {
		if (disposed) return;
		console.warn('The office kit did not load: the building is furnished as before.', error);
		fallback = furnishView(scene, furnishInterior(inside), look, day);
		return fallback.ready;
	});
	return {
		ready,
		stats: () => set?.stats() ?? { drawCalls: 0, triangles: 0 },
		*prepare() {
			const camera = scene.activeCamera;
			if (!set || !camera) return;
			held = true;
			try {
				const k = floorAt(inside, standing?.() ?? camera.globalPosition.y);
				for (const j of [k, k + 1, k - 1]) {
					if (j < 0 || j >= inside.floors.length) continue;
					while (!planOfficeWithin(inside, j, -Infinity)) yield;
					while (!planShopFitWithin(inside, j, -Infinity)) yield;
					furnish(j);
					yield;
				}
				const list = visiblePlacements(inside, k, floorOf);
				while (set.makeNext(list)) yield;
			} catch {
				// Left to the guarded frame above, which meets it again, logs it and drops the offices (#1380).
			} finally {
				held = false;
			}
		},
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			letGo?.();
			set?.dispose();
			screens?.dispose();
			fallback?.dispose();
		}
	};
}
