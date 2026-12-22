// The kit viewer on screen (#436, core/city/kitViewer.ts): `?kit=<id>` stands
// the kit's items in a row across a street, instanced and inked in the city's
// cel shader as every prop is (kitView.ts), and hands the camera to a free eye.
// The fighter waits where it spawned (main.ts holds it still, as for ?interior=).
//
// Keys: W/S forward and back, A/D sideways, E or Space up, Q or C down,
// arrows (or a drag) to look, Shift to hurry.
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../../core/camera/chase';
import { freeEyeLooking, freeView, stepFreeEye, type FreeEye } from '../../core/camera/free';
import { ITEM_SIZES, type KitId } from '../../core/city/kits';
import { kitLineup } from '../../core/city/kitViewer';
import type { CityLayout } from '../../core/city/layout';
import { InstanceSet, loadKit } from './kitView';
import type { CityLook } from './looks';

type Vec3 = { x: number; y: number; z: number };

/** What a headless capture drives, on window. */
interface DebugHandle {
	__robotechKitViewer?: {
		kit: KitId;
		items: string[];
		/** Stands the eye at a point looking at another. */
		look(eye: Vec3, target: Vec3): void;
		/** Each item's spot in the row. */
		at(item: string): Vec3 | null;
		/** Resolves once the kit is in and its items are placed. */
		ready: Promise<void>;
	};
}

export interface KitViewer {
	readonly kit: KitId;
	/** Resolves once the kit is loaded and drawn. */
	readonly ready: Promise<void>;
	/** The camera this frame, after the held keys have moved it. */
	view(dtMs: number): ChaseView;
	dispose(): void;
}

const TURN = 1.6;
/** Every item in the row is drawn, wherever the eye flies. */
const VIEWER_REACH = 2000;
/**
 * The camera's near plane while viewing a kit of small things (m), so one as
 * small as the tape (#539) can be looked at up close. Only for those: the
 * city's shell is drawn for the game's own near plane, and misdraws under this.
 */
const VIEWER_NEAR = 0.05;
/** A kit whose items are all under this tall (m) is viewed with VIEWER_NEAR. */
const SMALL_KIT = 0.5;

export function startKitViewer(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	kit: KitId
): KitViewer {
	const lineup = kitLineup(layout, kit);
	const small = lineup.placements.every((p) => (ITEM_SIZES[p.item]?.[1] ?? Infinity) < SMALL_KIT);
	let eye: FreeEye = freeEyeLooking(lineup.eye, lineup.target);
	let set: InstanceSet | null = null;
	let observer: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
	let disposed = false;
	let near: { camera: NonNullable<Scene['activeCamera']>; minZ: number } | null = null;
	const ready = loadKit(scene, kit).then((items) => {
		if (disposed) return;
		set = new InstanceSet(scene, items, lineup.placements, {
			name: `Kit viewer ${kit}`,
			look,
			parent: null,
			reach: () => VIEWER_REACH
		});
		const at = new Vector3();
		observer = scene.onBeforeRenderObservable.add(() => {
			const camera = scene.activeCamera;
			if (!camera || !set) return;
			if (small && camera.minZ !== VIEWER_NEAR) {
				near ??= { camera, minZ: camera.minZ };
				camera.minZ = VIEWER_NEAR;
			}
			at.copyFrom(camera.globalPosition);
			set.setEye(at);
			set.updateFixed(at);
		});
		console.info(
			`Kit viewer: ${kit}, ${lineup.placements.length} items (${lineup.placements.map((p) => p.item).join(', ')})`
		);
	});

	const held = new Set<string>();
	let dragX = 0,
		dragY = 0;
	const down = (e: KeyboardEvent) => held.add(e.code);
	const up = (e: KeyboardEvent) => held.delete(e.code);
	const move = (e: PointerEvent) => {
		if (!e.buttons) return;
		dragX += e.movementX;
		dragY += e.movementY;
	};
	const blur = () => held.clear();
	// No window in node (the tests): the eye stays where it starts.
	const win = typeof window === 'undefined' ? null : window;
	// eslint-disable-next-line robotech/input-through-presses -- a debug viewer flying its own camera, not the game
	win?.addEventListener('keydown', down, true);
	// eslint-disable-next-line robotech/input-through-presses -- a debug viewer flying its own camera, not the game
	win?.addEventListener('keyup', up, true);
	win?.addEventListener('pointermove', move);
	win?.addEventListener('blur', blur);
	(globalThis as DebugHandle).__robotechKitViewer = {
		kit,
		items: lineup.placements.map((p) => p.item),
		look: (from, to) => {
			eye = freeEyeLooking(from, to);
		},
		at: (item) => {
			const p = lineup.placements.find((q) => q.item === item || q.item === `${kit}/${item}`);
			return p ? { x: p.x, y: p.y, z: p.z } : null;
		},
		ready
	};

	const axis = (plus: string[], minus: string[]) =>
		(plus.some((k) => held.has(k)) ? 1 : 0) - (minus.some((k) => held.has(k)) ? 1 : 0);
	return {
		kit,
		ready,
		view(dtMs) {
			const s = dtMs / 1000;
			eye = stepFreeEye(
				eye,
				{
					forward: axis(['KeyW'], ['KeyS']),
					right: axis(['KeyD'], ['KeyA']),
					up: axis(['KeyE', 'Space'], ['KeyQ', 'KeyC']),
					turn: axis(['ArrowRight'], ['ArrowLeft']) * TURN * s + dragX * 0.004,
					tilt: axis(['ArrowUp'], ['ArrowDown']) * TURN * s - dragY * 0.004,
					fast: held.has('ShiftLeft') || held.has('ShiftRight')
				},
				dtMs
			);
			dragX = 0;
			dragY = 0;
			return freeView(eye);
		},
		dispose() {
			disposed = true;
			if (observer) scene.onBeforeRenderObservable.remove(observer);
			if (near) near.camera.minZ = near.minZ;
			set?.dispose();
			set = null;
			win?.removeEventListener('keydown', down, true);
			win?.removeEventListener('keyup', up, true);
			win?.removeEventListener('pointermove', move);
			win?.removeEventListener('blur', blur);
			delete (globalThis as DebugHandle).__robotechKitViewer;
		}
	};
}
