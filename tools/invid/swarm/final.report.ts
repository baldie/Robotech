/**
 * What the final run (./final) came to: the frozen verdicts (./protocol.judge) on whole
 * towns, and beside them what they do not judge. Everything here is counted from the
 * files of the run; nothing is played.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { begunIn, encountersIn, fileOf, readUnit, type Played, type Unit } from './final';
import { writeWhole } from './optimize.checkpoint';
import {
	casesOf,
	CONTRASTS,
	KINDS,
	NUMBERS,
	siteOf,
	townNames,
	type Arm,
	type Case,
	type ContrastName
} from './protocol';
import {
	estimate,
	judge,
	parity,
	promotes,
	utility,
	type Estimate,
	type Verdict
} from './protocol.judge';
import type { Encounter, Measures } from './protocol.reduce';

const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;
/** What of a run the report goes by: all of it but its events. */
type Slim = Omit<Played, 'encounter'> & { readonly c: Case; readonly set: Unit['set'] };

const tidy = (v: unknown): unknown =>
	JSON.parse(
		JSON.stringify(v, (_, x) =>
			typeof x === 'number' && !Number.isInteger(x)
				? Number.isFinite(x)
					? Math.round(x * 1e4) / 1e4
					: null
				: x
		)
	);

/** What is told of a run beside its verdict, each by the Scout or the encounter. */
const TOLD: Readonly<Record<string, (r: Slim) => number | null>> = {
	utility: (r) => utility(r.row!.measures!),
	// Each Scout.
	many: (r) => r.row!.measures!.many,
	productive: (r) => r.row!.measures!.terms.productive,
	casualtiesAScout: (r) => r.row!.measures!.casualties / r.row!.measures!.scouts,
	/** Of its time alive, the share with nothing to go by: interest lost, or never had. */
	unaware: (r) => r.row!.agents!.unawareMs / Math.max(1, r.row!.measures!.liveMs),
	jammed: (r) => r.row!.measures!.jammed,
	// The group.
	firstS: (r) => r.row!.measures!.firstMs / 1000,
	routes: (r) => r.row!.measures!.routes,
	spread: (r) => r.row!.measures!.spread,
	goalsAtOnce: (r) => r.row!.agents!.goalsAtOnce,
	mostOnOne: (r) => r.row!.agents!.mostOnOne,
	drawn: (r) => r.row!.measures!.drawn,
	recoveryS: (r) =>
		r.row!.measures!.recoveryMs === null ? null : r.row!.measures!.recoveryMs / 1000,
	escaped: (r) => Number(r.row!.measures!.escaped),
	// A player on their own.
	hits: (r) => r.row!.truth!.hits,
	attempts: (r) => r.row!.measures!.attempts,
	ordered: (r) => r.row!.measures!.ordered,
	ordersReceived: (r) => r.row!.agents!.orders.received
};
/** The kinds each is told of; the rest of them say nothing of it. */
const ONLY: Readonly<Record<string, readonly Case['role'][]>> = {
	utility: ['contact'],
	drawn: ['decoy'],
	recoveryS: ['decoy'],
	escaped: ['escape']
};

