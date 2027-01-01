/**
 * The event adapter (#3504): one run of ./runner, tick by tick, as the events
 * ./protocol.reduce scores, with what the scorecard does not ask for beside it.
 *
 * Two things are kept apart all the way. What an Invid has to go on is read off
 * its own record: where it believes its quarry is, the place it is making for.
 * What is true is worked out here again from the town and the quarry's real
 * body, and is used only to report, and to catch the first acting on what it
 * could not have: a `leak`, or an `illegal` step, voids the encounter.
 *
 * It only watches. Nothing it does can reach the run.
 */
import { calling, type ThrownCell } from '../../../src/core/earth/decoy';
import { FEEL, type Pulse } from '../../../src/core/earth/feel';
import { FLOWERS, crying } from '../../../src/core/earth/flowers';
import {
	OPEN_GROUND,
	openGroundOf,
	type OpenGround,
	type Spot
} from '../../../src/core/earth/openGround';
import { scoutUp, SCOUT, type Scout } from '../../../src/core/earth/scout';
import { FLY } from '../../../src/core/earth/scoutFly';
import { SOLDIER } from '../../../src/core/earth/soldier';
import { stormHides } from '../../../src/core/earth/storm';
import { ALERT, glimpse, type AlertTuning } from '../../../src/core/guide/alert';
import { searchGoal } from '../../../src/core/guide/search';
import { INVID_SOLDIER } from '../../../src/core/guide/skill';
import { STEP_MS } from '../../../src/core/loop';
import type { Vec3 } from '../../../src/core/math';
import type { Run, RunRules, RunStep } from '../../../src/core/run';
import { NUMBERS, type Case } from './protocol';
import type { Encounter, Event, Sample } from './protocol.reduce';
import type { Sink, Summary } from './runner';
import { apart, EYES, toward } from './scenarios.ground';
import { swing } from './scenarios.sites';

/** A stretch of one Scout's time is this many ticks at the most: as often as it works out its way. */
const STRETCH = SCOUT.thinkMs / STEP_MS;
/** Two bodies this near (m) are up against each other. */
const TOUCHING = SCOUT.apart.least + 0.25;
/** Off the straight line by less than this (m), a way is straight on. */
const STRAIGHT = 4;
/** The most any of them can go in a tick, shoved along as it runs, m. */
const FARTHEST = ((SCOUT.sand + SCOUT.apart.give) * STEP_MS) / 1000 + 0.01;
/** Up against something (m), and from one side of a thin thing to the other. */
const BY = OPEN_GROUND.body + 0.5;
const ACROSS = 2 * OPEN_GROUND.body + 1.5;
/** ...and up or down. */
const HIGHEST = ((Math.max(SCOUT.climb, FLY.climb, FLY.fall) + 20) * STEP_MS) / 1000;

const SOLDIERS_EYES: AlertTuning = { ...ALERT, ...INVID_SOLDIER, lookMs: 0 };
const upright = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const same = (a: Vec3 | null, b: Vec3 | null) =>
	a === b || (!!a && !!b && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-6);

/** What a Scout is making for, by its own lights. */
interface Goal {
	readonly name: string;
	readonly at: Spot;
}

/** `s`'s own goal: its quarry, where it believes them to be; a cell; a place on its search or its rounds. */
function goalOf(s: Scout, rules: RunRules, cells: readonly ThrownCell[]): Goal | null {
	const { rounds, hiding } = rules.scouts!.world.places;
	const { alert, mind, told } = s;
	if (told?.via && alert.state !== 'unaware') return { name: 'way round', at: told.via };
	if (alert.state !== 'unaware' && alert.at) {
		if (alert.state === 'heard' && mind.place !== null)
			return { name: `place ${mind.place}`, at: hiding[mind.place]! };
		const cell = cellAt(cells, alert.at);
		if (cell) return { name: `cell ${cell.id}`, at: alert.at };
		const at = (alert.state === 'heard' && searchGoal(mind.search)) || alert.at;
		return { name: mind.felt?.rooted ? 'torn plant' : 'quarry', at };
	}
	if (told?.post) return { name: 'post', at: told.post };
	const round = rounds[mind.next];
	return round ? { name: `round ${mind.next}`, at: round } : null;
}
const cellAt = (cells: readonly ThrownCell[], at: Vec3) =>
	cells.find((c) => c.crackedAt !== undefined && Math.hypot(c.at.x - at.x, c.at.z - at.z) < 0.5);

