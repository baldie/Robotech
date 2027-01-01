/**
 * The scripts with a player in them (#4063): `encounter`, `getaway`, `bait` and `passing`, which feed the
 * guardrails and are never scored. Hands on a clock that read nothing of the run, laid out by
 * the ground alone as ../scenarios.sites does it, with that file's own tools. Every Invid can
 * see the player as it begins, but for `glass`, and in `passing` (#4297), where none can.
 */
import { SHOULDER } from '../../../../src/core/onfoot/camera';
import { PILOT } from '../../../../src/core/onfoot/pilot';
import type { Spot } from '../../../../src/core/earth/openGround';
import type { Beat, SwarmCase } from '../cases';
import { hiddenShots } from '../colony.trace.cases';
import { apart, cm, crowd, from, toward, type Town } from '../scenarios.ground';
import {
	escape,
	facing,
	fronts,
	jog,
	JOG,
	streetSpots,
	THROW,
	ticks,
	turned,
	wrap,
	type Front,
	type Hand
} from '../scenarios.sites';
import { legs } from '../scenarios.validation';
import type { KindName, Split } from './scorecard.plan';
import {
	cueOf,
	EIGHT,
	FIRST,
	happens,
	pairAt,
	payloadOf,
	plain,
	rosterOf,
	ticksAt,
	waysTo,
	type Layer,
	type Open,
	type Site
} from './trial.lay';
import { SCRIPTS, STUFF } from './trial.scripts';

interface Laid {
	readonly player: SwarmCase['player'];
	/** Sixteen at the least, the nearest first. */
	readonly starts: readonly Spot[];
	readonly script: readonly Beat[];
	/** What they look at to begin with. */
	readonly look: Spot;
	readonly proof: Readonly<Record<string, number>>;
}
type Lay = (o: Open, rnd: () => number) => Laid | null;
const HANDS: readonly Hand[] = [1, -1];
const LEFT = Math.PI / 2;

function shuffled<T>(list: readonly T[], rnd: () => number): T[] {
	return list
		.map((v) => ({ v, k: rnd() }))
		.sort((a, b) => a.k - b.k)
		.map(({ v }) => v);
}
/** The first of `list`, by either hand, that `lay` finds room for. */
function find<T>(list: readonly T[], rnd: () => number, lay: (p: T, hand: Hand) => Laid | null) {
	for (const p of shuffled(list, rnd))
		for (const hand of HANDS) {
			const got = lay(p, hand);
			if (got && got.starts.length >= 16) return got;
		}
	return null;
}
const watching = (t: Town, q: Spot, near = 25, far = 66, ok: (o: Spot) => boolean = () => true) =>
	crowd(t, q, { near, far }, (o) => t.spies(o, q) && ok(o));
const press = (from: number, what: 'shoot' | 'exit'): Beat => ({ from, ticks: 1, press: [what] });
/** `throwing` a cell from tick `at`: the look up, the Use held. */
const throwing = (at: number): Beat[] => [
	{ from: at, ticks: 20, foot: { tilt: THROW.pitch / 20 } },
	press(at + 30, 'exit'),
	{ from: at + 31, ticks: 30, hold: true }
];

/** A sprint, m/s: a Scout after somebody does 7, so one that keeps on is caught by being headed off, and one that stops is caught. */
const SPRINT = 8.5;
const dash = (at: number, metres: number): Beat => ({
	...{ from: at, ticks: ticks(metres / SPRINT), foot: { forward: 1, sprint: true } }
});
/** Sprints `metres`, turns `by`, and so on, from tick `at`: ../scenarios.validation `legs` at a run, turning as they go. */
function dashes(at: number, ...list: readonly (readonly [metres: number, turn: number])[]): Beat[] {
	let t = at;
	return list.flatMap(([metres, by]) => {
		const on = metres ? [dash(t, metres)] : [];
		t += on[0]?.ticks ?? 0;
		if (!by) return on;
		const turn: Beat = { from: t, ticks: 12, foot: { turn: by / 12 } };
		t += 16;
		return [...on, turn];
	});
}
/**
 * A run on from `p`, `yaw` the way it faces, for the rest of the case: leg after clear leg, round a corner after
 * each, never straight back. One that stopped would be caught in every arm, and tell the guardrails nothing.
 */
