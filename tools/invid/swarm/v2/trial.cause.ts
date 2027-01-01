/**
 * What may be put down to one Scout having seen another (#4063), and what may not.
 *
 * `causesOf` takes each stretch a Scout spent on something and says whose doing it was. A
 * Soldier's word, a flank it sent them round by and a thing they all sensed at once are each a
 * cause of their own, and however much they look like a swarm they are none of the swarm's.
 *
 * `chainOf` asks harder: it plays a chain of three with its cue and without, with the others in view
 * and not, and with the last link hidden, six runs that begin as one. A Scout did something
 * because it saw another only if the cue moved it, it never had the cue, the one it saw had
 * been moved first, and with its neighbors out of its view it is not moved by then. Plants
 * already booked, bodies in the way and all else that passes between them unseen are still
 * there in the blind runs, so what they do shows up as `another way`. Only the first tick that
 * differs is judged: after it the two runs are two different days, and anything may follow.
 */
import { STEP_MS } from '../../../../src/core/loop';
import { NUMBERS, type Case } from './scorecard.plan';
import { only, spellsOf, type Sample, type Spell } from './scorecard.reduce';
import type { Fixture } from './trial.lay';
import type { Asked, Weights } from './trial.play';
import { tell, type Told } from './trial.tell';

// ---- Whose doing ----

export const CAUSES = [
	/** Sent, and round by one side of the place: half of them go each way because they were told to. */
	'commanded flank',
	'commanded',
	/** Sensed first-hand by two or more within a second: they turn alike, and none of them because of another. */
	'common cause',
	'own senses',
	/** It noticed after one it saw, and does not with its neighbors out of its view. */
	'passed on',
	/** The same, with nothing to hold it against, or it noticed without seeing them too. */
	'unproven',
	/** With a player there and nothing staged that accounts for it: they were seen, felt or heard, or threw something. */
	'the player',
	/** Nothing that reached it accounts for it. */
	'unfounded'
] as const;
export type CauseName = (typeof CAUSES)[number];
export interface Episode {
	readonly id: number;
	readonly from: number;
	readonly to: number;
	readonly cause: CauseName;
	readonly cue: number | null;
}

const AT_ONCE = 1000;
/** `told`'s Scouts' own time, and their spells of noticing by ./scorecard.reduce's own rule. */
function livesOf({ encounter }: Told) {
	const scouts = encounter.roster.filter((r) => r.role === 'scout').map((r) => r.id);
	const samples = new Map<number, Sample[]>(scouts.map((id) => [id, []]));
	for (const s of only(encounter.events, 'sample')) samples.get(s.id)?.push(s);
	return { samples, spells: spellsOf(samples, encounter.events) };
}

/** Each stretch of a Scout's under orders or noticing something, and whose doing it was. `muted`: the same case with its neighbors out of its view. */
export function causesOf(told: Told, muted?: Told): Episode[] {
	const { samples, spells } = livesOf(told);
	const without = muted ? livesOf(muted).spells : null;
	const exposed = only(told.encounter.events, 'exposure');
	const first = (id: number, cue: number) => exposed.find((v) => v.id === id && v.cue === cue)?.t;
	const causeOf = (p: Spell): CauseName => {
		if (p.cause === null) return told.provenance.player ? 'the player' : 'unfounded';
		if (p.cause === 'order') return 'commanded';
		if (p.cause === 'social') {
			const anyway = without?.some((q) => q.id === p.id && q.cause !== null && q.to >= p.from);
			return without && !anyway ? 'passed on' : 'unproven';
		}
		const mine = first(p.id, p.cue!);
		const others = [...samples.keys()].filter((id) => {
			const t = id === p.id ? undefined : first(id, p.cue!);
			return t !== undefined && mine !== undefined && Math.abs(t - mine) <= AT_ONCE;
		});
		return others.length ? 'common cause' : 'own senses';
	};
	const out: Episode[] = spells.map((p) => ({
		...{ id: p.id, from: p.from, to: p.to, cause: causeOf(p), cue: p.cue }
	}));
	for (const [id, own] of samples) {
		let on: { -readonly [K in keyof Episode]: Episode[K] } | null = null;
		for (const s of own) {
			if (s.act !== 'called') on = null;
			else if (on) on.to = s.t + s.ms;
			else {
				const cause = told.provenance.via.includes(id) ? 'commanded flank' : 'commanded';
				out.push((on = { id, from: s.t, to: s.t + s.ms, cause, cue: null }));
			}
		}
	}
	return out.sort((a, b) => a.from - b.from || a.id - b.id);
}

/**
 * Whether anything in `episodes` could be the swarm's own doing. Only word passed on is, and
 * that only while the broken chain holds (`ChainReport.leaked`), which one run cannot say: so
 * this is `candidate` at the most, never a finding.
 */
export const emergentIn = (episodes: readonly Episode[]): 'candidate' | 'none' =>
	episodes.some((e) => e.cause === 'passed on') ? 'candidate' : 'none';

export const countsOf = (
	episodes: readonly Episode[]
): Readonly<Partial<Record<CauseName, number>>> =>
	Object.fromEntries(
		CAUSES.flatMap((c) => {
			const n = episodes.filter((e) => e.cause === c).length;
			return n ? [[c, n] as const] : [];
		})
	);

// ---- A chain ----

/** What came of one link: whether the second of it was moved by the first. */
export type LinkOutcome =
	/** The one it was to see was not moved by the cue itself: there was nothing to pass on. */
	| 'nothing to see'
	/** It never had the other moving in its view from then on. */
	| 'never in view'
	/** It had the cue by its own senses first. */
	| 'direct'
	| 'unmoved'
	/** Moved, and moved as well with its neighbors out of its view: a plant booked, a body in the way. */
	| 'another way'
	| 'by sight';
