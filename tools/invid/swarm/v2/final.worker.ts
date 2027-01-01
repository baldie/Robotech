/**
 * Worker process for ./final (#4069): plays one evaluation, chain, rehearsal, or stress job
 * at a time inside a Vite-bundled worker, reusing the town layout cache between runs.
 */
import process from 'node:process';
import { caseOf } from '../cases';
import type { ColonyArm } from '../colony.arms';
import { playArm } from '../colony.play';
import { runCase, rulesFor } from '../runner';
import type { Arm, Case } from './scorecard.plan';
import { reduce } from './scorecard.reduce';
import type { StressProbeRow } from './final.report';
import { causesOf, chainOf, countsOf, type ChainReport } from './trial.cause';
import { rowOf, type Row } from './trial.report';
import { forgetGround, groundOf, seedFor, stage } from './trial.sites';
import { audit, tell } from './trial.tell';

export type EvalJob =
	| {
			readonly kind: 'primary';
			readonly id: string;
			readonly town: string;
			readonly case: Case;
			readonly arm: Arm;
			readonly twice: boolean;
	  }
	| {
			readonly kind: 'chain';
			readonly id: string;
			readonly town: string;
			readonly linked: Case;
			readonly broken: Case;
	  }
	| {
			readonly kind: 'rehearse';
			readonly id: string;
			readonly town: string;
			readonly case: Case;
			readonly arm: Arm;
	  }
	| {
			readonly kind: 'stress';
			readonly id: string;
			readonly town: string;
			readonly probe: 'colony' | 'encounter';
			readonly scenario: string;
			readonly scouts: number;
			readonly soldiers: number;
			readonly arm: ColonyArm;
			readonly seconds: number;
	  };

export type EvalResult =
	| {
			readonly kind: 'primary';
			readonly id: string;
			readonly row: Row | null;
			readonly audited: boolean;
	  }
	| {
			readonly kind: 'chain';
			readonly id: string;
			readonly size: number;
			readonly chain: ChainReport | null;
	  }
	| {
			readonly kind: 'rehearse';
			readonly id: string;
			readonly split: Case['split'];
			readonly caseId: string;
			readonly arm: Arm;
			readonly staged: boolean;
			readonly stageFaults: readonly string[];
			readonly broken: readonly string[];
			readonly hard: readonly string[];
			readonly strays: readonly string[];
			readonly digest: string | null;
	  }
	| { readonly kind: 'stress'; readonly id: string; readonly stress: StressProbeRow };

export type ToEvalWorker = { readonly job: EvalJob } | { readonly reset: true };
export type FromEvalWorker =
	| { readonly ready: true }
	| { readonly broken: string }
	| { readonly result: EvalResult; readonly ms: number; readonly rssMb: number };

