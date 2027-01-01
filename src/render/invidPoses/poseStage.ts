// The Invid pose viewer's bodies (#4054): the very views the game draws its Invid with, a
// second set of them, shown records nobody else has. They ease from one tick to the next as
// they do in play, so a moment is reached only by playing up to it: going back starts again
// from the first tick. It never sees the game's run.
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { STEP_MS } from '../../core/loop';
import { createEnforcerView } from '../city/enforcerView';
import { createRoyalView } from '../city/royalView';
import { mindsAt, type Minds } from '../city/scoutMien';
import { createScoutView } from '../city/scoutView';
import { createShockTrooperView } from '../city/shockTrooperView';
import { createSoldierView } from '../city/soldierView';
import { createThrustView } from '../city/thrustView';
import { WORLD_GROUP } from '../groups';
import type { PoseMoment, PoseTape } from './poseTape';

/** The five views, or a test's stand-ins. */
export interface PoseViews {
	readonly ready: Promise<unknown>;
	frame(now: PoseMoment, alpha: number, clock: number): void;
	dispose(): void;
}

/** The post that stands for whoever they are after: a person's height (m). */
const POST = { high: 1.8, wide: 0.25 } as const;

/** What is on their minds, as the game's own views are told it; none where nobody keeps evidence. */
export function mindsOf({ scoutMinds: minds, mind }: PoseMoment): Minds | null {
	if (!minds) return mind === undefined ? null : mindsAt(mind);
	return {
		expression: (s) => minds.get(s.id)?.expression ?? null,
		tick: (s) => minds.get(s.id)?.tick ?? 0,
		room: (s) => minds.get(s.id)?.room ?? Infinity
	};
}

export function gameViews(scene: Scene, lowPower: boolean): PoseViews {
	const scouts = createScoutView(scene);
	const soldiers = createSoldierView(scene);
	const troopers = createShockTrooperView(scene, { lowPower });
	const enforcers = createEnforcerView(scene);
	const royals = createRoyalView(scene);
	const thrust = createThrustView(scene);
	const post = CreateCylinder(
		'Invid pose quarry',
		{ height: POST.high, diameter: POST.wide, tessellation: 10 },
		scene
	);
	const paint = new StandardMaterial('Invid pose quarry', scene);
	paint.diffuseColor = new Color3(0.15, 0.45, 0.9);
	paint.specularColor = Color3.Black();
	post.material = paint;
	post.renderingGroupId = WORLD_GROUP;
	post.isPickable = false;
	post.setEnabled(false);
	const all = [scouts, soldiers, troopers, enforcers, royals];
	return {
		ready: Promise.all(all.map((v) => v.ready)),
		frame(now, alpha, clock) {
			const { invid, discs = [], swarm = [], beams = [], line = null, quarry = null, mind } = now;
			const plain = invid.filter((s) => !s.kind);
			scouts.frame(plain, alpha, clock, line, mindsOf(now));
			soldiers.frame(invid, alpha, clock, line, mind);
			for (const beam of beams) soldiers.fire(beam);
			royals.frame(invid, swarm, alpha, clock, mind);
			const balls = [...royals.balls(), ...scouts.balls()];
			troopers.frame(invid, discs, alpha, clock, balls, line, mind);
			enforcers.frame(invid, alpha, clock, line, mind);
			thrust.frame(invid, alpha, () => 0);
			if (post.isEnabled(false) !== !!quarry) post.setEnabled(!!quarry);
			if (quarry) post.position.set(quarry.x, quarry.y + POST.high / 2, quarry.z);
		},
		dispose() {
			for (const v of all) v.dispose();
			thrust.dispose();
			post.dispose();
			paint.dispose();
		}
	};
}

/** Two moments as one: a pair is drawn by one set of views. */
function together(moments: readonly PoseMoment[]): PoseMoment {
	const [one, ...rest] = moments;
	if (!rest.length) return one!;
	const mind = moments.find((m) => m.mind !== undefined)?.mind;
	const follow = moments.find((m) => m.follow !== undefined)?.follow;
	return {
		...(mind === undefined ? {} : { mind }),
		...(follow === undefined ? {} : { follow }),
		invid: moments.flatMap((m) => m.invid),
		discs: moments.flatMap((m) => m.discs ?? []),
		swarm: moments.flatMap((m) => m.swarm ?? []),
		beams: moments.flatMap((m) => m.beams ?? []),
		line: moments.find((m) => m.line)?.line ?? null,
		quarry: moments.find((m) => m.quarry)?.quarry ?? null,
		...(moments.some((m) => m.scoutMinds)
			? { scoutMinds: new Map(moments.flatMap((m) => [...(m.scoutMinds ?? [])])) }
			: {})
	};
}

export interface PoseStage {
	/** Plays these from their first tick. */
	load(tapes: readonly PoseTape[]): void;
	/** Holds the whole tick `ms` is in: the same picture however it is come to. */
	hold(ms: number): void;
	/** Plays on to `ms`, drawn between ticks too, for slow motion. Back is by `hold`. */
	play(ms: number): void;
	/** How long the longest is, ms. */
	readonly long: number;
	/** What is drawn now. */
	now(): PoseMoment;
	dispose(): void;
}

const NOTHING: PoseMoment = { invid: [] };

export function createPoseStage(views: PoseViews): PoseStage {
	let tapes: readonly PoseTape[] = [];
	/** The last whole tick the views have been shown; -1: none since they were cleared. */
	let shown = -1;
	/** Something was drawn between two ticks since. */
	let between = false;
	let now = NOTHING;
	const at = (tick: number) =>
		tapes.length ? together(tapes.map((t) => t.at(Math.min(tick, t.ticks)))) : NOTHING;
	const clear = () => {
		// Nobody there: each body is let go, so the next is drawn with nothing to come out of.
		views.frame(NOTHING, 1, 0);
		shown = -1;
		between = false;
	};
	// A hair over, so a whole tick said in ms is that tick.
	const tickOf = (ms: number) => Math.floor(Math.max(0, ms) / STEP_MS + 1e-6);
	/** Each tick once, whole, in order: what a pose eases out of never hangs on how it was come to. */
	const reach = (whole: number) => {
		for (let t = shown + 1; t <= whole; t++) views.frame(at(t), 1, t * STEP_MS);
		shown = whole;
		now = at(whole);
	};
	return {
		get long() {
			return Math.max(0, ...tapes.map((t) => t.ticks)) * STEP_MS;
		},
		now: () => now,
		load(next) {
			tapes = next;
			now = NOTHING;
			clear();
		},
		hold(ms) {
			const whole = tickOf(ms);
			if (whole < shown || between) clear();
			reach(whole);
		},
		play(ms) {
			const whole = tickOf(ms);
			if (whole < shown) clear();
			reach(whole);
			const part = ms / STEP_MS - whole;
			if (part < 1e-3) return;
			// On their way to the next tick, no more time gone by. A view may count a frame it is
			// shown, so what is held after this starts over (`between`).
			between = true;
			views.frame({ ...at(whole + 1), beams: [] }, part, whole * STEP_MS);
		},
		dispose: () => views.dispose()
	};
}
