import { describe, expect, it } from 'vitest';
import {
	CITY_BED_GAIN,
	CITY_CLASS,
	CITY_CLIPS,
	CITY_CLIP_NAMES,
	CITY_DISTANCE,
	CITY_IDLE,
	CITY_LIMITS,
	CITY_USES,
	GLASS_SHATTER_NAMES,
	LARGE_TREE_M,
	buildingEvent,
	cityBedTarget,
	cityGain,
	impactEvent,
	pickImpactSound,
	stepCity,
	treeEvent,
	type CityEvent,
	type CityHeard
} from './city';

const flat = () => 0.5;
const EVENTS = Object.keys(CITY_USES) as CityEvent[];

/** Plays `events` one after another, `gapMs` apart, and returns the clips heard. */
function run(event: CityEvent, count: number, gapMs: number, distance = 10): string[] {
	let state = CITY_IDLE;
	const clips: string[] = [];
	for (let i = 0; i < count; i++) {
		const step = stepCity(state, i * gapMs, [{ event, distance }], flat);
		state = step.state;
		clips.push(...step.plays.map((p) => p.clip));
	}
	return clips;
}

describe('which sound each event picks (#225)', () => {
	it('gives every event a clip David supplied, and every clip a use', () => {
		const used = new Set(EVENTS.flatMap((e) => CITY_USES[e].clips));
		expect([...used].sort()).toEqual([...CITY_CLIP_NAMES].sort());
	});

	it('an Enforcer hitting the ground is the heavy one, louder, lower and further than a slam (#4167)', () => {
		const heard = (event: CityEvent, distance: number) =>
			stepCity(CITY_IDLE, 0, [{ event, distance }], flat).plays[0];
		const [crash, slam] = [heard('giantFalls', 60)!, heard('heavy', 60)!];
		expect(crash.clip).toBe('heavy_concrete_damage');
		expect(crash.gain).toBeGreaterThan(slam.gain * 1.4);
		expect(crash.rate).toBeLessThan(slam.rate);
		// The clip's quiet first moment is left out, so it is heard as it hits.
		expect(crash.from).toBeGreaterThan(0.1);
		expect(slam.from).toBeUndefined();
		expect(heard('giantFalls', 600)).toBeDefined();
	});

	it('any smaller Invid is the same, quieter and quicker, and a salvo of them a few (#4333)', () => {
		const heard = (event: CityEvent) =>
			stepCity(CITY_IDLE, 0, [{ event, distance: 20 }], flat).plays;
		const [[small], [giant]] = [heard('invidFalls'), heard('giantFalls')];
		expect(small!.clip).toBe('heavy_concrete_damage');
		expect(small!.gain).toBeLessThan(giant!.gain / 1.5);
		expect(small!.rate).toBeGreaterThan(giant!.rate);
		expect(small!.from).toBeGreaterThan(0.1);
		const six = Array.from({ length: 6 }, () => ({ event: 'invidFalls' as const, distance: 20 }));
		expect(stepCity(CITY_IDLE, 0, six, flat).plays).toHaveLength(1);
	});

	it('plays small_generic_damage for the poles, signs, bins and the rest', () => {
		expect(run('prop', 1, 0)[0]).toMatch(/generic_damage/);
	});

	it('takes the two generic sounds at random, never the same one twice in a row', () => {
		const clips = run('prop', 60, 100);
		expect(new Set(clips)).toEqual(new Set(['small_generic_damage', 'generic_damage_2']));
		for (let i = 1; i < clips.length; i++) expect(clips[i]).not.toBe(clips[i - 1]);
		// With an unlucky die that would repeat, the other one plays.
		let state = CITY_IDLE;
		const first = stepCity(state, 0, [{ event: 'prop', distance: 1 }], () => 0);
		state = first.state;
		const second = stepCity(state, 500, [{ event: 'prop', distance: 1 }], () => 0);
		expect(second.plays[0]!.clip).not.toBe(first.plays[0]!.clip);
	});

	it('plays a large tree’s sound for a tall tree and the small one for a sapling', () => {
		expect(treeEvent(LARGE_TREE_M)).toBe('treeLarge');
		expect(treeEvent(9.4)).toBe('treeLarge');
		expect(treeEvent(4.5)).toBe('treeSmall');
		expect(run('treeLarge', 1, 0)).toEqual(['large_tree_damage']);
		expect(run('treeSmall', 1, 0)).toEqual(['small_tree_damage']);
	});

	it('picks the building sound by what hit it and where', () => {
		expect(buildingEvent('round', 'wall')).toBe('wall');
		expect(buildingEvent('scrape', 'wall')).toBe('wall');
		expect(buildingEvent('missile', 'wall')).toBe('heavy');
		expect(buildingEvent('slam', 'wall')).toBe('heavy');
		expect(buildingEvent('round', 'roof')).toBe('roof');
		expect(buildingEvent('scrape', 'roof')).toBe('roof');
		expect(buildingEvent('landing', 'roof')).toBe('roof');
		expect(buildingEvent('stomp', 'roof')).toBe('roof');
		// Beside a wall a foot is the street's, not the building's.
		expect(buildingEvent('stomp', 'wall')).toBeNull();
		expect(buildingEvent('landing', 'wall')).toBeNull();
		expect(buildingEvent('burner', 'wall')).toBeNull();
		expect(run('wall', 1, 0)).toEqual(['concrete_damage']);
		expect(run('heavy', 1, 0)).toEqual(['heavy_concrete_damage']);
		expect(run('roof', 1, 0)).toEqual(['roof_damage']);
	});
});

