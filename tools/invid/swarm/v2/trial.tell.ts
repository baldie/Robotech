/**
 * The metrics adapter (#4063): a run of ./trial.play, step by step, as the events that
 * ./scorecard.reduce takes. It says what a body did and what reached it, and never why:
 * causes are the scorecard's to work out. It only watches.
 *
 * Two things are told more strictly than they could be. A `link` is told only on a step in
 * which a Scout came to a choice with a neighbor on the move in its view, or in which its mind went to what
 * it saw one look at (`shownBy`, #4297): to have been able to see one is not to have been given it. And an `exposure` is the game's own answer to what that Scout sensed,
 * asked of it again (`sensesOf`), or its older senses' (`ScoutTold.stimulus`).
 */
import { sensesOf } from '../../../../src/core/earth/colony';
import {
	ATTENTION,
	type Act as CuriousAct,
	type Doing
} from '../../../../src/core/earth/colony/attention';
import { COMPANY, showingIn, shownBy } from '../../../../src/core/earth/colony/company';
import { CURIOUS } from '../../../../src/core/earth/colony/curiosity';
import { CHANNELS, type Channel } from '../../../../src/core/earth/colony/evidence';
import { NEIGHBORS } from '../../../../src/core/earth/neighbors';
import { openGroundOf } from '../../../../src/core/earth/openGround';
import { SCOUT, scoutUp, type Scout } from '../../../../src/core/earth/scout';
import { clearLine } from '../../../../src/core/guide/alert';
import { INVID_SCOUT } from '../../../../src/core/guide/skill';
import { STEP_MS } from '../../../../src/core/loop';
import { frames } from '../jams.frame';
import { watchJams, type Report } from '../jams';
import { factOf, landedIn, type Tick as V1Tick } from '../runner';
import { watcher, illegal } from '../scenarios.events';
import type { Act, Encounter, Event, HardFail, Sample } from './scorecard.reduce';
import { protocolHash, sha, type Case } from './scorecard.plan';
import { stagingHash, type Cue } from './scorecard.staging';
import { keyOf, msAt, type Fixture } from './trial.lay';
import {
	playFixture,
	weightsHash,
	weightsOf,
	type Asked,
	type Playing,
	type Tick
} from './trial.play';

/** Going slower than this (m/s), one is standing. */
const STILL = 0.2;
/** A cue still sensed is told again this often, in ticks: within what the scorecard asks for. */
const AGAIN = 30;
/** This near a cue (m), and with it in front, one has got to it: from as far as it looks a thing over, and a little. */
export const GOT_TO = CURIOUS.off + CURIOUS.there + 0.5;
/** With less of its way left than this (m), one is there. */
const NEAR = 1.5;
/** Nobody goes this long (ticks) with none of them moved. */
const FROZEN = 60 * 60;
/** Two bodies this near (m) are up against each other. */
const TOUCHING = SCOUT.apart.least + 0.25;

/** The ways a thing came to one, each by whichever sense had it. */
export type Way = Channel | 'cell' | 'plant' | 'engine';
export interface Provenance {
	/** Ticks each way was sensed, all Invid together, and how many different ones of them ever did. */
	readonly ways: Readonly<Partial<Record<Way, { readonly ticks: number; readonly who: number }>>>;
	/** Somebody was there for them to sense, by means nobody stages. */
	readonly player: boolean;
	/** Things sensed that nobody staged, by their key: a case with any is told of. */
	readonly strays: readonly string[];
	/** Occurrences the ledger had no room for. */
	readonly dropped: number;
	readonly told: number;
	readonly via: readonly number[];
	/** Times one came to a choice about a thing it noticed, and how many the others it saw changed. */
	readonly choices: number;
	readonly bySight: number;
	/** What its weights had a say in (#4067). */
	readonly acts: Acts;
}
/** The Scouts' own choices, from what there was to choose to what their bodies did. */
export interface Acts {
	/** Choices about a thing noticed with more to do than carry on, and by each act how often it could be done. */
	readonly open: number;
	readonly offered: Readonly<Partial<Record<CuriousAct, number>>>;
	readonly chose: Readonly<Partial<Record<CuriousAct, number>>>;
	/** Ticks each act had its body, and ticks it was about one and something else had it. */
	readonly ran: Readonly<Partial<Record<CuriousAct, number>>>;
	readonly held: number;
	/** Each choice in its order, `<who> <act>`. */
	readonly settled: readonly string[];
	/** Choices of where to go or look next, by the other table (../../../../src/core/earth/instincts). */
	readonly weighed: number;
}
/** Where a Scout's time went, all of them together, ms: standing at a place is not being stuck at one. */
export interface Time {
	readonly up: number;
	readonly resting: number;
	readonly jammed: number;
	readonly aimless: number;
	readonly tending: number;
	readonly moving: number;
	readonly noticing: number;
}
/** What ./trial.cause sets side by side. */
export interface Tracks {
	/** x, z and heading of each, every tick, in the roster's order. */
	readonly poses: Float64Array;
	/** For each pair `<who> <whom>`, the ticks on which it could see that one moving, or plainly at something. */
	readonly saw: ReadonlyMap<string, readonly number[]>;
	/** The first tick each sensed any cue itself, by whatever sense. */
	readonly direct: ReadonlyMap<number, number>;
	/** The first tick each was told anything by a Soldier. */
	readonly told: ReadonlyMap<number, number>;
}
export interface Told {
	readonly encounter: Encounter;
	readonly provenance: Provenance;
	readonly time: Time;
	readonly jams: Report;
	readonly tracks: Tracks;
	readonly playing: Playing;
}

