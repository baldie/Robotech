/**
 * The way of every cue, from what happened in the town to what an Invid did about it (#4062,
 * ./colony.trace.md): which reached whom and by what sense, which did not and why, what it had
 * its mind on, what it chose and what its body did, and whose word it was under.
 *
 * It is for whoever looks into a run, and tools alone: it reads each step once it is done and
 * nothing in a run reads it. What the Invid themselves are given is `Scout.senses`, which has
 * none of the ids and causes here. ./colony.trace.cli has the command.
 */
import { sensesOf, type Missed } from '../../../src/core/earth/colony';
import type { CuriousTold, Hold } from '../../../src/core/earth/colony/attend';
import type { Act, Family, Focus, Where } from '../../../src/core/earth/colony/attention';
import {
	CHANNELS,
	type Channel,
	type ColonyRun,
	type Cue,
	type Occurrence,
	type Sensed,
	type Source
} from '../../../src/core/earth/colony/evidence';
import { expressionOf, type Mood } from '../../../src/core/earth/colony/expression';
import { scoutUp, type Scout } from '../../../src/core/earth/scout';
import type { OrderEvent, ScoutTold } from '../../../src/core/earth/swarm';
import type { Vec3 } from '../../../src/core/math';
import type { RunRules, RunStep } from '../../../src/core/run';

export const TRACE_SCHEMA = 'invid-colony-trace';
export const TRACE_VERSION = 1;

/** The most of each kind of record one trace holds. The first are kept, and the rest counted (`Trace.cut`): to see later ones, begin later. */
export const ROOM = {
	happened: 256,
	senses: 2048,
	minds: 2048,
	choices: 512,
	orders: 256,
	faults: 20
} as const;
export type Room = Readonly<Record<keyof typeof ROOM, number>>;
/** A name or a list in a record is cut to this. */
const LONG = { text: 80, list: 16 } as const;

/** An `Occurrence`'s id, as `tick.slot.ordinal`. */
export type Id = string;
type InvidKind = CuriousTold['kind'];

/** From tick `from` to tick `to`, both of them, nothing about it changed. Ticks are the ledger's, the first step being 1. */
interface Span {
	readonly from: number;
	to: number;
}

/** One thing that happened, on the world's side. */
export interface Happened {
	readonly id: Id;
	readonly source: Source;
	readonly key: string;
	/** The tick its producer reported it, and the tick it happened. */
	readonly reported: number;
	readonly onset: number;
	readonly at: Vec3;
	readonly danger: boolean;
	/** The Invid that did it. */
	readonly by?: number;
	readonly channels: Cue['channels'];
	readonly life: number;
	readonly echo: readonly Channel[];
}

/** What Invid `who` made of `of`, or why it made nothing of it. */
export interface Reached extends Span {
	readonly who: number;
	readonly of: Id;
	/** What it was told, `salience` as at first; null for nothing. */
	readonly sensed: Pick<Sensed, 'by' | 'where' | 'salience' | 'echo'> | null;
	/** Each way it did not come, and why. */
	readonly missed: Missed;
}

/** Whose doing it is that one does what it does: its own senses, others it saw, an order, or an older path (`alert`). */
export type Origin = 'direct' | 'social' | 'commanded' | 'older path';

export interface Minded extends Span {
	readonly who: number;
	readonly kind: InvidKind;
	/** What it has its mind on, and which occurrences that was; `of` is this trace's to say, and never the Invid's. */
	readonly focus: {
		readonly of: readonly Id[];
		readonly family: Family;
		readonly where: Where;
		readonly novel: number;
		readonly since: number;
	} | null;
	/** What has a claim on it before that. */
	readonly hold: Hold | null;
	/** What it is about, and whether its body did that. */
	readonly doing: Act | null;
	readonly executed: boolean;
	readonly origin: Origin | null;
	readonly alert: Scout['alert']['state'];
	/** What its older senses had, of a Scout. */
	readonly stimulus: ScoutTold['stimulus'];
	readonly order: { readonly by: number; readonly rank: number; readonly phase: string } | null;
	/** How it ended what it was about, on the first tick of these. */
	readonly ended?: string;
	/** What its bearing is to say; null when a pose of the game's own has it. */
	readonly mood: Mood | null;
	/** How far it went and turned in all of it (m on plan, radians). */
	went: number;
	turned: number;
}

export interface Chosen {
	readonly tick: number;
	readonly who: number;
	readonly of: readonly Id[];
	readonly chose: Act;
	readonly by: 'direct' | 'social';
	readonly options: readonly {
		readonly does: Act;
		readonly worth: number;
		/** Why it could not. */
		readonly not?: string;
	}[];
}

