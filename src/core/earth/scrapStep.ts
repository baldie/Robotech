/**
 * Scrap's part of `stepRun` (#3438; what there is of it is ./scrap): the hold that
 * takes it, the pieces that fly to the pilot, and the new spots a beaten wave
 * brings. `stepRun` calls these; the order is its own.
 *
 * The Invid neither feel nor hear any of it: the price is time, standing still.
 */
import type { Box } from '../collision/proxy';
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import {
	facesPlace,
	handNow,
	lyingWorld,
	windowed,
	type Run,
	type RunRules,
	type RunStep
} from '../run';
import { withCells } from './cells';
import { LAST_WRECK, lastWreck, layWreck, type WreckRules } from './lastWreck';
import {
	landed,
	layScrap,
	piecesOf,
	SCRAP_WORTH,
	shining,
	worthOf,
	type Scrap,
	type ScrapPart,
	type ScrapPlace,
	type ScrapTuning
} from './scrap';
import { clearTo, type HouseParts } from './scrapPlaces';

/** Scrap's rules, on Earth alone. */
export interface ScrapRules {
	readonly tuning: ScrapTuning;
	/** Its own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof SCRAP_CODE;
	/** Everywhere it can be: `ScrapSpot.place` is one's index here. */
	readonly places: readonly ScrapPlace[];
	readonly houses: HouseParts;
	/** Your last wreck (#4018, ./lastWreck, `?lastwreck=on`). Absent: a lost run leaves nothing. */
	readonly wreck?: WreckRules;
}

/** What scrap did this step. */
export interface ScrapTold {
	/** A spot being worked at. */
	readonly working?: Vec3;
	/** One emptied: where, and how many pieces came out. */
	readonly out?: { readonly at: Vec3; readonly pieces: number };
	/** What reached the pilot. */
	readonly got?: number;
}

const fallenIn = (rules: RunRules) => rules.ruins?.fallen ?? (() => false);

/** A run's first scrap, with the pilot at `pilot`. */
function scrapAtStart(rules: RunRules, pilot: Vec3, seed: number): Scrap {
	const { places, tuning } = rules.scrap!;
	const none: Scrap = { have: 0, spots: [], laid: 0, seed };
	// Every house stands as a run starts.
	return layScrap(none, { places, pilot, fallen: () => false }, tuning.start, true, tuning);
}

/**
 * Where `place`'s part is now: on its car, wherever that was shoved, or at the edge
 * of its fallen house. Null for one in a house nobody has worked out yet, unless it
 * is wanted for `sure`.
 */
export function partNow(run: Run, rules: RunRules, place: number, sure = false): ScrapPart | null {
	const kit = rules.scrap;
	const p = kit?.places[place];
	if (!kit || !p) return null;
	const building = 'house' in p ? p.house : p.building;
	if (building !== undefined && fallenIn(rules)(building)) return kit.houses.edge(building);
	if ('house' in p)
		return (sure ? kit.houses.of(p.house) : kit.houses.known(p.house))?.[p.nth] ?? null;
	// The pump it was in has gone up (#4019).
	if (rules.pumps?.code.pumpGone(run, rules, building, p.part)) return null;
	if (!p.car) return p.part;
	const { id } = p.car;
	const moved = run.cars?.find((c) => c.id === id);
	// Your last wreck (./lastWreck): had from either side, or its ends, as long as it lies.
	if (p.wreck)
		return moved
			? {
					...p.part,
					...{ x: moved.x, y: moved.y + LAST_WRECK.up, z: moved.z },
					yaw: moved.heading + Math.PI / 2,
					floor: moved.y
				}
			: null;
	// Blown up, it is had from the heap it left.
	const heap = moved ? !!moved.blown : rules.drive?.condition(id) === 'gone';
	const part: ScrapPart = heap ? { ...p.part, kind: 'rubble', y: p.part.floor + 0.35 } : p.part;
	if (!moved) return part;
	const { x, y, z, heading } = moved;
	return {
		...part,
		x: x + Math.sin(heading) * p.car.ahead,
		y: y + part.y - part.floor,
		z: z + Math.cos(heading) * p.car.ahead,
		yaw: heading,
		floor: y
	};
}

/** How far the pilot is from place `p`'s house on plan (m), 0 in it; null for one out in the town. */
function offHouse(p: ScrapPlace, at: Vec3): number | null {
	if (!('house' in p)) return null;
	const { x0, x1, z0, z1 } = p.lot;
	return Math.hypot(Math.max(x0 - at.x, 0, at.x - x1), Math.max(z0 - at.z, 0, at.z - z1));
}