describe('the cars (#225)', () => {
	it('alternate, so the same one never plays twice in a row', () => {
		const clips = run('car', 9, 500);
		expect(clips).toHaveLength(9);
		for (let i = 1; i < clips.length; i++) expect(clips[i]).not.toBe(clips[i - 1]);
		expect(new Set(clips)).toEqual(new Set(['car_damage_1', 'car_damage_2']));
	});

	it('keeps alternating when breaks inside the gap are dropped', () => {
		const clips = run('car', 40, 50);
		for (let i = 1; i < clips.length; i++) expect(clips[i]).not.toBe(clips[i - 1]);
	});

	it('starts on either, by chance', () => {
		const first = (r: number) =>
			stepCity(CITY_IDLE, 0, [{ event: 'car', distance: 1 }], () => r).plays[0]!.clip;
		expect(first(0.1)).toBe('car_damage_1');
		expect(first(0.9)).toBe('car_damage_2');
	});
});

describe('the rate limits (#225)', () => {
	it('lets a gatling burst of twenty rounds a second through a few at a time', () => {
		// 20 rounds a second for 2 s: one every 50 ms.
		const heard = run('wall', 40, 50);
		expect(heard.length).toBeLessThanOrEqual(Math.ceil(2000 / CITY_LIMITS.wall.gapMs));
		expect(heard.length).toBeGreaterThan(5);
	});

	it('drops every event of a class inside its gap, and takes the next after it', () => {
		for (const event of EVENTS) {
			const gap = CITY_LIMITS[CITY_CLASS[event]].gapMs;
			const twice = (apart: number) => {
				const a = stepCity(CITY_IDLE, 1000, [{ event, distance: 5 }], flat);
				return stepCity(a.state, 1000 + apart, [{ event, distance: 5 }], flat).plays.length;
			};
			expect(twice(gap - 1)).toBe(0);
			expect(twice(gap)).toBe(1);
		}
	});

	it('counts the two trees, and the two cars, as one class', () => {
		const first = stepCity(CITY_IDLE, 0, [{ event: 'treeLarge', distance: 1 }], flat);
		expect(stepCity(first.state, 10, [{ event: 'treeSmall', distance: 1 }], flat).plays).toEqual(
			[]
		);
	});

	it('keeps classes apart: a heavy slam is not held up by a rifle round', () => {
		const heard: CityHeard[] = [
			{ event: 'wall', distance: 5 },
			{ event: 'heavy', distance: 5 },
			{ event: 'roof', distance: 5 }
		];
		expect(stepCity(CITY_IDLE, 0, heard, flat).plays.map((p) => p.cls)).toEqual([
			'wall',
			'heavy',
			'roof'
		]);
	});

	it('allows a cap of voices that is smaller on low power', () => {
		for (const cls of Object.values(CITY_LIMITS)) {
			expect(cls.voices.lowPower).toBeLessThanOrEqual(cls.voices.desktop);
			expect(cls.voices.lowPower).toBeGreaterThanOrEqual(1);
		}
	});
});

