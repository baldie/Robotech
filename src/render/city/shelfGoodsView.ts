// Shelves that shake (#1061), drawn: core/onfoot/shelfGoods stocks the shops
// the pilot comes to and knocks their goods off on the fixed step; this draws
// every stocked shelf and its goods from the `shopgoods` kit as thin instances
// (kitView InstanceSet), one draw a product, and writes each knocked good's
// matrix where the core says it is. It changes nothing; the sound reads the
// falls as city events (core/audio/city `goodsFall`).
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { CityHeard } from '../../core/audio/city';
import type { Placement } from '../../core/city/dressing';
import type { Interior } from '../../core/city/interior';
import type { CityLayout } from '../../core/city/layout';
import type { Vec3 } from '../../core/math';
import { ShelfGoods, type Good } from '../../core/onfoot/shelfGoods';
import { instanceMatrix, InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';

/** Metres within which shelves and goods are drawn: the shop round the pilot, and the one next door. */
const REACH = 40;
/** Metres the eye moves before the instances are gathered again. */
const GATHER = 2;

export interface ShelfGoodsView {
	/** The state, for the tests and a headless check. */
	readonly goods: ShelfGoods;
	/** Resolves once the kit is in (or failed: the shops go without), fetched with the first shop stocked. */
	readonly ready: Promise<void>;
	/** The building round the pilot's feet shook by `amp` (the dust's shake): goods knocked. */
	shake(feet: Vec3, amp: number): number;
	/** Every fixed step: `dtMs` of game time (0 while paused), and the pilot's feet on foot, else null. */
	step(dtMs: number, feet: Vec3 | null): void;
	/** Goods hitting the floor since the last call, as heard from `ear`: in the building, so not muffled. */
	heard(ear: Vec3): CityHeard[];
	/** Draw calls and triangles this frame: none until a shop is stocked and the kit is in. */
	stats(): { drawCalls: number; triangles: number };
	/** A new run: every shop stocked again. */
	reset(): void;
	dispose(): void;
}

export function createShelfGoodsView(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{
		lowPower,
		inside,
		gone = () => false
	}: {
		lowPower: boolean;
		/** A building's inside if it is built and held (the foot world's stream), else null. */
		inside: (id: number) => Interior | null;
		/** Whether a building has come down (#454): its shelves go with it. */
		gone?: ((building: number) => boolean) | undefined;
	}
): ShelfGoodsView {
	const goods = new ShelfGoods(layout, inside, layout.seed, lowPower);
	let set: InstanceSet | null = null;
	let disposed = false;
	let shown = -1;
	let still = true;
	const byPlacement = new Map<Placement, Good>();
	const owner = new Map<Placement, number>();
	const eye = new Vector3();
	const gathered = new Vector3(Infinity, 0, 0);
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;

	const gather = () => {
		byPlacement.clear();
		owner.clear();
		const placements: Placement[] = [];
		for (const s of goods.all()) {
			for (const p of s.shelves) {
				placements.push(p);
				owner.set(p, s.building);
			}
			for (const g of s.goods) {
				placements.push(g.rest);
				byPlacement.set(g.rest, g);
				owner.set(g.rest, s.building);
			}
		}
		set?.replace(placements);
	};

	// Fetched the first time a shop is stocked, never with the city (an indoor kit, core/city/kits).
	let opened: () => void = () => {};
	const ready = new Promise<void>((resolve) => (opened = resolve));
	let asked = false;
	const load = () =>
		loadKit(scene, 'shopgoods')
			.then((sources) => {
				if (disposed) return;
				// Built with one of every item: a set draws only the items it was built with (`replace`).
				const every: Placement[] = [...sources.keys()].map((item) => ({
					item,
					x: 0,
					y: 0,
					z: 0,
					yaw: 0,
					scale: 1,
					prop: -1
				}));
				set = new InstanceSet(scene, sources, every, {
					name: 'Shop shelves',
					// Indoors, where the sun never reaches (#1650).
					shadow: 'interior-only',
					look,
					parent: null,
					reach: () => REACH
				});
				set.setPoser((p, out, at) => {
					const g = byPlacement.get(p);
					if (!g || g.phase === 'shelf') return false;
					instanceMatrix(out, at, g.x, g.y, g.z, g.yaw, 1, 1, g.tip);
					return true;
				});
				set.setHider((p) => {
					const id = owner.get(p);
					return id !== undefined && gone(id);
				});
				observer = scene.onBeforeRenderObservable.add(() => {
					const camera = scene.activeCamera;
					if (!camera || !set) return;
					eye.copyFrom(camera.globalPosition);
					set.setEye(eye);
					const moving = goods.falling().size > 0;
					if (shown !== goods.stocked) {
						shown = goods.stocked;
						gather();
					} else if (!moving && still && Vector3.DistanceSquared(eye, gathered) < GATHER * GATHER)
						return;
					// One more upload after the last good comes to rest, so it is drawn lying still.
					still = !moving;
					gathered.copyFrom(eye);
					set.updateFixed(eye);
				});
			})
			.catch((error: unknown) => {
				console.warn('The shop shelves did not load; the shops go without.', error);
			})
			.finally(() => opened());

	return {
		goods,
		ready,
		shake(feet, amp) {
			return goods.shake(feet, amp);
		},
		step(dtMs, feet) {
			if (feet) goods.visit(feet);
			if (!asked && goods.stocked > 0) {
				asked = true;
				void load();
			}
			goods.step(dtMs / 1000);
		},
		heard(ear) {
			return goods.takeFalls().map((at) => ({
				event: 'goodsFall' as const,
				distance: Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z),
				inside: true
			}));
		},
		stats() {
			return set?.stats() ?? { drawCalls: 0, triangles: 0 };
		},
		reset() {
			goods.reset();
		},
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			set?.dispose();
		}
	};
}
