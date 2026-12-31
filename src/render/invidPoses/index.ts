// The Invid pose viewer (#4054, ./README.md): `?invidpose=<caste>:<pose>` stands Invid in
// the Earth town in any pose the game can give them, at any speed, held at any moment, or
// replays a start by core's own rules. For looking at only. It is handed a scene, a place
// and a seed, and never the run or its rules, so nothing here can reach what is played.
// The page fetches this file only for its word (./poseLink).
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../../core/camera/chase';
import { STEP_MS } from '../../core/loop';
import { CASTES, clipOf } from './clips';
import { poseEye } from './poseEye';
import { poseLink, type PoseSpec } from './poseLink';
import { createPosePanel, type Choice, type PosePanel } from './posePanel';
import { createPoseStage, gameViews, type PoseViews } from './poseStage';
import { clipTape, type PoseTape } from './poseTape';
import { REPLAYS, replayTape } from './replay';

export interface PoseViewer {
	/** `ms`: since the last frame. Its time is its own, so it plays on under the pause menu. */
	frame(ms: number): void;
	/** The eye it is seen from; null with nobody to see. */
	view(): ChaseView | null;
	dispose(): void;
}
export interface PoseTown {
	/** Where a run starts there, and the way down its street (radians). */
	readonly start: { readonly x: number; readonly z: number; readonly heading: number };
	readonly seed: number;
	readonly search: string;
	readonly lowPower: boolean;
}

/** They stand this far down the street from the start (m), facing back up it. */
const AHEAD = 30;
/** One beside a replay stands this far from the first in it (m). */
const BESIDE = 7;
/** Held at its end this long before it plays again, ms. */
const REST = 400;

const CHOICES: readonly Choice[] = [
	...CASTES.flatMap((c) =>
		c.clips.map((clip) => ({
			value: `${c.word}:${clip.word}`,
			label: `${c.label}: ${clip.label}`,
			group: c.label
		}))
	),
	...REPLAYS.map((value) => ({ value, label: value.slice(7), group: 'Replays' }))
];

/** What `spec` shows, as tapes; a word that is nothing is left out, and said. */
export function tapesOf(
	{ show, count, walks }: PoseSpec,
	{ start, seed, search }: PoseTown
): { readonly tapes: readonly PoseTape[]; readonly heading: number } {
	const replays = show.map((what) => replayTape(what, search, seed));
	const clips = show.map(clipOf);
	const seen = replays.find((r) => r)?.at(0).invid[0];
	const heading = seen?.heading ?? start.heading + Math.PI;
	const middle = seen
		? seen.position
		: {
				x: start.x + Math.sin(start.heading) * AHEAD,
				y: 0,
				z: start.z + Math.cos(start.heading) * AHEAD
			};
	// The first at the left of the picture: to the right of one that faces it.
	const widths = clips.map((c) => (c ? Math.min(count, 4) * c.caste.apart : 0));
	const pair = clips.every((c) => c) && show.length > 1;
	const side = (k: number) =>
		seen ? BESIDE + widths[k]! / 2 : pair ? (k ? -widths[1]! : widths[0]!) / 2 : 0;
	const tapes = show.flatMap((what, k): PoseTape[] => {
		const replay = replays[k];
		if (replay) return [replay];
		const found = clips[k];
		if (!found) {
			console.error(`No Invid pose "${what}": one of ${CHOICES.map((c) => c.value).join(', ')}`);
			return [];
		}
		const by = side(k);
		const place = {
			x: middle.x + Math.cos(heading) * by,
			y: middle.y,
			z: middle.z - Math.sin(heading) * by,
			heading,
			ids: 1000 * (k + 1),
			count,
			walks
		};
		return [clipTape(found.caste, found.clip, place)];
	});
	return { tapes, heading };
}

/** `views` is a test's, and so is no `panel`. */
export async function createPoseViewer(
	scene: Scene,
	town: PoseTown,
	asked: PoseSpec,
	{
		views = gameViews(scene, town.lowPower),
		panel: wanted = true
	}: { readonly views?: PoseViews; readonly panel?: boolean } = {}
): Promise<PoseViewer> {
	await views.ready;
	const stage = createPoseStage(views);
	let spec = asked;
	let ms = 0;
	let playing = !asked.held;
	let high = 1;
	let heading = 0;
	let label = '';
	const hold = (to: number) => {
		playing = false;
		// The start of a tick, so the link says a moment there is.
		ms = Math.round(Math.min(stage.long, Math.max(0, to)) / STEP_MS) * STEP_MS;
		stage.hold(ms);
	};
	const show = (from: number) => {
		const made = tapesOf(spec, town);
		stage.load(made.tapes);
		heading = made.heading;
		high = Math.max(1, ...made.tapes.map((t) => t.high));
		label = made.tapes.map((t) => t.label).join(' | ') || 'nothing by that name';
		ms = Math.min(from, stage.long);
	};
	show(asked.at);
	if (playing) stage.play(ms);
	else hold(ms);

	const panel: PosePanel | null = wanted
		? createPosePanel(asked, CHOICES, {
				show(change) {
					spec = { ...spec, ...change };
					show(0);
					playing = true;
				},
				tune: (change) => (spec = { ...spec, ...change }),
				hold,
				play: () => (playing = true),
				step: (ticks) => hold(ms + ticks * STEP_MS)
			})
		: null;
	return {
		frame(by) {
			if (playing) {
				ms += Math.max(0, by) * spec.speed;
				if (ms > stage.long + REST) ms = 0;
				stage.play(Math.min(ms, stage.long));
			}
			const at = Math.min(ms, stage.long);
			const link = poseLink(town.search, { ...spec, at, held: !playing });
			panel?.say({ ms: at, long: stage.long, playing, label, link });
		},
		view: () => poseEye(stage.now(), spec.view, high, heading),
		dispose() {
			panel?.dispose();
			stage.dispose();
		}
	};
}