export interface Link {
	readonly from: number;
	readonly to: number;
	readonly outcome: LinkOutcome;
	/** A fair trial: there was something to see, it was in view, and it had it no other way. */
	readonly eligible: boolean;
	/** From when the first was moved to when the second was, ms. */
	readonly afterMs: number | null;
	/** ...within what the scorecard calls an answer (`NUMBERS.link.lateMs`). */
	readonly soon: boolean;
	/** It took notice as well (a spell of ./scorecard.reduce put down to the first), and did not only walk another way. */
	readonly noticed: boolean;
}
export interface ChainReport {
	readonly case: string;
	readonly before: string;
	readonly links: readonly Link[];
	/** The last of them was moved as soon, or at all where it otherwise was not, with its link hidden. Then nothing of the chain is shown. */
	readonly leaked: boolean;
	/** From the first to the second to the third, each by sight and in that order. */
	readonly whole: boolean;
}

/** The first tick on which `id` is anywhere else in `a` than in `b`; null if it never is. */
export function partsAt(a: Told, b: Told, id: number): number | null {
	const n = a.encounter.roster.length;
	const [p, q] = [a.tracks.poses, b.tracks.poses];
	for (let k = (id - 1) * 3; k < Math.min(p.length, q.length); k += n * 3)
		if (p[k] !== q[k] || p[k + 1] !== q[k + 1] || p[k + 2] !== q[k + 2])
			return Math.floor(k / (n * 3));
	return null;
}

/** The six runs of a chain, by name. */
export const CHAIN_RUNS = {
	cue: {},
	still: { still: true },
	mutedCue: { arm: 'socialMuted' },
	mutedStill: { arm: 'socialMuted', still: true },
	cutCue: { cut: true },
	cutStill: { cut: true, still: true }
} as const satisfies Record<string, { arm?: Asked['arm']; still?: true; cut?: true }>;
export type ChainRuns = Readonly<Record<keyof typeof CHAIN_RUNS, Told>>;

/** What `runs` of a chain `ids` show, a link at a time. */
export function linksOf(id: string, ids: readonly number[], runs: ChainRuns): ChainReport {
	const { cue, still, mutedCue, mutedStill, cutCue, cutStill } = runs;
	const spells = livesOf(cue).spells;
	const last = ids.length - 2;
	const cutAt = partsAt(cutCue, cutStill, ids.at(-1)!);
	const links = ids.slice(1).map((to, k): Link => {
		const from = ids[k]!;
		const [first, own] = [partsAt(cue, still, from), partsAt(cue, still, to)];
		const direct = cue.tracks.direct.get(to) ?? Infinity;
		const seen = (cue.tracks.saw.get(`${to} ${from}`) ?? []).find(
			(t) => first !== null && t > first
		);
		const noticed = spells.some((p) => p.id === to && p.cause === 'social' && p.saw === from);
		const outcome = ((): LinkOutcome => {
			if (first === null) return 'nothing to see';
			if (direct <= (own ?? Infinity) && direct !== Infinity) return 'direct';
			// Moved before it had seen anything of that, or as soon without seeing it, it was moved by something else.
			// What it sees as a step begins it can go by in that same step.
			const blind = [partsAt(mutedCue, mutedStill, to), ...(k === last ? [cutAt] : [])];
			if (own !== null && ((seen ?? Infinity) > own || blind.some((t) => t !== null && t <= own)))
				return 'another way';
			if (seen === undefined) return 'never in view';
			return own === null ? 'unmoved' : 'by sight';
		})();
		const afterMs = own === null || first === null ? null : (own - first) * STEP_MS;
		return {
			...{ from, to, outcome, noticed },
			eligible: outcome === 'unmoved' || outcome === 'by sight',
			afterMs: afterMs === null ? null : Math.round(afterMs),
			soon: outcome === 'by sight' && afterMs! <= NUMBERS.link.lateMs
		};
	});
	const end = partsAt(cue, still, ids.at(-1)!);
	const leaked = cutAt !== null && cutAt <= (end ?? Infinity);
	return {
		...{ case: id, before: cue.encounter.before, links, leaked },
		whole: !leaked && links.every((l) => l.outcome === 'by sight')
	};
}

/** `c`, a `relay` staged as `linked`, by its six runs. `cut` is the fixture of its broken twin. */
export function chainOf(
	c: Case,
	{ linked, cut }: { readonly linked: Fixture; readonly cut: Fixture },
	town: number,
	artifact?: Weights,
	ticks?: number
): { readonly report: ChainReport; readonly runs: ChainRuns } {
	const own = { ...(artifact ? { artifact } : {}), ...(ticks ? { ticks } : {}) };
	const runs = Object.fromEntries(
		Object.entries(CHAIN_RUNS).map(([name, how]) => {
			const {
				arm = 'candidate',
				still,
				cut: hides
			} = how as {
				arm?: Asked['arm'];
				still?: true;
				cut?: true;
			};
			const asked: Asked = { arm, ...own, ...(still ? { still } : {}) };
			return [name, tell(c, hides ? cut : linked, town, asked)];
		})
	) as unknown as ChainRuns;
	const begun = new Set(Object.values(runs).map((r) => r.encounter.before));
	if (begun.size > 1) throw new Error(`${c.id}: its six runs did not begin alike`);
	return { report: linksOf(c.id, linked.staging.chain!, runs), runs };
}