describe('distance (#225)', () => {
	const play = (event: CityEvent, distance: number) =>
		stepCity(CITY_IDLE, 0, [{ event, distance }], flat).plays[0];

	it('is quieter and duller the further away, and silent past the farthest', () => {
		const near = play('prop', 5)!;
		const far = play('prop', 150)!;
		expect(far.gain).toBeLessThan(near.gain);
		expect(far.rate).toBeLessThan(near.rate);
		expect(play('prop', CITY_DISTANCE.farthest + 1)).toBeUndefined();
		expect(play('prop', Infinity)).toBeUndefined();
		expect(play('prop', NaN)).toBeUndefined();
	});

	it('is half the level at halfAt', () => {
		const at0 = play('heavy', 0)!;
		const half = play('heavy', CITY_DISTANCE.halfAt)!;
		expect(half.gain / at0.gain).toBeCloseTo(0.5, 5);
	});

	it('varies the pitch a little each time, within the jitter', () => {
		const rates = [0, 0.5, 1].map(
			(r) => stepCity(CITY_IDLE, 0, [{ event: 'wall', distance: 0 }], () => r).plays[0]!.rate
		);
		expect(Math.min(...rates)).toBeCloseTo(1 - CITY_DISTANCE.rateJitter, 5);
		expect(Math.max(...rates)).toBeCloseTo(1 + CITY_DISTANCE.rateJitter, 5);
	});

	it('plays a graze softer than a slam', () => {
		const soft = stepCity(CITY_IDLE, 0, [{ event: 'heavy', distance: 5, force: 0 }], flat);
		const hard = stepCity(CITY_IDLE, 0, [{ event: 'heavy', distance: 5, force: 1 }], flat);
		expect(soft.plays[0]!.gain).toBeLessThan(hard.plays[0]!.gain);
		expect(soft.plays[0]!.gain).toBeGreaterThan(0);
	});
});

describe('the levels (#225)', () => {
	it('puts every clip near the mix: over the jet (-24 LUFS), under the music (-14.8)', () => {
		for (const event of EVENTS) {
			expect(CITY_USES[event].lufs).toBeLessThanOrEqual(-20);
			expect(CITY_USES[event].lufs).toBeGreaterThan(-30);
		}
	});

	it('turns the clips down from their masters, never up, so nothing clips', () => {
		for (const event of EVENTS)
			for (const clip of CITY_USES[event].clips)
				expect(cityGain(clip, CITY_USES[event].lufs)).toBeLessThan(1);
	});

	it('keeps the bed well under the jet', () => {
		expect(CITY_BED_GAIN).toBeLessThan(0.5);
		expect(CITY_CLIPS.car_damage_1.seconds).toBeGreaterThan(0);
	});
});

describe('the city bed (#225)', () => {
	it('is up in the city and silent in space, and when the run is over', () => {
		expect(cityBedTarget(true, false)).toBe(CITY_BED_GAIN);
		expect(cityBedTarget(false, false)).toBe(0);
		expect(cityBedTarget(true, true)).toBe(0);
		expect(cityBedTarget(false, true)).toBe(0);
	});
});

describe('David’s window shatters (#225)', () => {
	it('are the five glass_shatter files glassAudio picks up', () => {
		expect(GLASS_SHATTER_NAMES).toHaveLength(5);
	});
});