function flight(t: Town, p: Spot, yaw: number, metres: number, rnd: () => number) {
	const legs: (readonly [number, number])[] = [];
	let left = metres;
	while (left > 0) {
		const turns = shuffled([LEFT, -LEFT, LEFT / 2, -LEFT / 2, 0], rnd);
		const on = turns
			.flatMap((by) => [55, 40, 25].map((long) => ({ by, long, to: from(p, yaw + by, long) })))
			.find(({ to }) => t.lane(p, to, 1.2));
		if (!on) return null;
		legs.push([0, on.by], [on.long, 0]);
		[p, yaw, left] = [on.to, yaw + on.by, left - on.long];
	}
	return legs;
}
const HORIZON = ticks(90);
/** From tick `at` to the end of a case, at a run (m). */
const runsFor = (at: number) => ((HORIZON - at) / 60) * SPRINT;
const LAPS = 5;

const LAYS: Readonly<Record<string, Lay>> = {
	/** Jogs across their street, stops in the middle, fires twice, jogs on, and once over it runs for it down the street. */
	cross: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...mid }, hand) => {
			const yaw = along + hand * LEFT;
			const [a, b] = [from(mid, yaw, -7), from(mid, yaw, 7)];
			if (!t.lane(a, b)) return null;
			const half = jog(20, 7);
			const over = half.ticks + 20;
			const last = jog(over + 90, 7);
			const then = last.from + last.ticks + 5;
			const on = flight(t, b, yaw, runsFor(then), rnd);
			if (!on) return null;
			return {
				...{ player: { ...a, yaw: cm(yaw) }, look: a, starts: watching(t, a, 34, 68) },
				script: [
					...[half, press(over + 20, 'shoot'), press(over + 60, 'shoot'), last],
					...dashes(then, ...on)
				],
				proof: { across: 14, legs: on.length / 2 }
			};
		}),
	/** Runs round one house, lap after lap: they see them go by at each side they are on. */
	block: ({ town: t }, rnd) =>
		find(fronts(t), rnd, ({ yaw, deep, wide, ...mid }, hand) => {
			const [d, w] = [deep + 5, wide + 5];
			const round = [
				from(mid, yaw, -d, -hand * w),
				from(mid, yaw, -d, hand * w),
				from(mid, yaw, d, hand * w),
				from(mid, yaw, d, -hand * w),
				from(mid, yaw, -d, -hand * w)
			];
			if (round.some((p, k) => k && !t.lane(round[k - 1]!, p))) return null;
			const [a] = round as [Spot];
			const at = round.slice(1).map((p, k) => ({
				...{ long: apart(round[k]!, p), yaw: toward(round[k]!, p) }
			}));
			return {
				...{ player: { ...a, yaw: cm(at[0]!.yaw) }, look: a, starts: watching(t, a) },
				script: dashes(
					30,
					...Array.from({ length: LAPS }, (_, n) =>
						at.map(({ long }, k) => {
							const next = at[(k + 1) % at.length]!;
							const end = n === LAPS - 1 && k === at.length - 1;
							return [long, end ? 0 : wrap(next.yaw - at[k]!.yaw)] as const;
						})
					).flat()
				),
				proof: { round: cm(at.reduce((m, l) => m + l.long, 0)) }
			};
		}),
	/** Down one side of the street from door to door, with a stand at each. */
	stairs: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...mid }, hand) => {
			const yaw = hand > 0 ? along : along + Math.PI;
			const a = from(mid, yaw, 0, 5);
			if (!t.lane(a, from(a, yaw, 42))) return null;
			const one = ticks(14 / JOG) + 170;
			return {
				...{ player: { ...a, yaw: cm(yaw) }, look: a, starts: watching(t, a) },
				script: [0, 1, 2].map((k) => jog(60 + k * one, 14)),
				proof: { down: 42 }
			};
		}),
	/** Walks at them, stands five seconds, turns and walks off. */
	stop: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...a }, hand) => {
			const yaw = hand > 0 ? along : along + Math.PI;
			if (!t.lane(from(a, yaw, 12), from(a, yaw, -45))) return null;
			const ahead = (o: Spot) => Math.cos(toward(a, o) - yaw) > 0.3;
			return {
				...{ player: { ...a, yaw: cm(yaw) }, look: a, starts: watching(t, a, 34, 68, ahead) },
				script: legs(30, [12, 0], [0, 0]).concat(turned(480, Math.PI), jog(520, 55)),
				proof: { off: 45 }
			};
		}),

	/** Seen, then at a run round one corner, round another, and on. */
	'back street': ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...p }, hand) => {
			for (const by of [0, Math.PI, LEFT, -LEFT])
				for (const first of [16, 26, 36]) {
					const yaw = along + by;
					const corner = from(p, yaw, first);
					const end = from(corner, yaw + hand * LEFT, 40);
					const last = from(end, yaw, 60);
					if (!t.lane(p, corner, 1.2) || !t.lane(corner, end, 1.2) || !t.lane(end, last, 1.2))
						continue;
					// Whoever saw them begin sees nothing of the way they take from there.
					const starts = watching(
						...([t, p, 40, 68] as const),
						(o) => [corner, end, last].every((q) => apart(o, q) > 30) && !t.spies(o, end)
					);
					const on = starts.length < 16 ? null : flight(t, last, yaw, runsFor(700), rnd);
					if (!on) continue;
					return {
						...{ player: { ...p, yaw: cm(yaw) }, look: p, starts },
						script: dashes(40, [first, hand * LEFT], [40, -hand * LEFT], [60, 0], ...on),
						proof: { first, legs: on.length / 2 }
					};
				}
			return null;
		}),
	/** Seen before a house, in at a door of it and out at the back. */
	through: ({ town: t }, rnd) =>
		find(fronts(t), rnd, ({ yaw, deep, wide, ...mid }, hand) => {
			for (let side = 0; side < wide - 0.8; side += 0.4) {
				const [a, b] = [-1, 1].map((k) => from(mid, yaw, k * (deep + 4), hand * side)) as [
					...[Spot, Spot]
				];
				const end = from(b, yaw, 55);
				if (!t.lane(a, b, 0.45) || !t.lane(b, end)) continue;
				const starts = watching(t, a, 25, 66, (o) => !t.spies(o, b));
				return {
					...{ player: { ...a, yaw: cm(yaw) }, look: a, starts },
					script: [jog(40, apart(a, end))],
					proof: { deep: cm(2 * deep) }
				};
			}
			return null;
		}),
	/** In behind a house on the Cyclone, the engine cut, a wait, and off on foot: ../scenarios.sites `escape`, on another clock. */
	silent: ({ town: t }, rnd) =>
		find(fronts(t), rnd, (front: Front, hand) => {
			const site = escape.lay(t, front, hand);
			if (!site) return null;
			const [off, ...rest] = site.script;
			return {
				...{ player: site.player, look: site.stop!, starts: site.starts, proof: site.proof },
				script: [off!, ...rest.map((b) => ({ ...b, from: b.from + 180 }))]
			};
		}),
	/** Flat out across the front of them, off at the far side, and away through what it threw up. */
	dust: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...a }, hand) => {
			const yaw = hand > 0 ? along : along + Math.PI;
			const b = from(a, yaw, 70);
			if (!t.lane(a, b, 2.5)) return null;
			const side = HANDS.find((k) => t.lane(b, from(b, yaw + k * LEFT, 45)));
			if (!side) return null;
			return {
				...{ player: { ...a, yaw: cm(yaw), ride: 14 }, look: a, starts: watching(t, a, 30, 68) },
				script: [
					{ from: 0, ticks: 90, foot: { gas: true } },
					press(210, 'exit'),
					turned(240, side * LEFT),
					jog(280, 45)
				],
				proof: { rode: 70 }
			};
		}),

	/** A cell down their street, and the pilot off down the next. */
	cell: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...q }, hand) => {
			const yaw = hand > 0 ? along : along + Math.PI;
			if (!t.lane(q, from(q, yaw, THROW.lands + 8))) return null;
			if (!clearOfPlants(t, q)) return null;
			const [side, on] = HANDS.map(
				(k) => [k, flight(t, q, yaw + k * LEFT, runsFor(100), rnd)] as const
			).find(([, legs]) => legs) ?? [1, null];
			if (!on) return null;
			return {
				...{ player: { ...q, yaw: cm(yaw), cells: 1 }, look: q, starts: watching(t, q, 34, 68) },
				script: [...throwing(0), turned(65, side * LEFT), ...dashes(100, ...on)],
				proof: { lands: THROW.lands, legs: on.length / 2 }
			};
		}),
	/** Off a Cyclone that rolls on, its engine running, and away on foot. */
	engine: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...a }, hand) => {
			const yaw = hand > 0 ? along : along + Math.PI;
			if (!t.lane(a, from(a, yaw, 60), 1.5)) return null;
			const b = from(a, yaw, 18);
			const side = HANDS.find((k) => t.lane(b, from(b, yaw + k * LEFT, 45)));
			if (!side) return null;
			return {
				...{ player: { ...a, yaw: cm(yaw), ride: 12 }, look: a, starts: watching(t, a, 34, 68) },
				script: [
					{ from: 0, ticks: 60, foot: { gas: true } },
					press(60, 'exit'),
					turned(130, side * LEFT),
					jog(170, 45)
				],
				proof: { rolls: 60 }
			};
		}),
	/** A window shot out from where nobody near it can see who did, and the shooter stays there. */
	glass: ({ town: t, seed }) => {
		const shot = hiddenShots(seed);
		if (!shot) return null;
		const { pane, watcher } = shot;
		const [p] = shot.from as [Spot];
		const [x, z] = [pane.x - p.x, pane.z - p.z];
		const off = Math.hypot(x, z);
		const yaw = Math.atan2(x, z) - Math.asin(SHOULDER.right / off);
		const pitch = Math.atan2(pane.y - (PILOT.height - 0.12 + SHOULDER.up), off);
		const starts = crowd(t, watcher, { near: 0, far: 60 }, (o) => !t.spies(o, p));
		return {
			...{ player: { ...p, yaw }, look: { x: pane.x, z: pane.z }, starts },
			script: [{ from: 0, ticks: 20, foot: { tilt: pitch / 20 } }, press(330, 'shoot')],
			proof: { off: cm(off) }
		};
	},
	/** A running Cyclone one way and a cell the other, and the pilot down between. */
	two: ({ town: t }, rnd) =>
		find(streetSpots(t), rnd, ({ yaw: along, ...a }, hand) => {
			const yaw = hand > 0 ? along : along + Math.PI;
			const b = from(a, yaw, 18);
			if (!t.lane(from(a, yaw, -24), from(a, yaw, 60), 1.5) || !clearOfPlants(t, b)) return null;
			const side = HANDS.find((k) => t.lane(b, from(b, yaw + k * LEFT, 40)));
			if (!side) return null;
			const player = { ...a, yaw: cm(yaw), ride: 12, cells: 1 };
			return {
				...{ player, look: a, starts: watching(t, a, 34, 68) },
				script: [
					{ from: 0, ticks: 60, foot: { gas: true } },
					press(60, 'exit'),
					turned(130, Math.PI),
					...throwing(170),
					turned(240, -side * LEFT),
					jog(280, 40)
				],
				proof: { rolls: 60 }
			};
		})
};