const apart = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);
const spot = (what: string, { x, z }: { x: number; z: number }) =>
	`${what} ${Math.round(x)} ${Math.round(z)}`;

/** What `s` is at, by its body and what has it, and where that is. */
function actOf(s: Scout, step: Tick['step'], sent: boolean): readonly [Act, string | undefined] {
	const { alert, mind, told, kind } = s;
	const c = step.curious?.find((o) => o.id === s.id);
	const m = step.minds?.find((o) => o.id === s.id);
	const { focus } = s.attention ?? {};
	const at = focus && (focus.where.kind === 'patch' ? spot('patch', focus.where) : 'that way');
	if (s.claw) return ['claw', undefined];
	if (alert.state === 'spotted') return ['chase', 'quarry'];
	if (told) return ['called', spot('call', told.at)];
	// The order has worn off, or whoever gave it is gone, and it is still at what that sent it to.
	if (sent && alert.state === 'heard') return ['called', 'call'];
	if (m?.override === 'falling house') return ['retreat', 'falling house'];
	if (alert.state === 'heard')
		return s.speed > STILL
			? ['inspect', alert.at ? spot('lead', alert.at) : 'lead']
			: ['notice', alert.at ? spot('lead', alert.at) : 'lead'];
	if (c?.doing && c.executed) {
		if (c.doing === 'inspect') return ['inspect', at];
		return [c.doing === 'withdraw' ? 'retreat' : 'notice', at];
	}
	if (kind) return [s.speed > STILL ? 'rounds' : 'rest', undefined];
	if (mind.tends) return ['tend', `round ${mind.next}`];
	// On its way it may stop to turn: it has somewhere to go, all the same.
	if (s.speed > STILL || s.flight || mind.way.length) return ['rounds', `round ${mind.next}`];
	return mind.dwellMs > 0 ? ['rest', `round ${mind.next}`] : ['none', undefined];
}

/** Whether `s` meant to get on and did not, somebody or something being in its way. */
export function jammedAt(
	was: Scout,
	s: Scout,
	all: readonly Scout[],
	solid: () => boolean
): boolean {
	// As good as there, or up against its quarry: it waits, and is not held up.
	const { way } = s.mind;
	const left = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : s.position), 0);
	if (
		left < NEAR ||
		(s.alert.state === 'spotted' &&
			s.alert.at &&
			apart(s.alert.at, s.position) < SCOUT.stand + NEAR)
	)
		return false;
	if (s.speed < 0.5 || s.flight) return false;
	const [dx, dz] = [s.position.x - was.position.x, s.position.z - was.position.z];
	const on = dx * Math.sin(s.heading) + dz * Math.cos(s.heading);
	if (on > (0.5 * s.speed * STEP_MS) / 1000) return false;
	const by = (o: Scout) => o.id !== s.id && scoutUp(o) && apart(o.position, s.position) < TOUCHING;
	return all.some(by) || solid();
}

const WAYS = { cell: 'cell', flower: 'plant' } as const;

