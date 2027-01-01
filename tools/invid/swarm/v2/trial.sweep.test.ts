// The colony's cases played whole (#4063): what looks like a swarm and is none, and one chain of three where word does pass.
import { describe, expect, it } from 'vitest';
import { eligible, groundOf, seedFor, stage } from './trial.sites';
import { chainOf } from './trial.cause';
import { control, CONTROL_NAMES } from './trial.controls';
import { caseNamed } from './trial';
import { VECTORS } from './pilot.vectors';
import { playFixture } from './trial.play';

const seedOf = (town: string) => seedFor({ town, split: 'development' });

it.each(CONTROL_NAMES)('%s is put down to what it is', (name) => {
	const held = control(name, 'development-02', seedOf('development-02'));
	expect(held.wrong).toEqual([]);
});

describe('a chain of three, by its six runs', () => {
	const chain = (town: string) => {
		const [a, b] = ['linked', 'broken'].map((v) =>
			stage(caseNamed(`${town}/relay/${v}/n3l0`), groundOf(seedOf(town)))
		);
		return chainOf(
			a!.case,
			{ linked: a!.fixture!, cut: b!.fixture! },
			seedOf(town),
			undefined,
			1200
		).report;
	};
	it('says what each link came to, as fair trials alone', () => {
		for (const town of ['development-03', 'development-04']) {
			const { links, whole, leaked } = chain(town);
			expect(links.map((l) => [l.from, l.to])).toEqual([
				[1, 2],
				[2, 3]
			]);
			// The second has the first in view as it settles where to go next: that is what the ground is picked for.
			expect(links[0]!.eligible, town).toBe(true);
			for (const l of links) {
				if (l.soon) expect(l.outcome).toBe('by sight');
				// To take notice it has to have been moved.
				if (l.noticed) expect(l.outcome).toBe('by sight');
			}
			if (whole) expect(leaked).toBe(false);
		}
	});
});

it.each(['validation', 'final', 'reserve'] as const)(
	'the %s scripts find ground in a development town, and none of their own is opened',
	(split) => {
		const all = eligible(seedOf('development-05'), 'development-05', split);
		// A rise is not in every town (./trial.md).
		const no = all.filter((e) => e.faults.length && e.family !== 'relay-rise');
		expect(no).toEqual([]);
	}
);

// It is a Soldier's hop that lands clear of whoever plays (#4163), at step 3870.
it('a Soldier on the wing keeps clear of nobody where nobody is (#4067)', () => {
	const c = caseNamed('development-08/reach/shut/n16l1');
	const seed = seedOf(c.town);
	const { fixture } = stage(c, groundOf(seed));
	const [one, other] = ([0, 1] as const).map((placeholder) =>
		playFixture(c, fixture!, seed, {
			...{ arm: 'candidate', artifact: VECTORS.get('bold')!, placeholder, ticks: 3900 }
		})
	);
	expect(other!.digest).toBe(one!.digest);
});