/** Nowhere a held Use would be for a plant and not for a throw. */
const clearOfPlants = (t: Town, q: Spot) =>
	(t.world.layout.flowers ?? []).every((f) => apart(f, q) > 6);

export function quarry(o: Open, split: Split, rnd: () => number, kind: KindName): Site | null {
	const { by } = SCRIPTS[kind as 'encounter' | 'getaway' | 'bait'][split];
	const laid = LAYS[by]!(o, rnd);
	if (!laid || laid.starts.length < 16) return null;
	const { player, starts, script, look, proof } = laid;
	const all = facing(starts, look);
	// The Soldier is the fifth of them: in the middle, with one Scout or with fifteen.
	const led = { ...all[4]!, role: 'soldier' as const };
	const scouts = all.filter((_, k) => k !== 4).map((s) => ({ ...s, role: 'scout' as const }));
	return {
		...{ scouts, soldier: led, proof },
		fixture: (c, own) => ({
			staging: {
				case: c.id,
				roster: own.map(({ role }, k) => ({
					...{ id: k + 1, role: role === 'soldier' ? ('soldier' as const) : ('scout' as const) }
				})),
				cues: []
			},
			...{ starts: own, held: 0, script: [], doings: [], blocks: [], player, hands: script }
		})
	};
}

/** How far off their street the pilot hides, and how far past it they come out (m). */
const HIDES = { near: 16, far: 24, over: 7 } as const;
/**
 * A pilot out of sight of all of them beside their street, and something going off before two that
 * look that way (#4297). The pilot comes out a while after, across the street at a run and away. So
 * whoever went to look at the thing, or stood and looked, is somewhere else by then than one that did not.
 */
