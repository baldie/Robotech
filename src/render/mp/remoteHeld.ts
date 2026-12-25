/**
 * What the other pilots hold (#3037): the repair kit, Minmei's disc or the
 * targeting beacon in each one's right fist, where this page would hang it from
 * its own pilot's (core/depot/carry). Their own instances of the same models:
 * this page's views of them (render/city) draw what its own run has. A model is
 * fetched the first time somebody holds one. Render only reads.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { reachOf } from '../../core/city/budget';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef, KitId } from '../../core/city/kits';
import { CARRY, carriedBeacon, carriedKit, carriedTape } from '../../core/depot/carry';
import type { ItemKind } from '../../core/hand/hand';
import type { Vec3 } from '../../core/math';
import { facing } from '../../core/net/mp/arms';
import type { RemotePlayer } from '../../core/net/mp/client';
import { drawnFaded } from '../../core/net/mp/messages';
import { cityLookOf } from '../city/haze';
import { heldMatrix, type HeldPose } from '../city/heldPose';
import { InstanceSet, loadKit } from '../city/kitView';
import { HELD_ALPHA } from '../heldAlpha';

/** An item in a fist: its foot, and its turns (about its own y, then its own x, then the yaw). */
export interface HeldShown extends HeldPose {
	readonly item: ItemRef;
	readonly scale: number;
	/** Its holder is drawn faded (#3049): so is it. */
	readonly faded?: boolean;
}

/** Each item's model. */
const MODELS: Readonly<Record<ItemKind, { readonly kit: KitId; readonly item: ItemRef }>> = {
	kit: { kit: 'repairkit', item: 'repairkit/repairkit' },
	tape: { kit: 'tape', item: 'tape/tape' },
	beacon: { kit: 'beacon', item: 'beacon/beacon' }
};
const KINDS = Object.keys(MODELS) as ItemKind[];
const PLACED = { kit: carriedKit, tape: carriedTape, beacon: carriedBeacon } as const;

/** What `remotes` hold, each from the fist `gripOf` its seat; nothing for a pilot not drawn. */
export function heldShown(
	remotes: readonly RemotePlayer[],
	gripOf: (seat: number) => Vec3 | null
): HeldShown[] {
	return remotes.flatMap((remote) => {
		const { id, pose } = remote;
		const grip = pose.held && gripOf(id);
		if (!pose.held || !grip) return [];
		const { x, y, z } = pose;
		const at = PLACED[pose.held]({ x, y, z, facing: facing(pose), grip });
		const scale = pose.held === 'tape' ? CARRY.tapeScale : 1;
		const faded = drawnFaded(remote) ? { faded: true } : {};
		return [{ item: MODELS[pose.held].item, scale, ...at, ...faded }];
	});
}

export interface RemoteHeld {
	/** This frame's items, and the eye. */
	frame(shown: readonly HeldShown[], eye: Vec3): void;
}

export function createRemoteHeld(scene: Scene): RemoteHeld {
	/** Each model asked for: null until it is in, or if it never comes. */
	const sets = new Map<ItemRef, InstanceSet | null>();
	/** The items as last drawn, by their placement's `prop`. */
	let drawn: readonly HeldShown[] = [];
	const at = new Vector3();
	const placement = ({ item, x, y, z, yaw, scale, tip }: HeldShown, prop: number): Placement => ({
		...{ item, x, y, z, yaw, scale, prop },
		...(tip ? { tip } : {})
	});
	const load = (kind: ItemKind) => {
		const { kit, item } = MODELS[kind];
		sets.set(item, null);
		void loadKit(scene, kit)
			.then((items) => {
				if (scene.isDisposed || !items.has(item)) return;
				// Built with one placement: a set draws only the items it was built with.
				const seed = placement({ item, x: 0, y: 0, z: 0, yaw: 0, scale: 1 }, -1);
				const set = new InstanceSet(scene, items, [seed], {
					name: `Held by others: ${kind}`,
					look: cityLookOf(scene),
					parent: null,
					reach: (i) => reachOf(i, false),
					charrable: () => true
				});
				set.setCharrer((p) => (drawn[p.prop]?.faded ? -HELD_ALPHA : 0));
				// Turned about its own y first (the beacon): more than a placement says.
				set.setPoser((p, out, n) => {
					const held = drawn[p.prop];
					if (!held?.spin) return false;
					heldMatrix(held, out, n);
					return true;
				});
				set.replace([]);
				sets.set(item, set);
			})
			.catch((e: unknown) => console.warn(`Held by others: the ${kind} did not load`, e));
	};
	return {
		frame(shown, eye) {
			for (const kind of KINDS) {
				const { item } = MODELS[kind];
				if (!sets.has(item) && shown.some((h) => h.item === item)) load(kind);
			}
			// Nothing held, and nothing to take away.
			if (!shown.length && !drawn.length) return;
			drawn = shown;
			at.set(eye.x, eye.y, eye.z);
			const all = shown.map(placement);
			for (const [item, set] of sets) {
				if (!set) continue;
				set.replace(all.filter((p) => p.item === item));
				set.setEye(at);
				set.updateFixed(at);
			}
		}
	};
}
