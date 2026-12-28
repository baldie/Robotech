// What the protocol's tests share (#3499): small made-up encounters, by how each Scout in them behaves.
import { ARMS, CONTRASTS, NUMBERS, protocolHash, type Arm, type Case } from './protocol';
import type { ContrastName, Split } from './protocol';
import { casesOf, townNames } from './protocol';
import type { Encounter, Event } from './protocol.reduce';

export const VECTOR = 'v1';
const END = NUMBERS.horizonMs;

/** One made-up Scout: it walks at the quarry at `pace` m/s till `at`, and claws it then; or never does. */
export interface Way {
	readonly contactAt?: number;
	readonly pace?: number;
	readonly downAt?: number;
}

/** `way`'s events for `id`. As in the game, its claw goes up again as soon as it is back. */
export function eventsOf(id: number, { contactAt = Infinity, pace = 3, downAt }: Way): Event[] {
	const out: Event[] = [];
	const end = Math.min(END, downAt ?? END);
	const on = { type: 'sample', id, goal: 'quarry', fled: 0 } as const;
	let left = 400;
	// The first says how far off it is, and earns nothing: a short one.
	for (let t = 0; t < Math.min(end, contactAt);) {
		const ms = Math.min(t ? 10_000 : 100, Math.min(end, contactAt) - t);
		left -= (pace * ms) / 1000;
		out.push({ ...on, t, ms, act: 'move', left });
		t += ms;
	}
	if (contactAt < end) out.push({ ...on, t: contactAt, ms: end - contactAt, act: 'claw', left });
	for (let t = contactAt; t < end; t += NUMBERS.productive.clawMs)
		out.push({
			...{ type: 'contact', t, id, sees: true, off: 2.5 },
			...{ bearing: id, route: `way ${id % 2}`, ordered: false }
		});
	if (downAt !== undefined) out.push({ type: 'down', t: downAt, id });
	return out;
}

export const sorted = (events: readonly Event[]) => [...events].sort((a, b) => a.t - b.t);

/** `c` as `arm` played it, its Scouts going the way `way` says. */
export function encounter(
	c: Case,
	arm: Arm,
	way: (id: number) => Way = () => ({ contactAt: 30_000 }),
	more: Partial<Encounter> = {}
): Encounter {
	const roster = Array.from({ length: c.total }, (_, id) => ({
		id,
		role: id < c.leaders ? ('soldier' as const) : ('scout' as const)
	}));
	const events = sorted(
		roster.filter((r) => r.role === 'scout').flatMap((r) => eventsOf(r.id, way(r.id)))
	);
	return {
		...{ case: c.id, arm, protocol: protocolHash(), rng: c.rng },
		weights: ARMS[arm].weights === 'none' ? null : VECTOR,
		...{ inputs: 'script', shared: 'plants+apart', digest: 'd', again: 'd' },
		...{ end: 'horizon', endMs: END, roster, events },
		...more
	};
}

/** What a played arm is like: when its Scouts make contact, and how many of ten escapes and lures work. */
export interface Play {
	readonly contactAt?: number;
	readonly escapes?: number;
	readonly draws?: number;
}

/** `events` cut off at `end`. */
const eventsTo = (events: readonly Event[], end: number) =>
	events
		.filter((v) => v.t < end)
		.map((v) => (v.type === 'sample' ? { ...v, ms: Math.min(v.ms, end - v.t) } : v));

/** `c` as an arm of `play` plays it. `k` is its town's place, so that towns differ a little. */
export function played(c: Case, arm: Arm, { contactAt, escapes = 10, draws = 10 }: Play, k = 0) {
	if (c.role === 'negative') return encounter(c, arm, () => ({}));
	if (c.role === 'escape') {
		const got = k % 10 < escapes;
		const e = encounter(c, arm, () => ({}));
		if (!got) return e;
		const events = eventsTo(e.events, 60_000);
		return { ...e, events, end: 'escaped' as const, endMs: 60_000 };
	}
	if (c.role === 'decoy') {
		const e = encounter(c, arm, () => ({}));
		if (k % 10 >= draws) return e;
		const lured = e.roster
			.filter((r) => r.role === 'scout')
			.map((r): Event => ({ type: 'lured', t: 5000, id: r.id }));
		return { ...e, events: sorted([...e.events, ...lured]) };
	}
	return encounter(c, arm, () =>
		contactAt === undefined ? {} : { contactAt: contactAt + (k % 3) * 1000 }
	);
}

/** Both sides of `name` in `split`'s first `towns`, at the sizes a verdict rests on. */
export function playedAll(
	name: ContrastName,
	split: Split,
	towns: number,
	control: Play,
	treatment: Play
): Encounter[] {
	const { totals, ...sides } = CONTRASTS[name];
	const all = townNames(split);
	const side = (which: 'control' | 'treatment', play: Play) => {
		const { arm, leaders } = sides[which];
		const sizes = totals.map((total) => ({ total, leaders }));
		return casesOf(split, all.slice(0, towns), sizes).map((c) =>
			played(c, arm, play, all.indexOf(c.town))
		);
	};
	return [...side('control', control), ...side('treatment', treatment)];
}
