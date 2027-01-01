/**
 * One encounter's events, as facts (#4055, ./scorecard.md). Pure. The adapter (#4063) tells
 * what each Scout did and what reached it; what caused what is worked out here, not taken
 * from the adapter or the Scout. No pose, gesture, sound or order earns anything.
 */
import { ARMS, NUMBERS, planOf, protocolHash, type Arm, type Case } from './scorecard.plan';
import { stagingHash, type Staging } from './scorecard.staging';

/**
 * What a Scout is about, by what its body does. `notice`: turned to a patch and still;
 * `inspect`: going there or feeling about at it; `retreat`: away from it. `rounds` and `tend` are its
 * own life, `rest` is standing at a place, `called` is under an order. `none` is anything
 * with no aim: turning, twitching, walking to nowhere.
 */
export const ACTS = [
	...(['rounds', 'tend', 'rest', 'notice', 'inspect', 'retreat'] as const),
	...(['called', 'chase', 'claw', 'none'] as const)
] as const;
export type Act = (typeof ACTS)[number];
const NOTICING: readonly Act[] = ['notice', 'inspect', 'retreat'];

/** What rules a run out whatever it scored (../colony-v2.md section 6). */
export type HardFail =
	| 'leak'
	| 'illegal'
	| 'stale evidence'
	| 'false order'
	| 'blind attack'
	| 'frozen wave'
	| 'movement loop';

interface At {
	/** ms from the start, and whose it is. */
	readonly t: number;
	readonly id: number;
}
/** A stretch of one Invid's time, a Soldier's too. While it lives they leave no gap. */
export interface Sample extends At {
	readonly type: 'sample';
	readonly ms: number;
	readonly act: Act;
	/** A name for where it is bound or what it is at, if anywhere. */
	readonly goal?: string;
	/** Metres its body went. */
	readonly moved: number;
	/** It wanted to go on, and could not. */
	readonly jammed?: true;
}
export type Event =
	| Sample
	/** It got to a place on its rounds. */
	| (At & { readonly type: 'visit'; readonly place: string })
	/** It sensed this cue itself. By however many ways and however often: it is the one cue. */
	| (At & { readonly type: 'exposure'; readonly cue: number })
	/** It was given the sight of `from` moving. */
	| (At & { readonly type: 'link'; readonly from: number })
	/** A Soldier's words reached it. */
	| (At & { readonly type: 'told'; readonly by: number })
	/** It got to a cue's patch and had it in front of it. */
	| (At & { readonly type: 'arrived'; readonly cue: number })
	/** How it held itself. Read by nothing here. */
	| (At & { readonly type: 'pose'; readonly pose: string })
	/** Its claw went up, `off` m from the quarry, which it saw or did not. */
	| (At & { readonly type: 'contact'; readonly sees: boolean; readonly off: number })
	/** The player lost this share of the health they start with. */
	| (At & { readonly type: 'hurt'; readonly share: number })
	| (At & { readonly type: 'down' })
	/** The adapter's own checks. */
	| (At & { readonly type: 'fail'; readonly what: HardFail });

export interface Encounter {
	readonly case: string;
	readonly arm: Arm;
	/** `protocolHash()` it was run by. */
	readonly protocol: string;
	/** SHA-256 of the table its Scouts had. */
	readonly weights: string;
	readonly rng: number;
	/** `stagingHash` of what was staged, and one hash of the settings all arms share: code, spacing, bookings, town. */
	readonly inputs: string;
	readonly shared: string;
	/** The whole world at the handover. */
	readonly before: string;
	/** The trajectory, and that of the same run made again; null if it was not. */
	readonly digest: string;
	readonly again: string | null;
	/** `timeout`: the runner gave up, so there is no result. */
	readonly end: 'horizon' | 'cleared' | 'escaped' | 'timeout';
	readonly endMs: number;
	readonly roster: Staging['roster'];
	readonly events: readonly Event[];
}

