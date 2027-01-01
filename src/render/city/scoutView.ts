// The Invid Scouts of the Earth town, drawn (#2909): the model (./scoutModel),
// moved by what each one's core record says it is doing (./scoutMoves). It puts
// a body on core's Scout and changes nothing it does: where each stands and
// what its claw does is core's (core/earth/scout), drawn between steps.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';
import { swell } from '../../core/earth/invidDiscs';
import type { RegisLine } from '../../core/earth/regis';
import { scoutUp, type Scout, type ScoutWorld } from '../../core/earth/scout';
import { notchesAt } from '../../core/earth/scoutDiscs';
import type { Ball } from './discView';
import { createLatePoses, reachOf } from './latePose';
import { createScoutBlocks, type ScoutBlocks } from './scoutBlocks';
import { createScoutLegs, type ScoutLegs } from './scoutLegs';
import { mindsAt, type Minds } from './scoutMien';
import { createScoutModel, loadScout, type ScoutModel } from './scoutModel';
import { FALL, followScout, moveScout, settledOn, type Motion } from './scoutMoves';

export interface ScoutView {
	/**
	 * The Scouts as they are `alpha` of the way through the step. `clock`: the
	 * effects' own (ms), which stands still when the game does. `line`: what the Regis says through one of them (#3916).
	 * `minds`: what is on theirs (#4061), in a run that keeps evidence.
	 */
	frame(
		scouts: readonly Scout[],
		alpha: number,
		clock: number,
		line?: RegisLine | null,
		minds?: Minds | null
	): void;
	/** For `frame`: what is on the mind of each at the ledger's `tick`, by its own record, in `world`. */
	minds(tick: number, world?: Pick<ScoutWorld, 'sight'>): Minds;
	/** The balls at their notches (#3895), as last drawn: for ./discView, with the other Invid's. */
	balls(): readonly Ball[];
	/** Settles once there is something to draw them with. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** Bodies made at the load: as many as a wave ever has (core/earth/waveCounts `invidCount`). */
const WAITING = 16;

interface Drawn {
	readonly model: ScoutModel;
	readonly legs: ScoutLegs;
	/** The most any of it is from its root (m). */
	readonly reach: number;
	motion: Motion;
	/** Whether it was up when last drawn: a new run's Scout can have an old one's id. */
	up: boolean;
}

/** `file` is a test's; the game fetches it. */
export function createScoutView(scene: Scene, file = loadScout(scene)): ScoutView {
	let from: AssetContainer | null = null;
	let blocks: ScoutBlocks | null = null;
	let disposed = false;
	let last: number | null = null;
	const drawn = new Map<number, Drawn>();
	/** Bodies with no Scout now, for the next. */
	const spare: Drawn[] = [];
	const poses = createLatePoses(scene);
	let balls: Ball[] = [];
	const ready = file.then(
		(loaded) => {
			if (disposed) return loaded.dispose();
			from = loaded;
			// Copied now, and not in the frame each first lands (#4134).
			for (let k = 0; k < WAITING; k++) {
				const body = make(loaded);
				body.model.root.setEnabled(false);
				spare.push({ ...body, motion: null!, up: false });
			}
		},
		(error: unknown) => {
			console.error('The Invid Scout could not load: blocks stand in', error);
			if (!disposed) blocks = createScoutBlocks(scene);
		}
	);
	const make = (container: AssetContainer): Omit<Drawn, 'motion' | 'up'> => {
		const model = createScoutModel(scene, container);
		return {
			model,
			legs: createScoutLegs(model),
			reach: reachOf(model.meshes)
		};
	};
	const bodyFor = (s: Scout, container: AssetContainer): Drawn =>
		Object.assign(spare.pop() ?? make(container), { motion: settledOn(s), up: scoutUp(s) });
	return {
		ready,
		balls: () => balls,
		minds: mindsAt,
		frame(scouts, alpha, clock, line, minds) {
			const ms = last === null ? 0 : Math.min(250, Math.max(0, clock - last));
			last = clock;
			balls = scouts.flatMap((s) => {
				if (!s.discs || !scoutUp(s)) return [];
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				const turn = s.heading - h;
				const position = {
					x: a.x + (b.x - a.x) * alpha,
					y: a.y + (b.y - a.y) * alpha,
					z: a.z + (b.z - a.z) * alpha
				};
				const heading = h + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
				const lit = swell(s.discs.gun);
				return lit > 0 ? notchesAt({ position, heading }).map((at) => ({ at, swell: lit })) : [];
			});
			blocks?.frame(scouts, alpha);
			if (!from) return;
			for (const [id, d] of drawn)
				if (!scouts.some((s) => s.id === id)) {
					d.model.root.setEnabled(false);
					spare.push(d);
					drawn.delete(id);
				}
			for (const s of scouts) {
				let d = drawn.get(s.id);
				if (!d) drawn.set(s.id, (d = bodyFor(s, from)));
				const up = scoutUp(s);
				if (up && (!d.up || s.health.left > d.motion.health)) d.motion = settledOn(s);
				d.up = up;
				followScout(d.motion, s, ms, line, minds);
				const { model, legs, motion } = d;
				const { root } = model;
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				root.position.set(
					a.x + (b.x - a.x) * alpha,
					a.y + (b.y - a.y) * alpha,
					a.z + (b.z - a.z) * alpha
				);
				const turn = s.heading - h;
				root.rotation.y = h + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
				// Down and gone, there is nothing of it left to pose.
				const seen = motion.fallen < FALL.goneMs;
				if (root.isEnabled(false) !== seen) root.setEnabled(seen);
				if (seen) poses.hold(root, d.reach, () => moveScout(model, legs, s, motion, alpha));
			}
		},
		dispose() {
			disposed = true;
			poses.dispose();
			for (const { model } of [...drawn.values(), ...spare]) model.dispose();
			drawn.clear();
			spare.length = 0;
			blocks?.dispose();
			from?.dispose();
		}
	};
}
