/**
 * Pure analysis, readiness gate, intervals, effect sizes, false alarms, size trends,
 * 2x2 social x command factorial, contradiction discovery, and report assembly for the
 * v2 colony evaluation (#4069; ../colony-v2.md §§6-10).
 *
 * Nothing here touches the filesystem, spawns workers, or opens any town seed.
 */
import {
	ARMS,
	AXES,
	BARS,
	CONTRASTS,
	KIND_NAMES,
	planOf,
	type Arm,
	type Axis,
	type Case,
	type ContrastName,
	type KindName,
	type Split
} from './scorecard.plan';
import {
	cardOf,
	claims,
	judge,
	parity,
	sidesOf,
	type Outcome,
	type Range,
	type Stagings,
	type Verdict
} from './scorecard.judge';
import {
	lockHash,
	manifestFaults,
	PINS,
	SHUT,
	type Manifest,
	type Pin,
	type Shut
} from './scorecard.manifest';
import {
	isNoticing,
	only,
	reduce,
	type Encounter,
	type Guard,
	type HardFail
} from './scorecard.reduce';
import { CAUSES, type CauseName, type ChainReport } from './trial.cause';
import { reportOf, type Row } from './trial.report';
import { scriptHash } from './trial.scripts';

// ---- Readiness gate ----

export interface ValidationSummary {
	readonly lock: string;
	readonly key: string | null;
	readonly artifact: string | null;
	readonly outcome: Outcome;
	readonly better: boolean;
	readonly learned: boolean;
	readonly why: readonly string[];
}

export interface RehearsalSplitSummary {
	readonly split: Shut;
	readonly planned: number;
	readonly staged: number;
	readonly played: number;
	readonly stageFaults: readonly string[];
	readonly broken: readonly string[];
	readonly hard: readonly string[];
	readonly strays: readonly string[];
}

export interface Readiness {
	/** True only when a qualified, validated artifact is picked, the lock holds, and scripts are clean. */
	readonly ready: boolean;
	readonly protectedSealed: boolean;
	readonly qualifiedArtifact: string | null;
	readonly lockHash: string;
	readonly reasons: readonly string[];
}

/**
 * Frozen readiness check (#4069): protected splits (`final` and `reserve`) stay sealed unless
 * the locked manifest names a valid `picked` artifact, validation passed (`overall` positive,
 * `better === true`), every code/tool/script pin holds, and split scripts were rehearsed cleanly.
 */
export function readinessOf(input: {
	readonly manifest: Manifest;
	readonly validation?: ValidationSummary | null;
	readonly pins?: Readonly<Record<Pin, string>>;
	readonly rehearsed?: Readonly<Partial<Record<Shut, RehearsalSplitSummary>>>;
}): Readiness {
	const { manifest, validation, pins, rehearsed } = input;
	const reasons: string[] = [];
	const hash = lockHash(manifest);

	for (const fault of manifestFaults(manifest, 'picked')) reasons.push(`manifest: ${fault}`);

	if (!validation) {
		reasons.push('validation: no validation verdict recorded');
	} else {
		if (validation.lock !== hash)
			reasons.push(`validation: lock ${validation.lock} does not match manifest ${hash}`);
		if (validation.outcome !== 'positive' || !validation.better)
			reasons.push(
				`validation: overall verdict is ${validation.outcome} (better=${validation.better}, learned=${validation.learned})`
			);
		if (!validation.artifact) reasons.push('validation: no artifact was exported');
		else if (manifest.artifact && validation.artifact !== manifest.artifact)
			reasons.push('validation: exported artifact differs from manifest');
	}

	if (pins) {
		for (const p of PINS) {
			if (manifest.pins[p] !== pins[p]) reasons.push(`lock pin drifted: ${p}`);
		}
		for (const split of SHUT) {
			for (const kind of KIND_NAMES) {
				const [id, script] = scriptHash(kind, split);
				if (manifest.scripts[id] !== script) reasons.push(`script pin drifted: ${id}`);
			}
		}
	}

	if (rehearsed) {
		for (const split of ['final', 'reserve'] as const) {
			const r = rehearsed[split];
			if (!r || r.played === 0) reasons.push(`rehearsal: ${split} scripts not yet played`);
			else if (r.hard.length || r.broken.length)
				reasons.push(
					`rehearsal: ${split} scripts had ${r.hard.length} hard and ${r.broken.length} broken faults`
				);
		}
	}

	const ready = reasons.length === 0;
	return {
		ready,
		protectedSealed: !ready,
		qualifiedArtifact: ready ? manifest.artifact : null,
		lockHash: hash,
		reasons
	};
}

// ---- Math helpers ----

const round = (n: number, places = 4) => {
	const k = 10 ** places;
	return Math.round(n * k) / k;
};
const mean = (list: readonly number[]) =>
	list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;

function sampleSd(list: readonly number[]): number {
	if (list.length < 2) return 0;
	const m = mean(list);
	const ss = list.reduce((s, x) => s + (x - m) ** 2, 0);
	return Math.sqrt(ss / (list.length - 1));
}

export interface EffectStats {
	readonly control: number;
	readonly treatment: number;
	readonly mean: number;
	readonly low: number;
	readonly high: number;
	readonly towns: number;
	readonly sd: number;
	/** Paired standardized effect size (mean / sd), null when sd is 0. */
	readonly dz: number | null;
	readonly minTown: { readonly town: string; readonly delta: number } | null;
	readonly maxTown: { readonly town: string; readonly delta: number } | null;
}

