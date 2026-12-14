import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { cityLayout } from '../city/layout';
import { createHealth } from '../combat/damage';
import type { BodyEvent } from '../body/events';
import { STEP_MS } from '../loop';
import type { Quat, Vec3 } from '../math';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { ALERT, createAlert, heard, stepAlert, type Alert, type Noise, type Seen } from './alert';
import type { Lead } from './lead';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry, type RoamRules } from './roam';
import {
	WORLD_NOISE,
	heardWorld,
	heedOf,
	notOwn,
	playerCaused,
	worldNoiseEnabled,
	worldNoises
} from './worldNoise';

const layout = cityLayout(7);
const world = roamWorld(layout, cityWorld(layout));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;

const facing = (eye: Vec3, at: Vec3): Quat => {
	const d = { x: at.x - eye.x, y: 0, z: at.z - eye.z };
	const l = Math.hypot(d.x, d.z);
	return lookRotation({ x: d.x / l, y: 0, z: d.z / l });
};

const who = (foe: number) => ({ foe, model: 'regult' as const });
const origin = { x: 0, y: 0, z: 0 };

describe('the sounds of the world (#1150)', () => {
	it("a foe's guns, a foe going down, a shell landing and the Destroid's rounds are each a noise", () => {
		const at = { x: 10, y: 5, z: 20 };
		const events: BodyEvent[] = [
			{ kind: 'fire', who: who(2), at },
			{ kind: 'down', who: who(3), at: origin },
			{ kind: 'hit', who: who(3), at: origin }
		];
		const blast = { x: 50, y: 0, z: 50 };
		const strike = { x: 90, y: 0, z: 90 };
		const all = worldNoises({ events, blasts: [blast], strikes: [strike] });
		expect(all).toEqual([
			{ at, reach: WORLD_NOISE.hear.guns, world: { kind: 'guns', foe: 2, by: 'foe' } },
			{
				at: origin,
				reach: WORLD_NOISE.hear.death,
				world: { kind: 'death', foe: 3, by: 'player' }
			},
			{ at: blast, reach: WORLD_NOISE.hear.blast, world: { kind: 'blast', by: 'foe' } },
			{ at: strike, reach: WORLD_NOISE.hear.strike, world: { kind: 'strike', by: 'player' } }
		]);
		expect(worldNoises({})).toEqual([]);
	});

	it('a foe never hears its own', () => {
		const mine: Noise = { at: origin, reach: 400, world: { kind: 'death', foe: 1, by: 'player' } };
		const theirs: Noise = {
			at: origin,
			reach: 400,
			world: { kind: 'death', foe: 2, by: 'player' }
		};
		const yours: Noise = { at: origin, reach: 400 };
		expect(notOwn([mine, theirs, yours], 1)).toEqual([theirs, yours]);
		// Nothing of its own: the same list, no copy.
		const list = [theirs, yours];
		expect(notOwn(list, 1)).toBe(list);
		expect(notOwn(undefined, 1)).toBeUndefined();
	});

	it("the player's ears stay the player's: `heard` passes over a world sound", () => {
		const shot: Noise = {
			at: { x: 40, y: 0, z: 0 },
			reach: 400,
			world: { kind: 'death', foe: 2, by: 'player' }
		};
		expect(heard(origin, [shot])).toBeNull();
		expect(heardWorld(origin, [shot], 1, ['death'])).toBe(shot);
		expect(heardWorld(origin, [shot], 1, ['guns'])).toBeNull();
		// Out of its earshot, and a grunt's shorter ear.
		expect(heardWorld({ x: 500, y: 0, z: 0 }, [shot], 1, ['death'])).toBeNull();
		expect(heardWorld({ x: 380, y: 0, z: 0 }, [shot], 1, ['death'])).toBe(shot);
		expect(heardWorld({ x: 380, y: 0, z: 0 }, [shot], 0.7, ['death'])).toBeNull();
	});

	it("#1253: only the player's doing alerts; the intruders' own guns and shells never do", () => {
		const all = worldNoises({
			events: [
				{ kind: 'fire', who: who(2), at: origin },
				{ kind: 'down', who: who(3), at: origin }
			],
			blasts: [origin],
			strikes: [origin]
		});
		expect(all.filter(playerCaused).map((n) => n.world!.kind)).toEqual(['death', 'strike']);
		const [guns, death, blast, strike] = all;
		const heeds = ['guns', 'blast', 'death', 'strike'] as const;
		expect(heardWorld(origin, [guns!, blast!], 1, heeds)).toBeNull();
		expect(heardWorld(origin, [guns!, death!], 1, heeds)).toBe(death);
		expect(heardWorld(origin, [blast!, strike!], 1, heeds)).toBe(strike);
		// The player's own sound has no `world` and is the player's.
		expect(playerCaused({ at: origin, reach: 1 })).toBe(true);
	});

	it('each kind of foe heeds its own: the grunt anything, the officer the fight, the boss its dead', () => {
		expect(heedOf(WORLD_NOISE, 'tactical')).toEqual(['guns', 'blast', 'death', 'strike']);
		expect(heedOf(WORLD_NOISE, 'officer')).toEqual(['guns', 'death']);
		expect(heedOf(WORLD_NOISE, 'boss')).toEqual(['death']);
		// No role (a run without waves): the officer's.
		expect(heedOf(WORLD_NOISE, undefined)).toEqual(['guns', 'death']);
	});

	it('is standard; ?worldnoise=off is the kill switch', () => {
		expect(worldNoiseEnabled('')).toBe(true);
		expect(worldNoiseEnabled('?worldnoise=off')).toBe(false);
		expect(worldNoiseEnabled('?worldnoise=0')).toBe(false);
	});
});