export interface Ordered extends Span {
	readonly kind: OrderEvent['kind'];
	readonly by: number;
	readonly rank: number;
	readonly at: Vec3;
	readonly muted: boolean;
	readonly received: readonly string[];
}

export interface Trace {
	readonly schema: typeof TRACE_SCHEMA;
	readonly version: typeof TRACE_VERSION;
	/** The first and last ticks in it; 0 and 0 for none. */
	readonly from: number;
	readonly to: number;
	readonly happened: readonly Happened[];
	readonly senses: readonly Reached[];
	readonly minds: readonly Minded[];
	readonly choices: readonly Chosen[];
	readonly orders: readonly Ordered[];
	/** Where the run is not as this makes it out to be, in words. None, or either is wrong. */
	readonly faults: readonly string[];
	/** Records there was no room for. */
	readonly cut: Readonly<Partial<Record<keyof Room, number>>>;
	/** Occurrences the ledger itself had no room for (`ColonyRun.dropped`). */
	readonly dropped: ColonyRun['dropped'];
}

export interface Recorder {
	/** To be told each step as soon as it is done: the walls it looks past are the town's as they stand. */
	readonly after: (step: RunStep) => void;
	readonly trace: () => Trace;
}

export const idOf = ({ id }: Pick<Occurrence, 'id'>): Id => id.join('.');
const cm = (v: number) => Math.round(v * 100) / 100 + 0;
const spot = ({ x, y, z }: Vec3): Vec3 => ({ x: cm(x), y: cm(y), z: cm(z) });
const text = (s: string) => s.slice(0, LONG.text);
const put = <T>(value: T | undefined, key: string) => (value === undefined ? {} : { [key]: value });

/** One's focus as the last tick had it: since when, what it was, and by whose doing it took up what it is about. */
interface Mind {
	readonly since: number;
	readonly of: readonly Id[];
	readonly own: 'direct' | 'social';
}

/** What `sensed` and a focus of the tick after have to have in common to be of one thing. */
const isOf = (f: Focus, s: Sensed, tick: number): boolean =>
	f.onset === tick - s.age && JSON.stringify(f.where) === JSON.stringify(s.where);

/**
 * A recorder of a run by `rules`, which must keep evidence (`withColony`). With `tells` on
 * (./colony.curious, `withSwarm`) it has choices and orders too. It starts at tick `from`.
 */