/** Its claw came down on the quarry, and not on a wall or nobody: whose, in `step`. */
function clawsLanded(was: Run, step: RunStep): number[] {
	const came = step.run.scouts!.filter(
		(s, k) => s.claw?.phase === 'rest' && was.scouts![k]!.claw?.phase === 'swipe'
	);
	// A miss is told of by where the claw came down, ahead of whoever swung.
	for (const { who, at } of step.invidHits ?? []) {
		if (who !== 'scout') continue;
		const off = came.map((s) => {
			const { reach } = SCOUT.claw;
			const tip = {
				x: s.position.x + Math.sin(s.heading) * reach,
				z: s.position.z + Math.cos(s.heading) * reach
			};
			return apart(tip, at);
		});
		came.splice(off.indexOf(Math.min(...off)), 1);
	}
	return came.map((s) => s.id);
}

/** The protoculture at work in `step`, worked out again: the quarry's own, and all else. */
export function pulsesIn({ run, blaster }: RunStep, rules: RunRules) {
	const d = run.drive;
	const kit = rules.drive;
	const quarry: Pulse[] = [];
	if (d && kit && kit.tuning.classes[d.cls].bike && kit.code.engineOn(d)) {
		const reach = FEEL.engine * kit.code.feltAs(d, kit.tuning.classes[d.cls].armour);
		quarry.push({ at: { x: d.x, y: d.y, z: d.z }, reach, runs: true });
	}
	if (blaster?.ping) quarry.push(blaster.ping);
	// A Cyclone rolling on with its engine running after the rider jumped off (#3816, #4068).
	const empty = ((kit && run.cars?.filter(kit.code.runsLoose)) || []).map(({ x, y, z }): Pulse => ({
		at: { x, y, z },
		reach: FEEL.engine,
		runs: true,
		empty: true
	}));
	const loose = (run.cells?.thrown ?? [])
		.filter((c) => calling(c, run.clock, rules.decoy?.tuning))
		.map((c): Pulse => ({ at: c.at, reach: FEEL.engine, runs: true, loose: true }));
	const torn = (rules.flowers?.at ?? []).flatMap((p, k): Pulse[] =>
		crying(run.flowers, k, run.clock, rules.flowers!.tuning)
			? [{ at: { x: p.x, y: 0, z: p.z }, reach: FLOWERS.reach, runs: true }]
			: []
	);
	return { quarry, others: [...empty, ...loose, ...torn] };
}
const feels = (s: Scout, p: Pulse) =>
	Math.hypot(p.at.x - s.position.x, p.at.y - s.position.y - SCOUT.eye, p.at.z - s.position.z) <=
	p.reach;

/** One Invid, as it is followed. */
interface Track {
	/** The stretch it is in: from when, how many ticks, and what it is of. */
	open: { t: number; n: number; act: Sample['act']; goal: string | null; jammed: boolean } | null;
	goal: Goal | null;
	/** Each of its goals: where that last was, and how much its moving has added to the way there. */
	readonly goals: Map<string, { at: Spot; fled: number }>;
	/** Where it has been, every stretch. */
	readonly path: Spot[];
	flew: boolean;
	/** Sent on a scripted flank (`told.via`) during this approach (#3509): kept after `via` drops near the quarry. */
	orderedFlank: boolean;
	/** What it was drawn by, and how near it has come by its own walking. */
	lure: { readonly cell: number; readonly from: number; told: boolean } | null;
}

/** When a Scout first had something of the quarry by its own senses: the true thing, never its say-so. */
export interface FirstHand {
	readonly id: number;
	readonly ms: number;
	readonly by: 'sight' | 'pulse';
}

