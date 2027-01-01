/** Every kind's place in a town, found once (#4063): ./trial.lay for those with nobody there, ./trial.quarry for those with a player. */
import { seeded } from '../../../../src/core/breach/random';
import { seedsOf, type Key } from './scorecard.manifest';
import {
	KIND_NAMES,
	planOf,
	sha,
	siteOf,
	type Case,
	type KindName,
	type Split
} from './scorecard.plan';
import { stagingFaults } from './scorecard.staging';
import { LAYERS, openTown, startsFor, type Fixture, type Open, type Site } from './trial.lay';
import { passing, quarry } from './trial.quarry';

export interface Ground {
	readonly open: Open;
	/** Null: nowhere in this town will do for it, for any arm. */
	readonly site: (c: Pick<Case, 'kind' | 'split' | 'rng'>) => Site | null;
}
const opened = new Map<number, Ground>();
export function groundOf(seed: number): Ground {
	const had = opened.get(seed);
	if (had) return had;
	const open = openTown(seed);
	const known = new Map<string, Site | null>();
	const site: Ground['site'] = ({ kind, split, rng }) => {
		const key = `${split} ${kind} ${rng}`;
		if (!known.has(key)) {
			const lay = kind === 'passing' ? passing : (LAYERS[kind] ?? quarry);
			known.set(key, lay(open, split, seeded(rng), kind));
		}
		return known.get(key)!;
	};
	const ground = { open, site };
	// A town is some tens of MB, and a sweep of them goes through one after another.
	if (opened.size >= 2) opened.delete([...opened.keys()][0]!);
	opened.set(seed, ground);
	return ground;
}

/** Every town open so far, shut: the next is laid out afresh. */
export const forgetGround = () => opened.clear();

/** `c`'s town by its seed: a development one, unless `key` opens another (./scorecard.manifest). */
export function seedFor(c: Pick<Case, 'town' | 'split'>, key: Key = { purpose: 'fit' }): number {
	const seed = seedsOf(c.split, key).get(c.town);
	if (seed === undefined) throw new Error(`${c.town} is not open`);
	return seed;
}

/** The stream a script is placed by: ./scorecard.plan `casesOf`'s own. */
const rngOf = (town: string, family: string) =>
	parseInt(sha(`v2/${town}/${family}`).slice(0, 8), 16);

export interface Staged {
	readonly case: Case;
	readonly fixture: Fixture | null;
	/** Why it is no fair case: nobody plays it, in any arm. */
	readonly faults: readonly string[];
}
export function stage(c: Case, ground: Ground): Staged {
	const site = ground.site(c);
	if (!site) return { case: c, fixture: null, faults: [`no ground for ${c.family}`] };
	const fixture = site.fixture(c, startsFor(c, site));
	return { case: c, fixture, faults: stagingFaults(c, fixture.staging) };
}

/**
 * Whether the ground of a town will do, for a kind's script of `split`, all of it read and
 * nobody played. A shut split's scripts can be asked of a development town so: which is how
 * they were tried, and opens nothing.
 */
export function eligible(seed: number, town: string, split: Split, kinds = KIND_NAMES) {
	const ground = groundOf(seed);
	return kinds.map((kind: KindName) => {
		const plan = planOf(kind);
		const [family] = plan.families[split];
		// The stream is the case's own, by town and script alone.
		const faults = plan.sizes.flatMap(({ total, leaders }) =>
			plan.variants.flatMap((variant) => {
				const id = `${town}/${kind}/${variant}/n${total}l${leaders}`;
				const c = {
					id,
					split,
					town,
					kind,
					variant,
					family,
					total,
					leaders,
					rng: rngOf(town, family)
				};
				return stage({ ...c, stress: false }, ground).faults;
			})
		);
		const proof = ground.site({ kind, split, rng: rngOf(town, family) })?.proof ?? null;
		return { site: siteOf({ town, kind }), family, faults: [...new Set(faults)], proof };
	});
}