export function effectOf(
	control: number,
	treatment: number,
	delta: Range,
	perTown: ReadonlyMap<string, number>
): EffectStats {
	const entries = [...perTown].sort(([a], [b]) => (a < b ? -1 : 1));
	const values = entries.map(([, d]) => d);
	const sd = sampleSd(values);
	const dz = sd > 1e-12 ? round(delta.mean / sd, 3) : null;
	const sorted = [...entries].sort(([, a], [, b]) => a - b);
	return {
		control: round(control),
		treatment: round(treatment),
		mean: round(delta.mean),
		low: round(delta.low),
		high: round(delta.high),
		towns: delta.towns,
		sd: round(sd),
		dz,
		minTown: sorted[0] ? { town: sorted[0][0], delta: round(sorted[0][1]) } : null,
		maxTown: sorted.at(-1) ? { town: sorted.at(-1)![0], delta: round(sorted.at(-1)![1]) } : null
	};
}

/** OLS slope of `mean` per doubling of population (`log2(total)`). Null with fewer than 2 sizes. */
export function slopeOf(
	points: readonly { readonly total: number; readonly mean: number }[]
): number | null {
	if (points.length < 2) return null;
	const xs = points.map((p) => Math.log2(p.total));
	const ys = points.map((p) => p.mean);
	const mx = mean(xs);
	const my = mean(ys);
	const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0);
	const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
	return den > 1e-12 ? round(num / den) : null;
}

// ---- Contrasts with town-level effect sizes ----

export interface ContrastSummary {
	readonly contrast: ContrastName;
	readonly asks: string;
	readonly controlArm: Arm;
	readonly treatmentArm: Arm;
	readonly outcome: Outcome;
	readonly cause: boolean;
	readonly whyCount: number;
	readonly why: readonly string[];
	readonly planned: number;
	readonly missing: number;
	readonly composite: EffectStats | null;
	readonly axes: Readonly<Partial<Record<Axis, EffectStats>>>;
	readonly guards: Readonly<Partial<Record<keyof Guard, EffectStats>>>;
	readonly sizes: readonly {
		readonly total: number;
		readonly mean: number;
		readonly low: number;
		readonly high: number;
		readonly towns: number;
	}[];
	readonly slopePerDoubling: number | null;
}

function perTownDeltas(
	name: ContrastName,
	split: Split,
	towns: readonly string[],
	stagings: Stagings,
	encounters: readonly Encounter[]
) {
	const contrast = CONTRASTS[name];
	const sides = sidesOf(name, split, towns);
	const was = cardOf(contrast.control, sides.control, stagings, encounters);
	const now = cardOf(contrast.treatment, sides.treatment, stagings, encounters);

	const groupBy = <T>(list: readonly T[], key: (t: T) => string) => {
		const m = new Map<string, T[]>();
		for (const item of list) m.set(key(item), [...(m.get(key(item)) ?? []), item]);
		return m;
	};
	const axisIn = (cells: typeof was.cells, axis: Axis): number | null => {
		const own = cells.filter((c) => planOf(c.kind).axis === axis && c.scored);
		const kinds = [...groupBy(own, (c) => c.kind).values()];
		return kinds.length ? mean(kinds.map((k) => mean(k.map((c) => c.scored!.score)))) : null;
	};
	const compIn = (cells: typeof was.cells) =>
		mean(AXES.map((a) => axisIn(cells, a)).filter((n): n is number => n !== null));
	const guardIn = (cells: typeof was.cells, g: keyof Guard) => {
		const own = cells.filter((c) => c.guard !== null);
		const kinds = [...groupBy(own, (c) => c.kind).values()];
		return kinds.length ? mean(kinds.map((k) => mean(k.map((c) => c.guard![g])))) : 0;
	};

	const deltaMap = (fn: (cells: typeof was.cells) => number) => {
		const a = groupBy(was.cells, (c) => c.town);
		const b = groupBy(now.cells, (c) => c.town);
		const out = new Map<string, number>();
		for (const t of towns) {
			const ac = a.get(t);
			const bc = b.get(t);
			if (ac?.length && bc?.length) out.set(t, fn(bc) - fn(ac));
		}
		return out;
	};

	return {
		composite: deltaMap(compIn),
		axes: Object.fromEntries(AXES.map((a) => [a, deltaMap((c) => axisIn(c, a) ?? 0)])) as Record<
			Axis,
			Map<string, number>
		>,
		guards: Object.fromEntries(
			(Object.keys(BARS.guard) as (keyof Guard)[]).map((g) => [g, deltaMap((c) => guardIn(c, g))])
		) as Record<keyof Guard, Map<string, number>>
	};
}

export function contrastSummary(
	name: ContrastName,
	split: Split,
	towns: readonly string[],
	stagings: Stagings,
	encounters: readonly Encounter[],
	manifest?: Manifest
): { readonly verdict: Verdict; readonly summary: ContrastSummary } {
	const verdict = judge(name, {
		split,
		towns,
		stagings,
		encounters,
		...(manifest ? { manifest } : {})
	});
	const contrast = CONTRASTS[name];
	const maps = perTownDeltas(name, split, towns, stagings, encounters);

	const axes: Partial<Record<Axis, EffectStats>> = {};
	for (const a of AXES) {
		const d = verdict.axes[a];
		if (d) axes[a] = effectOf(d.control, d.treatment, d.delta, maps.axes[a]);
	}
	const guards: Partial<Record<keyof Guard, EffectStats>> = {};
	for (const g of Object.keys(BARS.guard) as (keyof Guard)[]) {
		const d = verdict.guards[g];
		if (d) guards[g] = effectOf(d.control, d.treatment, d.delta, maps.guards[g]);
	}
	const sizes = verdict.sizes.map((s) => ({
		total: s.total,
		mean: round(s.gain.mean),
		low: round(s.gain.low),
		high: round(s.gain.high),
		towns: s.gain.towns
	}));
	const summary: ContrastSummary = {
		contrast: name,
		asks: contrast.asks,
		controlArm: contrast.control,
		treatmentArm: contrast.treatment,
		outcome: verdict.outcome,
		cause: verdict.cause,
		whyCount: verdict.why.length,
		why: verdict.why.slice(0, 20),
		planned: verdict.planned,
		missing: verdict.missing,
		composite: verdict.gain
			? effectOf(verdict.gain.control, verdict.gain.treatment, verdict.gain.delta, maps.composite)
			: null,
		axes,
		guards,
		sizes,
		slopePerDoubling: slopeOf(sizes)
	};
	return { verdict, summary };
}

