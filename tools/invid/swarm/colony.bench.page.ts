/**
 * What the colony costs the page (#4066, ./colony.bench.md): the poses of what is on their minds,
 * and which of it is heard. The game's own views, on an engine that draws nothing, so this is
 * the CPU's work on the poses and none of the drawing.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { hearReactions, REACTIONS_UNHEARD } from '../../../src/core/audio/invidReactions';
import { shown } from '../../../src/core/earth/colony/shown';
import type { Scout } from '../../../src/core/earth/scout';
import { STEP_MS } from '../../../src/core/loop';
import { loadScout } from '../../../src/render/city/scoutModel';
import { createScoutView } from '../../../src/render/city/scoutView';
import { loadSoldier } from '../../../src/render/city/soldierModel';
import { createSoldierView } from '../../../src/render/city/soldierView';
import {
	busy,
	LASTS,
	open,
	quantiles,
	type BenchScene,
	type Play,
	type Quantiles
} from './colony.bench.scene';

/** Where the two models are. */
export interface Files {
	readonly scout: string;
	readonly soldier: string;
}

export interface Stage {
	/** Draws `scouts` as a page has them, one step on: with what is on their minds, or as Earth ships. */
	pose(scouts: readonly Scout[], play: Play, minds: boolean): void;
	/** One frame of the scene: where whoever is out of a camera's sight is left unposed. */
	render(): void;
	/** Where the parts of them stand, all in one: what a pose comes to. */
	bones(): readonly number[];
	dispose(): void;
}

/** `looks`: with a camera, that way from the middle of town. Without one everybody is posed at once, which is the most there can be. */
export async function stage(files: Files, looks?: 'up' | 'on'): Promise<Stage> {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const models = [loadScout(scene, files.scout), loadSoldier(scene, files.soldier)] as const;
	const [scouts, soldiers] = [
		createScoutView(scene, models[0]),
		createSoldierView(scene, models[1])
	];
	// The views make do without a model, and posing nothing takes no time: here that is no answer.
	await Promise.all([...models, scouts.ready, soldiers.ready]);
	if (looks) {
		const camera = new FreeCamera('eye', new Vector3(0, looks === 'up' ? 900 : 400, 0), scene);
		camera.maxZ = 2000;
		// On its back over the town it has none of them in the picture; face down, all of them.
		camera.rotation.x = (looks === 'up' ? -1 : 1) * (Math.PI / 2);
		if (looks === 'on') camera.fov = 1.6;
	}
	let clock = 0;
	return {
		pose(all, { rules }, minds) {
			clock += STEP_MS;
			const { world } = rules.scouts!;
			const [plain, led] = [all.filter((s) => !s.kind), all.filter((s) => s.kind)];
			scouts.frame(plain, 1, clock, null, minds ? scouts.minds(0, world) : null);
			soldiers.frame(led, 1, clock, null, minds ? 0 : undefined);
		},
		render: () => scene.render(),
		bones: () =>
			scene.transformNodes.flatMap(({ rotationQuaternion: q, rotation: r, position: p }) => [
				...[p.x, p.y, p.z],
				...(q ? [q.x, q.y, q.z, q.w] : [r.x, r.y, r.z])
			]),
		dispose() {
			scouts.dispose();
			soldiers.dispose();
			scene.dispose();
			engine.dispose();
		}
	};
}

export interface PageTiming {
	/** Everybody's pose, as Earth ships and with the colony, nobody out of sight. */
	readonly plain: Quantiles;
	readonly minds: Quantiles;
	/** Making what a page is sent of their minds, and choosing what is heard. */
	readonly shown: Quantiles;
	readonly heard: Quantiles;
	/** Sounds started, and those there is no sound for yet. */
	readonly plays: number;
	readonly silent: number;
}

/** One run of `scene` under the colony, posed twice over. The first of the two moves round. */
export async function timePage(
	files: Files,
	scene: BenchScene,
	units: number,
	lasts: number = LASTS
): Promise<PageTiming> {
	const play = open({ scene, units, arm: 'reference' });
	const [plain, minds] = [await stage(files), await stage(files)];
	const took = {
		plain: [] as number[],
		minds: [] as number[],
		shown: [] as number[],
		heard: [] as number[]
	};
	let hearing = REACTIONS_UNHEARD;
	let [plays, silent] = [0, 0];
	const clocked = <T>(t: number, name: keyof typeof took, f: () => T): T => {
		const from = performance.now();
		const out = f();
		const ms = performance.now() - from;
		if (busy(scene, t)) took[name].push(ms);
		return out;
	};
	for (let t = 0; t < lasts; t++) {
		play.ready(t);
		const { run, invidCues } = play.next(t);
		const seen = clocked(t, 'shown', () => shown(run.scouts!, run.colony!.tick));
		const sides = [
			() => clocked(t, 'plain', () => plain.pose(seen, play, false)),
			() => clocked(t, 'minds', () => minds.pose(seen, play, true))
		];
		for (const side of t % 2 ? sides : sides.reverse()) side();
		// An ear right by the first of them.
		const { x, y, z } = run.scouts![0]!.position;
		const ear = { eye: { x, y: y + 2, z }, target: { x, y, z: z + 1 }, up: { x: 0, y: 1, z: 0 } };
		const heard = clocked(t, 'heard', () =>
			hearReactions(hearing, t * STEP_MS, { cues: invidCues }, ear, 'crab')
		);
		hearing = heard.state;
		if (heard.play) plays++;
		silent += heard.silent.length;
	}
	plain.dispose();
	minds.dispose();
	return {
		...{ plain: quantiles(took.plain), minds: quantiles(took.minds) },
		...{ shown: quantiles(took.shown), heard: quantiles(took.heard), plays, silent }
	};
}