/** Whether `p` is in the middle of `b`, on plan. */
const holds = ({ center }: Box, p: Vec3): boolean =>
	Math.hypot(center.x - p.x, center.z - p.z) < 0.05;

/** The shining place in the pilot's reach that they face, on their feet; the one they are at already before any other. */
export function salvageNow(run: Run, rules: RunRules): number | null {
	const kit = rules.scrap;
	const { scrap, foot: pilot } = run;
	if (!kit || !scrap || !pilot?.grounded) return null;
	if (run.drive || run.tramRide || run.lift || run.opening || run.death.mia) return null;
	const { reach, under, over, half, by } = kit.tuning;
	const { position: at } = pilot;
	let best: { place: number; d: number } | null = null;
	for (const s of scrap.spots) {
		if (!shining(s)) continue;
		const lot = offHouse(kit.places[s.place]!, at);
		if (lot !== null && lot > by) continue;
		const p = partNow(run, rules, s.place, true);
		if (!p) continue;
		const d = Math.hypot(p.x - at.x, p.z - at.z);
		const up = p.y - at.y;
		if (d > reach || up < -under || up > over || (best && best.d <= d && scrap.at !== s.place))
			continue;
		// Once at it, they may look round (David's door): it is let go by letting go.
		if (scrap.at !== s.place && !facesPlace(run, rules, p, half)) continue;
		const eye = { ...at, y: at.y + 1.5 };
		const near = windowed(lyingWorld(run, rules, false), run, rules);
		const solids = near.near((p.x + at.x) / 2, (p.z + at.z) / 2, d / 2 + 0.5, at.y, eye.y + 1);
		// The wreck (./lastWreck) does not hide what is in the middle of it.
		const others = p.kind === 'cyclone' ? solids.filter((b) => !holds(b, p)) : solids;
		if (!clearTo(others, eye, p)) continue;
		// Looking round at another does not take them off it, and lose what is done (#4332).
		if (scrap.at === s.place) return s.place;
		best = { place: s.place, d };
	}
	return best?.place ?? null;
}

/** What the Use says of it: the hold alone, or a tap for what lies at the pilot's feet as well. */
function salvageOffer(run: Run, rules: RunRules): 'salvage' | 'pickSalvage' | null {
	if (salvageNow(run, rules) === null) return null;
	return handNow(run, rules) && !rules.useAtOnce ? 'pickSalvage' : 'salvage';
}

const heldAt = (scrap: Scrap, place: number): number =>
	scrap.spots.find((s) => s.place === place)?.heldMs ?? 0;

/** The hold (core/hold `salvage`), as far as the place in reach has been worked out. */
function salvageHold(run: Run, rules: RunRules): Hold | null {
	const place = salvageNow(run, rules);
	return place === null ? null : { action: 'salvage', heldMs: heldAt(run.scrap!, place) };
}

/** What the Use did toward a salvage this step. */
export interface Salvaging {
	readonly run: Run;
	/** It is the scrap's to hold, before all else, so a press waits to see which it is. */
	readonly offered: boolean;
	/** It was let go early: a tap, for what else there is. */
	readonly taps: boolean;
	/** The pilot is at it: their feet stay where they are. */
	readonly working: boolean;
	readonly told: ScrapTold | null;
}

/** `scrap` with nobody at any of it: what was done of the one they were at is lost (#4332). */
function leftBe(scrap: Scrap): Scrap {
	if (scrap.at === undefined) return scrap;
	const { at, ...rest } = scrap;
	return { ...rest, spots: rest.spots.map((s) => (s.place === at ? { place: at } : s)) };
}

/**
 * The Use on a shining part, one step: held, it is worked at; full, the pieces come out and
 * it is empty. Let go, or out of reach, it starts again from nothing (#4332).
 */