describe('where a round lands (#561)', () => {
	it('sounds on a building as before, whatever lies under it', () => {
		expect(impactEvent('round', 'wall', 'concrete', false)).toBe('wall');
		expect(impactEvent('round', 'roof', 'grass', false)).toBe('roof');
		expect(impactEvent('missile', 'wall', 'concrete', false)).toBe('heavy');
	});

	it('sounds on the street, a lawn and a tree, by what it struck', () => {
		expect(impactEvent('round', null, 'concrete', false)).toBe('ground');
		expect(impactEvent('round', null, 'grass', false)).toBe('grass');
		expect(impactEvent('round', null, 'concrete', true)).toBe('treeHit');
		expect(run('ground', 1, 0)).toEqual(['concrete_damage']);
		expect(run('grass', 1, 0)).toEqual(['concrete_damage']);
		expect(run('treeHit', 1, 0)).toEqual(['small_tree_damage']);
	});

	it('leaves a burst, a slam or a foot on the street to its own sound', () => {
		for (const cause of [
			'missile',
			'dumbfire',
			'slam',
			'stomp',
			'landing',
			'scrape',
			'burner'
		] as const)
			expect(impactEvent(cause, null, 'concrete', false)).toBeNull();
	});

	it('plays a lawn duller and softer than the street', () => {
		const street = stepCity(CITY_IDLE, 0, [{ event: 'ground', distance: 5 }], flat).plays[0]!;
		const lawn = stepCity(CITY_IDLE, 0, [{ event: 'grass', distance: 5 }], flat).plays[0]!;
		expect(lawn.rate).toBeLessThan(street.rate);
		expect(lawn.gain).toBeLessThan(street.gain);
	});

	it('shares one class for the street and the lawn, so a burst across both is not doubled', () => {
		expect(CITY_CLASS.ground).toBe(CITY_CLASS.grass);
	});

	it('varies a round’s level a little each time, and no other event’s', () => {
		const gains = (event: CityEvent) =>
			[0, 0.5, 1].map(
				(r) => stepCity(CITY_IDLE, 0, [{ event, distance: 5 }], () => r).plays[0]!.gain
			);
		const g = gains('ground');
		expect(Math.max(...g)).toBeGreaterThan(Math.min(...g));
		expect(Math.max(...g) / Math.min(...g)).toBeLessThan(1.5);
		expect(new Set(gains('wall')).size).toBe(1);
	});

	it('carries where it is, left or right, through to the play', () => {
		const p = stepCity(CITY_IDLE, 0, [{ event: 'ground', distance: 5, pan: -0.6 }], flat).plays[0]!;
		expect(p.pan).toBe(-0.6);
		expect(stepCity(CITY_IDLE, 0, [{ event: 'wall', distance: 5 }], flat).plays[0]!.pan).toBe(0);
	});
});

describe('the kill switch (#561)', () => {
	it('is on unless ?impactsfx=off', () => {
		expect(pickImpactSound('')).toBe(true);
		expect(pickImpactSound('?impactsfx=on')).toBe(true);
		expect(pickImpactSound('?impactsfx=off')).toBe(false);
		expect(pickImpactSound('?impactsfx=0')).toBe(false);
	});
});

describe('a hit on the building the pilot hides in (#719)', () => {
	it('is marked inside, for the thump; any other is not', () => {
		const heard = [{ event: 'wall' as const, distance: 5, inside: true }];
		expect(stepCity(CITY_IDLE, 0, heard, () => 0).plays[0]?.inside).toBe(true);
		const outside = stepCity(CITY_IDLE, 0, [{ event: 'wall' as const, distance: 5 }], () => 0);
		expect(outside.plays[0]).not.toHaveProperty('inside');
	});
});

describe('a wooden house hit (#3454)', () => {
	it('takes the three splinters by turns, a round and a blast between them, never one twice running', () => {
		let state = CITY_IDLE;
		const clips: string[] = [];
		let n = 0;
		const dice = () => ((n = (n * 37 + 11) % 101), n / 101);
		for (let i = 0; i < 60; i++) {
			const event = i % 3 ? 'timber' : 'timberBurst';
			const step = stepCity(state, i * 200, [{ event, distance: 5 }], dice);
			state = step.state;
			clips.push(...step.plays.map((p) => p.clip));
		}
		expect(clips).toHaveLength(60);
		expect(new Set(clips).size).toBe(3);
		for (let i = 1; i < clips.length; i++) expect(clips[i]).not.toBe(clips[i - 1]);
	});
});

describe('a crate shot to pieces (#4291)', () => {
	it('is heard twice: the splinter where the shot lands, and its breaking right after, louder', () => {
		const hit = stepCity(CITY_IDLE, 0, [{ event: 'timber', distance: 5 }], flat);
		const broke = stepCity(hit.state, 20, [{ event: 'crate', distance: 5 }], flat);
		expect(hit.plays).toHaveLength(1);
		expect(broke.plays).toHaveLength(1);
		expect(CITY_USES.crate.lufs).toBeGreaterThan(CITY_USES.timber.lufs);
	});
});