export function report(dir: string, units: readonly Unit[]) {
	const begun = begunIn(dir);
	const cases = new Map(units.flatMap((u) => u.asks.map((a) => [a.c.id, a.c] as const)));
	const slim: Slim[] = [];
	const out = new Set<string>();
	let ms = 0;
	for (const u of units) {
		const f = readUnit(dir, u);
		if (!f) continue;
		ms += f.ms;
		if (!f.site) out.add(siteOf(u.asks[0]!.c));
		for (const { encounter: _e, ...r } of f.runs) {
			void _e;
			slim.push({ ...r, c: cases.get(r.case)!, set: u.set });
		}
	}

	// Whole towns alone, in order: the first that the time ran out on ends it. One that failed is whole, and counts as missing.
	const names = townNames('final');
	const ofTown = (t: string) => units.filter((u) => u.town === t && u.set === 'judged');
	const whole = names.map(
		(t) => !!ofTown(t).length && ofTown(t).every((u) => existsSync(fileOf(dir, u)))
	);
	const towns = names.slice(0, whole.includes(false) ? whole.indexOf(false) : names.length);
	const inTowns = (r: Slim) => towns.includes(r.c.town);

	/** The encounters of `arm` with so many leaders, off the files again: they are too many to hold at once. */
	const encountersOf = (arm: Arm, leaders: 0 | 1, sets = ['judged', 'stress']): Encounter[] =>
		units
			.filter((u) => sets.includes(u.set) && towns.includes(u.town))
			.filter((u) => u.asks.some((a) => a.arm === arm && a.c.leaders === leaders))
			.flatMap((u) => readUnit(dir, u)?.runs ?? [])
			.flatMap((r) => (r.arm === arm && r.encounter ? [r.encounter] : []));
	const verdict = (name: ContrastName): Verdict => {
		const { control, treatment } = CONTRASTS[name];
		const both = [
			...encountersOf(control.arm, control.leaders),
			...encountersOf(treatment.arm, treatment.leaders)
		];
		const v = judge(name, 'final', both, out);
		// All of what is wrong would be a book: how many, and the first of them.
		return {
			...v,
			why: v.why.length > 6 ? [...v.why.slice(0, 6), `${v.why.length} in all`] : v.why
		};
	};
	const names_ = Object.keys(CONTRASTS) as ContrastName[];
	const verdicts = Object.fromEntries(names_.map((n) => [n, verdict(n)])) as Record<
		ContrastName,
		Verdict
	>;

	// ---- Pairs, for what is not judged ----

	const good = slim.filter((r) => r.outcome === 'played' && r.row?.measures && inTowns(r));
	const keyOf = (r: Pick<Slim, 'arm' | 'set'>, c: Case) =>
		`${r.set === 'stress' ? 'judged' : r.set} ${r.arm} ${c.town}/${c.kind}/${c.total}l${c.leaders}`;
	const at = new Map(good.map((r) => [keyOf(r, r.c), r]));
	const find = (arm: Arm, c: Case, set: Unit['set'] = 'judged') => at.get(keyOf({ arm, set }, c));
	interface Two {
		readonly was: Slim;
		readonly now: Slim;
	}
	const contrasted = (name: ContrastName): Two[] => {
		const { control, treatment } = CONTRASTS[name];
		return good
			.filter((r) => ['judged', 'stress'].includes(r.set))
			.filter((r) => r.arm === treatment.arm && r.c.leaders === treatment.leaders)
			.filter(
				(r) =>
					(CONTRASTS[name].totals as readonly number[]).includes(r.c.total) || r.set === 'stress'
			)
			.flatMap((now) => {
				const was = find(control.arm, { ...now.c, leaders: control.leaders });
				return was ? [{ was, now }] : [];
			});
	};
	/** Treatment less control by town, each size counting the same: the scorecard's own way (./protocol.judge). */
	const by = (pairs: readonly Two[], f: (r: Slim) => number | null): Estimate | null => {
		const got = pairs.flatMap(({ was, now }) => {
			const [a, b] = [f(was), f(now)];
			return a === null || b === null ? [] : [{ c: now.c, d: b - a }];
		});
		// Nothing to compare is no difference of 0.
		if (!got.length) return null;
		return estimate(
			towns.flatMap((t) => {
				const own = got.filter((p) => p.c.town === t);
				const sizes = [...new Set(own.map((p) => p.c.total))];
				return own.length
					? [mean(sizes.map((n) => mean(own.filter((p) => p.c.total === n).map((p) => p.d))))]
					: [];
			})
		);
	};
	const toldFor = (name: string, r: Slim) => {
		const only = ONLY[name];
		return only ? only.includes(r.c.role) : r.c.role !== 'negative';
	};
	const judgedOnly = (p: Two) => p.now.set === 'judged';
	const differences = Object.fromEntries(
		names_.map((n) => {
			const pairs = contrasted(n).filter(judgedOnly);
			return [
				n,
				Object.fromEntries(
					Object.entries(TOLD).map(([k, f]) => [
						k,
						by(
							pairs.filter((p) => toldFor(k, p.now)),
							f
						)
					])
				)
			];
		})
	);

	// ---- With how many of them ----

	const sizesOf = (n: ContrastName) => [...CONTRASTS[n].totals, ...CONTRASTS[n].stress];
	const population = Object.fromEntries(
		names_.map((n) => {
			const pairs = contrasted(n);
			const rows = sizesOf(n).map((total) => {
				const own = pairs.filter((p) => p.now.c.total === total);
				const c = own.filter((p) => p.now.c.role === 'contact');
				return {
					total,
					scouts: total - CONTRASTS[n].treatment.leaders,
					...(total > 16 ? { simulationOnly: true } : {}),
					pairs: own.length,
					otherRuns: own.filter((p) => p.was.row!.digest !== p.now.row!.digest).length,
					gain: by(c, TOLD.utility!),
					control: c.length ? mean(c.map((p) => TOLD.utility!(p.was)!)) : null,
					escaped: by(
						own.filter((p) => p.now.c.role === 'escape'),
						TOLD.escaped!
					),
					drawn: by(
						own.filter((p) => p.now.c.role === 'decoy'),
						TOLD.drawn!
					)
				};
			});
			// How much the gain moves for each doubling of the crowd, a line through each town's own sizes.
			const slope = estimate(
				towns.flatMap((t) => {
					const pts = CONTRASTS[n].totals.flatMap((total) => {
						const c = pairs.filter(
							(p) => p.now.c.town === t && p.now.c.total === total && p.now.c.role === 'contact'
						);
						if (!c.length) return [];
						const d = mean(c.map((p) => TOLD.utility!(p.now)! - TOLD.utility!(p.was)!));
						return [{ x: Math.log2(total), d }];
					});
					if (pts.length < 3) return [];
					const [mx, md] = [mean(pts.map((p) => p.x)), mean(pts.map((p) => p.d))];
					const xx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
					return [pts.reduce((s, p) => s + (p.x - mx) * (p.d - md), 0) / xx];
				})
			);
			return [n, { rows, slope }];
		})
	);

	// ---- By arm ----

	const armsMean = (list: readonly Slim[]) =>
		Object.fromEntries(
			Object.entries(TOLD).flatMap(([k, f]) => {
				const got = list.filter((r) => toldFor(k, r)).flatMap((r) => f(r) ?? []);
				return got.length ? [[k, mean(got)]] : [];
			})
		);
	const arms = Object.fromEntries(
		(
			[
				['shipped', 0],
				['A', 0],
				['B', 0],
				['shipped', 1],
				['B', 1],
				['C', 1]
			] as const
		).map(([arm, leaders]) => {
			const own = good.filter(
				(r) => r.set === 'judged' && r.arm === arm && r.c.leaders === leaders
			);
			const kinds = Object.fromEntries(
				Object.keys(KINDS).map((k) => [k, armsMean(own.filter((r) => r.c.kind === k))])
			);
			return [`${arm} l${leaders}`, { runs: own.length, all: armsMean(own), kinds }];
		})
	);

	// ---- The worst ----

	const worst = Object.fromEntries(
		(['overall', 'neighbors', 'orders', 'directed'] as const).map((n) => {
			const pairs = contrasted(n)
				.filter((p) => p.now.c.role === 'contact')
				.map(({ was, now }) => ({
					...{ case: now.c.id, control: was.arm, treatment: now.arm },
					...{ was: TOLD.utility!(was)!, now: TOLD.utility!(now)! },
					by: TOLD.utility!(now)! - TOLD.utility!(was)!
				}))
				.sort((a, b) => a.by - b.by);
			const chances = contrasted(n).flatMap(({ was, now }) => {
				const chance = (m: Measures) =>
					now.c.role === 'decoy' ? m.drawn >= NUMBERS.drawn : m.escaped;
				if (!['escape', 'decoy'].includes(now.c.role)) return [];
				const [a, b] = [chance(was.row!.measures!), chance(now.row!.measures!)];
				return a === b ? [] : [{ case: now.c.id, chance: a ? 'lost' : 'gained' }];
			});
			const inTown = towns.map((t) => {
				const own = pairs.filter((p) => p.case.startsWith(t));
				return { town: t, gain: own.length ? mean(own.map((p) => p.by)) : null };
			});
			return [
				n,
				{ pairs: pairs.slice(0, 5), best: pairs.slice(-5).reverse(), towns: inTown, chances }
			];
		})
	);

	// ---- A cue they all have, and what goes from one to the next ----

	const cues = Object.fromEntries(
		(['shipped', 'A', 'B'] as const).map((arm) => {
			const tell = (set: Unit['set'], total: number) => {
				const own = good.filter(
					(r) => r.set === set && r.arm === arm && !r.c.leaders && r.c.total === total
				);
				const pulse = own.filter((r) => r.c.kind === 'cascade' && r.row!.spread);
				const lure = own.filter((r) => r.c.kind === 'decoy');
				const share = (how: string) =>
					mean(
						pulse.map((r) => r.row!.spread!.stirred.filter((s) => s.by === how).length / r.c.total)
					);
				return {
					total,
					towns: pulse.length,
					stirredByPulse: share('pulse'),
					stirredBySight: share('sight'),
					stirredByOthers: share('others'),
					contact: mean(pulse.map((r) => r.row!.measures!.many)),
					drawnByCell: lure.length ? mean(lure.map((r) => r.row!.measures!.drawn)) : null
				};
			};
			const totals = CONTRASTS.overall.totals.filter((n) => good.some((r) => r.c.total === n));
			return [
				arm,
				{
					oneAloneOrCracked: totals.map((n) => tell('judged', n)),
					allAtOnceOrSealed: totals.map((n) => tell('twin', n))
				}
			];
		})
	);

	// ---- The Soldier lost ----

	const lost = good.filter((r) => r.set === 'loss');
	const against = (arm: Arm) => {
		const pairs = lost.flatMap((now) => {
			const was = find(arm, now.c);
			return was ? [{ was, now }] : [];
		});
		return {
			pairs: pairs.length,
			...Object.fromEntries(
				['utility', 'firstS', 'many', 'jammed', 'escaped', 'drawn', 'hits', 'unaware'].map((k) => [
					k,
					by(
						pairs.filter((p) => toldFor(k, p.now)),
						TOLD[k]!
					)
				])
			)
		};
	};

	// ---- Counts ----

	const played = (f: (r: Slim) => boolean) => slim.filter(f).length;
	const [first] = towns;
	const paired = first
		? parity(
				casesOf(
					'final',
					[first],
					[3, 16].map((total) => ({ total, leaders: 0 as const }))
				),
				[
					...encountersOf('B', 0, ['judged']).filter((e) => e.case.startsWith(first)),
					...encountersOf('C', 0, ['parity'])
				]
			)
		: [];
	const alone = casesOf('final', towns, [{ total: 1, leaders: 0 }]);
	const result = tidy({
		...begun,
		begun: new Date(begun.at).toISOString(),
		coverage: {
			...{ towns, planned: encountersIn(units), units: units.length },
			unitsDone: units.filter((u) => existsSync(fileOf(dir, u))).length,
			asked: slim.length,
			how: { played: played((r) => r.how === 'played'), proved: played((r) => r.how === 'proved') },
			outcomes: {
				played: played((r) => r.outcome === 'played'),
				failed: played((r) => r.outcome === 'failed'),
				noRoom: played((r) => r.outcome === 'room'),
				timeouts: played((r) => r.row !== null && !r.row.measures && !r.row.faults.length)
			},
			bySet: Object.fromEntries(
				[...new Set(units.map((u) => u.set))].map((s) => [s, played((r) => r.set === s)])
			),
			impossible: [...out],
			cpuMinutes: ms / 60_000,
			failures: slim
				.filter((r) => r.outcome === 'failed' || r.row?.faults.length)
				.map((r) => ({
					case: r.case,
					set: r.set,
					arm: r.arm,
					outcome: r.outcome,
					why: r.why.slice(0, 2)
				}))
				.slice(0, 60)
		},
		verdicts,
		promotes: promotes(verdicts.overall, verdicts.neighbors, verdicts.directed),
		parity: {
			cIsNotB: paired,
			aIsNotB: parity(alone, [
				...encountersOf('A', 0, ['judged']),
				...encountersOf('B', 0, ['judged'])
			])
		},
		...{ population, differences, arms, worst, cues },
		loss: { runs: lost.length, lessLiving: against('C'), lessMuted: against('B') }
	});
	writeWhole(join(dir, 'results.json'), `${JSON.stringify(result, null, '\t')}\n`);
	for (const [n, v] of Object.entries(verdicts))
		console.log(
			`${n}: ${v.outcome}, ${v.gain.mean.toFixed(4)} (${v.gain.low.toFixed(4)} to ${v.gain.high.toFixed(4)}); ${v.why[0] ?? ''}`
		);
}
