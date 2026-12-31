/**
 * Five things that look like a swarm at work or a mind changing, and what has to be made of
 * each (#4063). They are no cases of the scorecard and are never scored: they hold the
 * tools to account, on development towns alone.
 */
import { seeded } from '../../../../src/core/breach/random';
import { STUFF } from './trial.scripts';
import { crowd, from, toward } from '../scenarios.ground';
import { escape, fronts } from '../scenarios.sites';
import type { Pose } from '../cases';
import type { Case, KindName } from './scorecard.plan';
import type { Cue } from './scorecard.staging';
import { only } from './scorecard.reduce';
import { causesOf, countsOf, emergentIn } from './trial.cause';
import {
	cueOf,
	EIGHT,
	FIRST,
	firstOf,
	happens,
	msAt,
	others,
	pairAt,
	payloadOf,
	plain,
	rosterOf,
	senses,
	startsFor,
	ticksAt,
	waysTo,
	type Doing,
	type Fixture,
	type Open,
	type Site
} from './trial.lay';
import { groundOf, stage } from './trial.sites';
import { tell, type Told } from './trial.tell';

type Wrong = readonly (readonly [ok: boolean, what: string])[];
interface Control {
	readonly about: string;
	/** Whose horizon and rules it goes by. */
	readonly kind: KindName;
	readonly total: number;
	readonly leaders: 0 | 1;
	readonly ticks: number;
	readonly lay: (o: Open, c: Case) => Fixture | null;
	readonly right: (told: Told, f: Fixture) => Wrong;
}
const rnd = (o: Open) => seeded((o.seed ^ 0x4063) >>> 0);
const laid = (site: Site | null, c: Case) => site && site.fixture(c, startsFor(c, site));
const samples = (told: Told, id: number) =>
	only(told.encounter.events, 'sample').filter((s) => s.id === id);
const noticing = ['notice', 'inspect', 'retreat'];

/** Which side of the way from the first of them to where they were sent each went, at its furthest: + and -. */
function sidesOf(told: Told, f: Fixture): readonly number[] {
	const mine = f.doings.find((d) => d.does === 'mine') as Extract<Doing, { does: 'mine' }>;
	const leader = f.starts.at(-1)!;
	const yaw = toward(leader, mine.at);
	const n = f.starts.length;
	const { poses } = told.tracks;
	return told.provenance.via.map((id) => {
		let far = 0;
		for (let k = (id - 1) * 3; k < poses.length; k += n * 3) {
			const off =
				(poses[k]! - mine.at.x) * Math.cos(yaw) - (poses[k + 1]! - mine.at.z) * Math.sin(yaw);
			// Only while it is on its way round, and not back where it lives.
			if (Math.hypot(poses[k]! - mine.at.x, poses[k + 1]! - mine.at.z) < 40)
				if (Math.abs(off) > Math.abs(far)) far = off;
		}
		return Math.round(far);
	});
}