/** `c`, staged as `f`, played as `asked` and told of. */
export function tell(c: Case, f: Fixture, town: number, asked: Asked): Told {
	const { staging } = f;
	const cues = new Map(staging.cues.map((q) => [keyOf(q.id), q] as const));
	const things = f.doings.flatMap((d) =>
		d.does === 'cell' || d.does === 'flower' ? [{ kind: d.does, step: d.step }] : []
	);
	/** What an older sense had is the last of them there was till now: it has one word for a cell and a plant both. */
	const olderCue = (t: number) => {
		const k = things.map((d) => d.step <= t).lastIndexOf(true);
		return k < 0 ? null : { cue: staging.cues[k]!, way: WAYS[things[k]!.kind] };
	};
	const events: Event[] = [];
	const open = new Map<number, { -readonly [K in keyof Sample]: Sample[K] }>();
	const toldOf = new Map<string, number>();
	const got = new Set<string>();
	const down = new Set<number>();
	/** Those whose lead is a Soldier's word and not their own. */
	const sent = new Set<number>();
	const fails = new Set<string>();
	const ways = new Map<Way, { ticks: number; who: Set<number> }>();
	const strays = new Set<string>();
	const via = new Set<number>();
	const saw = new Map<string, number[]>();
	const direct = new Map<number, number>();
	const orders = new Map<number, number>();
	const ids = f.starts.map((_, k) => k + 1);
	const poses: number[] = [];
	const time = { up: 0, resting: 0, jammed: 0, aimless: 0, tending: 0, moving: 0, noticing: 0 };
	const sums = { told: 0, choices: 0, bySight: 0 };
	const acts = { open: 0, held: 0, weighed: 0, settled: [] as string[] };
	const tally = { offered: {}, chose: {}, ran: {} } as Record<
		'offered' | 'chose' | 'ran',
		Partial<Record<CuriousAct, number>>
	>;
	const count = (of: keyof typeof tally, act: CuriousAct) =>
		(tally[of][act] = (tally[of][act] ?? 0) + 1);
	const jams = watchJams();
	/** What each is off to see of its own accord, which ../jams.frame knows nothing of: it would have it on its rounds. */
	let bound = new Map<number, Doing>();
	const frame = frames((o) =>
		jams.see({
			...o,
			invid: o.invid.map((v) => {
				const d = bound.get(v.id);
				if (!d || !v.judged) return v;
				if (!d.to || d.there !== undefined) return { ...v, doing: 'look' };
				return { ...v, doing: 'move', goal: `patch since ${d.since}`, to: d.to };
			})
		})
	);
	// With a player there, v1's own watcher says what a claw reached, who got away and who cheated.
	const v1 = f.player ? watcher({ role: 'escape', total: c.total }) : null;
	let away: number | null = null;
	/** Whether anybody has been roused yet: one that nobody ever looked for has not got away (`Fixture.hides`). */
	let roused = !f.hides;
	let [still, dropped] = [0, 0];

	const fail = (id: number, t: number, what: HardFail) => {
		const key = `${id} ${what}`;
		if (fails.has(key)) return;
		fails.add(key);
		events.push({ type: 'fail', t, id, what });
	};
	const close = (id: number) => {
		const s = open.get(id);
		if (!s) return;
		// Whole ms add up without a gap: each begins where the last ended.
		events.push({ ...s, moved: Math.round(s.moved * 1000) / 1000 });
		open.delete(id);
	};
	/** `at`: an older sense is acted on in the very step it had something; the evidence of a step, in the next. */
	const expose = (id: number, cue: Cue, t: number, way: Way, at = msAt(t + 1)) => {
		let w = ways.get(way);
		if (!w) ways.set(way, (w = { ticks: 0, who: new Set() }));
		w.ticks++;
		w.who.add(id);
		if (!direct.has(id)) direct.set(id, t);
		const key = `${id} ${cue.id}`;
		const last = toldOf.get(key);
		if (last !== undefined && t - last < AGAIN) return;
		toldOf.set(key, t);
		events.push({ type: 'exposure', t: at, id, cue: cue.id });
	};

	const see = ({ t, was, step, rules, held }: Tick) => {
		const { run } = step;
		const now = run.scouts!;
		const [from, to] = [msAt(t), msAt(t + 1)];
		const { world } = rules.scouts!;
		const fallen = rules.ruins?.fallen;
		const ground = openGroundOf(world.layout, world.world, fallen);
		dropped = Object.values(run.colony?.dropped ?? {}).reduce((a, b) => a + b, 0);

		const sawAt = (id: number, whom: number) => {
			const key = `${id} ${whom}`;
			const on = saw.get(key);
			if (!on) saw.set(key, [t]);
			else if (on.at(-1) !== t) on.push(t);
		};
		// What each was given of the others as the step began, and what it was told in it.
		for (const m of step.minds ?? []) {
			if (m.weighed.length) acts.weighed++;
			const chose = step.curious?.find((o) => o.id === m.id)?.options || m.weighed.length > 0;
			for (const id of m.neighbors) {
				const s = was.scouts!.find((o) => o.id === id)!;
				if (apart(s.position, s.before.position) <= (NEIGHBORS.still * STEP_MS) / 1000) continue;
				sawAt(m.id, id);
				if (chose) events.push({ type: 'link', t: from, id: m.id, from: id });
			}
		}
		const showing = was.colony && showingIn(was.scouts!, was.colony.tick);
		for (const o of step.curious ?? []) {
			if (o.kind !== 'scout') continue;
			if (rules.scouts!.swarm?.mind === 'B' && was.colony && showing?.size) {
				const me = was.scouts!.find((s) => s.id === o.id)!;
				const { sight } = world;
				const { tick } = was.colony;
				const { focus } = o;
				// Its mind went to it on this step, or it settled what to do about it.
				const took = focus?.family === 'shown' && (focus.since === tick || !!o.chose);
				for (const [id, { where }] of shownBy(
					me,
					was.scouts!,
					showing,
					sight,
					rules.storm?.stormHides
				)) {
					sawAt(o.id, id);
					if (took && JSON.stringify(where) === JSON.stringify(focus.where))
						events.push({ type: 'link', t: from, id: o.id, from: id });
				}
			}
			if (o.doing && o.executed) count('ran', o.doing);
			else if (o.doing) acts.held++;
			if (!o.chose) continue;
			const could = (o.options ?? []).filter((p) => p.feasible && p.does !== 'carry on');
			if (could.length) acts.open++;
			for (const { does } of could) count('offered', does);
			count('chose', o.chose);
			acts.settled.push(`${o.id} ${o.chose}`);
			sums.choices++;
			if (o.by === 'social') sums.bySight++;
		}
		for (const o of step.orders ?? [])
			for (const r of o.received) {
				if (o.kind === 'cut' || o.kind === 'dismiss') continue;
				sums.told++;
				if (r.via) via.add(r.id);
				if (!orders.has(r.id)) orders.set(r.id, t);
				events.push({ type: 'told', t: to, id: r.id, by: o.by });
			}

		let moved = 0;
		now.forEach((s, k) => {
			const before = was.scouts![k]!;
			poses.push(s.position.x, s.position.z, s.heading);
			if (!scoutUp(s)) {
				if (down.has(s.id)) return;
				down.add(s.id);
				close(s.id);
				events.push({ type: 'down', t: to, id: s.id });
				return;
			}
			const went = held ? 0 : apart(before.position, s.position);
			moved += went;

			// What it sensed, and which of the things staged that was.
			const { colony } = run;
			if (colony && (colony.sealed.length || colony.patches.length))
				sensesOf(s, colony, rules, (o, sensed) => {
					if (!sensed) return;
					const cue =
						cues.get(o.key) ?? (o.key.startsWith('fell:') ? cues.get(keyOf(1)) : undefined);
					if (!cue || (o.key.startsWith('fell:') && !staging.loss)) {
						// A Soldier hears the blast that is there for it to hear (./trial.lay `leaderless`).
						if (!s.kind && !f.player) strays.add(`${s.id} ${o.key}`);
						return;
					}
					for (const way of CHANNELS) if (sensed.by.includes(way)) expose(s.id, cue, t, way);
				});
			const { stimulus } = step.minds?.find((m) => m.id === s.id) ?? {};
			if (stimulus === 'cell' || stimulus === 'plant') {
				const had = olderCue(t);
				if (had) expose(s.id, had.cue, t, had.way, from);
				else if (!f.player) strays.add(`${s.id} ${stimulus}`);
			} else if (stimulus === 'engine' && f.engine)
				expose(s.id, staging.cues[0]!, t, 'engine', from);
			else if (!f.player && stimulus && stimulus !== 'blow') fail(s.id, to, 'leak');
			if (!f.player && (s.alert.sees || s.alert.state === 'spotted')) fail(s.id, to, 'leak');

			// What no Invid may do.
			if (!held && illegal(before, s, ground).length) fail(s.id, to, 'illegal');
			const { focus } = s.attention ?? {};
			if (focus && colony && colony.tick - focus.last > ATTENTION.forget + 1)
				fail(s.id, to, 'stale evidence');
			if (s.told && s.told.phase !== 'lost') {
				const by = now.find((o) => o.id === s.told!.by);
				if (!by || !scoutUp(by) || !by.kind) fail(s.id, to, 'false order');
			}

			if (s.told) sent.add(s.id);
			else if (s.alert.state === 'unaware') sent.delete(s.id);
			const [does, goal] = held ? (['rest', undefined] as const) : actOf(s, step, sent.has(s.id));
			const beside = () => apart(ground.free(s.position), s.position) > 1e-6;
			const jam = !held && !s.kind && jammedAt(before, s, now, beside);
			const o = open.get(s.id);
			if (o && (o.act !== does || o.goal !== goal || !!o.jammed !== jam)) close(s.id);
			const on = open.get(s.id);
			if (on) {
				on.ms = to - on.t;
				on.moved += went;
			} else
				open.set(s.id, {
					...{ type: 'sample', t: from, id: s.id, ms: to - from, act: does, moved: went },
					...(goal === undefined ? {} : { goal }),
					...(jam ? { jammed: true as const } : {})
				});
			if (s.kind) return;
			time.up += STEP_MS;
			if (jam) time.jammed += STEP_MS;
			else if (does === 'rest') time.resting += STEP_MS;
			else if (does === 'none') time.aimless += STEP_MS;
			else if (does === 'tend') time.tending += STEP_MS;
			else if (does === 'rounds' || does === 'called' || does === 'chase') time.moving += STEP_MS;
			else time.noticing += STEP_MS;

			const { next } = before.mind;
			if (!held && s.mind.been[next] !== before.mind.been[next])
				events.push({ type: 'visit', t: to, id: s.id, place: `round ${next}` });
			// Got to a patch: it was going to one, and there it is before it.
			if (does !== 'inspect' && does !== 'notice') return;
			for (const q of staging.cues) {
				const key = `${s.id} ${q.id}`;
				const p = spots.get(q.id);
				if (q.as !== 'real' || !p || got.has(key) || to < q.at) continue;
				if (apart(p, s.position) > GOT_TO) continue;
				const turn = Math.atan2(p.x - s.position.x, p.z - s.position.z) - s.heading;
				if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * 180 > INVID_SCOUT.cone * Math.PI)
					continue;
				const eye = { ...s.position, y: s.position.y + SCOUT.eye };
				if (!clearLine(world.sight, eye, { ...p, y: 1 })) continue;
				got.add(key);
				events.push({ type: 'arrived', t: to, id: s.id, cue: q.id });
			}
		});
		// One at its quarry or at a plant stands there for something.
		const busy = held || now.some((s) => s.claw || s.mind.tends || s.alert.sees);
		still = moved > 1e-6 || busy ? 0 : still + 1;
		if (still === FROZEN && [...ids].some((id) => !down.has(id))) fail(1, to, 'frozen wave');

		const body = run.drive ?? run.foot?.position ?? run.craft.position;
		const tick: V1Tick = {
			...{ tick: t + 1, ms: (t + 1) * STEP_MS },
			player: { x: body.x, y: body.y, z: body.z, riding: !!run.drive, killed: !!run.death.mia },
			invid: now.map((s, k) => factOf(was.scouts![k]!, s, body, rules)),
			landed: landedIn(was, step),
			beamed: (step.scouts?.beams ?? []).filter((b) => b.hit).length
		};
		bound = new Map(
			(step.curious ?? []).flatMap((o) => {
				const doing = o.executed && now.find((s) => s.id === o.id)?.attention?.doing;
				return doing ? [[o.id, doing] as const] : [];
			})
		);
		if (!held) frame(tick, { was, step, rules });
		roused ||= now.some((s) => s.alert.sees || s.alert.state !== 'unaware');
		if (v1 && roused) v1.sink(tick, { was, step, rules });
	};

	/** Where cue `id` is; null while it is nowhere yet. */
	const spots = new Map<number, { x: number; z: number }>();
	for (const h of f.script) spots.set(Number(h.key.split(':')[1]), h.at);
	let flowers: readonly (number | null)[] | null = null;
	/** A cell or a plant is put where the run's own ./disturb says: read back off the run. */
	const place = ({ t, was, rules }: Tick) => {
		const k = things.findIndex((d) => d.step === t);
		if (k >= 0) {
			const { kind } = things[k]!;
			if (kind === 'cell') {
				const cell = was.cells?.thrown?.at(-1);
				if (cell) spots.set(k + 1, cell.at);
			} else {
				const torn = was.flowers?.torn ?? [];
				const n = torn.findIndex((v, j) => v !== null && v !== flowers?.[j]);
				const plant = rules.flowers?.at[n];
				if (plant) spots.set(k + 1, plant);
			}
		}
		flowers = was.flowers?.torn as typeof flowers;
	};
	const started = f.starts.map((s) => s.role);

	const playing = playFixture(
		c,
		f,
		town,
		asked,
		(tick) => {
			place(tick);
			see(tick);
			if (!v1) return;
			// It costs a pass over the events: once a second does.
			if (tick.t % 60 === 59) {
				const end = { end: 'horizon', ms: (tick.t + 1) * STEP_MS, left: { scouts: 0 } };
				away = v1.done(end as never).truth.escapeMs;
			}
		},
		() => away !== null || down.size === ids.length
	);
	for (const id of ids) close(id);

	const cleared = down.size === ids.length;
	const endMs = away !== null ? msAt(Math.round(away / STEP_MS)) : msAt(playing.ticks);
	if (v1) {
		const end = { end: 'horizon', ms: playing.ticks * STEP_MS, left: { scouts: 0 } };
		/** Nobody can be hurt again so soon, as the game has it; the player here cannot die, which is all that is left out. */
		let safe = -Infinity;
		for (const e of v1.done(end as never).events) {
			const t = msAt(Math.round(e.t / STEP_MS));
			if (e.type === 'contact')
				events.push({ type: 'contact', t, id: e.id, sees: e.sees, off: e.off });
			else if (e.type === 'hurt') {
				if (t < safe) continue;
				safe = t + SCOUT.claw.invincibleMs;
				// A laser is the whole of them, a claw a third.
				const share = started[e.id - 1] === 'soldier' ? 1 : SCOUT.claw.damage;
				events.push({ type: 'hurt', t, id: e.id, share });
			} else if (e.type === 'leak' || e.type === 'illegal') fail(e.id, t, e.type);
		}
	}
	const kept = events
		.flatMap((v): Event[] => {
			if (v.t > endMs) return [];
			if (v.type !== 'sample') return [v];
			const ms = Math.min(v.ms, endMs - v.t);
			return ms > 0 ? [{ ...v, ms, moved: (v.moved * ms) / v.ms }] : [];
		})
		.sort((a, b) => a.t - b.t);
	const { arm, artifact } = asked;
	const roster = started.map((role, k) => ({
		...{ id: k + 1, role: role === 'soldier' ? ('soldier' as const) : ('scout' as const) }
	}));
	return {
		encounter: {
			...{
				case: c.id,
				arm,
				protocol: protocolHash(),
				weights: weightsHash(weightsOf(arm, artifact))
			},
			...{ rng: c.rng, inputs: stagingHash(staging), shared: SHARED, before: playing.before },
			...{ digest: playing.digest, again: null },
			end: away !== null ? 'escaped' : cleared ? 'cleared' : 'horizon',
			...{ endMs, roster, events: kept }
		},
		provenance: {
			ways: Object.fromEntries(
				[...ways].map(([w, { ticks, who }]) => [w, { ticks, who: who.size }])
			),
			...{ player: !!f.player, strays: [...strays], dropped, told: sums.told, via: [...via] },
			...{ choices: sums.choices, bySight: sums.bySight, acts: { ...acts, ...tally } }
		},
		time,
		jams: jams.report(),
		tracks: { poses: Float64Array.from(poses), saw, direct, told: orders },
		playing
	};
}

/** What every arm has alike, whatever its weights: how they keep apart, whose plant is whose, what they can notice. */
const SHARED = sha(
	JSON.stringify([SCOUT.apart, SCOUT.tend, SCOUT.stand, NEIGHBORS, ATTENTION, CURIOUS, COMPANY])
).slice(0, 16);

/** `tell`, and the same run made again, the missing player missing from somewhere else: what that came to is its `again`. */
export function audit(c: Case, f: Fixture, town: number, asked: Asked): Told {
	const once = tell(c, f, town, asked);
	const { ticks } = once.playing;
	const again = playFixture(c, f, town, { ...asked, ticks, placeholder: 1 });
	return { ...once, encounter: { ...once.encounter, again: again.digest } };
}
