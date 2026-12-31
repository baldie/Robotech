/**
 * Windows breaking, as evidence (#4057): each pane as it goes from whole to broken, by
 * whatever broke it (city/glassSim). Glass already broken is in no step's `broke` again.
 *
 * What one step breaks of one house is one occurrence, however many panes: a blast that
 * takes twenty windows is one crash, and must not fill the ledger. It is where the glass
 * nearest the hit is, when the first of it goes.
 */
import { buildingOf, type Break, type Pane } from '../../city/glass';
import type { Vec3 } from '../../math';
import type { RunStep } from '../../run';
import { DISCS, type Disc } from '../invidDiscs';
import type { Fact } from './evidence';
import { NO_FACTS, ticksTill, type Producer, type Told } from './producers';

/** Guesses, to be tuned with the rest (./evidence `LIMITS`). */
export const PANE = {
	sight: { strength: 0.6, reach: 50 },
	sound: { strength: 0.6, reach: 40 }
} as const;

/** The glass stands this far behind the face of its wall at most (m). */
const IN_WALL = 0.6;
/** ...and a round on its frame is on it. */
const FRAME = 0.1;

const onPane = (p: Pane, at: Vec3): boolean => {
	const [x, z] = [at.x - p.x, at.z - p.z];
	return (
		Math.abs(x * p.out[0] + z * p.out[1]) <= IN_WALL &&
		Math.abs(x * p.along[0] + z * p.along[1]) <= p.width / 2 + FRAME &&
		Math.abs(at.y - p.y) <= p.height / 2 + FRAME
	);
};

/** Whether what struck `at` went into a window that broke of it: that is the one thing that happened there. */
export const brokeAt = ({ glass }: RunStep, at: Vec3): boolean =>
	!!glass?.broke.some(({ pane }) => onPane(pane, at));

/** How far `at` is off the way `d` flies (m). */
function offWay({ from, dir }: Disc, at: Vec3): number {
	const [x, y, z] = [at.x - from.x, at.y - from.y, at.z - from.z];
	const t = x * dir.x + y * dir.y + z * dir.z;
	return Math.hypot(x - dir.x * t, y - dir.y * t, z - dir.z * t);
}

/** The Invid whose own shot broke some of `panes`, of house `building`: it is told nothing of that. */
function shooterOf(building: number, panes: ReadonlySet<string>, { was, step }: Told) {
	const { scouts, invidWeapons } = step;
	const firedFrom = (at: Vec3) =>
		invidWeapons?.find(
			(w) => w.kind === 'fire' && w.at.x === at.x && w.at.y === at.y && w.at.z === at.z
		)?.id;
	const beam = scouts?.beams?.find((b) => b.pane !== undefined && panes.has(b.pane));
	if (beam) return firedFrom(beam.from);
	const { heavy } = scouts ?? {};
	if (heavy?.begins && heavy.beam?.through.some((t) => t.building === building))
		return firedFrom(heavy.beam.from);
	const disc = scouts?.discs?.find((d) => d.pane !== undefined && panes.has(d.pane));
	if (!disc) return undefined;
	// Which disc it was, the step does not say: the one no longer in the air that flew that way.
	const left = new Set(step.run.discs?.map((d) => d.id));
	const [flew] = (was.discs ?? [])
		.filter((d) => !left.has(d.id) && offWay(d, disc.at) <= DISCS.radius)
		.sort((a, b) => offWay(a, disc.at) - offWay(b, disc.at));
	// `discsFrom` names a disc by its Invid's id, an `r` before a Royal Command Battloid's.
	const id = /^r?(\d+)\./.exec(flew?.id ?? '')?.[1];
	return id === undefined ? undefined : Number(id);
}

/** The glass nearest the hit first; of a house that lost all of it at once, the first to go. */
const nearest = (a: Break, b: Break): number =>
	a.distance - b.distance || a.at - b.at || (a.pane.id < b.pane.id ? -1 : 1);

export const glassBroke: Producer = (told) => {
	const { step } = told;
	if (!step.glass?.broke.length) return NO_FACTS;
	const houses = new Map<number, Break[]>();
	for (const b of step.glass.broke) {
		const id = buildingOf(b.pane);
		houses.set(id, [...(houses.get(id) ?? []), b]);
	}
	return [...houses].map(([building, broke]): Fact => {
		const { pane } = [...broke].sort(nearest)[0]!;
		const delay = ticksTill(Math.min(...broke.map((b) => b.at)), step.run);
		const by = shooterOf(building, new Set(broke.map((b) => b.pane.id)), told);
		return {
			source: 'impact',
			key: `pane:${pane.id}`,
			at: { x: pane.x, y: pane.y, z: pane.z },
			radius: Math.max(...broke.map((b) => Math.hypot(b.pane.x - pane.x, b.pane.z - pane.z))),
			channels: PANE,
			...(delay ? { delay } : {}),
			...(by === undefined ? {} : { by })
		};
	});
};
