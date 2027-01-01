// The colony's arms (#4065): the game's own setting in the runner, each ablation one thing less, the same twice, and Directed as it was.
import { describe, expect, it } from 'vitest';
import { pickColony } from '../../../src/core/earth/colonyOption';
import { COLONY_SCENES, pickShotColony } from '../../../src/core/earth/colonyPose';
import type { Producer } from '../../../src/core/earth/colony/producers';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { code } from '../../../src/core/players/hands.checks';
import type { RunRules } from '../../../src/core/run';
import { BLIND, playsOf, SIDES } from '../../../src/render/invidPoses/blind';
import { colonyShow } from '../../../src/render/invidPoses/colonyReplay';
import { pickInvidPose } from '../../../src/render/invidPoses/poseLink';
import { ARM_NAMES, armRules, type ColonyArm } from './colony.arms';
import { key, links, playArm, playLinks } from './colony.play';
import { make, mindedRules, rulesFor, runCase } from './runner';
import { faultsOf, type SwarmCase } from './cases';

const TOWN = { town: 5, rng: 1, words: '', death: false, soldiers: 1 };
/** What of `rules` settles what they do, functions by what they are. */
const settings = ({ scouts }: RunRules) => {
	const { swarm, colony } = scouts!;
	return {
		swarm,
		trials: colony?.trials,
		producers: colony?.producers.length,
		curious: colony?.curious
	};
};
const game = (words: string) =>
	buildCityRules(
		cityRulesData(`?biome=earth&cityseed=5&bigger=waves${words}`, {
			...{ seed: 5, lowPower: false, arrival: false }
		}),
		code
	);
const base = rulesFor(TOWN);
const arm = (name: ColonyArm) => armRules(base, name);

describe('what each arm is', () => {
	it('is the game’s own setting for the two there are links to', () => {
		expect(arm('directed').scouts!.colony).toBeUndefined();
		expect(settings(arm('directed'))).toEqual(settings(game('')));
		expect(settings(arm('reference'))).toEqual(settings(game('&colony=reference')));
		expect(arm('reference').scouts!.colony!.producers).toEqual(
			game('&colony=reference').scouts!.colony!.producers
		);
	});

	it('takes one thing away in each of the rest, and leaves all else', () => {
		const whole = settings(arm('reference'));
		expect(whole.curious).toBeDefined();
		expect(settings(arm('senses'))).toEqual({ ...whole, curious: undefined });
		// Nothing they see of each other, in any choice; and a leader's words to nobody.
		const { swarm } = whole;
		expect(settings(arm('social-muted'))).toEqual({ ...whole, swarm: { ...swarm!, mind: 'A' } });
		expect(settings(arm('orders-muted'))).toEqual({ ...whole, swarm: { ...swarm!, muted: true } });
		expect(settings(arm('both-muted'))).toEqual({
			...whole,
			swarm: { ...swarm!, mind: 'A', muted: true }
		});
	});

	it('leaves out one way a thing is sensed, and a thing with no other way whole', () => {
		const says: Producer = () => [
			{
				...{ source: 'script', key: 'a', at: { x: 0, y: 0, z: 0 }, echo: ['sound', 'shake'] },
				channels: { sound: { strength: 1, reach: 9 }, flash: { strength: 1, reach: 9 } }
			},
			{
				...{ source: 'script', key: 'b', at: { x: 0, y: 0, z: 0 } },
				channels: { sound: { strength: 1, reach: 9 } }
			}
		];
		const colony = arm('reference').scouts?.colony;
		expect(colony).toBeDefined();
		const saying = {
			...base,
			scouts: { ...base.scouts!, colony: { ...colony!, producers: [says] } }
		};
		const [quiet] = armRules(saying, 'no-sound').scouts!.colony!.producers;
		const facts = quiet!(null!);
		expect(facts.map((f) => f.key)).toEqual(['a']);
		expect(Object.keys(facts[0]!.channels)).toEqual(['flash']);
		expect(facts[0]!.echo).toEqual(['shake']);
	});
});