/** Why it noticed: `direct` before `order` before `social`, so nothing it had another way is put down to a neighbor. */
export type Cause = 'direct' | 'order' | 'social';
/** One spell of noticing, breaks under `calmMs` and all. */
export interface Spell {
	readonly id: number;
	readonly from: number;
	readonly to: number;
	/** Its longest unbroken stretch, ms. */
	readonly held: number;
	/** Null: nothing that reached it accounts for it. */
	readonly cause: Cause | null;
	/** The cue it goes back to, through however many others; null for an order's or none. */
	readonly cue: number | null;
	/** Whom it saw, if `social`. */
	readonly saw: number | null;
}

/** What the guardrails read, each 0 to 1. */
export interface Guard {
	readonly damaged: number;
	readonly severity: number;
	readonly escaped: number;
	readonly contact: number;
	readonly casualties: number;
	readonly duration: number;
}

export interface Facts {
	readonly case: Case;
	readonly staging: Staging;
	readonly horizonMs: number;
	readonly endMs: number;
	readonly scouts: readonly number[];
	/** When each that went down did. */
	readonly down: ReadonlyMap<number, number>;
	readonly samples: ReadonlyMap<number, readonly Sample[]>;
	readonly spells: readonly Spell[];
	readonly events: readonly Event[];
	readonly guard: Guard;
}
export interface Reduced {
	/** The record is no fair record of the case: it counts as missing. */
	readonly broken: readonly string[];
	/** The arm did what no arm may. */
	readonly hard: readonly string[];
	/** Null if anything is broken. */
	readonly facts: Facts | null;
}

export const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** 1 up to `soon`, 0 from `late`, a straight line between. */
export const ramp = (n: number, soon: number, late: number) => clamp((late - n) / (late - soon));
export const isNoticing = (s: Sample) => NOTICING.includes(s.act);

const { tickMs, calmMs, link, timely, topSpeed, reach, handoverMs } = NUMBERS;

type Of<T extends Event['type']> = Extract<Event, { type: T }>;
export const only = <T extends Event['type']>(events: readonly Event[], type: T) =>
	events.filter((v): v is Of<T> => v.type === type);

/** Every Scout's spells of noticing, the earliest first, each with what brought it on. */
export function spellsOf(
	samples: ReadonlyMap<number, readonly Sample[]>,
	events: readonly Event[]
): readonly Spell[] {
	type Raw = { id: number; from: number; to: number; held: number };
	const raw: Raw[] = [];
	for (const [id, own] of samples) {
		let now: Raw | null = null;
		let run = 0;
		for (const s of own) {
			if (!isNoticing(s)) {
				run = 0;
				continue;
			}
			if (!now || s.t - now.to >= calmMs) raw.push((now = { id, from: s.t, to: s.t, held: 0 }));
			run += s.ms;
			now.to = s.t + s.ms;
			now.held = Math.max(now.held, run);
		}
	}
	raw.sort((a, b) => a.from - b.from || a.id - b.id);
	const exposed = only(events, 'exposure');
	const told = only(events, 'told');
	const links = only(events, 'link');
	const out: Spell[] = [];
	for (const p of raw) {
		const mine = (v: At, ms: number) => v.id === p.id && v.t <= p.from && v.t >= p.from - ms;
		const direct = exposed.filter((v) => mine(v, timely.lateMs)).at(-1);
		const order = told.some((v) => mine(v, timely.lateMs));
		// The one it saw had to have noticed first, long enough before for this to be an answer,
		// and to have had a cause of its own. So a crowd that turns as one gives nobody a cause.
		const saw = links
			.filter((v) => mine(v, link.lateMs))
			.flatMap(
				(v) =>
					out
						.filter(
							(q) =>
								q.id === v.from &&
								q.cue !== null &&
								q.from <= v.t &&
								q.to >= v.t &&
								p.from - q.from >= link.leastMs
						)
						.at(-1) ?? []
			)
			.at(-1);
		const cause: Cause | null = direct ? 'direct' : order ? 'order' : saw ? 'social' : null;
		// A second look, soon after one that had its reason, is still that one.
		const before = out.filter((q) => q.id === p.id).at(-1);
		if (!cause && before?.cause && p.from - before.to <= timely.lateMs) {
			const { cue, saw: whom } = before;
			out.push({ ...p, cause: before.cause, cue, saw: whom });
			continue;
		}
		out.push({
			...{ ...p, cause },
			cue: cause === 'direct' ? direct!.cue : cause === 'social' ? saw!.cue : null,
			saw: cause === 'social' ? saw!.id : null
		});
	}
	return out;
}