/** What is true, worked out here: no Invid is ever told any of it. */
export interface Truth {
	readonly firstHand: readonly FirstHand[];
	/** The quarry's own pulses: when each kind was first given off, and who was in reach of it then. */
	readonly pulses: readonly {
		readonly ms: number;
		readonly at: Spot;
		readonly runs: boolean;
		readonly reached: readonly number[];
	}[];
	/** When the engine last ran, ms; null if it never did. */
	readonly engineOffMs: number | null;
	/** Cells thrown: when and where each cracked, how far from the quarry then, and how long it called. */
	readonly cells: readonly {
		readonly crackedMs: number;
		readonly at: Spot;
		readonly off: number;
		readonly calledMs: number;
	}[];
	/** When the quarry had been out of all their senses and far enough off for long enough; null if never. */
	readonly escapeMs: number | null;
	readonly nearest: number;
	/** How far the quarry went, m, and how far it ended from where it started. */
	readonly quarryWent: number;
	readonly quarryMoved: number;
	/** ...and how far it had by half a second in: before anybody could have shoved it. */
	readonly quarrySoon: number;
	/** Put across something they were up against, further in a tick than legs go, by how the game keeps bodies out of what stands (#3554): the same rule in every arm. */
	readonly thrown: readonly { readonly id: number; readonly ms: number; readonly by: number }[];
	readonly hits: number;
	readonly survivors: number;
	readonly end: Encounter['end'];
}

/** What the Scouts themselves had and did, off their own records. */
export interface Agents {
	readonly spottedMs: Readonly<Record<string, number>>;
	/** Scout-ms sure of the quarry and seeing it; going by what they last saw or felt; and with nothing to go by. */
	readonly seeingMs: number;
	readonly recentMs: number;
	readonly unawareMs: number;
	readonly metres: number;
	readonly movingMs: number;
	readonly jammedMs: number;
	readonly tendingMs: number;
	/** Claws that went up at the quarry, and at anything else. */
	readonly attempts: number;
	readonly wallClaws: number;
	/** Destinations at once, over the time any were up: how many different ones, on average, and the most on one that is not the quarry. */
	readonly goalsAtOnce: number;
	readonly mostOnOne: number;
	readonly routes: Readonly<Record<string, number>>;
	/** First-contact Scouts that swung off-line: scripted (`told.via`) vs spontaneous (#3509). */
	readonly flanking: { readonly scripted: number; readonly spontaneous: number };
	/** Leader command events observed during the run (#3509): issued, delivered recipients, and muted issues. */
	readonly orders: { readonly issued: number; readonly received: number; readonly muted: number };
	/** Each drawn to a cell: when it set off, and how long after the cell went quiet it was over it (null: never). */
	readonly lured: readonly {
		readonly id: number;
		readonly ms: number;
		readonly afterMs: number | null;
	}[];
}

export interface Watched {
	readonly events: readonly Event[];
	readonly end: Encounter['end'];
	readonly endMs: number;
	readonly truth: Truth;
	readonly agents: Agents;
	/** x, z and heading of every Invid after every tick, to set two runs of one case side by side. */
	readonly poses: Float64Array;
}