const street = { x: 0, y: 0, z: boulevard };
const eyeUp = { x: -150, y: 50, z: boulevard };
const behind = facing(eyeUp, { x: -400, y: 50, z: boulevard });
const pilot: Seen = { position: street, afoot: true };
// A friend felled by the player (#1253: the player's doing, so it may alert).
const guns: Noise = { at: street, reach: 400, world: { kind: 'death', foe: 2, by: 'player' } };
const ALL = ['guns', 'blast', 'death', 'strike'] as const;

function run(alert: Alert, quarry: Seen, seconds: number, heeds: typeof ALL | null = ALL) {
	let a = alert;
	const raised: string[] = [];
	for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
		const step = stepAlert(a, world, eyeUp, behind, quarry, STEP_MS, ALERT, heeds);
		a = step.alert;
		if (step.raised) raised.push(step.raised);
	}
	return { alert: a, raised };
}

describe('what a world sound does to its alert (#1150)', () => {
	it('unaware, it hears it: heard, once, at the sound', () => {
		const out = run(createAlert(), { ...pilot, noise: [guns] }, 1);
		expect(out.alert.state).toBe('heard');
		expect(out.alert.at).toEqual(street);
		expect(out.alert.world).toBe(true);
		expect(out.raised).toEqual(['heard']);
	});

	it('with no heed (the switch off), it hears none of it', () => {
		const out = run(createAlert(), { ...pilot, noise: [guns] }, 1, null);
		expect(out.alert.state).toBe('unaware');
	});

	it('it goes back about its sweep in time, as with any sound', () => {
		const once = run(createAlert(), { ...pilot, noise: [guns] }, STEP_MS / 1000).alert;
		expect(run(once, pilot, ALERT.heardMs / 1000 - 1).alert.state).toBe('heard');
		expect(run(once, pilot, ALERT.heardMs / 1000 + 1).alert.state).toBe('unaware');
	});

	it('a newer world sound moves a lead that was a world sound', () => {
		const once = run(createAlert(), { ...pilot, noise: [guns] }, 1).alert;
		const elsewhere = { x: 60, y: 0, z: boulevard };
		const next = run(once, { ...pilot, noise: [{ ...guns, at: elsewhere }] }, 0.1).alert;
		expect(next.at).toEqual(elsewhere);
		expect(next.world).toBe(true);
	});

	it('a lead on the player is never dropped for one: your sound outranks the world', () => {
		const yours = { x: 100, y: 0, z: boulevard };
		const on = run(createAlert(), { ...pilot, noise: [{ at: yours, reach: 400 }] }, 0.1).alert;
		expect(on.world).toBeUndefined();
		const still = run(on, { ...pilot, noise: [guns] }, 1).alert;
		expect(still.at).toEqual(yours);
		// And yours takes over a world lead at once.
		const far = run(createAlert(), { ...pilot, noise: [guns] }, 0.1).alert;
		const taken = run(far, { ...pilot, noise: [guns, { at: yours, reach: 400 }] }, 0.1).alert;
		expect(taken.at).toEqual(yours);
		expect(taken.world).toBeUndefined();
	});

	it('spotted, a world sound neither keeps it on you nor draws it off', () => {
		const spotted: Alert = { ...createAlert(), state: 'spotted', at: street, unseenMs: 0 };
		const elsewhere = { x: 60, y: 0, z: boulevard };
		const noise = [{ ...guns, at: elsewhere }];
		const soon = run(spotted, { ...pilot, noise }, 1).alert;
		expect(soon.state).toBe('spotted');
		expect(soon.at).toEqual(street);
		expect(soon.unseenMs).toBeGreaterThan(900);
		// It loses you on time, to where it had you.
		const lost = run(spotted, { ...pilot, noise }, ALERT.lostMs / 1000 + 0.1).alert;
		expect(lost.state).toBe('heard');
		expect(lost.at).toEqual(street);
	});
});