// ---- False alarms ----

export interface FalseAlarmArm {
	readonly arm: Arm;
	/** Unfounded noticing spells & ms in quiet/hidden control runs (`notice/quiet`, `notice/hidden`, `falseAlarm/quiet`, `watch/quiet`). */
	readonly quietControlRuns: number;
	readonly quietUnfoundedSpells: number;
	readonly quietUnfoundedMs: number;
	/** Mean unfounded rate across all scored cells (0 = none). */
	readonly meanUnfoundedRate: number;
	/** `relay/broken` hidden-link leak rate (mean & max of `parts.leaked`). */
	readonly brokenLinkMean: number;
	readonly brokenLinkMax: number;
	readonly brokenLinkCellsPositive: number;
	/** `relay/muted` false-propagation rate (`parts.without`). */
	readonly mutedRelayMean: number;
	readonly mutedRelayMax: number;
	/** `relay/common` misattributed social rate (`parts.common`). */
	readonly commonCauseMisattributedMean: number;
	/** Unstaged stray senses and hard failures by category. */
	readonly straySenses: number;
	readonly hardByType: Readonly<Partial<Record<HardFail, number>>>;
}

const QUIET_CONTROLS = new Set([
	'notice/quiet',
	'notice/hidden',
	'falseAlarm/quiet',
	'watch/quiet'
]);

export function falseAlarmsOf(
	cases: readonly Case[],
	stagings: Stagings,
	rows: readonly Row[],
	arms: readonly Arm[]
): readonly FalseAlarmArm[] {
	const encounters = rows.map((r) => r.encounter);
	const byKey = new Map(cases.map((c) => [c.id, c]));

	return arms.map((arm) => {
		const ownRows = rows.filter((r) => r.arm === arm && byKey.has(r.case));
		const card = cardOf(arm, cases, stagings, encounters);
		let quietControlRuns = 0;
		let quietUnfoundedSpells = 0;
		let quietUnfoundedMs = 0;
		const hardByType: Partial<Record<HardFail, number>> = {};

		for (const r of ownRows) {
			const c = byKey.get(r.case)!;
			const s = stagings.get(r.case);
			if (!s) continue;
			const got = reduce(c, s, r.encounter);
			for (const ev of only(r.encounter.events, 'fail')) {
				hardByType[ev.what] = (hardByType[ev.what] ?? 0) + 1;
			}
			if (!QUIET_CONTROLS.has(`${c.kind}/${c.variant}`) || !got.facts) continue;
			quietControlRuns++;
			for (const sp of got.facts.spells) {
				if (sp.cause !== null) continue;
				quietUnfoundedSpells++;
				const own = got.facts.samples.get(sp.id) ?? [];
				for (const sm of own) {
					if (isNoticing(sm))
						quietUnfoundedMs += Math.max(
							0,
							Math.min(sp.to, sm.t + sm.ms) - Math.max(sp.from, sm.t)
						);
				}
			}
		}

		const scored = card.cells.filter((c) => c.scored);
		const relays = scored.filter((c) => c.kind === 'relay');
		const leaks = relays.map((c) => c.scored!.parts.leaked ?? 0);
		const withouts = relays.map((c) => c.scored!.parts.without ?? 0);
		const commons = relays.map((c) => c.scored!.parts.common ?? 0);

		return {
			arm,
			quietControlRuns,
			quietUnfoundedSpells,
			quietUnfoundedMs: Math.round(quietUnfoundedMs),
			meanUnfoundedRate: round(mean(scored.map((c) => c.scored!.parts.unfounded ?? 0))),
			brokenLinkMean: round(mean(leaks)),
			brokenLinkMax: round(leaks.length ? Math.max(...leaks) : 0),
			brokenLinkCellsPositive: leaks.filter((n) => n > 0).length,
			mutedRelayMean: round(mean(withouts)),
			mutedRelayMax: round(withouts.length ? Math.max(...withouts) : 0),
			commonCauseMisattributedMean: round(mean(commons)),
			straySenses: ownRows.reduce((n, r) => n + r.provenance.strays.length, 0),
			hardByType
		};
	});
}

// ---- 2x2 factorial + Directed + Reference ----

export interface FactorialRow {
	readonly arm: Arm;
	readonly weights: (typeof ARMS)[Arm]['weights'];
	readonly social: boolean;
	readonly orders: boolean;
	readonly played: number;
	readonly composite: number | null;
	readonly axes: Readonly<Partial<Record<Axis, number>>>;
	readonly guards: Readonly<Partial<Record<keyof Guard, number>>>;
	readonly choices: number;
	readonly bySight: number;
	readonly told: number;
	readonly dropped: number;
	readonly causes: Readonly<Partial<Record<CauseName, number>>>;
	readonly suspects: number;
}