/** A watcher of one run of `c`. Give `sink` to ./runner `runCase`, then ask for what came of it. */
export function watcher(c: Pick<Case, 'role' | 'total'>): {
	readonly sink: Sink;
	readonly done: (summary: Summary) => Watched;
} {
	const events: Event[] = [];
	const tracks = new Map<number, Track>();
	const firstHand = new Map<number, FirstHand>();
	const spotted: Record<string, number> = {};
	const routes: Record<string, number> = {};
	const lured = new Map<number, { ms: number; cell: number; over: number | null }>();
	const pulses: { ms: number; at: Spot; runs: boolean; reached: number[] }[] = [];
	const cells = new Map<number, { crackedMs: number; at: Spot; off: number; calledMs: number }>();
	const poses = new Float64Array((c.total * 3 * NUMBERS.horizonMs) / STEP_MS + c.total * 3);
	const downs = new Set<number>();
	const sums = {
		...{ seeingMs: 0, recentMs: 0, unawareMs: 0, metres: 0, movingMs: 0, jammedMs: 0 },
		...{ tendingMs: 0, attempts: 0, wallClaws: 0, hits: 0, goals: 0, looks: 0, mostOnOne: 0 },
		...{ scriptedFlank: 0, spontaneousSplit: 0, ordersIssued: 0, ordersReceived: 0, ordersMuted: 0 }
	};
	const firstContacted = new Set<number>();
	const thrown: { id: number; ms: number; by: number }[] = [];
	let nearest = Infinity;
	let unsensedMs = 0;
	let escapeMs: number | null = null;
	let engineOffMs: number | null = null;
	let first: Spot | null = null;
	let last: Spot | null = null;
	let went = 0;
	let soon = 0;
	let written = 0;

	/** How far `s` has to go to `at`, by its own ways. */
	const left = (s: Scout, at: Spot, ground: OpenGround): number => {
		const to = s.flight?.to;
		if (to && to.roof === undefined) return apart(s.position, to) + long(to, at, ground);
		return s.roof === undefined && !to ? long(s.position, at, ground) : apart(s.position, at);
	};
	const long = (a: Spot, b: Spot, ground: OpenGround) => {
		let d = 0;
		let p = a;
		for (const q of ground.way(a, b)) {
			d += apart(p, q);
			p = q;
		}
		return d;
	};
	/** `k`'s stretch over, with `s` as it is now. */
	const close = (k: Track, s: Scout, ground: OpenGround) => {
		const { open, goal } = k;
		k.open = null;
		k.path.push({ x: s.position.x, z: s.position.z });
		if (!open) return;
		const base = { type: 'sample', id: s.id, t: open.t, ms: open.n * STEP_MS } as const;
		const jam = open.jammed ? { jammed: true as const } : {};
		if (!goal || open.act === 'none' || open.act === 'called') {
			events.push({ ...base, act: open.act, ...jam });
			return;
		}
		const here = left(s, goal.at, ground);
		const was = k.goals.get(goal.name);
		const moved = !!was && apart(was.at, goal.at) > 1e-6;
		const fled = (was?.fled ?? 0) + (moved ? here - left(s, was.at, ground) : 0);
		k.goals.set(goal.name, { at: goal.at, fled });
		events.push({ ...base, act: open.act, goal: goal.name, left: here, fled, ...jam });
	};

	const sink: Sink = ({ tick, ms, player, invid, landed, beamed }, { was, step, rules }) => {
		// Got away, the encounter is over, whatever the run does after.
		if (c.role === 'escape' && escapeMs !== null) return;
		const { world } = rules.scouts!;
		const start = ms - STEP_MS;
		const now = step.run.scouts!;
		const bad = (type: 'leak' | 'illegal', id: number, what: string) =>
			void events.push({ type, t: ms, id, what });
		const ground = openGroundOf(world.layout, world.world, rules.ruins?.fallen);

		// What is true of the quarry.
		first ??= { x: player.x, z: player.z };
		if (last) went += apart(last, player);
		last = { x: player.x, z: player.z };
		if (ms <= 500) soon = apart(first, last);
		const { quarry, others } = pulsesIn(step, rules);
		for (const p of quarry) {
			if (p.runs) engineOffMs = ms;
			if (p.runs && pulses.some((o) => o.runs)) continue;
			const reached = was.scouts!.filter((s) => scoutUp(s) && !s.kind && feels(s, p));
			const at = { x: p.at.x, z: p.at.z };
			pulses.push({ ms, at, runs: !!p.runs, reached: reached.map((s) => s.id) });
		}
		const lures = step.run.cells?.thrown ?? [];
		for (const t of lures) {
			if (t.crackedAt === undefined) continue;
			const had = cells.get(t.id);
			const called = calling(t, step.run.clock, rules.decoy?.tuning) ? STEP_MS : 0;
			if (had) had.calledMs += called;
			else
				cells.set(t.id, {
					...{ crackedMs: ms, at: { x: t.at.x, z: t.at.z }, off: apart(t.at, player) },
					calledMs: called
				});
		}

		let sensed = false;
		const goals = new Map<string, number>();
		const landers = landed ? clawsLanded(was, step) : [];
		for (const ev of step.orders ?? []) {
			sums.ordersIssued++;
			sums.ordersReceived += ev.received.length;
			if (ev.muted) sums.ordersMuted++;
		}
		now.forEach((s, k) => {
			const before = was.scouts![k]!;
			const fact = invid[k]!;
			poses.set([s.position.x, s.position.z, s.heading], written + k * 3);
			if (!fact.up) {
				if (!downs.has(s.id)) {
					downs.add(s.id);
					const t = tracks.get(s.id);
					if (t) close(t, s, ground);
					events.push({ type: 'down', t: ms, id: s.id });
				}
				return;
			}
			nearest = Math.min(nearest, fact.off);
			const felt = quarry.some((p) => feels(before, p));
			if (s.alert.sees || (felt && !s.kind)) sensed = true;
			for (const what of leaks(before, s, quarry, others, rules)) bad('leak', s.id, what);
			for (const what of illegal(before, s, ground)) bad('illegal', s.id, what);
			if (fact.moved > FARTHEST) thrown.push({ id: s.id, ms, by: fact.moved });

			if (fact.contact) {
				const track = tracks.get(s.id);
				const path = track?.path ?? [];
				const route = track?.flew ? 'air' : routeOf(path, s.position);
				routes[route] = (routes[route] ?? 0) + 1;
				const ordered = !!(s.told?.via || before.told?.via || track?.orderedFlank);
				if (!s.kind && !firstContacted.has(s.id)) {
					firstContacted.add(s.id);
					if (ordered) sums.scriptedFlank++;
					else if (route === 'left' || route === 'right') sums.spontaneousSplit++;
				}
				events.push({
					...{ type: 'contact', t: ms, id: s.id, sees: fact.sees },
					// The runner has held it to its reach as it judged it, before it was shoved (./README.md, "Ticks").
					off: Math.min(fact.off, NUMBERS.reach),
					...{ bearing: toward(player, s.position), route, ordered }
				});
			}
			if (landers.includes(s.id)) events.push({ type: 'hurt', t: ms, id: s.id, amount: 1 });
			if (s.kind) return;

			// From here on, a Scout and its own time.
			if (!firstHand.has(s.id) && (s.alert.sees || felt))
				firstHand.set(s.id, { id: s.id, ms, by: s.alert.sees ? 'sight' : 'pulse' });
			if (fact.sees) spotted[s.id] ??= ms;
			if (s.alert.state === 'unaware') sums.unawareMs += STEP_MS;
			else if (fact.sees) sums.seeingMs += STEP_MS;
			else sums.recentMs += STEP_MS;
			sums.metres += fact.moved;
			if (s.mind.tends) sums.tendingMs += STEP_MS;
			if (fact.contact) sums.attempts++;
			else if (s.claw?.phase === 'raise' && before.claw?.phase !== 'raise') sums.wallClaws++;

			let t = tracks.get(s.id);
			if (!t) {
				const path = [{ x: before.position.x, z: before.position.z }];
				tracks.set(
					s.id,
					(t = {
						...{ open: null, goal: null, goals: new Map(), path, flew: false },
						orderedFlank: false,
						lure: null
					})
				);
			}
			if (s.flight?.phase === 'air') t.flew = true;
			if (s.told?.via || before.told?.via) t.orderedFlank = true;
			else if (!s.told && s.alert.state === 'unaware') t.orderedFlank = false;
			const goal = goalOf(s, rules, lures);
			const act = actOf(s);
			const jammed = act === 'move' && isJammed(before, s, now);
			if (act === 'move') sums.movingMs += STEP_MS;
			if (jammed) sums.jammedMs += STEP_MS;
			if (goal && act !== 'none') goals.set(goal.name, (goals.get(goal.name) ?? 0) + 1);
			const name = goal?.name ?? null;
			const { open } = t;
			if (open && (open.act !== act || open.goal !== name || open.jammed !== jammed))
				close(t, before, ground);
			t.goal = goal;
			t.open ??= { t: start, n: 0, act, goal: name, jammed };
			t.open.n++;
			if (t.open.n >= STRETCH) close(t, s, ground);

			follow(t, s, lures, ms, ground);
		});
		written += now.length * 3;

		if (beamed)
			for (const beam of step.scouts?.beams ?? []) {
				if (!beam.hit) continue;
				const by = now.filter((s) => s.kind);
				by.sort((a, b) => apart(a.position, beam.from) - apart(b.position, beam.from));
				if (by[0]) events.push({ type: 'hurt', t: ms, id: by[0].id, amount: 1 });
			}
		sums.hits += landed + beamed;
		if (tick % STRETCH === 0 && goals.size) {
			sums.looks++;
			sums.goals += goals.size;
			for (const [name, n] of goals)
				if (name !== 'quarry') sums.mostOnOne = Math.max(sums.mostOnOne, n);
		}
		unsensedMs = sensed ? 0 : unsensedMs + STEP_MS;
		const off = Math.min(...invid.filter((f) => f.up).map((f) => f.off));
		if (unsensedMs >= NUMBERS.escape.unsensedMs - 1e-6 && off >= NUMBERS.escape.off)
			escapeMs ??= ms;
	};

	/** Whether `s` has gone for a cell, or is over one. */
	const follow = (
		t: Track,
		s: Scout,
		thrown: readonly ThrownCell[],
		ms: number,
		ground: OpenGround
	) => {
		// One that had the quarry goes on being sure of somebody, and is after the cell all the same.
		const cell = s.alert.at && !s.alert.sees ? cellAt(thrown, s.alert.at) : undefined;
		if (cell && t.lure?.cell !== cell.id)
			t.lure = { cell: cell.id, from: left(s, cell.at, ground), told: false };
		if (!t.lure) return;
		if (cell && !t.lure.told) {
			// To feel it is not to go for it: it has to have come some way by its own walking.
			if (t.lure.from - left(s, cell.at, ground) < NUMBERS.productive.came) return;
			t.lure.told = true;
			if (!lured.has(s.id)) lured.set(s.id, { ms, cell: cell.id, over: null });
			events.push({ type: 'lured', t: ms, id: s.id });
		} else if (!cell) {
			if (t.lure.told) {
				events.push({ type: 'recovered', t: ms, id: s.id });
				const had = lured.get(s.id)!;
				had.over ??= ms;
			}
			t.lure = null;
		}
	};

	const done = (summary: Summary): Watched => {
		const escaped = c.role === 'escape' && escapeMs !== null;
		const end = escaped ? 'escaped' : summary.end === 'killed' ? 'timeout' : summary.end;
		const endMs = escaped ? escapeMs! : summary.ms;
		// A stretch cut short by the end of the run is lost: under a tenth of a second each.
		const kept = events
			.filter((v) => v.t < endMs || v.type !== 'sample')
			.filter((v) => v.t <= endMs)
			.map((v) => (v.type === 'sample' ? { ...v, ms: Math.min(v.ms, endMs - v.t) } : v))
			.sort((a, b) => a.t - b.t);
		return {
			...{ events: kept, end, endMs },
			truth: {
				firstHand: [...firstHand.values()],
				...{ pulses, engineOffMs, cells: [...cells.values()], escapeMs, nearest },
				quarryWent: went,
				quarrySoon: soon,
				quarryMoved: first && last ? apart(first, last) : 0,
				...{ thrown, hits: sums.hits, survivors: summary.left.scouts, end }
			},
			agents: {
				spottedMs: spotted,
				...{ seeingMs: sums.seeingMs, recentMs: sums.recentMs, unawareMs: sums.unawareMs },
				...{ metres: sums.metres, movingMs: sums.movingMs, jammedMs: sums.jammedMs },
				...{ tendingMs: sums.tendingMs, attempts: sums.attempts, wallClaws: sums.wallClaws },
				goalsAtOnce: sums.looks ? sums.goals / sums.looks : 0,
				...{ mostOnOne: sums.mostOnOne, routes },
				flanking: { scripted: sums.scriptedFlank, spontaneous: sums.spontaneousSplit },
				orders: {
					issued: sums.ordersIssued,
					received: sums.ordersReceived,
					muted: sums.ordersMuted
				},
				lured: [...lured].map(([id, { ms, cell, over }]) => {
					const { crackedMs, calledMs } = cells.get(cell)!;
					return { id, ms, afterMs: over === null ? null : over - crackedMs - calledMs };
				})
			},
			poses: poses.slice(0, written)
		};
	};
	return { sink, done };
}

