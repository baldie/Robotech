// The Cyclone's model on show (#3068, Experimental `?cycloneshow=on`): a few steps
// from where an Earth run starts it stands on the street with its rider up, its
// wheels turning and its bars going over, changes to a Battloid, waits, and
// changes back, for as long as you watch. Its rider stands beside it alone. For
// looking at only: nothing in the rules knows it is there, so you walk through it.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import {
	CHANGE_SECONDS,
	createCycloneModel,
	createRiderAlone,
	loadCyclone,
	type CycloneModel
} from './cycloneModel';

// `view`: it only draws; off unless asked for.
export function pickCycloneShow(search: string): boolean {
	return new URLSearchParams(search).get('cycloneshow')?.trim().toLowerCase() === 'on';
}

/** One round of the show (s): ridden on the spot, the change, stood up, the change back. */
export const SHOW = { ride: 5, stand: 3, speed: 4 } as const;
const ROUND = SHOW.ride + SHOW.stand + 2 * CHANGE_SECONDS;

export interface ShowPose {
	/** 0 the motorcycle .. 1 the Battloid. */
	readonly change: number;
	readonly steer: number;
	/** How far the wheels have rolled (m). */
	readonly rolled: number;
}

/** What it is doing `seconds` into the show. */
export function showAt(seconds: number): ShowPose {
	const at = ((seconds % ROUND) + ROUND) % ROUND;
	if (at < SHOW.ride) {
		// Bars left, then right, straight again at both ends; the wheels start and stop still.
		const k = at / SHOW.ride;
		const rolled = SHOW.speed * SHOW.ride * (k - Math.sin(2 * Math.PI * k) / (2 * Math.PI));
		return { change: 0, steer: -Math.sin(2 * Math.PI * k), rolled };
	}
	const up = (at - SHOW.ride) / CHANGE_SECONDS;
	const down = (at - SHOW.ride - CHANGE_SECONDS - SHOW.stand) / CHANGE_SECONDS;
	return { change: down > 0 ? 1 - down : Math.min(1, up), steer: 0, rolled: 0 };
}

/**
 * `?cycloneat=<change>,<steer>,<rolled>` (capture only; `view`) holds it at one
 * moment instead: how far through the change (0..1), the bars (-1..1), the
 * wheels (m). Null plays the show.
 */
export function pickShowPose(search: string): ShowPose | null {
	const said = new URLSearchParams(search).get('cycloneat');
	if (!said) return null;
	const [change = 0, steer = 0, rolled = 0] = said.split(',').map(Number);
	return [change, steer, rolled].every(Number.isFinite) ? { change, steer, rolled } : null;
}

export interface CycloneShow {
	/** `clock`: the frame's own clock (ms), which stands still when the game does. */
	frame(clock: number): void;
	readonly meshes: () => readonly AbstractMesh[];
	/** Settles once both are drawn. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** Where they stand from `start` (m): ahead of it and to its right, side on. */
const PLACE = { ahead: 11, right: 1.2, alone: 3.2 } as const;

export function createCycloneShow(
	scene: Scene,
	start: { readonly x: number; readonly z: number; readonly heading: number },
	search: string
): CycloneShow {
	const held = pickShowPose(search);
	let model: CycloneModel | null = null;
	let alone: ReturnType<typeof createRiderAlone> | null = null;
	let disposed = false;
	const at = (ahead: number, right: number) => {
		const [s, c] = [Math.sin(start.heading), Math.cos(start.heading)];
		return [start.x + s * ahead + c * right, 0, start.z + c * ahead - s * right] as const;
	};
	const ready = loadCyclone(scene)
		.then((files) => {
			if (disposed) {
				files.cyclone.dispose();
				files.rider.dispose();
				return;
			}
			model = createCycloneModel(scene, files);
			model.root.position.set(...at(PLACE.ahead, PLACE.right));
			model.root.rotation.y = start.heading - Math.PI / 2;
			alone = createRiderAlone(scene, files);
			alone.root.position.set(...at(PLACE.ahead, PLACE.right - PLACE.alone));
			alone.root.rotation.y = start.heading + Math.PI;
		})
		.catch((error: unknown) => console.error('The Cyclone could not load', error));
	return {
		ready,
		meshes: () => [...(model?.meshes ?? []), ...(alone?.meshes ?? [])],
		frame(clock) {
			if (!model) return;
			const pose = held ?? showAt(clock / 1000);
			model.change(pose.change);
			model.steer(pose.steer);
			model.roll(pose.rolled);
		},
		dispose() {
			disposed = true;
			model?.dispose();
			alone?.dispose();
		}
	};
}