export function factorialOf(
	cases: readonly Case[],
	stagings: Stagings,
	rows: readonly Row[],
	arms: readonly Arm[]
): readonly FactorialRow[] {
	const encounters = rows.map((r) => r.encounter);
	const stagedMap = new Map(
		cases.map(
			(c) => [c.id, { staging: stagings.get(c.id) ?? null, faults: [] as string[] }] as const
		)
	);
	const rep = reportOf(cases, stagedMap, rows);
	const repBy = new Map(rep.arms.map((a) => [a.arm, a]));

	return arms.map((arm) => {
		const card = cardOf(arm, cases, stagings, encounters);
		const aRep = repBy.get(arm);
		const guardCells = card.cells.filter((c) => c.guard !== null);
		const guardByKind = new Map<KindName, Guard[]>();
		for (const c of guardCells)
			guardByKind.set(c.kind, [...(guardByKind.get(c.kind) ?? []), c.guard!]);
		const guards: Partial<Record<keyof Guard, number>> = {};
		if (guardByKind.size) {
			for (const g of Object.keys(BARS.guard) as (keyof Guard)[]) {
				guards[g] = round(
					mean([...guardByKind.values()].map((list) => mean(list.map((x) => x[g]))))
				);
			}
		}
		const axes: Partial<Record<Axis, number>> = {};
		for (const a of AXES) if (card.axes[a] !== undefined) axes[a] = round(card.axes[a]!);
		const causes: Partial<Record<CauseName, number>> = {};
		for (const name of CAUSES) {
			const n = aRep?.causes[name];
			if (n) causes[name] = n;
		}
		return {
			arm,
			weights: ARMS[arm].weights,
			social: ARMS[arm].social,
			orders: ARMS[arm].orders,
			played: aRep?.played ?? 0,
			composite: card.composite === null ? null : round(card.composite),
			axes,
			guards,
			choices: aRep?.choices ?? 0,
			bySight: aRep?.bySight ?? 0,
			told: aRep?.told ?? 0,
			dropped: aRep?.dropped ?? 0,
			causes,
			suspects: aRep?.suspects.length ?? 0
		};
	});
}

// ---- Guardrails by player kind ----

export interface KindGuardrail {
	readonly kind: KindName;
	readonly family: string;
	readonly controlChoices: number;
	readonly treatmentChoices: number;
	readonly metrics: Readonly<
		Record<
			keyof Guard,
			{ readonly control: number; readonly treatment: number; readonly delta: number }
		>
	>;
}

export function guardrailsByKindOf(
	cases: readonly Case[],
	stagings: Stagings,
	rows: readonly Row[],
	controlArm: Arm,
	treatmentArm: Arm
): readonly KindGuardrail[] {
	const encounters = rows.map((r) => r.encounter);
	const playerKinds = KIND_NAMES.filter((k) => planOf(k).axis === null);
	const cCard = cardOf(controlArm, cases, stagings, encounters);
	const tCard = cardOf(treatmentArm, cases, stagings, encounters);

	return playerKinds.map((kind) => {
		const ownCases = cases.filter((c) => c.kind === kind);
		const ids = new Set(ownCases.map((c) => c.id));
		const cCells = cCard.cells.filter((c) => c.kind === kind && c.guard);
		const tCells = tCard.cells.filter((c) => c.kind === kind && c.guard);
		const metrics = Object.fromEntries(
			(Object.keys(BARS.guard) as (keyof Guard)[]).map((g) => {
				const cv = mean(cCells.map((c) => c.guard![g]));
				const tv = mean(tCells.map((c) => c.guard![g]));
				return [g, { control: round(cv), treatment: round(tv), delta: round(tv - cv) }] as const;
			})
		) as KindGuardrail['metrics'];
		return {
			kind,
			family: ownCases[0]?.family ?? '',
			controlChoices: rows
				.filter((r) => r.arm === controlArm && ids.has(r.case))
				.reduce((n, r) => n + r.provenance.choices, 0),
			treatmentChoices: rows
				.filter((r) => r.arm === treatmentArm && ids.has(r.case))
				.reduce((n, r) => n + r.provenance.choices, 0),
			metrics
		};
	});
}

// ---- Chain-of-three causal propagation summary ----

export interface ChainCohortSummary {
	readonly size: number;
	readonly towns: number;
	readonly eligibleLinks: number;
	readonly bySight: number;
	readonly noticed: number;
	readonly wholeChains: number;
	readonly leakedChains: number;
	readonly outcomes: Readonly<Record<string, number>>;
	readonly medianAfterMs: number | null;
}

export function summarizeChains(size: number, chains: readonly ChainReport[]): ChainCohortSummary {
	const outcomes: Record<string, number> = {};
	let eligibleLinks = 0;
	let bySight = 0;
	let noticed = 0;
	const times: number[] = [];

	for (const ch of chains) {
		for (const l of ch.links) {
			outcomes[l.outcome] = (outcomes[l.outcome] ?? 0) + 1;
			if (l.eligible) eligibleLinks++;
			if (l.outcome === 'by sight') {
				bySight++;
				if (l.afterMs !== null) times.push(l.afterMs);
			}
			if (l.noticed) noticed++;
		}
	}
	times.sort((a, b) => a - b);
	const medianAfterMs = times.length ? times[Math.floor(times.length / 2)]! : null;

	return {
		size,
		towns: chains.length,
		eligibleLinks,
		bySight,
		noticed,
		wholeChains: chains.filter((c) => c.whole).length,
		leakedChains: chains.filter((c) => c.leaked).length,
		outcomes,
		medianAfterMs
	};
}

// ---- Individual cases contradicting the preferred narrative ----

export interface Contradiction {
	readonly category:
		| 'reach-failure'
		| 'collective-stall'
		| 'guardrail-shift'
		| 'chain-leak-or-fail'
		| 'order-or-social-negative'
		| 'jam-suspect';
	readonly case: string;
	readonly arm: Arm;
	readonly digest: string | null;
	readonly summary: string;
	readonly replay: string;
}

const TRIAL_CMD = 'npx tsx tools/invid/swarm/v2/trial.ts';