describe('a foe at large hears the fight (#1150)', () => {
	const rules: RoamRules = { ...roamRules(world, undefined, null, ALERT), learned: null };
	const off: RoamRules = { ...rules, worldNoise: null };
	const at = { x: world.xs[3]!, y: REGULT.stand, z: world.zs[3]! };
	const foe = (role: Role, with_: RoamRules): Lead =>
		startRoam(
			{
				travelled: 0,
				position: at,
				before: at,
				orientation: lookRotation({ x: 0, y: 0, z: 1 }),
				banked: lookRotation({ x: 0, y: 0, z: 1 }),
				health: createHealth('heavy'),
				role
			} as unknown as Lead,
			with_
		);
	// The player far off, quiet and out of sight; a sound two blocks away.
	const sound = { x: world.xs[5]!, y: 10, z: world.zs[3]! };
	const far = { x: at.x - 3000, y: 0, z: at.z - 3000 };
	const BY = { guns: 'foe', blast: 'foe', death: 'player', strike: 'player' } as const;
	const quarry = (kind: keyof typeof BY): Quarry => ({
		position: far,
		afoot: true,
		forward: null,
		noise: [{ at: sound, reach: 2000, world: { kind, foe: 4, by: BY[kind] } }]
	});
	const quiet: Quarry = { position: far, afoot: true, forward: null };

	function walk(lead: Lead, with_: RoamRules, q: Quarry, seconds: number) {
		let now = lead;
		const raised: string[] = [];
		for (let k = 0; k < Math.round((seconds * 1000) / STEP_MS); k++) {
			// The sound for the first second, then nothing.
			const step = stepRoam(now, with_, k < 60 ? q : quiet, STEP_MS);
			now = step.lead;
			if (step.raised) raised.push(step.raised);
		}
		return { lead: now, raised };
	}

	it('the rules carry it by default, and `worldNoise: null` is the old ears', () => {
		expect(rules.worldNoise).toBe(WORLD_NOISE);
		const out = walk(foe('tactical', off), off, quarry('death'), 2);
		expect(out.lead.roam!.alert!.state).toBe('unaware');
	});

	it("a grunt hears a friend go down to the player's guns, shows it, and comes to look", () => {
		const start = foe('tactical', rules);
		const gap0 = Math.hypot(sound.x - at.x, sound.z - at.z);
		const out = walk(start, rules, quarry('death'), 3);
		expect(out.raised).toEqual(['heard']);
		expect(out.lead.roam!.alert!.at).toEqual(sound);
		const p = out.lead.position;
		expect(Math.hypot(sound.x - p.x, sound.z - p.z)).toBeLessThan(gap0 - 20);
	});

	it("#1253: a friend's guns or shells, the player far off, alert no kind of foe", () => {
		for (const role of ['tactical', 'officer', 'boss'] as const)
			for (const kind of ['guns', 'blast'] as const) {
				const out = walk(foe(role, rules), rules, quarry(kind), 2);
				expect(out.raised).toEqual([]);
				expect(out.lead.roam!.alert!.state).toBe('unaware');
			}
	});

	it("the Destroid's barrage draws the grunt, not the officer or the boss", () => {
		expect(walk(foe('tactical', rules), rules, quarry('strike'), 1).raised).toEqual(['heard']);
		expect(walk(foe('officer', rules), rules, quarry('strike'), 1).raised).toEqual([]);
		expect(walk(foe('boss', rules), rules, quarry('strike'), 1).raised).toEqual([]);
		// Every kind comes to where one of its own went down.
		expect(walk(foe('officer', rules), rules, quarry('death'), 1).raised).toEqual(['heard']);
		expect(walk(foe('boss', rules), rules, quarry('death'), 1).raised).toEqual(['heard']);
	});

	it('is the same run twice: seeded, no clock', () => {
		const a = walk(foe('tactical', rules), rules, quarry('death'), 4).lead;
		const b = walk(foe('tactical', rules), rules, quarry('death'), 4).lead;
		expect(a.position).toEqual(b.position);
	});
});