describe('in the runner', () => {
	const wanted = { scenario: 'ride', town: 5, rng: 1, scouts: 3, soldiers: 1, seconds: 6 } as const;
	const whole: SwarmCase = { ...make({ ...wanted, mind: 'B' }) };

	it('plays a case by its arm, the same twice, and Directed is what it was without one', () => {
		const [today, directed, reference, again] = [
			...[whole, { ...whole, colony: 'directed' as const }],
			...[0, 1].map(() => ({ ...whole, colony: 'reference' as const }))
		].map((c) => runCase(c!));
		expect(directed).toEqual(today);
		expect(again).toEqual(reference);
		expect(reference!.final).not.toBe(today!.final);
		expect(settings(mindedRules({ ...whole, colony: 'reference' }))).toEqual(
			settings(game('&colony=reference'))
		);
	}, 60_000);

	it('refuses an arm it does not know, and one with a mind of its own beside it', () => {
		const odd = { ...whole, colony: 'evolved' as ColonyArm };
		expect(faultsOf(odd).join()).toMatch(/evolved/);
		for (const more of [{ mind: 'A' as const }, { orders: 'muted' as const }])
			expect(faultsOf({ ...whole, colony: 'reference', ...more }).join()).toMatch(/colony/);
		expect(faultsOf({ ...whole, colony: 'reference' })).toEqual([]);
	});
});

describe('the arms side by side', () => {
	it('are one colony with nobody there, played the same twice, each arm its own', () => {
		const id = 'development-01/seen/n5';
		const [directed, reference, again, muted] = (
			['directed', 'reference', 'reference', 'social-muted'] as const
		).map((name) => playArm(id, name, 30));
		expect(directed!.digest).toMatch(/^[0-9a-f]{64}$/);
		expect(again).toEqual(reference);
		expect(reference!.digest).not.toBe(directed!.digest);
		expect([directed!.chose, directed!.social]).toEqual([0, 0]);
		expect(reference!.chose).toBeGreaterThan(0);
		expect(muted!.social).toBe(0);
		expect(playArm(id, 'no-flash', 30).digest).not.toBe(reference!.digest);
		for (const p of [directed, reference, muted]) expect(p!.leaks).toEqual([]);
	}, 120_000);

	it('gives links the page reads, and a key that says what each blind one plays', () => {
		const all = links(7);
		expect(all.length).toBeGreaterThan(8);
		const shows = all.map((l) => pickInvidPose(l)?.show[0]);
		for (const l of all) expect(new URLSearchParams(l).get('cityseed')).toBe('7');
		for (const what of shows) if (what) expect(colonyShow(what), what).not.toBeNull();
		// A blind link does not say what it plays.
		const blind = all.filter((l) => l.includes('blind'));
		expect(blind.length).toBe(BLIND.length * SIDES.length);
		for (const l of blind) expect(l).not.toMatch(/colony|swarm|directed|reference/);
		// And there is one to play each way.
		expect(all.filter((l) => !pickInvidPose(l)).map(pickColony)).toEqual([null, 'reference']);
		const said = key(7);
		expect(said).toHaveLength(BLIND.length * SIDES.length);
		expect(said.join('\n')).toContain(`blast x ${playsOf(7, 'blast', 'x')}`);
		expect(said.join('\n')).toContain(`seen x ${playsOf(7, 'seen', 'x')}`);
		// Six paired short play comparison links (Directed C vs hand-set colony reference).
		const shortPlay = playLinks(5);
		expect(shortPlay).toHaveLength(COLONY_SCENES.length * 2);
		for (const l of shortPlay) expect(pickShotColony(l), l).not.toBeNull();
		expect(shortPlay.filter((l) => pickColony(l) === null)).toHaveLength(COLONY_SCENES.length);
		expect(shortPlay.filter((l) => pickColony(l) === 'reference')).toHaveLength(
			COLONY_SCENES.length
		);
	});

	it('knows every arm by name', () => {
		expect(ARM_NAMES.every((name) => armRules(base, name).scouts!.swarm)).toBe(true);
	});
});