export function contradictionsOf(
	cases: readonly Case[],
	stagings: Stagings,
	rows: readonly Row[],
	chains: readonly ChainReport[]
): readonly Contradiction[] {
	const out: Contradiction[] = [];
	const encounters = rows.map((r) => r.encounter);
	const rowBy = new Map(rows.map((r) => [`${r.arm} ${r.case}`, r]));
	const dirCard = cardOf('directed', cases, stagings, encounters);
	const candCard = cardOf('candidate', cases, stagings, encounters);
	const muteCard = cardOf('socialMuted', cases, stagings, encounters);
	const ordMuteCard = cardOf('orderMuted', cases, stagings, encounters);

	// 1. Hand-set v2 failing to inspect/reach a reachable patch (`reach`, arrived === 0)
	const reachFails = candCard.cells
		.filter((c) => c.kind === 'reach' && c.scored && (c.scored.parts.arrived ?? 1) === 0)
		.slice(0, 4);
	for (const c of reachFails) {
		const id = `${c.town}/reach/open/n${c.total}l${c.total === 16 ? 1 : 0}`;
		const r = rowBy.get(`candidate ${id}`);
		out.push({
			category: 'reach-failure',
			case: id,
			arm: 'candidate',
			digest: r?.encounter.digest ?? null,
			summary: `Hand-set v2 scored ${round(c.scored!.score, 3)} on reach (arrived=0, gaveUp=${round(c.scored!.parts.gaveUp ?? 0, 3)}): stretch=0.3 declines inspection beyond ~25 m.`,
			replay: `${TRIAL_CMD} --case ${id} --arm reference`
		});
	}

	// 2. Collective relay cells where social propagation completely failed (score === 0) or stalled at glance-only (came === 0)
	const relayZeros = candCard.cells
		.filter((c) => c.kind === 'relay' && c.scored && c.scored.score === 0)
		.slice(0, 3);
	for (const c of relayZeros) {
		const id = `${c.town}/relay/linked/n${c.total}l0`;
		const r = rowBy.get(`candidate ${id}`);
		out.push({
			category: 'collective-stall',
			case: id,
			arm: 'candidate',
			digest: r?.encounter.digest ?? null,
			summary: `Relay collective score is 0.000 (soon=${round(c.scored!.parts.soon ?? 0, 3)}, came=0): neither downstream Scout took notice of the witness.`,
			replay: `${TRIAL_CMD} --case ${id} --arm reference`
		});
	}
	const relayGlanceOnly = candCard.cells
		.filter(
			(c) =>
				c.kind === 'relay' &&
				c.scored &&
				(c.scored.parts.soon ?? 0) > 0 &&
				(c.scored.parts.came ?? 0) === 0
		)
		.slice(0, 2);
	for (const c of relayGlanceOnly) {
		const id = `${c.town}/relay/linked/n${c.total}l0`;
		const r = rowBy.get(`candidate ${id}`);
		out.push({
			category: 'collective-stall',
			case: id,
			arm: 'candidate',
			digest: r?.encounter.digest ?? null,
			summary: `Relay capped at ${round(c.scored!.score, 3)} (soon=${round(c.scored!.parts.soon ?? 0, 3)}, came=0): downstream Scouts only glance at what the neighbor looked at and never walk to the patch.`,
			replay: `${TRIAL_CMD} --case ${id} --arm reference`
		});
	}

	// 3. Player-present cases where candidate/reference shifted damage, contact, or escape vs Directed C
	const dirCellBy = new Map(dirCard.cells.map((c) => [`${c.town}/${c.kind}/${c.total}`, c]));
	const shifts: {
		cell: (typeof candCard.cells)[number];
		dir: (typeof dirCard.cells)[number];
		diff: string;
	}[] = [];
	for (const c of candCard.cells) {
		if (!c.guard) continue;
		const d = dirCellBy.get(`${c.town}/${c.kind}/${c.total}`);
		if (!d?.guard) continue;
		const diffs: string[] = [];
		if (c.guard.damaged !== d.guard.damaged)
			diffs.push(`damaged ${d.guard.damaged}->${c.guard.damaged}`);
		if (Math.abs(c.guard.severity - d.guard.severity) > 0.05)
			diffs.push(`severity ${round(d.guard.severity, 2)}->${round(c.guard.severity, 2)}`);
		if (c.guard.escaped !== d.guard.escaped)
			diffs.push(`escaped ${d.guard.escaped}->${c.guard.escaped}`);
		if (c.guard.contact !== d.guard.contact)
			diffs.push(`contact ${d.guard.contact}->${c.guard.contact}`);
		if (diffs.length) shifts.push({ cell: c, dir: d, diff: diffs.join(', ') });
	}
	for (const s of shifts.slice(0, 4)) {
		const leaders = s.cell.total === 1 ? 0 : 1;
		const id = `${s.cell.town}/${s.cell.kind}/play/n${s.cell.total}l${leaders}`;
		const r = rowBy.get(`candidate ${id}`);
		out.push({
			category: 'guardrail-shift',
			case: id,
			arm: 'candidate',
			digest: r?.encounter.digest ?? null,
			summary: `Difficulty/outcome shifted against Directed C: ${s.diff}.`,
			replay: `${TRIAL_CMD} --case ${id} --arm reference`
		});
	}

	// 4. Chain-of-three hidden-link leaks or unmoved/another-way failures
	for (const ch of chains.filter((c) => c.leaked).slice(0, 3)) {
		out.push({
			category: 'chain-leak-or-fail',
			case: ch.case,
			arm: 'candidate',
			digest: null,
			summary: `Hidden-link control leaked: third Scout moved as soon with its link to the second Scout hidden (${ch.links.map((l) => `${l.from}->${l.to} ${l.outcome}`).join('; ')}).`,
			replay: `${TRIAL_CMD} --chains ${Number(/\/n(\d+)l/.exec(ch.case)?.[1] ?? 3)} --towns 24`
		});
	}
	for (const ch of chains.filter((c) => !c.leaked && !c.whole).slice(0, 2)) {
		out.push({
			category: 'chain-leak-or-fail',
			case: ch.case,
			arm: 'candidate',
			digest: null,
			summary: `Chain did not complete by sight: ${ch.links.map((l) => `${l.from}->${l.to} ${l.outcome}`).join('; ')}.`,
			replay: `${TRIAL_CMD} --case ${ch.case} --arm reference`
		});
	}

	// 5. Any cell where social-on or orders-on scored lower than its muted counterpart
	const muteBy = new Map(muteCard.cells.map((c) => [`${c.town}/${c.kind}/${c.total}`, c]));
	const ordMuteBy = new Map(ordMuteCard.cells.map((c) => [`${c.town}/${c.kind}/${c.total}`, c]));
	for (const c of candCard.cells) {
		if (!c.scored) continue;
		const key = `${c.town}/${c.kind}/${c.total}`;
		const m = muteBy.get(key);
		if (m?.scored && c.scored.score < m.scored.score - 1e-4) {
			const leaders = planOf(c.kind).sizes.find((s) => s.total === c.total)?.leaders ?? 0;
			const variant = planOf(c.kind).variants[0]!;
			const id = `${c.town}/${c.kind}/${variant}/n${c.total}l${leaders}`;
			out.push({
				category: 'order-or-social-negative',
				case: id,
				arm: 'candidate',
				digest: rowBy.get(`candidate ${id}`)?.encounter.digest ?? null,
				summary: `Neighbor sight reduced ${c.kind} score (${round(m.scored.score, 3)} muted -> ${round(c.scored.score, 3)} social on).`,
				replay: `${TRIAL_CMD} --case ${id} --arm socialMuted`
			});
			break;
		}
		const om = ordMuteBy.get(key);
		if (c.kind !== 'leaderless' && om?.scored && c.scored.score < om.scored.score - 1e-4) {
			const leaders = planOf(c.kind).sizes.find((s) => s.total === c.total)?.leaders ?? 0;
			const variant = planOf(c.kind).variants[0]!;
			const id = `${c.town}/${c.kind}/${variant}/n${c.total}l${leaders}`;
			out.push({
				category: 'order-or-social-negative',
				case: id,
				arm: 'candidate',
				digest: rowBy.get(`candidate ${id}`)?.encounter.digest ?? null,
				summary: `Live Soldier orders reduced ${c.kind} score (${round(om.scored.score, 3)} orderMuted -> ${round(c.scored.score, 3)} candidate).`,
				replay: `${TRIAL_CMD} --case ${id} --arm orderMuted`
			});
			break;
		}
	}

	// 6. Jam suspects in player-free runs
	const suspects = rows.filter(
		(r) =>
			r.arm === 'candidate' &&
			r.suspects.length > 0 &&
			planOf(r.case.split('/')[1] as KindName).axis !== null
	);
	for (const r of suspects.slice(0, 2)) {
		const s = r.suspects[0]!;
		out.push({
			category: 'jam-suspect',
			case: r.case,
			arm: 'candidate',
			digest: r.encounter.digest,
			summary: `Potential jam (${s.cause}) for unit(s) ${s.ids.join(',')} from ${Math.round(s.fromMs)} ms to ${Math.round(s.toMs)} ms.`,
			replay: `${TRIAL_CMD} --case ${r.case} --arm reference`
		});
	}

	return out;
}