export function recorder(
	rules: RunRules,
	{ from = 1, room = ROOM }: { readonly from?: number; readonly room?: Room } = {}
): Recorder {
	if (!rules.scouts?.colony) throw new Error('No evidence is kept in this run (withColony)');
	const happened: Happened[] = [];
	const senses: Reached[] = [];
	const minds: Minded[] = [];
	const choices: Chosen[] = [];
	const orders: Ordered[] = [];
	const faults: string[] = [];
	const cut: Partial<Record<keyof Room, number>> = {};
	let [first, last] = [0, 0];
	let ledger: ColonyRun | undefined;

	const add = <T>(kind: keyof Room, list: T[], record: T) => {
		if (list.length < room[kind]) list.push(record);
		else cut[kind] = (cut[kind] ?? 0) + 1;
	};
	/** The spans of the last tick, by what is the same in them: those of the tick before are let go of. */
	const spans = <T extends Span>(kind: keyof Room, list: T[]) => {
		let [was, now] = [new Map<string, T>(), new Map<string, T>()];
		return {
			add(same: string, record: T): T {
				const on = was.get(same);
				if (on) on.to = record.to;
				else add(kind, list, record);
				now.set(same, on ?? record);
				return on ?? record;
			},
			next() {
				[was, now] = [now, new Map()];
			}
		};
	};
	const reached = spans('senses', senses);
	const minded = spans('minds', minds);
	const ordered = spans('orders', orders);
	/** What each was told last tick, and what each has its mind on. */
	let told = new Map<number, readonly (readonly [Id, Sensed])[]>();
	let foci = new Map<number, Mind>();

	/** Which occurrences `f` is, by what was sensed the tick before: the one place where a mind and a cause are put side by side. */
	const causes = (who: number, f: Focus, known: readonly Id[], tick: number): readonly Id[] => {
		const fresh = (told.get(who) ?? []).filter(([, s]) => isOf(f, s, tick)).map(([id]) => id);
		return [...new Set([...known, ...fresh])].slice(0, LONG.list);
	};

	const sensing = (scouts: readonly Scout[], now: ColonyRun) => {
		const next: typeof told = new Map();
		for (const s of scouts) {
			const got: (readonly [Id, Sensed])[] = [];
			const again = sensesOf(s, now, rules, (o, sensed, missed) => {
				const of = idOf(o);
				if (sensed) got.push([of, sensed]);
				const { by, where, salience, echo } = sensed ?? {};
				const same = JSON.stringify([s.id, of, by, where, echo, missed]);
				const what = sensed && {
					by: by!,
					where: where!,
					salience: salience!,
					...put(echo, 'echo')
				};
				const span = { from: now.tick, to: now.tick };
				reached.add(same, { who: s.id, of, ...span, sensed: what, missed });
			});
			if (JSON.stringify(again) !== JSON.stringify(s.senses ?? []))
				add(
					'faults',
					faults,
					`tick ${now.tick}: ${s.id} was told something else than it could sense`
				);
			if (got.length) next.set(s.id, got);
		}
		return next;
	};

	const minding = (step: RunStep, tick: number) => {
		const next: typeof foci = new Map();
		for (const s of step.run.scouts ?? []) {
			const c = step.curious?.find((o) => o.id === s.id);
			const m = step.minds?.find((o) => o.id === s.id);
			const f = c?.focus ?? null;
			// It went by what it was told at the end of the tick before.
			const was = foci.get(s.id);
			const on = was?.since === f?.since ? was : undefined;
			const of = f ? causes(s.id, f, on?.of ?? [], tick - 1) : [];
			const own = c?.by ?? on?.own ?? 'direct';
			if (f) {
				next.set(s.id, { since: f.since, of, own });
				if (!of.length && f.since >= first)
					add(
						'faults',
						faults,
						`tick ${tick}: ${s.id} minds something that nothing it was told is`
					);
			}
			if (c?.chose)
				add('choices', choices, {
					...{ tick, who: s.id, of, chose: c.chose, by: c.by ?? 'direct' },
					options: (c.options ?? []).map((o) => ({
						...{ does: o.does, worth: cm(o.worth) },
						...(o.feasible ? {} : { not: o.why ?? 'not now' })
					}))
				});
			const { state } = s.alert;
			const order = s.told ? { by: s.told.by, rank: s.told.rank, phase: s.told.phase } : null;
			const doing = c?.doing ?? null;
			// What it is about it took up by itself, though an order may come in the same step.
			const other = order ? 'commanded' : state !== 'unaware' ? 'older path' : null;
			const origin: Origin | null = !scoutUp(s) ? null : doing ? own : other;
			const what = {
				...{ who: s.id, kind: s.kind ?? ('scout' as const) },
				focus: f && {
					...{ of, family: f.family, where: f.where, novel: cm(f.novel), since: f.since }
				},
				...{ hold: c?.hold ?? null, doing, executed: !!c?.executed, origin },
				...{ alert: state, stimulus: m?.stimulus ?? null, order },
				mood: expressionOf(s, tick)?.mood ?? null
			};
			const { ended } = c ?? {};
			const span = minded.add(JSON.stringify([what, ended ? tick : '']), {
				...what,
				...(ended ? { ended } : {}),
				...{ from: tick, to: tick, went: 0, turned: 0 }
			});
			if (c) {
				span.went += Math.hypot(c.moved.x, c.moved.z);
				span.turned += Math.abs(c.turned);
			}
		}
		foci = next;
	};
	const ordering = (all: readonly OrderEvent[], tick: number) => {
		for (const { kind, by, rank, at, muted, received } of all) {
			const what = {
				...{ kind, by, rank, at: spot(at), muted },
				received: received.slice(0, LONG.list).map((r) => `${r.id} ${r.phase}`)
			};
			ordered.add(JSON.stringify(what), { ...what, from: tick, to: tick });
		}
	};

	return {
		after(step) {
			const now = step.run.colony;
			// The world stood still, or nothing is kept of it.
			if (!now || now === ledger) return;
			ledger = now;
			if (now.tick < from) return;
			first ||= now.tick;
			last = now.tick;
			// What was there already when this began is told of as well.
			const fresh = first === last ? [...now.patches, ...now.sealed] : now.sealed;
			for (const o of new Map(fresh.map((p) => [idOf(p), p])).values())
				add('happened', happened, {
					...{ id: idOf(o), source: o.source, key: text(o.key), reported: o.id[0], onset: o.onset },
					...{ at: spot(o.cue.at), danger: o.danger, ...put(o.by, 'by') },
					...{ channels: o.cue.channels, life: o.cue.life, echo: o.cue.echo }
				});
			minding(step, now.tick);
			ordering(step.orders ?? [], now.tick);
			told = sensing(step.run.scouts ?? [], now);
			for (const s of [reached, minded, ordered]) s.next();
		},
		trace: () => ({
			...{ schema: TRACE_SCHEMA, version: TRACE_VERSION, from: first, to: last },
			minds: minds.map((m) => ({ ...m, went: cm(m.went), turned: cm(m.turned) })),
			...{ happened, senses, choices, orders, faults, cut },
			dropped: ledger?.dropped ?? {}
		})
	};
}