function actOf(s: Scout): Sample['act'] {
	if (s.claw) return 'claw';
	if (s.told?.phase === 'call') return 'called';
	if (s.mind.tends) return 'tend';
	if (s.flight || s.speed > 0.2) return 'move';
	return s.mind.dwellMs > 0 || s.alert.state !== 'unaware' ? 'look' : 'none';
}

/** Whether `s` meant to get on, and did not, another's body being up against it. */
function isJammed(before: Scout, s: Scout, all: readonly Scout[]): boolean {
	if (s.speed < 0.5 || s.flight) return false;
	const dx = s.position.x - before.position.x;
	const dz = s.position.z - before.position.z;
	const on = dx * Math.sin(s.heading) + dz * Math.cos(s.heading);
	if (on > (0.5 * s.speed * STEP_MS) / 1000) return false;
	return all.some((o) => o.id !== s.id && scoutUp(o) && apart(o.position, s.position) < TOUCHING);
}

/** The way it came: which side of the straight line from where it started. */
function routeOf(path: readonly Spot[], at: Spot): string {
	const off = path.length ? swing(path[0]!, at, path) : 0;
	return Math.abs(off) < STRAIGHT ? 'straight' : off > 0 ? 'right' : 'left';
}

/** What `s` acted on this step that nothing it has could have told it. Its senses are worked out again here, from where it was. */
export function leaks(
	before: Scout,
	s: Scout,
	quarry: readonly Pulse[],
	others: readonly Pulse[],
	rules: RunRules
): string[] {
	const { alert } = s;
	const { sight } = rules.scouts!.world;
	const at = alert.at;
	if (alert.sees && at && alert.state === 'spotted') {
		const p = before.position;
		const eye = { x: p.x, y: p.y + (s.kind ? SOLDIER.eye : SCOUT.eye), z: p.z };
		const tuning = s.kind ? SOLDIERS_EYES : EYES;
		// In a house, or in at its door, a Soldier sees by the rooms (core/earth/indoors), which nothing
		// here works out again: there it is held to how far its eyes reach.
		if (s.soldier?.search && s.soldier.search.phase !== 'to')
			return apart(p, at) <= tuning.sight.machine ? [] : ['saw what its eyes cannot'];
		const could =
			!(rules.storm && stormHides(p, at)) &&
			[true, false].some(
				(afoot) =>
					glimpse(sight, eye, upright(before.heading), { position: at, afoot }, tuning) !== null
			);
		return could ? [] : ['saw what its eyes cannot'];
	}
	// A Soldier hears as well, and what one was told or was shot from is its own to know.
	if (s.kind || s.told || alert.shot || !at || same(at, before.alert.at)) return [];
	const felt = [...quarry, ...others].some(
		(p) => Math.hypot(p.at.x - at.x, p.at.z - at.z) < 0.5 && feels(before, p)
	);
	return felt ? [] : ['believes in a place it neither saw nor felt'];
}

/** Whether something that stands is right by `p`. */
const beside = (p: Spot, ground: OpenGround) =>
	ground.standing.some(
		(r) => p.x > r.x0 - BY && p.x < r.x1 + BY && p.z > r.z0 - BY && p.z < r.z1 + BY
	);

/**
 * What `s` did this step that its body cannot. A body up against a thin thing can
 * be put out on its far side (`Truth.thrown`): from there, and no further than that,
 * a jump is the game's doing. Any other is a fault.
 */
export function illegal(before: Scout, s: Scout, ground: OpenGround): string[] {
	const out: string[] = [];
	const went = apart(before.position, s.position);
	const thrown = !s.flight && went <= ACROSS && beside(before.position, ground);
	if (went > FARTHEST && !thrown && !s.flight?.sky) out.push(`went ${went.toFixed(2)} m in a tick`);
	if (s.speed > SCOUT.sand + 1e-6) out.push(`ran at ${s.speed.toFixed(1)} m/s`);
	if (Math.abs(s.position.y - before.position.y) > HIGHEST) out.push('went up or down too fast');
	const afoot = !s.kind && !s.flight && s.roof === undefined;
	if (afoot && apart(ground.out(s.position), s.position) > 0.1) out.push('stood inside something');
	return out;
}