function runJob(job: EvalJob): EvalResult {
	switch (job.kind) {
		case 'primary': {
			const seed = seedFor({ town: job.town, split: 'development' });
			const { fixture, faults } = stage(job.case, groundOf(seed));
			if (!fixture || faults.length)
				return { kind: 'primary', id: job.id, row: null, audited: false };
			const told = (job.twice ? audit : tell)(job.case, fixture, seed, { arm: job.arm });
			const { digest, again } = told.encounter;
			if (again !== null && again !== digest) throw new Error(`${job.id}: audited replay diverged`);
			return {
				kind: 'primary',
				id: job.id,
				row: rowOf(told, countsOf(causesOf(told))),
				audited: again !== null
			};
		}
		case 'chain': {
			const seed = seedFor({ town: job.town, split: 'development' });
			const g = groundOf(seed);
			const [a, b] = [stage(job.linked, g), stage(job.broken, g)];
			if (!a.fixture || !b.fixture || a.faults.length || b.faults.length)
				return { kind: 'chain', id: job.id, size: job.linked.total, chain: null };
			const { report } = chainOf(job.linked, { linked: a.fixture, cut: b.fixture }, seed);
			return { kind: 'chain', id: job.id, size: job.linked.total, chain: report };
		}
		case 'rehearse': {
			// Always played on development ground: never opens any protected town.
			const seed = seedFor({ town: job.town, split: 'development' });
			const { fixture, faults } = stage(job.case, groundOf(seed));
			if (!fixture || faults.length) {
				return {
					kind: 'rehearse',
					id: job.id,
					split: job.case.split,
					caseId: job.case.id,
					arm: job.arm,
					staged: false,
					stageFaults: faults,
					broken: [],
					hard: [],
					strays: [],
					digest: null
				};
			}
			const told = tell(job.case, fixture, seed, { arm: job.arm });
			const got = reduce(job.case, fixture.staging, told.encounter);
			return {
				kind: 'rehearse',
				id: job.id,
				split: job.case.split,
				caseId: job.case.id,
				arm: job.arm,
				staged: true,
				stageFaults: [],
				broken: got.broken,
				hard: got.hard,
				strays: told.provenance.strays,
				digest: told.encounter.digest
			};
		}
		case 'stress': {
			const t0 = performance.now();
			const seed = seedFor({ town: job.town, split: 'development' });
			if (job.probe === 'colony') {
				const caseId = `${job.town}/${job.scenario}/n${job.scouts}`;
				const replay = `npx tsx tools/invid/swarm/colony.play.ts --case ${caseId} --arms ${job.arm} --seconds ${job.seconds}`;
				try {
					const got = playArm(caseId, job.arm, job.seconds);
					return {
						kind: 'stress',
						id: job.id,
						stress: {
							kind: 'colony',
							id: job.id,
							town: job.town,
							scenario: job.scenario,
							scouts: job.scouts,
							soldiers: 0,
							arm: job.arm,
							eligible: true,
							why: null,
							ms: Math.round(performance.now() - t0),
							digest: got.digest,
							leaks: got.leaks,
							told: got.told,
							chose: got.chose,
							social: got.social,
							ordersReceived: 0,
							replay
						}
					};
				} catch (e) {
					return {
						kind: 'stress',
						id: job.id,
						stress: {
							kind: 'colony',
							id: job.id,
							town: job.town,
							scenario: job.scenario,
							scouts: job.scouts,
							soldiers: 0,
							arm: job.arm,
							eligible: false,
							why: (e as Error).message,
							ms: Math.round(performance.now() - t0),
							digest: null,
							leaks: [],
							told: 0,
							chose: 0,
							social: 0,
							ordersReceived: 0,
							replay
						}
					};
				}
			}
			const replay =
				`npx tsx tools/invid/swarm/runner.ts --scenario ${job.scenario} --town ${seed} --rng 1 ` +
				`--scouts ${job.scouts} --soldiers ${job.soldiers} --seconds ${job.seconds} --colony ${job.arm}`;
			try {
				const base = rulesFor({
					town: seed,
					words: '',
					rng: 1,
					death: false,
					soldiers: job.soldiers,
					royals: 0
				});
				const c = caseOf(
					{
						scenario: job.scenario as 'ride' | 'stand',
						town: seed,
						rng: 1,
						scouts: job.scouts,
						soldiers: job.soldiers,
						seconds: job.seconds,
						mind: 'B',
						colony: job.arm
					},
					base.scouts!.world
				);
				let told = 0;
				let chose = 0;
				let social = 0;
				let ordersReceived = 0;
				const summary = runCase(
					c,
					(_tick, { step }) => {
						for (const s of step.run.scouts ?? []) told += s.senses?.length ?? 0;
						for (const m of step.curious ?? []) {
							if (!m.chose) continue;
							chose++;
							if (m.by === 'social') social++;
						}
						for (const o of step.orders ?? []) ordersReceived += o.received.length;
					},
					true,
					true
				);
				return {
					kind: 'stress',
					id: job.id,
					stress: {
						kind: 'encounter',
						id: job.id,
						town: job.town,
						scenario: job.scenario,
						scouts: job.scouts,
						soldiers: job.soldiers,
						arm: job.arm,
						eligible: true,
						why: null,
						ms: Math.round(performance.now() - t0),
						digest: summary.digest,
						leaks: [],
						told,
						chose,
						social,
						ordersReceived,
						replay
					}
				};
			} catch (e) {
				return {
					kind: 'stress',
					id: job.id,
					stress: {
						kind: 'encounter',
						id: job.id,
						town: job.town,
						scenario: job.scenario,
						scouts: job.scouts,
						soldiers: job.soldiers,
						arm: job.arm,
						eligible: false,
						why: (e as Error).message,
						ms: Math.round(performance.now() - t0),
						digest: null,
						leaks: [],
						told: 0,
						chose: 0,
						social: 0,
						ordersReceived: 0,
						replay
					}
				};
			}
		}
	}
}

const send = (m: FromEvalWorker) => process.send!(m);
process.on('message', (m: ToEvalWorker) => {
	if ('reset' in m) {
		forgetGround();
		send({ ready: true });
		return;
	}
	const t0 = performance.now();
	try {
		const result = runJob(m.job);
		send({
			result,
			ms: performance.now() - t0,
			rssMb: process.resourceUsage().maxRSS / 1024
		});
	} catch (e) {
		send({ broken: (e as Error).message });
	}
});
process.on('disconnect', () => process.exit(0));
send({ ready: true });