// ---- To read ----

export interface Look {
	/** Only this Invid, and only this occurrence. */
	readonly who?: number;
	readonly of?: Id;
}

const placeOf = (w: Where) =>
	w.kind === 'patch' ? `about (${w.x}, ${w.z})` : `way ${w.sector}/16`;
const ticks = ({ from, to }: Span) => (from === to ? '' : ` till ${to}`);

function happenedLine(h: Happened): string {
	const ways = CHANNELS.flatMap((c) => {
		const p = h.channels[c];
		return p
			? [`${c} ${p.strength}/${p.reach} m${h.echo.includes(c) ? ' (told already)' : ''}`]
			: [];
	});
	const { x, y, z } = h.at;
	return [
		`HAPPENED ${h.id} ${h.key} [${h.source}] at (${x}, ${y}, ${z}): ${ways.join(', ')}`,
		h.life ? `, to be seen ${h.life} ticks` : '',
		h.by === undefined ? '' : `, by ${h.by}`,
		h.reported === h.onset ? '' : `, reported at ${h.reported}`
	].join('');
}
function reachedLine({ who, of, sensed, missed, ...span }: Reached): string {
	const not =
		typeof missed === 'string'
			? missed
			: Object.entries(missed)
					.map(([c, why]) => `${c} ${why}`)
					.join(', ');
	if (!sensed) return `  #${who} missed ${of}${ticks(span)}: ${not}`;
	const { by, where, salience, echo } = sensed;
	return [
		`  #${who} sensed ${of}${ticks(span)} by ${by.join('+')} ${placeOf(where)}, ${salience}`,
		echo ? ', told already' : '',
		not ? `; not by ${not}` : ''
	].join('');
}
function mindedLine(m: Minded): string {
	const { focus, order } = m;
	return [
		`  #${m.who} ${m.kind}${ticks(m)}: ${m.alert}`,
		m.stimulus ? ` by ${m.stimulus}` : '',
		focus ? `, minds ${focus.of.join(' ')} ${placeOf(focus.where)}, new ${focus.novel}` : '',
		m.ended ? `, ${m.ended}` : '',
		m.hold ? `, held by ${m.hold}` : '',
		order ? `, under ${order.by}'s ${order.phase}` : '',
		m.doing ? `, to ${m.doing}${m.executed ? '' : ' (not done)'}` : '',
		m.origin ? `, ${m.origin}` : '',
		m.mood ? `, looks ${m.mood}` : '',
		m.went || m.turned ? `; went ${m.went} m, turned ${m.turned}` : ''
	].join('');
}
const chosenLine = ({ who, chose, by, options }: Chosen) =>
	`  #${who} chose ${chose} (${by}) of ${options
		.map((o) => `${o.does} ${o.not ? `[${o.not}]` : o.worth}`)
		.join(', ')}`;
const orderedLine = ({ kind, by, rank, at, muted, received, ...span }: Ordered) =>
	`  #${by} ORDERS ${kind}${ticks(span)} (rank ${rank}) at (${at.x}, ${at.z})${muted ? ', muted' : ''}: ${
		received.length ? received.map((r) => `#${r}`).join(', ') : 'nobody'
	}`;

/** `trace` in the order it happened, a line a record. */
export function linesOf(trace: Trace, { who, of }: Look = {}): string[] {
	const his = (id: number) => who === undefined || who === id;
	const its = (ids: readonly Id[]) => of === undefined || ids.includes(of);
	const rows: (readonly [tick: number, order: number, line: string])[] = [
		...trace.happened.filter((h) => its([h.id])).map((h) => [h.onset, 3, happenedLine(h)] as const),
		...trace.senses
			.filter((r) => his(r.who) && its([r.of]))
			.map((r) => [r.from, 4, reachedLine(r)] as const),
		...trace.minds
			.filter((m) => his(m.who) && its(m.focus?.of ?? []))
			.map((m) => [m.from, 1, mindedLine(m)] as const),
		...trace.choices
			.filter((c) => his(c.who) && its(c.of))
			.map((c) => [c.tick, 0, chosenLine(c)] as const),
		...trace.orders
			.filter((o) => (his(o.by) || o.received.some((r) => r.startsWith(`${who} `))) && its([]))
			.map((o) => [o.from, 2, orderedLine(o)] as const)
	];
	const out = rows
		.sort((a, b) => a[0] - b[0] || a[1] - b[1])
		.map(([tick, , line]) => `${String(tick).padStart(5)} ${line}`);
	for (const f of trace.faults) out.push(`FAULT ${f}`);
	const less = [...Object.entries(trace.cut), ...Object.entries(trace.dropped)];
	for (const [kind, n] of less) out.push(`NO ROOM for ${n} of ${kind}`);
	return out;
}