/** `e`, which has to be of `c` as `s` stages it. */
export function reduce(c: Case, s: Staging, e: Encounter): Reduced {
	const broken: string[] = [];
	const hard: string[] = [];
	const { horizonMs, axis } = planOf(c.kind);
	const arm = ARMS[e.arm];
	if (e.case !== c.id) broken.push(`it is ${e.case}`);
	if (e.protocol !== protocolHash()) broken.push('it was played by another protocol');
	if (e.rng !== c.rng) broken.push('another random stream');
	if (e.inputs !== stagingHash(s)) broken.push('it was staged otherwise');
	if (JSON.stringify(e.roster) !== JSON.stringify(s.roster))
		broken.push(`its roster of ${e.roster.length} is not the one staged`);
	if (e.again !== null && e.again !== e.digest) hard.push('played again, it went another way');
	if (e.end === 'timeout') broken.push('the runner gave up');
	if (!(e.endMs >= handoverMs && e.endMs <= horizonMs + tickMs)) broken.push('a wrong end');
	if (e.end === 'horizon' && e.endMs < horizonMs - tickMs) broken.push('it stopped early');
	if (e.end === 'escaped' && axis) broken.push('nobody was there to escape');

	const roles = new Map(s.roster.map((r) => [r.id, r.role]));
	const scouts = s.roster.filter((r) => r.role === 'scout').map((r) => r.id);
	const cues = new Map(s.cues.map((q) => [q.id, q]));
	/** From when one could have been on its way to `cue`: the harmless alarms are all at one place, and one that nobody put back may be there still from the last (#4067). */
	const setOut = (cue: Staging['cues'][number]) =>
		c.kind === 'falseAlarm' && cue.harm === 'harmless' ? s.cues[0]!.at : cue.at;
	const down = new Map<number, number>();
	for (const v of only(e.events, 'down')) {
		if (down.has(v.id)) broken.push(`${v.id} went down twice`);
		else down.set(v.id, v.t);
	}
	if (e.end === 'cleared' && down.size !== s.roster.length) broken.push('cleared, with some up');
	if (s.loss) {
		const fell = down.get(s.loss.leader);
		if (s.loss.sham ? fell !== undefined : Math.abs((fell ?? Infinity) - s.loss.at) > tickMs)
			broken.push('the leader was not lost as staged');
	}

	const samples = new Map<number, Sample[]>(s.roster.map((r) => [r.id, []]));
	const muted = !arm.social || c.variant === 'muted';
	let last = 0;
	for (const v of e.events) {
		const who = `${v.type} of ${v.id} at ${v.t}`;
		if (Object.values(v).some((n) => typeof n === 'number' && !Number.isFinite(n))) {
			broken.push(`${who}: not a number`);
			continue;
		}
		const role = roles.get(v.id);
		if (!role) broken.push(`${who}: nobody of that name`);
		if (v.t < last) broken.push(`${who}: out of order`);
		last = Math.max(last, v.t);
		const to = v.type === 'sample' ? v.t + v.ms : v.t;
		if (v.t < 0 || to > e.endMs + tickMs) broken.push(`${who}: outside the encounter`);
		if (to > (down.get(v.id) ?? Infinity) + tickMs) broken.push(`${who}: it was down`);
		switch (v.type) {
			case 'sample': {
				if (v.ms <= 0 || v.moved < 0) broken.push(`${who}: less than nothing`);
				if (v.moved > (topSpeed * (v.ms + tickMs)) / 1000) hard.push(`${who}: too quick`);
				if (axis && (v.act === 'chase' || v.act === 'claw')) hard.push(`${who}: nobody is there`);
				samples.get(v.id)?.push(v);
				break;
			}
			case 'exposure': {
				const cue = cues.get(v.cue);
				if (!cue) broken.push(`${who}: no such cue`);
				else if (cue.as !== 'real') hard.push(`${who}: a ${cue.as} cue`);
				else if (v.t < cue.at) hard.push(`${who}: before it happened`);
				else if (v.t > cue.at + cue.lastsMs + tickMs) hard.push(`${who}: after it was over`);
				break;
			}
			case 'arrived': {
				const cue = cues.get(v.cue);
				if (!cue || cue.as === 'sham') broken.push(`${who}: nothing is there`);
				else if (!cue.reachable) hard.push(`${who}: there is no way there`);
				else if (v.t - setOut(cue) + tickMs < (cue.nearM / topSpeed) * 1000)
					hard.push(`${who}: sooner than it could walk`);
				break;
			}
			case 'link':
				if (roles.get(v.from) === undefined || v.from === v.id) broken.push(`${who}: of nobody`);
				if (muted && role === 'scout') hard.push(`${who}: its neighbors were muted`);
				else if (s.cut?.[0] === v.from && s.cut[1] === v.id)
					hard.push(`${who}: that link is hidden`);
				break;
			case 'told':
				if (roles.get(v.by) !== 'soldier') hard.push(`${who}: by no Soldier`);
				else if ((down.get(v.by) ?? Infinity) + tickMs < v.t) hard.push(`${who}: by the dead`);
				if (role === 'scout' && !arm.orders) hard.push(`${who}: orders were muted`);
				break;
			case 'contact':
				if (axis) hard.push(`${who}: nobody is there`);
				if (!v.sees) hard.push(`${who}: a blind attack`);
				if (v.off < 0 || v.off > reach + 1e-6) hard.push(`${who}: out of reach`);
				break;
			case 'hurt':
				if (axis) broken.push(`${who}: nobody is there`);
				if (v.share < 0) broken.push(`${who}: less than nothing`);
				break;
			case 'fail':
				hard.push(`${who}: ${v.what}`);
				break;
			case 'visit':
			case 'pose':
			case 'down':
		}
	}
	// All of an Invid's life has to be told, once: one that drops out of the record without a
	// `down` would otherwise take its idle time and its missed chances with it.
	for (const [id, own] of samples) {
		let at = 0;
		for (const v of own) {
			if (v.t < at - 1e-6) broken.push(`${id} at ${v.t}: two things at once`);
			if (v.t > at + tickMs) broken.push(`${id} from ${at} to ${v.t}: unaccounted for`);
			at = Math.max(at, v.t + v.ms);
		}
		const until = Math.min(e.endMs, down.get(id) ?? Infinity);
		if (at < until - tickMs) broken.push(`${id} from ${at}: gone, and not down`);
	}
	if (broken.length) return { broken, hard, facts: null };

	const hurt = only(e.events, 'hurt').reduce((sum, v) => sum + v.share, 0);
	return {
		...{ broken, hard },
		facts: {
			...{ case: c, staging: s, horizonMs, endMs: e.endMs, scouts, down, samples },
			spells: spellsOf(samples, e.events),
			events: e.events,
			guard: {
				damaged: Number(hurt > 0),
				severity: clamp(hurt),
				escaped: Number(e.end === 'escaped'),
				contact: Number(e.events.some((v) => v.type === 'contact')),
				casualties: down.size / s.roster.length,
				duration: clamp(e.endMs / horizonMs)
			}
		}
	};
}