// ---- Separate over-cap stress probe types ----

export interface StressProbeRow {
	readonly kind: 'colony' | 'encounter';
	readonly id: string;
	readonly town: string;
	readonly scenario: string;
	readonly scouts: number;
	readonly soldiers: number;
	readonly arm: string;
	readonly eligible: boolean;
	readonly why: string | null;
	readonly ms: number;
	readonly digest: string | null;
	readonly leaks: readonly string[];
	readonly told: number;
	readonly chose: number;
	readonly social: number;
	readonly ordersReceived: number;
	readonly replay: string;
}

export interface StressCohortSummary {
	readonly scouts: number;
	readonly kind: 'colony' | 'encounter';
	readonly arm: string;
	readonly planned: number;
	readonly eligible: number;
	readonly leaks: number;
	readonly meanMs: number;
	readonly maxMs: number;
	readonly told: number;
	readonly chose: number;
	readonly social: number;
	readonly ordersReceived: number;
}

export function summarizeStress(rows: readonly StressProbeRow[]): readonly StressCohortSummary[] {
	const groups = new Map<string, StressProbeRow[]>();
	for (const r of rows) {
		const k = `${r.kind}/${r.scouts}/${r.arm}`;
		groups.set(k, [...(groups.get(k) ?? []), r]);
	}
	return [...groups.values()].map((list) => {
		const first = list[0]!;
		const ok = list.filter((r) => r.eligible);
		return {
			scouts: first.scouts,
			kind: first.kind,
			arm: first.arm,
			planned: list.length,
			eligible: ok.length,
			leaks: ok.reduce((n, r) => n + r.leaks.length, 0),
			meanMs: Math.round(mean(ok.map((r) => r.ms))),
			maxMs: ok.length ? Math.round(Math.max(...ok.map((r) => r.ms))) : 0,
			told: ok.reduce((n, r) => n + r.told, 0),
			chose: ok.reduce((n, r) => n + r.chose, 0),
			social: ok.reduce((n, r) => n + r.social, 0),
			ordersReceived: ok.reduce((n, r) => n + r.ordersReceived, 0)
		};
	});
}

// ---- Complete diagnosis report ----

