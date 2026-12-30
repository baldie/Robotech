import { describe, expect, it } from 'vitest';
import { FOE_LOOKS } from '../foes/pods';
import { stings } from '../body/events';
import { createIntro, defaultIntroTuning, stepIntro } from '../intro/launch';
import { STEP_MS } from '../loop';
import {
	alarmDue,
	alertSound,
	breachTorn,
	BATTLE_GAP_S,
	BURNER_GAP_MS,
	BATTLE_IDLE,
	FILM_CLIPS,
	FILM_CLIP_NAMES,
	FILM_USES,
	HEARD_NEAR,
	NEW_SFX,
	PREVIOUS_FILM_USES,
	PREVIOUS_SFX,
	clipEnd,
	clipStart,
	filmGain,
	formChanged,
	gearActuated,
	nextVariant,
	pickFilmLevel,
	pickFilmSet,
	scheduleBattle,
	setClips,
	stepBurner,
	tookOff,
	BURNER_IDLE,
	type FilmClip
} from './film';

/** A seeded stand-in for Math.random, so the schedule is repeatable. */
function seeded(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The new uses and the previous, for checks that hold of both. */
const BOTH = [...Object.values(FILM_USES), ...Object.values(PREVIOUS_FILM_USES)];

/** David's cleaner effects (#728), by the name each ships as. */
const CLEANER = [
	'building_explosion',
	'exiting_veritech',
	'explosion',
	'heavy_laser_beam',
	'mech_footstep_clean',
	'mech_gun_movement',
	'mech_jump_1',
	'mech_jump_2',
	'mech_takeoff',
	'single_laser_fired_1',
	'single_laser_fired_2',
	'veritech_gunfire',
	'veritech_transform'
];

describe("David's film clips (#310)", () => {
	it('lists the ten files he supplied, his thirteen cleaner ones (#728), his disc insert (#881), his airlock close (#850), his lift chime (#867), his tram chime (#1016), his intruder alert (#1007), his Zentradi chatter (#1257), his hangar lift (#2419) and his extra explosion (#3743), by name', () => {
		expect(Object.keys(FILM_CLIPS).sort()).toEqual(
			[
				'actuator',
				'afterburner',
				'afterburner2',
				'big_explosion',
				'big_explosion2',
				'gunfire',
				'machine_gun',
				'machine_gun_fire',
				'mech_footstep',
				'sdf1_alarm',
				...CLEANER,
				'boombox_disc_insert',
				'airlock_close',
				'elevator_has_arrived',
				'arrival_and_departure_chime',
				'intruder_alerted',
				'zentradi_chatter_low',
				'zentradi_chatter_miriya_b',
				'hangar_lift',
				'extra_explosion'
			].sort()
		);
	});

	it('starts and ends every clip inside its file', () => {
		for (const clip of FILM_CLIP_NAMES) {
			expect(clipStart(clip)).toBeGreaterThanOrEqual(0);
			expect(clipEnd(clip)).toBeGreaterThan(clipStart(clip) + 0.3);
			expect(clipEnd(clip)).toBeLessThanOrEqual(FILM_CLIPS[clip].seconds);
		}
	});

	it('lands each use at its target loudness, whatever the clip measured', () => {
		for (const use of BOTH) {
			for (const clip of use.clips) {
				const gain = filmGain(clip, use.lufs);
				const heard = FILM_CLIPS[clip].lufs + 20 * Math.log10(gain);
				expect(heard).toBeCloseTo(use.lufs, 6);
			}
		}
	});

	it('never takes a clip past full scale on its own: every gain leaves headroom', () => {
		for (const use of BOTH) {
			for (const clip of use.clips) {
				const peak = FILM_CLIPS[clip].peakDb + 20 * Math.log10(filmGain(clip, use.lufs));
				// The loudest use, boost's ignition, peaks about 10 dB under full scale alone.
				expect(peak).toBeLessThan(-6);
			}
		}
	});

	it('plays the disc’s click where the pilot stands, loud enough to hear over the song it leads into (#993)', () => {
		expect(HEARD_NEAR.has('discInsert')).toBe(true);
		// David still could not hear it at #884's -28: 4 LU up, its loudest 0.4 s about -20.
		expect(FILM_USES.discInsert.lufs).toBeGreaterThanOrEqual(-24);
		// The world beyond the walls is never heard as if beside the pilot.
		for (const use of ['carBlast', 'buildingBlast', 'foeGun', 'shutterSlam', 'playerGun'] as const)
			expect(HEARD_NEAR.has(use)).toBe(false);
	});

	it('sits every use under the music (-14.8 LUFS): effects, not the score', () => {
		for (const use of BOTH) expect(use.lufs).toBeLessThan(-17);
	});
});

describe('David’s cleaner effects (#728)', () => {
	it('play wherever a film clip they replace did, at its level: the mix holds', () => {
		for (const [name, use] of Object.entries(FILM_USES)) {
			const was = PREVIOUS_FILM_USES[name as keyof typeof FILM_USES];
			expect(use.lufs, name).toBe(was.lufs);
		}
	});

	it('are all heard somewhere, and the film’s footstep is no longer fetched', () => {
		const heard = setClips(NEW_SFX);
		for (const clip of CLEANER) expect(heard, clip).toContain(clip);
		expect(heard).not.toContain('mech_footstep');
	});

	it('?newsfx=off plays the previous sounds, none of the new', () => {
		expect(pickFilmSet('?newsfx=off')).toBe(PREVIOUS_SFX);
		expect(pickFilmSet('?newsfx=OFF')).toBe(PREVIOUS_SFX);
		expect(pickFilmSet('')).toBe(NEW_SFX);
		expect(pickFilmSet('?newsfx=on')).toBe(NEW_SFX);
		const old = setClips(PREVIOUS_SFX);
		for (const clip of CLEANER) expect(old, clip).not.toContain(clip);
		expect(PREVIOUS_SFX.uses.transform.clips).toEqual(['actuator']);
		expect(PREVIOUS_SFX.uses.kill.clips).toEqual([
			'big_explosion',
			'big_explosion2',
			'extra_explosion'
		]);
		expect(PREVIOUS_SFX.uses.takeoff.clips).toEqual([]);
		expect(PREVIOUS_SFX.uses.hop.clips).toEqual([]);
		expect(PREVIOUS_SFX.footstep.clip).toBe('mech_footstep');
	});
});

describe('the intruder alert (#1007)', () => {
	it('is David’s clip, at the ear, in the shipped set', () => {
		expect(FILM_USES.alert.clips).toEqual(['intruder_alerted']);
		expect(setClips(NEW_SFX)).toContain('intruder_alerted');
		expect(clipStart('intruder_alerted')).toBeGreaterThan(0);
		expect(alertSound(NEW_SFX, 1)).toBe('clip');
		expect(alertSound(pickFilmSet(''), 1)).toBe('clip');
	});

	it('is heard from every foe kind that spots you', () => {
		for (const [model, look] of Object.entries(FOE_LOOKS)) {
			expect(look.sting, model).not.toBeNull();
			expect(stings(look.sting, 'spotted'), model).toBe(true);
		}
	});

	it('?alertsfx=off, ?newsfx=off or ?film=off play the synthesised sting instead', () => {
		for (const search of [
			'?alertsfx=off',
			'?alertsfx=OFF',
			'?newsfx=off',
			'?newsfx=off&alertsfx=off'
		]) {
			const set = pickFilmSet(search);
			expect(alertSound(set, 1), search).toBe('sting');
			expect(setClips(set), search).not.toContain('intruder_alerted');
		}
		expect(alertSound(NEW_SFX, null)).toBe('sting');
		// Only the alert goes back: the rest of David's set stays.
		expect(pickFilmSet('?alertsfx=off').uses.kill).toBe(NEW_SFX.uses.kill);
		expect(pickFilmSet('?alertsfx=on')).toBe(NEW_SFX);
	});
});

describe('David’s extra explosion (#3743)', () => {
	const EXPLOSION_USES = [
		'battleBlast',
		'kill',
		'breachBlast',
		'missileBurst',
		'carBlast',
		'buildingBlast',
		'hullEcho'
	] as const;

	it('joins the turns across every explosion use while keeping every existing explosion in its turn', () => {
		expect(FILM_USES.battleBlast.clips).toEqual([
			'big_explosion',
			'big_explosion2',
			'extra_explosion'
		]);
		for (const use of ['kill', 'breachBlast', 'missileBurst', 'carBlast'] as const)
			expect(FILM_USES[use].clips, use).toEqual(['explosion', 'extra_explosion']);
		expect(FILM_USES.buildingBlast.clips).toEqual(['building_explosion', 'extra_explosion']);
		expect(FILM_USES.hullEcho.clips).toEqual([
			'explosion',
			'building_explosion',
			'extra_explosion'
		]);
		for (const use of EXPLOSION_USES)
			expect(PREVIOUS_FILM_USES[use].clips, `previous ${use}`).toEqual([
				'big_explosion',
				'big_explosion2',
				'extra_explosion'
			]);
		expect(setClips(NEW_SFX)).toContain('extra_explosion');
		expect(setClips(PREVIOUS_SFX)).toContain('extra_explosion');
	});
});

describe('the Battloid thruster hop (#742)', () => {
	it('pushes off on David’s two jumps in turn, at a battle pod’s jump level', () => {
		expect(FILM_USES.hop.clips).toEqual(['mech_jump_1', 'mech_jump_2']);
		expect(FILM_USES.hop.lufs).toBe(FILM_USES.foeJump.lufs);
	});
});

describe('nextVariant', () => {
	it('alternates between the two takes of one sound', () => {
		const clips: readonly FilmClip[] = ['afterburner', 'afterburner2'];
		let n = 0;
		const got = Array.from({ length: 4 }, () => clips[nextVariant(clips, n++)]);
		expect(got).toEqual(['afterburner', 'afterburner2', 'afterburner', 'afterburner2']);
	});
});

describe('pickFilmLevel', () => {
	it('reads ?film=off as none, a dB value as a trim, anything else as unity', () => {
		expect(pickFilmLevel('?film=off')).toBeNull();
		expect(pickFilmLevel('?film=-6')).toBeCloseTo(0.501, 3);
		expect(pickFilmLevel('')).toBe(1);
	});
});

describe('stepBurner: the boost ignition', () => {
	it('fires once as boost lights, and not again while it is held', () => {
		let state = BURNER_IDLE;
		const fired: boolean[] = [];
		for (const boost of [false, true, true, true]) {
			const step = stepBurner(state, boost, 16);
			state = step.state;
			fired.push(step.ignite);
		}
		expect(fired).toEqual([false, true, false, false]);
	});

	it('says to cut the ignition when boost lets go', () => {
		let state = stepBurner(BURNER_IDLE, true, 16).state;
		const step = stepBurner(state, false, 16);
		state = step.state;
		expect(step.release).toBe(true);
		expect(stepBurner(state, false, 16).release).toBe(false);
	});

	it('does not stutter on a boost tapped faster than BURNER_GAP_MS', () => {
		let state = stepBurner(BURNER_IDLE, true, 16).state;
		state = stepBurner(state, false, 16).state;
		expect(stepBurner(state, true, 16).ignite).toBe(false);
		state = stepBurner(state, false, BURNER_GAP_MS).state;
		expect(stepBurner(state, true, 16).ignite).toBe(true);
	});
});

describe('scheduleBattle: the battle ambience fire', () => {
	it('waits for the bed to fade in, then fires now and then, never closer than the gap', () => {
		const random = seeded(310);
		let state = BATTLE_IDLE;
		const times: number[] = [];
		for (let ms = 0; ms < 120_000; ms += 50) {
			const step = scheduleBattle(state, 50, random);
			state = step.state;
			if (step.shot) times.push(ms / 1000);
		}
		expect(times[0]).toBeGreaterThanOrEqual(BATTLE_GAP_S[0]);
		for (let i = 1; i < times.length; i++) {
			expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(BATTLE_GAP_S[0] - 0.05);
			expect(times[i]! - times[i - 1]!).toBeLessThanOrEqual(BATTLE_GAP_S[1] + 0.05);
		}
	});

	it('plays every gun and all three explosions, panned across the field, quieter than the bed’s loudest', () => {
		const random = seeded(7);
		let state = BATTLE_IDLE;
		const seen = new Set<FilmClip>();
		for (let i = 0; i < 20_000; i++) {
			const step = scheduleBattle(state, 50, random);
			state = step.state;
			if (!step.shot) continue;
			seen.add(step.shot.clip);
			expect(Math.abs(step.shot.pan)).toBeLessThanOrEqual(0.8);
			expect(step.shot.gain).toBeGreaterThan(0);
			expect(step.shot.gain).toBeLessThanOrEqual(1);
		}
		expect([...seen].sort()).toEqual(
			[
				'big_explosion',
				'big_explosion2',
				'extra_explosion',
				'gunfire',
				'machine_gun',
				'machine_gun_fire'
			].sort()
		);
	});
});

describe('the triggers, between two steps', () => {
	it('knows the step the breach was torn open (#390)', () => {
		const m = (opened: boolean) => ({ mission: { opened } });
		expect(breachTorn(m(false), m(true))).toBe(true);
		expect(breachTorn(m(true), m(true))).toBe(false);
		expect(breachTorn(m(false), m(false))).toBe(false);
	});

	it('sounds the alarm as the deck beat starts, and as the arrival comes down', () => {
		const at = (phase: string, phaseMs = 0) => ({ intro: { phase, phaseMs } });
		expect(alarmDue(at('deck'), at('deck', 16))).toBe(true);
		expect(alarmDue(at('title'), at('deck'))).toBe(false);
		expect(alarmDue(at('deck', 16), at('deck', 32))).toBe(false);
		expect(alarmDue({ arrival: { ms: 0 } }, { arrival: { ms: 16 } })).toBe(true);
		expect(alarmDue({ arrival: { ms: 16 } }, { arrival: { ms: 32 } })).toBe(false);
		expect(alarmDue({ intro: null, arrival: null }, { intro: null, arrival: null })).toBe(false);
	});

	it('sounds the alarm once on every deck beat, the replay from the deck too (#2053)', () => {
		// The pass as main.ts steps it: the title (a press) or the replay's deck, on to flight.
		const alarms = (from: 'title' | 'deck') => {
			let intro = createIntro(from, defaultIntroTuning);
			let count = 0;
			for (let i = 0; i < 600; i++) {
				const next = stepIntro(intro, STEP_MS, i === 10, defaultIntroTuning, 0);
				if (alarmDue({ intro }, { intro: next })) count++;
				intro = next;
			}
			expect(intro.phase).not.toBe('deck');
			return count;
		};
		expect(alarms('title')).toBe(1);
		expect(alarms('deck')).toBe(1);
	});

	it('turns the actuator on a transform press, either way', () => {
		expect(formChanged({ form: 'fighter' }, { form: 'guardian' })).toBe(true);
		expect(formChanged({ form: 'guardian' }, { form: 'battloid' })).toBe(true);
		expect(formChanged({ form: 'guardian' }, { form: 'guardian' })).toBe(false);
		expect(formChanged(null, null)).toBe(false);
	});

	it('takes off only on a press back to Fighter (#728)', () => {
		expect(tookOff({ form: 'guardian' }, { form: 'fighter' })).toBe(true);
		expect(tookOff({ form: 'battloid' }, { form: 'fighter' })).toBe(true);
		expect(tookOff({ form: 'fighter' }, { form: 'guardian' })).toBe(false);
		expect(tookOff({ form: 'fighter' }, { form: 'fighter' })).toBe(false);
		expect(tookOff(null, { form: 'fighter' })).toBe(false);
	});

	it("turns the actuator on core's gear event, either way, and only then (#1850 review)", () => {
		expect(gearActuated({ gear: 'down' })).toBe(true);
		expect(gearActuated({ gear: 'up' })).toBe(true);
		expect(gearActuated({})).toBe(false);
		expect(gearActuated(undefined)).toBe(false);
	});
});