function holdSalvage(run: Run, rules: RunRules, holding: boolean, tapped: boolean): Salvaging {
	const { scrap, cells } = run;
	const place = salvageNow(run, rules);
	const offered = place !== null;
	const idle = { offered, taps: offered && tapped, working: false, told: null };
	if (!scrap) return { ...idle, run };
	/** Taken off the one they were at with the Use still down: that hold is over, and begins no other. */
	const cut = holding && scrap.at !== undefined && scrap.at !== place;
	// The Use still down from something else (./cells `deaf`) begins nothing here.
	if (!offered || !holding || cut || cells?.deaf) {
		const left = leftBe(scrap);
		if (left === scrap) return { ...idle, run };
		const deaf = cut && cells ? { cells: withCells(cells, { deaf: 'held' }) } : {};
		return { ...idle, run: { ...run, scrap: left, ...deaf } };
	}
	const { hold, done } = stepHold(
		fromPress({ action: 'salvage', heldMs: heldAt(scrap, place) }),
		true,
		STEP_MS
	);
	const part = partNow(run, rules, place, true)!;
	const { x, y, z } = part;
	const on = (to: { heldMs: number } | { emptiedAt: number }): Scrap['spots'] =>
		scrap.spots.map((s) => (s.place === place ? { place, ...to } : s));
	if (!done)
		return {
			...idle,
			run: { ...run, scrap: { ...scrap, at: place, spots: on({ heldMs: hold.heldMs }) } },
			working: true,
			told: { working: { x, y, z } }
		};
	const worth =
		part.kind === 'cyclone'
			? (scrap.wreck ?? 0)
			: Math.max(worthOf(rules.scrap!.places[place]!), SCRAP_WORTH[part.kind]);
	const pieces = piecesOf(part, worth, run.clock);
	return {
		...idle,
		run: {
			...run,
			scrap: {
				...leftBe(scrap),
				spots: on({ emptiedAt: run.clock }),
				loose: [...(scrap.loose ?? []), ...pieces]
			},
			// Nor does this same press go on to pour, throw or begin another.
			...(cells ? { cells: withCells(cells, { deaf: 'held' }) } : {})
		},
		working: true,
		told: { out: { at: { x, y, z }, pieces: pieces.length } }
	};
}

/** The step's scrap, once everything has moved: the pieces that got to the pilot, what a beaten wave brings, and a tick's thought about the houses near them. */
function scrapStep(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.scrap;
	const was = step.run.scrap;
	if (!kit || !was) return step;
	const { run } = step;
	const { clock } = run;
	const pilot = run.drive ?? run.foot?.position ?? run.craft.position;
	let scrap = was;
	let got = 0;
	if (scrap.loose) {
		const still = scrap.loose.filter((p) => !landed(p, clock));
		got = scrap.loose.reduce((n, p) => n + (landed(p, clock) ? p.worth : 0), 0);
		if (got) {
			const { loose, ...rest } = scrap;
			void loose;
			scrap = { ...rest, have: rest.have + got, ...(still.length ? { loose: still } : {}) };
		}
	}
	if (step.waves?.cleared != null)
		scrap = layScrap(
			scrap,
			{ places: kit.places, pilot, fallen: fallenIn(rules) },
			kit.tuning.wave,
			false,
			kit.tuning
		);
	// One house at a time, the nearest: thinking about it changes nothing of the run.
	let next: { house: number; d: number } | null = null;
	for (const s of scrap.spots) {
		const p = kit.places[s.place]!;
		if (!('house' in p) || kit.houses.known(p.house) || fallenIn(rules)(p.house)) continue;
		const d = offHouse(p, pilot)!;
		if (d < kit.tuning.warm && (!next || d < next.d)) next = { house: p.house, d };
	}
	if (next) kit.houses.warm(next.house);
	if (scrap === was) return step;
	return {
		...step,
		run: { ...run, scrap },
		...(got ? { scrap: { ...step.scrap, got } } : {})
	};
}

/** One part as it is to be drawn: shining, or emptied. */
export interface ScrapShown {
	readonly place: number;
	readonly part: ScrapPart;
	readonly shines: boolean;
}

/** All that has shone and is worked out, for the eye. */
const scrapShown = (run: Run, rules: RunRules): ScrapShown[] =>
	(run.scrap?.spots ?? []).flatMap((s) => {
		const part = partNow(run, rules, s.place);
		return part ? [{ place: s.place, part, shines: shining(s) }] : [];
	});

/** Where each salvage point still to take is, for the radar (#4098): read only, the town's parts worked out so far. */
const salvageOnRadar = (run: Run, rules: RunRules): Vec3[] =>
	scrapShown(run, rules).flatMap((s) =>
		s.shines ? [{ x: s.part.x, y: s.part.y, z: s.part.z }] : []
	);

/** What `RunRules.scrap` brings with it, for `stepRun` and the page. */
export const SCRAP_CODE = {
	scrapAtStart,
	partNow,
	salvageNow,
	salvageOffer,
	salvageHold,
	holdSalvage,
	scrapStep,
	scrapShown,
	salvageOnRadar,
	lastWreck,
	layWreck
} as const;