export interface CostsSummary {
	readonly workers: number;
	readonly primaryWallSeconds: number;
	readonly primaryRuns: number;
	readonly primaryRunsPerHour: number;
	readonly primaryPeakWorkerRssMb: number;
	readonly chainsWallSeconds: number;
	readonly stressWallSeconds: number;
	readonly rehearsalWallSeconds: number;
	readonly perSizeMeanMs: Readonly<Record<string, number>>;
}

export interface DiagnosisReport {
	readonly schema: 'invid-colony-v2-evaluation';
	readonly version: 1;
	readonly generatedAt: string;
	readonly revision: string;
	readonly dirty: boolean;
	readonly node: string;
	readonly protocol: string;
	readonly lockHash: string;
	readonly split: 'development';
	readonly readiness: Readiness;
	readonly validationFrom4068: ValidationSummary;
	readonly towns: readonly string[];
	readonly arms: readonly Arm[];
	readonly eligibility: {
		readonly plannedPerArm: number;
		readonly eligiblePerArm: number;
		readonly ineligible: readonly { readonly case: string; readonly why: readonly string[] }[];
		readonly totalPrimaryRuns: number;
		readonly missing: number;
		readonly broken: number;
		readonly hardFailures: number;
		readonly auditedRuns: number;
		readonly auditMismatches: number;
		readonly parityFaults: readonly string[];
		readonly referenceMatchesCandidate: boolean;
	};
	readonly claims: ReturnType<typeof claims>;
	readonly contrasts: Readonly<Record<ContrastName, ContrastSummary>>;
	readonly factorial: readonly FactorialRow[];
	readonly falseAlarms: readonly FalseAlarmArm[];
	readonly guardrailsByKind: readonly KindGuardrail[];
	readonly chains: readonly ChainCohortSummary[];
	readonly stress: {
		readonly note: string;
		readonly cohorts: readonly StressCohortSummary[];
		readonly rows: readonly StressProbeRow[];
	};
	readonly scriptRehearsal: readonly RehearsalSplitSummary[];
	readonly contradictions: readonly Contradiction[];
	readonly costs: CostsSummary;
	readonly pillars: {
		readonly learning: string;
		readonly causalPropagation: string;
		readonly playability: string;
		readonly performance: string;
	};
	readonly replays: readonly {
		readonly label: string;
		readonly case: string;
		readonly arm: string;
		readonly digest: string;
		readonly command: string;
	}[];
}