export const CONTROLS = {
	flank: {
		about: 'a Soldier sends four Scouts round both sides of a place: a flank, by order',
		...{ kind: 'leaderless', total: 5, leaders: 1, ticks: 1500 },
		lay(o, c) {
			// `living`: whoever sent them goes on standing there.
			return stage({ ...c, variant: 'living' }, groundOf(o.seed)).fixture;
		},
		right(told, f) {
			const all = causesOf(told);
			const sides = sidesOf(told, f);
			return [
				[sides.some((s) => s > 5) && sides.some((s) => s < -5), 'they did not go round both sides'],
				[all.some((e) => e.cause === 'commanded flank'), 'no flank is put down to the order'],
				[
					all.every((e) => e.cause.startsWith('commanded')),
					'some of it is put down to something else'
				],
				[emergentIn(all) === 'none', 'an order was taken for the swarm’s own doing']
			];
		}
	},
	engine: {
		about: 'an engine running out of sight, that every one of them feels at the same moment',
		...{ kind: 'bait', total: 5, leaders: 0, ticks: 420 },
		lay(o, c) {
			const { town } = o;
			const list = fronts(town);
			const site = firstOf(list, rnd(o), ({ yaw, deep, x, z }) => {
				const p = from({ x, z }, yaw, deep + 4);
				if (!town.stands(p)) return null;
				const near = crowd(town, p, { near: 45, far: 90, most: 40 }, (q) => !town.spies(q, p));
				const five = near.filter((q, k) =>
					near.slice(0, k).every((r) => Math.hypot(q.x - r.x, q.z - r.z) > 14)
				);
				if (five.length < 5) return null;
				const scouts = five
					.slice(0, 5)
					.map((q): Pose => ({ role: 'scout', ...q, heading: toward(p, q) }));
				return {
					...{ scouts, soldier: null, proof: {} },
					fixture: (k, starts) => ({
						staging: {
							...{ case: k.id, roster: rosterOf(starts) },
							cues: [
								cueOf(
									0,
									{ life: ticksAt(90_000) },
									{
										...{
											id: 1,
											as: 'real',
											harm: 'harmless',
											witnesses: starts.map((_, j) => j + 1)
										},
										...waysTo(o, starts, p)
									}
								)
							]
						},
						...{ starts, held: 0, ...plain, script: [], engine: true },
						player: { ...p, yaw, ride: 0 }
					})
				};
			});
			return laid(site, c);
		},
		right(told) {
			const all = causesOf(told).filter((e) => e.from < 5000);
			const who = new Set(all.map((e) => e.id));
			return [
				[who.size === 5, `${who.size} of 5 turned to it`],
				[
					all.every((e) => e.cause === 'common cause'),
					`not all one cause: ${JSON.stringify(countsOf(all))}`
				],
				[emergentIn(all) === 'none', 'one cue was taken for the swarm’s own doing']
			];
		}
	},
	interrupted: {
		about: 'a blast in front of one that is on its way over to look at some smoke',
		...{ kind: 'notice', total: 1, leaders: 0, ticks: 1500 },
		lay(o, c) {
			const smoke = { ...STUFF.smoke, life: 600 };
			const site = firstOf(o.spots, rnd(o), (p) => {
				if (!o.town.stands(p)) return null;
				for (const yaw of EIGHT) {
					const two = pairAt(o, p, yaw, 26, 0, payloadOf(smoke, p));
					const q = from(p, yaw, -6);
					if (!two || !o.town.stands(q) || !senses(o, two[0]!, payloadOf(STUFF.blast, q))) continue;
					const more = others(o, 1, two, [payloadOf(smoke, p)], 30, rnd(o));
					const [ways, off] = [waysTo(o, two, p), waysTo(o, two, q)];
					if (!more || !ways.reachable) continue;
					return {
						...{ scouts: [...two, ...more], soldier: null, proof: {} },
						fixture: (k, starts) => {
							const base = { as: 'real', witnesses: [1] } as const;
							const cues: Cue[] = [
								cueOf(FIRST, smoke, { id: 1, harm: 'harmless', ...base, ...ways }),
								cueOf(DANGER, STUFF.blast, { id: 2, harm: 'danger', ...base, ...off })
							];
							return {
								staging: { case: k.id, roster: rosterOf(starts), cues },
								...{ starts, held: FIRST - 1, ...plain },
								script: [...happens(FIRST, 1, smoke, p), ...happens(DANGER, 2, STUFF.blast, q)]
							};
						}
					};
				}
				return null;
			});
			return laid(site, c);
		},
		right(told) {
			const own = samples(told, 1);
			const [was] = own.filter((s) => s.t < msAt(DANGER)).slice(-1);
			const next = own.find((s) => s.t >= msAt(DANGER) && s.t < msAt(DANGER) + 500);
			const last = own.at(-1);
			return [
				[was?.act === 'inspect', `it was not on its way over (${was?.act})`],
				[!!next && next.goal !== was?.goal, 'the danger did not take its mind off the smoke'],
				[!!last && !noticing.includes(last.act), 'it was never done with it'],
				[told.encounter.events.every((e) => e.type !== 'fail'), 'it did what none may']
			];
		}
	},
	decoys: {
		about:
			'a cell in one street, a second in another once that is quiet, and a third back by the first',
		...{ kind: 'watch', total: 5, leaders: 0, ticks: 14_400 },
		lay(o, c) {
			const scouts = others(o, 5, [], [], 0, rnd(o));
			// Each once they are done with the last: ten seconds of calling, the walk, and a whole search.
			const at = [10, 85, 160];
			return (
				scouts && {
					staging: {
						...{ case: c.id, roster: rosterOf(scouts) },
						cues: at.map((s, k) => ({
							...{ id: k + 1, at: s * 1000, lastsMs: 11_000, harm: 'harmless', as: 'real' },
							...{ witnesses: [], nearM: 0, farM: 150, reachable: true }
						}))
					},
					...{ starts: scouts, held: 0, ...plain, script: [] },
					doings: at.map((s, k): Doing => ({
						...{ step: ticksAt(s * 1000), does: 'cell', at: s, by: k === 1 ? 'last' : 'all' }
					}))
				}
			);
		},
		right(told) {
			const all = causesOf(told);
			// A cell nobody was near enough to feel gave nobody a chance.
			const felt = [1, 2, 3].filter((q) =>
				only(told.encounter.events, 'exposure').some((v) => v.cue === q)
			);
			const missed = felt.filter((q) => !all.some((e) => e.cue === q));
			const busy = only(told.encounter.events, 'sample').filter(
				(s) => s.t + s.ms >= told.encounter.endMs - 1000 && noticing.includes(s.act)
			);
			return [
				[felt.length > 1, `only ${felt.length} of the three were felt`],
				[!missed.length, `cell ${missed.join()} was felt, and drew nobody`],
				[
					all.every((e) => ['common cause', 'own senses'].includes(e.cause)),
					JSON.stringify(countsOf(all))
				],
				[busy.length === 0, 'one is at it still at the end']
			];
		}
	},
	silent: {
		/** Whether it finds them is its own affair, and is told of (`Held.end`), not asked for. */
		about: 'a rider rolls in behind a house, cuts the engine and walks off',
		...{ kind: 'getaway', total: 1, leaders: 0, ticks: 5400 },
		lay(o, c) {
			const site = firstOf(fronts(o.town), rnd(o), (front) => {
				const at = escape.lay(o.town, front, 1) ?? escape.lay(o.town, front, -1);
				return (
					at && {
						...{ scouts: at.starts.map((s) => ({ role: 'scout' as const, ...s })), soldier: null },
						proof: at.proof,
						fixture: (k: Case, starts: readonly Pose[]): Fixture => ({
							staging: {
								...{ case: k.id, roster: rosterOf(starts) },
								cues: [
									cueOf(
										0,
										{ life: ticksAt(90_000) },
										{
											...{ id: 1, as: 'real', harm: 'harmless', witnesses: [1], reachable: true },
											...{ nearM: at.proof.nearest!, farM: at.proof.nearest! }
										}
									)
								]
							},
							...{ starts, held: 0, ...plain, script: [], engine: true },
							...{ player: at.player, hands: at.script }
						})
					}
				);
			});
			return laid(site, c);
		},
		right(told) {
			const felt = only(told.encounter.events, 'exposure').at(-1)?.t ?? 0;
			return [
				[felt > 0 && felt < 10_000, `the engine was last felt at ${felt} ms`],
				[told.encounter.events.every((e) => e.type !== 'fail'), 'it knew what it could not']
			];
		}
	}
} as const satisfies Readonly<Record<string, Control>>;
/** The blast in `interrupted`: a second and a half into the walk. */
const DANGER = FIRST + 170;
export type ControlName = keyof typeof CONTROLS;
export const CONTROL_NAMES = Object.keys(CONTROLS) as readonly ControlName[];

export interface Held {
	readonly id: string;
	/** Null: this town has nowhere for it. */
	readonly told: Told | null;
	/** What is not as it has to be. */
	readonly wrong: readonly string[];
	readonly causes: ReturnType<typeof countsOf>;
	readonly end: string;
}
/** `name` in `town`, which is `seed`: played by the hand-set Scouts and asked what has to be so of it. */
export function control(name: ControlName, town: string, seed: number): Held {
	const k: Control = CONTROLS[name];
	const { kind, total, leaders, ticks } = k;
	const c: Case = {
		...{ id: `${town}/control-${name}/n${total}l${leaders}`, split: 'development', town, kind },
		...{ variant: 'play', family: `control-${name}`, rng: 4063, total, leaders, stress: false }
	};
	const f = k.lay(groundOf(seed).open, c);
	if (!f)
		return { id: c.id, told: null, wrong: ['no ground for it'], causes: {}, end: 'not played' };
	const told = tell(c, f, seed, { arm: 'reference', ticks });
	const wrong = k.right(told, f).flatMap(([ok, what]) => (ok ? [] : [what]));
	return { id: c.id, told, wrong, causes: countsOf(causesOf(told)), end: told.encounter.end };
}
