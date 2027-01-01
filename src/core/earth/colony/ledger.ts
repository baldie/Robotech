/**
 * The ledger's one tick (#4052): reports in, by whatever order they come, and what
 * happened out, by id, with no more kept than there is room for.
 */
import {
	CHANNELS,
	LIMITS,
	SOURCES,
	type Channel,
	type ColonyRun,
	type Fact,
	type Occurrence,
	type Patch,
	type Payload,
	type Source
} from './evidence';

export const NO_COLONY: ColonyRun = { tick: 0, sealed: [], waiting: [], patches: [], dropped: {} };

const slotOf = (s: Source) => SOURCES.indexOf(s);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Of two reports of one thing, whose place and name it goes by: never by which came first. */
const firstHand = (a: Fact, b: Fact): number =>
	slotOf(a.source) - slotOf(b.source) ||
	a.at.x - b.at.x ||
	a.at.y - b.at.y ||
	a.at.z - b.at.z ||
	(a.by ?? -1) - (b.by ?? -1);

/** One occurrence of all the reports of it: the most any of them says, each way it is sensed. */
function merged(facts: readonly Fact[]): Fact {
	if (facts.length === 1) return facts[0]!;
	const ranked = [...facts].sort(firstHand);
	const [first] = ranked;
	const channels: Partial<Record<Channel, Payload>> = {};
	for (const c of CHANNELS) {
		const all = ranked.flatMap((f) => f.channels[c] ?? []);
		if (!all.length) continue;
		const of = all.find((p) => p.of)?.of;
		channels[c] = {
			strength: Math.max(...all.map((p) => p.strength)),
			reach: Math.max(...all.map((p) => p.reach)),
			...(of ? { of } : {})
		};
	}
	return {
		...first!,
		channels,
		radius: Math.max(...facts.map((f) => f.radius ?? 0)),
		life: Math.max(...facts.map((f) => f.life ?? 0)),
		delay: Math.min(...facts.map((f) => f.delay ?? 0)),
		echo: CHANNELS.filter((c) => facts.some((f) => f.echo?.includes(c))),
		...(facts.some((f) => f.danger) ? { danger: true as const } : {})
	};
}

/** `facts` as `tick`'s occurrences, by id. */
function occurrencesOf(facts: readonly Fact[], tick: number): Occurrence[] {
	if (!facts.length) return [];
	const byKey = new Map<string, Fact[]>();
	for (const f of facts) {
		const same = byKey.get(f.key);
		if (same) same.push(f);
		else byKey.set(f.key, [f]);
	}
	const all = [...byKey.values()].map(merged);
	all.sort((a, b) => slotOf(a.source) - slotOf(b.source) || byText(a.key, b.key));
	const used = SOURCES.map(() => 0);
	return all.map((f) => {
		const slot = slotOf(f.source);
		return {
			id: [tick, slot, used[slot]!++],
			source: f.source,
			key: f.key,
			onset: tick + (f.delay ?? 0),
			danger: !!f.danger,
			...(f.by === undefined ? {} : { by: f.by }),
			cue: {
				at: { x: f.at.x, y: f.at.y, z: f.at.z },
				radius: f.radius ?? 0,
				channels: f.channels,
				life: f.life ?? 0,
				echo: f.echo ?? []
			}
		};
	});
}

const byId = ({ id: a }: Occurrence, { id: b }: Occurrence): number =>
	a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
/** One of them and how strong it is, worked out once for all it is held up against. */
interface Held<T extends Occurrence = Occurrence> {
	readonly o: T;
	readonly strong: number;
}
const held = <T extends Occurrence>(o: T): Held<T> => ({
	o,
	strong: Math.max(0, ...Object.values(o.cue.channels).map((p) => p.strength))
});
/** What is kept first: what can hurt, then the stronger. */
const matters = (a: Held, b: Held): number =>
	Number(b.o.danger) - Number(a.o.danger) || b.strong - a.strong;
/** ...then the newer, then the lower id. */
const newest = (a: Held, b: Held): number =>
	matters(a, b) || b.o.onset - a.o.onset || byId(a.o, b.o);
/**
 * ...but of two patches alike, the one there longest: were it the newer, an emitter put out
 * by another would be back next tick as the newest of all, and so on round for ever.
 */
const oldest = (a: Held, b: Held): number => matters(a, b) || byId(a.o, b.o);

/** The `room` of `all` to keep, by id; the rest are counted in `dropped`. */
function kept<T extends Occurrence>(
	all: readonly T[],
	room: number,
	order: (a: Held, b: Held) => number,
	dropped: Partial<Record<Source, number>>
): readonly T[] {
	if (all.length <= room) return [...all].sort(byId);
	const ranked = all
		.map(held)
		.sort(order)
		.map(({ o }) => o);
	for (const { source } of ranked.slice(room)) dropped[source] = (dropped[source] ?? 0) + 1;
	return ranked.slice(0, room).sort(byId);
}

/** How much of `p` is still to see at `tick`: 1 as it is reported, down to 0 when it is gone. */
export const leftOf = ({ renewed, cue }: Patch, tick: number): number =>
	Math.max(0, 1 - (tick - renewed) / (cue.life + 1));

/** Something but a thing to look at: it went off, and is worth telling though nothing of it can be kept. */
const wentOff = ({ cue }: Occurrence) => CHANNELS.some((c) => c !== 'sight' && cue.channels[c]);

/** `was` a tick on, with what was reported in it. */
export function sealTick(was: ColonyRun, facts: readonly Fact[]): ColonyRun {
	const tick = was.tick + 1;
	const dropped = { ...was.dropped };
	const reported = [...was.waiting, ...occurrencesOf(facts, tick)];
	const pending = kept(reported, LIMITS.pending, newest, dropped);
	const about = new Map<string, Patch>();
	for (const p of was.patches) if (leftOf(p, tick) > 0) about.set(p.key, p);
	const fresh: Occurrence[] = [];
	for (const o of pending) {
		if (o.onset > tick) continue;
		const patch = about.get(o.key);
		// Still there: the same episode, a while longer, where it always was. Nothing new happened.
		if (patch) about.set(o.key, { ...patch, renewed: tick });
		else {
			fresh.push(o);
			if (o.cue.life > 0) about.set(o.key, { ...o, renewed: tick });
		}
	}
	const patches = kept([...about.values()], LIMITS.patches, oldest, dropped);
	const stays = new Set(patches.map((p) => p.key));
	return {
		tick,
		sealed: fresh.filter((o) => !o.cue.life || stays.has(o.key) || wentOff(o)),
		waiting: pending.filter((o) => o.onset > tick),
		patches,
		dropped
	};
}