export function summarizeDiagnosis(input: {
	readonly generatedAt: string;
	readonly revision: string;
	readonly dirty: boolean;
	readonly node: string;
	readonly protocol: string;
	readonly manifest: Manifest;
	readonly validation: ValidationSummary;
	readonly pins: Readonly<Record<Pin, string>>;
	readonly towns: readonly string[];
	readonly cases: readonly Case[];
	readonly replacementCases: readonly Case[];
	readonly stagings: Stagings;
	readonly rows: readonly Row[];
	readonly chainsBySize: Readonly<Record<number, readonly ChainReport[]>>;
	readonly stressRows: readonly StressProbeRow[];
	readonly rehearsal: readonly RehearsalSplitSummary[];
	readonly costs: CostsSummary;
}): DiagnosisReport {
	const {
		generatedAt,
		revision,
		dirty,
		node,
		protocol,
		manifest,
		validation,
		pins,
		towns,
		cases,
		replacementCases,
		stagings,
		rows,
		chainsBySize,
		stressRows,
		rehearsal,
		costs
	} = input;

	const arms: readonly Arm[] = [
		'directed',
		'reference',
		'candidate',
		'socialMuted',
		'orderMuted',
		'bothMuted'
	];
	const allEncounters = rows.map((r) => r.encounter);
	const rehearsalMap = Object.fromEntries(rehearsal.map((r) => [r.split, r])) as Partial<
		Record<Shut, RehearsalSplitSummary>
	>;
	const readiness = readinessOf({ manifest, validation, pins, rehearsed: rehearsalMap });

	const contrastNames = Object.keys(CONTRASTS) as ContrastName[];
	const verdictMap = {} as Record<ContrastName, Verdict>;
	const contrastMap = {} as Record<ContrastName, ContrastSummary>;
	for (const name of contrastNames) {
		const { verdict, summary } = contrastSummary(
			name,
			'development',
			towns,
			stagings,
			allEncounters
		);
		verdictMap[name] = verdict;
		contrastMap[name] = summary;
	}

	const allClaims = claims({
		overall: verdictMap.overall,
		learning: verdictMap.learning,
		social: verdictMap.social
	});

	const stagedMap = new Map(
		cases.map(
			(c) => [c.id, { staging: stagings.get(c.id) ?? null, faults: [] as string[] }] as const
		)
	);
	const rep = reportOf(cases, stagedMap, rows);
	const refBy = new Map(
		rows.filter((r) => r.arm === 'reference').map((r) => [r.case, r.encounter.digest])
	);
	const candPrimary = rows.filter((r) => r.arm === 'candidate' && refBy.has(r.case));
	const referenceMatchesCandidate =
		candPrimary.length === refBy.size &&
		candPrimary.every((r) => refBy.get(r.case) === r.encounter.digest);

	const auditedRows = rows.filter((r) => r.encounter.again !== null);
	const auditMismatches = auditedRows.filter(
		(r) => r.encounter.again !== r.encounter.digest
	).length;
	const parityFaults = parity(cases, allEncounters);

	const allChains = Object.values(chainsBySize).flat();
	const chainSummaries = Object.entries(chainsBySize)
		.map(([size, list]) => summarizeChains(Number(size), list))
		.sort((a, b) => a.size - b.size);

	const factorial = factorialOf(cases, stagings, rows, arms);
	const falseAlarms = falseAlarmsOf(cases, stagings, rows, arms);
	const guardrailsByKind = guardrailsByKindOf(cases, stagings, rows, 'directed', 'candidate');
	const contradictions = contradictionsOf(cases, stagings, rows, allChains);

	const sampleReplays: DiagnosisReport['replays'] = [
		{
			label: 'Development relay (social on)',
			case: 'development-01/relay/linked/n5l0',
			arm: 'candidate'
		},
		{
			label: 'Development relay (social muted)',
			case: 'development-01/relay/linked/n5l0',
			arm: 'socialMuted'
		},
		{
			label: 'Development leaderless (orders on)',
			case: 'development-01/leaderless/killed/n5l1',
			arm: 'candidate'
		},
		{
			label: 'Development leaderless (orders muted)',
			case: 'development-01/leaderless/killed/n5l1',
			arm: 'orderMuted'
		},
		{
			label: 'Development passing (Directed C)',
			case: 'development-01/passing/play/n5l1',
			arm: 'directed'
		},
		{
			label: 'Development passing (hand-set v2)',
			case: 'development-01/passing/play/n5l1',
			arm: 'reference'
		},
		{
			label: 'Development reach (hand-set v2)',
			case: 'development-02/reach/open/n5l0',
			arm: 'reference'
		}
	].flatMap((item) => {
		const row = rows.find((r) => r.case === item.case && r.arm === item.arm);
		if (!row) return [];
		return [
			{
				...item,
				digest: row.encounter.digest,
				command: `${TRIAL_CMD} --case ${item.case} --arm ${item.arm}`
			}
		];
	});

	// Separate narratives for the four required pillars.
	const learningPillar =
		`No learned table qualified. #4068 validation rejected challenger ${validation.key ?? 'none'} ` +
		`(${validation.outcome}, better=${validation.better}, learned=${validation.learned}), exported nothing, ` +
		`and left protected splits sealed. On development, candidate uses hand-set v2-reference ` +
		`(learning contrast delta=${contrastMap.learning.composite?.mean ?? 'null'}, outcome=${contrastMap.learning.outcome}).`;

	const soc = contrastMap.social;
	const ord = contrastMap.orders;
	const inter = contrastMap.interplay;
	const causalPillar =
		`Social sight (socialMuted->candidate on relay): delta=${soc.composite?.mean ?? 'null'} ` +
		`[${soc.composite?.low ?? 'null'}, ${soc.composite?.high ?? 'null'}], outcome=${soc.outcome} (cause=${soc.cause}); ` +
		`without orders (interplay, bothMuted->orderMuted on relay): delta=${inter.composite?.mean ?? 'null'} ` +
		`[${inter.composite?.low ?? 'null'}, ${inter.composite?.high ?? 'null'}], outcome=${inter.outcome}. ` +
		`Delivered Soldier orders (orderMuted->candidate, excluding leaderless; programmed, never emergent): ` +
		`delta=${ord.composite?.mean ?? 'null'} [${ord.composite?.low ?? 'null'}, ${ord.composite?.high ?? 'null'}], outcome=${ord.outcome}. ` +
		`Chains of 3 at 3 and 5 Scouts pass glances by sight, never patch arrival, and show hidden-link leaks where booked plants or bodies intervene.`;

	const playabilityPillar =
		`Earth ships Directed C unchanged by default; hand-set v2 stays opt-in (?colony=reference / Options > Experimental > Invid colony). ` +
		`Automated scores are proxies, not proof of believability; visual legibility, pacing and feel require David's own eye ` +
		`(blind pairs and 5-minute observer links in colony.mode.md). Guardrails enforce two-sided equivalence against Directed C with no reward for lethality (Decision 0021).`;

	const performancePillar =
		`Runtime benchmarks (colony.bench.md) stay within the <1 ms p95 simulation budget at 16 units in quiet (+0.06 ms), player (+0.09 ms) and blasts (+0.26 ms) on desktop, ` +
		`but exceed 1 ms in a synthetic 96-event flood (2.69 ms at 16, 1.06 ms at 10) and in emulated 4.6x slowed Chromium (2.55 ms in blasts, 7.37 ms in flood). ` +
		`Physical phone hardware remains unmeasured. Offline development diagnosis ran ${costs.primaryRuns} primary encounters in ${costs.primaryWallSeconds} s (${costs.primaryRunsPerHour} runs/h, peak worker RSS ${costs.primaryPeakWorkerRssMb} MB).`;

	return {
		schema: 'invid-colony-v2-evaluation',
		version: 1,
		generatedAt,
		revision,
		dirty,
		node,
		protocol,
		lockHash: lockHash(manifest),
		split: 'development',
		readiness,
		validationFrom4068: validation,
		towns,
		arms,
		eligibility: {
			plannedPerArm: cases.length,
			eligiblePerArm: rep.eligible,
			ineligible: rep.ineligible,
			totalPrimaryRuns: rows.length,
			missing: rep.arms.reduce((n, a) => n + a.missing.length, 0),
			broken: rep.arms.reduce((n, a) => n + a.broken.length, 0),
			hardFailures: rep.arms.reduce((n, a) => n + a.hard.length, 0),
			auditedRuns: auditedRows.length,
			auditMismatches,
			parityFaults,
			referenceMatchesCandidate
		},
		claims: allClaims,
		contrasts: contrastMap,
		factorial,
		falseAlarms,
		guardrailsByKind,
		chains: chainSummaries,
		stress: {
			note: `Over-cap simulation probes (20 and 50 Scouts, ${replacementCases.length} replacement runs kept in primary). Never mixed into verdicts or live cap (16).`,
			cohorts: summarizeStress(stressRows),
			rows: stressRows
		},
		scriptRehearsal: rehearsal,
		contradictions,
		costs,
		pillars: {
			learning: learningPillar,
			causalPropagation: causalPillar,
			playability: playabilityPillar,
			performance: performancePillar
		},
		replays: sampleReplays
	};
}