export const passing: Layer = (o, split, rnd) => {
	const { what, far, aside, waitMs } = SCRIPTS.passing[split];
	const { town: t } = o;
	const stuff = STUFF[what];
	const out = FIRST + ticksAt(waitMs);
	for (const { yaw: along, ...mid } of shuffled(streetSpots(t), rnd))
		for (const hand of HANDS) {
			const yaw = along + hand * LEFT;
			const b = from(mid, yaw, HIDES.over);
			const a = [HIDES.near, HIDES.far]
				.map((off) => from(mid, yaw, -off))
				.find((p) => t.lane(p, b, 1.2));
			if (!a) continue;
			const unseen = (q: Spot) => t.spies(q, mid) && !t.spies(q, a);
			const starts = crowd(t, mid, { near: 25, far: 66 }, unseen);
			if (starts.length < 18) continue;
			for (const p of shuffled(o.spots, rnd).filter((q) => apart(q, mid) < 60 && t.stands(q)))
				for (const turn of EIGHT) {
					const two = pairAt(o, p, turn, far, aside, payloadOf(stuff, p));
					if (!two || !two.every((q) => unseen(q) && apart(q, mid) >= 25)) continue;
					const ways = waysTo(o, two, p);
					// The rest no nearer to it than in any other kind (./trial.lay `others`): one that stood beside it would be there in no time.
					const rest = starts.filter((q) => apart(q, p) > 25 && two.every((w) => apart(w, q) > 6));
					if (!ways.reachable || rest.length < 15) continue;
					const crossed = out + ticks(apart(a, b) / SPRINT) + 4;
					const on = flight(t, b, yaw, runsFor(crossed), rnd);
					if (!on) continue;
					const more = facing(rest, mid).map((s) => ({ ...s, role: 'scout' as const }));
					return {
						scouts: [...two, ...more.slice(1, 15)],
						// The nearest of the others: with one Scout or with fifteen.
						soldier: { ...more[0]!, role: 'soldier' as const },
						proof: { far: ways.nearM, hides: cm(apart(a, mid)), legs: on.length / 2 },
						fixture(c, own) {
							const scouts = c.total - c.leaders;
							const witnesses = [1, 2].slice(0, scouts);
							const cue = cueOf(FIRST, stuff, {
								...{ id: 1, as: 'real', harm: 'harmless', witnesses, ...ways }
							});
							return {
								staging: { case: c.id, roster: rosterOf(own), cues: [cue] },
								...{ starts: own, held: FIRST - 1, ...plain },
								script: happens(FIRST, 1, stuff, p),
								player: { ...a, yaw: cm(yaw) },
								hides: true,
								hands: [dash(out, apart(a, b)), ...dashes(crossed, ...on)]
							};
						}
					};
				}
		}
	return null;
};
