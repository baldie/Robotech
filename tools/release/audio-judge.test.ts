import { describe, expect, it } from 'vitest';
import { ALARM_PLAYS } from '../../src/core/audio/film';
import {
	codecsFound,
	insertPeakDb,
	flybyUrl,
	insertUrl,
	intruderUrl,
	judgeAudio,
	shieldUrl,
	type AudioMeasurements,
	type FlybyMeasurements,
	type Phase,
	type ShieldMeasurements
} from './audio-judge';

const params = (jetGain: number, jetRate: number, burnerGain = 0, master = 1) => ({
	master,
	jetGain,
	jetRate,
	burnerGain,
	burnerRate: 0.92 + 0.12 * (burnerGain / 0.31)
});

/** What `npm run audio:check` measured on the build that closed #109. */
const measured: AudioMeasurements = {
	state: 'running',
	codec: 'ogg',
	idle: { level: { rms: 0.0321, peak: 0.0756, finite: true }, params: params(0.18, 0.8) },
	full: { level: { rms: 0.0589, peak: 0.1663, finite: true }, params: params(0.315, 1.175) },
	boost: { level: { rms: 0.11, peak: 0.335, finite: true }, params: params(0.36, 1.3, 0.31) },
	muted: { level: { rms: 0, peak: 0, finite: true }, params: params(0.18, 0.8, 0, 0) },
	unmuted: { level: { rms: 0.035, peak: 0.0909, finite: true }, params: params(0.18, 0.8) },
	files: {
		'jet_engine_loop.ogg': { duration: 4.95, channels: 2, peak: 0.6506, rms: 0.1767 },
		'jet_engine_loop.m4a': { duration: 4.95, channels: 2, peak: 0.6495, rms: 0.1768 },
		'afterburner_loop.ogg': { duration: 2.2, channels: 2, peak: 1.0562, rms: 0.2819 },
		'afterburner_loop.m4a': { duration: 2.2, channels: 2, peak: 0.9421, rms: 0.2823 }
	},
	loops: { jet_engine_loop: { start: 0.1, end: 4.85 }, afterburner_loop: { start: 0.1, end: 2.1 } }
};

/** The same run with the engine gain multiplied by `gain` (what ?engine=<dB> does). */
function atGain(gain: number): AudioMeasurements {
	const scale = (p: Phase): Phase => ({
		level: { ...p.level, rms: p.level.rms * gain, peak: p.level.peak * gain },
		params: p.params && {
			...p.params,
			jetGain: p.params.jetGain * gain,
			burnerGain: p.params.burnerGain * gain
		}
	});
	return {
		...measured,
		idle: scale(measured.idle),
		full: scale(measured.full),
		boost: scale(measured.boost),
		muted: scale(measured.muted),
		unmuted: scale(measured.unmuted)
	};
}

describe('judgeAudio', () => {
	it('passes the build as measured, noting the afterburner file that peaks over full scale', () => {
		const { problems, notes } = judgeAudio(measured);
		expect(problems).toEqual([]);
		expect(notes).toEqual([expect.stringContaining('afterburner_loop.ogg peaks over full scale')]);
	});

	it('fails an engine at gain 0: silent', () => {
		expect(judgeAudio(atGain(0)).problems).toContainEqual(expect.stringMatching(/^idle: silent/));
	});

	it('fails an engine at gain 4 even when the windows miss every peak: too hot', () => {
		const hot = atGain(4);
		const missedPeaks = {
			...hot,
			boost: { ...hot.boost, level: { ...hot.boost.level, peak: 0.9 } }
		};
		expect(judgeAudio(missedPeaks).problems).toContainEqual(
			expect.stringMatching(/^boost: too hot/)
		);
	});

	it('fails a sample at full scale as clipping', () => {
		const m = {
			...measured,
			full: { ...measured.full, level: { ...measured.full.level, peak: 1 } }
		};
		expect(judgeAudio(m).problems).toContainEqual(expect.stringMatching(/^full: clips/));
	});

	it('fails a context that never runs, and loops that never start', () => {
		const { problems } = judgeAudio({ ...measured, state: 'suspended', codec: null });
		expect(problems).toContainEqual(expect.stringContaining("'suspended'"));
		expect(problems).toContainEqual(expect.stringContaining('never started'));
	});

	it('fails NaN on the bus', () => {
		const m = {
			...measured,
			idle: { ...measured.idle, level: { ...measured.idle.level, finite: false } }
		};
		expect(judgeAudio(m).problems).toContainEqual(expect.stringContaining('NaN'));
	});

	it('fails an engine that does not answer the throttle, or a boost that adds nothing', () => {
		const flat = { ...measured, full: { ...measured.idle }, boost: { ...measured.idle } };
		const { problems } = judgeAudio(flat);
		expect(problems).toContainEqual(expect.stringMatching(/^full thrust .* over idle/));
		expect(problems).toContainEqual(expect.stringMatching(/^boost .* over full thrust/));
		expect(problems).toContain('The jet loop does not pitch up with thrust');
		expect(problems).toContain('Boost does not light the afterburner layer');
	});

	it('fails a mute that leaves sound on the bus', () => {
		const m = { ...measured, muted: measured.idle };
		expect(judgeAudio(m).problems).toContainEqual(expect.stringMatching(/^muted: not silent/));
	});

	it('fails a codec that will not decode, a missing codec, and a stale encode', () => {
		const files = { ...measured.files };
		files['jet_engine_loop.m4a'] = { error: 'EncodingError' };
		delete files['afterburner_loop.m4a'];
		files['afterburner_loop.ogg'] = { duration: 1.5, channels: 2, peak: 0.5, rms: 0.2 };
		const { problems } = judgeAudio({ ...measured, files });
		expect(problems).toContain('jet_engine_loop.m4a does not decode: EncodingError');
		expect(problems).toContain('afterburner_loop: expected an .ogg and an .m4a, found 1 (no .m4a)');
		expect(problems).toContainEqual(
			expect.stringMatching(/^afterburner_loop.ogg is 1.500 s, shorter/)
		);
	});

	it('judges the intruder (#145) when it was listened for: it must sound, and not clip', () => {
		// Taken with ?engine=off: the intruder alone on the bus.
		const heard: Phase = {
			level: { rms: 0.05, peak: 0.2, finite: true },
			params: { ...params(0, 0), intruderGain: 0.1, intruderPan: 0.2 }
		};
		expect(judgeAudio({ ...measured, intruder: heard }).problems).toEqual([]);
		expect(judgeAudio({ ...measured, intruder: null }).problems).toContainEqual(
			expect.stringMatching(/intruder.*never/i)
		);
		const clipped = { ...heard, level: { ...heard.level, peak: 1.2 } };
		expect(judgeAudio({ ...measured, intruder: clipped }).problems).toContainEqual(
			expect.stringMatching(/^intruder: clips/)
		);
		const nan = { ...heard, level: { ...heard.level, finite: false } };
		expect(judgeAudio({ ...measured, intruder: nan }).problems).toContainEqual(
			expect.stringMatching(/^intruder: .*NaN/)
		);
	});

	it('fails an intruder reading the engine could have made: it must be heard alone', () => {
		// The engine's own idle level, with the intruder's gain up but its loop silent.
		const engineOnly: Phase = {
			level: measured.idle.level,
			params: { ...measured.idle.params!, intruderGain: 0.1, intruderPan: 0 }
		};
		expect(judgeAudio({ ...measured, intruder: engineOnly }).problems).toContainEqual(
			expect.stringMatching(/^intruder: .*engine/)
		);
	});

	it('fails an intruder whose gain is up but whose loop is silent on the bus', () => {
		const cut: Phase = {
			level: { rms: 0, peak: 0, finite: true },
			params: { ...params(0, 0), intruderGain: 0.1, intruderPan: 0 }
		};
		expect(judgeAudio({ ...measured, intruder: cut }).problems).toContainEqual(
			expect.stringMatching(/^intruder: silent/)
		);
	});

	it('fails an intruder reading taken before its gain came up', () => {
		const early: Phase = {
			level: { rms: 0.05, peak: 0.2, finite: true },
			params: { ...params(0, 0), intruderGain: 0, intruderPan: 0 }
		};
		expect(judgeAudio({ ...measured, intruder: early }).problems).toContainEqual(
			expect.stringMatching(/^intruder: .*gain/)
		);
	});
	it('judges one-shots (#168) without loop points, but still both codecs, and not silent', () => {
		const shots: AudioMeasurements = {
			...measured,
			oneShots: ['catapult'],
			catapults: 1,
			files: {
				...measured.files,
				'catapult.ogg': { duration: 1.48, channels: 2, peak: 0.72, rms: 0.1 },
				'catapult.m4a': { duration: 1.49, channels: 2, peak: 0.7, rms: 0.1 }
			}
		};
		expect(judgeAudio(shots).problems).toEqual([]);
		const oggOnly = Object.fromEntries(
			Object.entries(shots.files).filter(([file]) => file !== 'catapult.m4a')
		);
		expect(judgeAudio({ ...shots, files: oggOnly }).problems).toContainEqual(
			expect.stringMatching(/^catapult: expected an .ogg and an .m4a/)
		);
		const quiet = { ...shots.files['catapult.ogg']!, rms: 0 };
		expect(
			judgeAudio({ ...shots, files: { ...shots.files, 'catapult.ogg': quiet } }).problems
		).toContainEqual(expect.stringMatching(/^catapult.ogg is silent/));
	});

	it('fails a catapult stroke that clips the bus, or is silent, or carries NaN (#168 review)', () => {
		const kick = (peak: number, rms = 0.1, finite = true): AudioMeasurements => ({
			...measured,
			kick: { level: { peak, rms, finite }, params: measured.boost.params }
		});
		expect(judgeAudio(kick(0.8)).problems).toEqual([]);
		expect(judgeAudio(kick(1)).problems).toContainEqual(expect.stringMatching(/^kick: clips/));
		expect(judgeAudio(kick(0.8, 0)).problems).toContainEqual(
			expect.stringMatching(/^kick: silent/)
		);
		expect(judgeAudio(kick(0.8, 0.1, false)).problems).toContainEqual(
			expect.stringMatching(/^kick: the master bus carries NaN/)
		);
		expect(judgeAudio({ ...measured, kick: null }).problems).toContainEqual(
			expect.stringMatching(/^The catapult stroke was never heard/)
		);
	});

	it('fails a stroke hold that does not span the kick and the stroke after it', () => {
		const kick = (from: number, to: number, kickAt: number | null): AudioMeasurements => ({
			...measured,
			kick: {
				level: { peak: 0.5, rms: 0.1, finite: true },
				params: measured.boost.params,
				held: { from, to, kickAt }
			}
		});
		expect(judgeAudio(kick(2, 7.6, 6)).problems).toEqual([]);
		expect(judgeAudio(kick(6.5, 9, 6)).problems).toContainEqual(
			expect.stringMatching(/^kick: the hold started after the kick/)
		);
		expect(judgeAudio(kick(2, 7, 6)).problems).toContainEqual(
			expect.stringMatching(/^kick: the hold covers 1.0 s after the kick, not 1.5/)
		);
		expect(judgeAudio(kick(2, 9, null)).problems).toContainEqual(
			expect.stringMatching(/^kick: the hold saw no kick/)
		);
	});

	it('fails a launch where the catapult did not fire exactly once (#168)', () => {
		for (const catapults of [0, 2]) {
			expect(judgeAudio({ ...measured, catapults }).problems).toContainEqual(
				expect.stringMatching(/^The catapult played \d+ times? in one launch/)
			);
		}
		expect(judgeAudio({ ...measured, catapults: 1 }).problems).toEqual([]);
	});
});

describe("David's film clips (#310)", () => {
	it('passes one alarm in the launch, played twice running (#390), and an ignition on boost; no deck, no alarm to count', () => {
		expect(ALARM_PLAYS).toBe(2);
		expect(
			judgeAudio({ ...measured, film: { alarms: ALARM_PLAYS, ignitions: 1 } }).problems
		).toEqual([]);
		expect(judgeAudio({ ...measured, film: { alarms: null, ignitions: 2 } }).problems).toEqual([]);
	});

	it('fails an alarm that never sounded, sounded once, or sounded again, and a boost with no ignition', () => {
		for (const alarms of [0, 1, 2 * ALARM_PLAYS]) {
			expect(judgeAudio({ ...measured, film: { alarms, ignitions: 1 } }).problems).toContainEqual(
				expect.stringMatching(/^The SDF-1 alarm played \d+ times in one launch/)
			);
		}
		expect(
			judgeAudio({ ...measured, film: { alarms: ALARM_PLAYS, ignitions: 0 } }).problems
		).toEqual(["Boost never played the afterburner's ignition"]);
	});
});

describe('codecsFound: which codecs of a sound the check decoded (#570)', () => {
	const file = { duration: 1, channels: 1, peak: 0.5, rms: 0.1 };
	it('finds the .ogg and the .m4a by their exact names', () => {
		expect(codecsFound('door_1', { 'door_1.ogg': file, 'door_1.m4a': file })).toEqual([
			'ogg',
			'm4a'
		]);
		expect(codecsFound('door_1', { 'door_1.m4a': file })).toEqual(['m4a']);
		expect(codecsFound('door_1', {})).toEqual([]);
	});

	it('never takes a longer name that starts the same for the sound', () => {
		const files = {
			'afterburner_loop.ogg': file,
			'afterburner_loop.m4a': file,
			'big_explosion2.ogg': file,
			'big_explosion2.m4a': file
		};
		expect(codecsFound('afterburner', files)).toEqual([]);
		expect(codecsFound('big_explosion', files)).toEqual([]);
	});

	it('counts only the two codecs the game ships: another extension is no pair', () => {
		expect(codecsFound('door_1', { 'door_1.ogg': file, 'door_1.wav': file })).toEqual(['ogg']);
		expect(codecsFound('door_1', { 'door_1.ogg.bak': file, 'door_1.m4a': file })).toEqual(['m4a']);
	});

	it('counts a file that did not decode as found: the decode failure is its own problem', () => {
		expect(
			codecsFound('door_1', { 'door_1.ogg': { error: 'EncodingError' }, 'door_1.m4a': file })
		).toEqual(['ogg', 'm4a']);
	});

	it('names the missing codec when only one was decoded', () => {
		const files = { ...measured.files, 'door_1.ogg': file };
		expect(judgeAudio({ ...measured, files, oneShots: ['door_1'] }).problems).toContain(
			'door_1: expected an .ogg and an .m4a, found 1 (no .m4a)'
		);
	});
});

describe('space ambience (#228)', () => {
	const ambience = (rms: number, ambienceGain = 0.35): Phase => ({
		level: { rms, peak: rms * 6, finite: true },
		params: { ...params(0.18, 0.8), ambienceGain }
	});
	const roll: Phase = {
		level: { rms: 0.04, peak: 0.2, finite: true },
		params: params(0.18, 0.8)
	};

	it('passes a battle heard on its tap and a roll that did not whoosh (#1382)', () => {
		const m = { ...measured, ambience: ambience(0.0006), roll, rollWhooshes: 0 };
		expect(judgeAudio(m).problems).toEqual([]);
	});

	it('passes a quiet stretch of the battle, which is sparse, but not a dead one', () => {
		expect(judgeAudio({ ...measured, ambience: ambience(1e-4) }).problems).toEqual([]);
		expect(judgeAudio({ ...measured, ambience: ambience(0) }).problems).toContainEqual(
			expect.stringMatching(/^ambience: silent/)
		);
	});

	it('fails a battle whose gain never came up', () => {
		expect(judgeAudio({ ...measured, ambience: ambience(0.001, 0) }).problems).toContainEqual(
			'ambience: its gain never came up'
		);
	});

	it('fails a roll that whooshed: turns and rolls are silent since #1382', () => {
		expect(judgeAudio({ ...measured, roll, rollWhooshes: 1 }).problems).toContainEqual(
			expect.stringMatching(/^roll: a hard roll whooshed 1 time/)
		);
	});

	describe('the fly-by (#1382)', () => {
		const heard: FlybyMeasurements = {
			whooshes: { count: 1, gain: 0.15 },
			expectedGain: 0.15,
			tap: { rms: 0.01, peak: 0.1, finite: true }
		};

		it('passes one that whooshed at its gain and reached its tap', () => {
			expect(judgeAudio({ ...measured, flyby: heard }).problems).toEqual([]);
		});

		it('fails one that never whooshed', () => {
			expect(judgeAudio({ ...measured, flyby: null }).problems).toContainEqual(
				'flyby: a fast pass by a building never whooshed'
			);
			const none = { ...heard, whooshes: { count: 0, gain: 0 } };
			expect(judgeAudio({ ...measured, flyby: none }).problems).toContainEqual(
				'flyby: a fast pass by a building never whooshed'
			);
		});

		it('fails one at the wrong gain: the old bank level is too loud', () => {
			const loud = { ...heard, whooshes: { count: 1, gain: 0.3 } };
			expect(judgeAudio({ ...measured, flyby: loud }).problems).toContainEqual(
				'flyby: the whoosh played at gain 0.300, not 0.150'
			);
		});

		it('fails one counted but never at its tap, or clipping', () => {
			expect(judgeAudio({ ...measured, flyby: { ...heard, tap: null } }).problems).toContainEqual(
				expect.stringMatching(/^flyby: the whoosh never reached the bus/)
			);
			const hot = { ...heard, tap: { rms: 0.3, peak: 1.2, finite: true } };
			expect(judgeAudio({ ...measured, flyby: hot }).problems).toContainEqual(
				expect.stringMatching(/^flyby: clips/)
			);
		});

		it('is listened to low in city 5, keeping the query, and not with ?whoosh=off', () => {
			expect(flybyUrl('http://h/?whoosh=-6')).toBe(
				'http://h/?whoosh=-6&biome=city&cityseed=5&intro=0&at=lowrise'
			);
			expect(flybyUrl('http://h/?whoosh=off')).toBeNull();
		});
	});

	it('fails a roll that clips the bus', () => {
		const hot = { ...roll, level: { ...roll.level, peak: 1.2 } };
		expect(judgeAudio({ ...measured, roll: hot }).problems).toContainEqual(
			expect.stringMatching(/^roll: clips/)
		);
	});
});

describe('the disc’s insert click at the ear (#993)', () => {
	const at = (db: number) => 10 ** (db / 20);
	const before = { rms: 0.022, peak: at(-23.4), finite: true };
	/** As the check measured it, on foot in the stereo's shop, one Use press. */
	const heard = (peakDb: number, indoors: boolean | null = true) => ({
		...measured,
		insert: { before, click: { rms: 0.03, peak: at(peakDb), finite: true }, indoors }
	});

	it('passes the click as it reaches the ear since #993, at its level (-5.6 dBFS against -6.2)', () => {
		expect(insertPeakDb()).toBeCloseTo(-6.2, 1);
		const { problems, notes } = judgeAudio(heard(-5.6));
		expect(problems).toEqual([]);
		expect(notes).toContainEqual(expect.stringMatching(/^insert: click peak -5\.6 dBFS/));
	});

	it('fails a click swallowed on its way, as the indoor muffle did before #993 (-13.9 dBFS)', () => {
		expect(judgeAudio(heard(-13.9)).problems).toContainEqual(
			expect.stringMatching(/^insert: the click reaches the ear at -13\.9 dBFS peak/)
		);
	});

	it('fails a press that played no click, and a pose that was not indoors; the muffle off is not judged', () => {
		expect(judgeAudio({ ...measured, insert: null }).problems).toContainEqual(
			expect.stringMatching(/click never played/)
		);
		expect(judgeAudio(heard(-5.6, false)).problems).toContainEqual(
			expect.stringMatching(/not indoors/)
		);
		expect(judgeAudio(heard(-5.6, null)).problems).toEqual([]);
	});

	it('opens the chase at the boombox, keeping the query; none where there is no click', () => {
		expect(insertUrl('http://h/?engine=-6')).toBe('http://h/?engine=-6&at=chase&repairpose=stereo');
		expect(insertUrl('http://h/?film=off')).toBeNull();
		expect(insertUrl('http://h/?cassette=off')).toBeNull();
		expect(insertUrl('http://h/?newsfx=off')).toBeNull();
	});
});

describe('intruderUrl', () => {
	it('loads the same build with the engine, ambience and whoosh off, keeping the rest of the query', () => {
		const alone = 'engine=off&ambience=off&whoosh=off&film=off';
		expect(intruderUrl('http://127.0.0.1:5000/')).toBe(`http://127.0.0.1:5000/?${alone}`);
		expect(intruderUrl('http://h/?engine=-6&intro=1')).toBe(
			'http://h/?engine=off&intro=1&ambience=off&whoosh=off&film=off'
		);
		expect(intruderUrl('http://h/?ambience=-3')).toBe(
			'http://h/?ambience=off&engine=off&whoosh=off&film=off'
		);
	});

	it('skips the intruder when the query turns it off', () => {
		expect(intruderUrl('http://h/?intruder=off')).toBeNull();
		expect(intruderUrl('http://h/?intruder=OFF')).toBeNull();
	});
});

describe('the shield hit (#241)', () => {
	/** As the check measured it: the hit on a graze at ?at=close, then muted through a second graze. */
	const shield: ShieldMeasurements = {
		state: 'running',
		codec: 'ogg',
		graze: {
			hits: 2,
			hit: { rms: 0.062, peak: 0.223, finite: true },
			mutedGain: 0,
			mutedHits: 1,
			muted: { rms: 0, peak: 0, finite: true }
		}
	};
	const files = {
		...measured.files,
		'shield_hit.ogg': { duration: 1, channels: 1, peak: 0.53, rms: 0.08 },
		'shield_hit.m4a': { duration: 1.02, channels: 1, peak: 0.53, rms: 0.08 }
	};
	const withShield = (s: ShieldMeasurements | null): AudioMeasurements => ({
		...measured,
		files,
		oneShots: ['shield_hit'],
		shield: s
	});
	const graze = shield.graze!;

	it('passes the shield as measured', () => {
		expect(judgeAudio(withShield(shield)).problems).toEqual([]);
	});

	it('is not judged when it was not listened for (?shield=off)', () => {
		expect(judgeAudio(measured).problems).toEqual([]);
	});

	it('fails a build with no shield probe', () => {
		expect(judgeAudio(withShield(null)).problems).toEqual([
			'The build exposes no window.__robotechShield'
		]);
	});

	it('fails a shield context that is not running after the launch press', () => {
		expect(judgeAudio(withShield({ ...shield, state: 'suspended' })).problems).toEqual([
			"shield: AudioContext is 'suspended' after the launch press, not 'running'"
		]);
	});

	it('fails a hit sound that never decoded', () => {
		expect(judgeAudio(withShield({ ...shield, codec: null })).problems).toEqual([
			'shield: the hit sound never decoded'
		]);
	});

	it('fails a graze that never played a hit', () => {
		expect(judgeAudio(withShield({ ...shield, graze: null })).problems).toEqual([
			'shield: a graze never played the hit'
		]);
	});

	it('fails a shield that was never grazed: its hit and mute went unheard (#246 review)', () => {
		const noGraze: ShieldMeasurements = { state: shield.state, codec: shield.codec };
		expect(judgeAudio(withShield(noGraze)).problems).toEqual([
			'shield: no graze was provoked, so its hit and mute went unheard'
		]);
	});

	it('fails a hit that never reached the bus, or clips there', () => {
		const silent = { ...graze, hit: { rms: 0, peak: 0, finite: true } };
		expect(judgeAudio(withShield({ ...shield, graze: silent })).problems).toEqual([
			expect.stringMatching(/^shield: the hit never reached the bus/)
		]);
		const hot = { ...graze, hit: { rms: 0.5, peak: 1, finite: true } };
		expect(judgeAudio(withShield({ ...shield, graze: hot })).problems).toEqual([
			expect.stringMatching(/^shield: the hit clips/)
		]);
		const nan = { ...graze, hit: { ...graze.hit, finite: false } };
		expect(judgeAudio(withShield({ ...shield, graze: nan })).problems).toEqual([
			'shield: the bus carries NaN or infinite samples'
		]);
	});

	it('fails a mute that leaves the shield sounding', () => {
		const loud = { ...graze, muted: { rms: 0.05, peak: 0.2, finite: true } };
		expect(judgeAudio(withShield({ ...shield, graze: loud })).problems).toEqual([
			expect.stringMatching(/^shield: muted, not silent/)
		]);
		const open = { ...graze, mutedGain: 1 };
		expect(judgeAudio(withShield({ ...shield, graze: open })).problems).toEqual([
			'shield: the mute left its gain at 1'
		]);
	});

	it('fails a mute that no hit was played through: a quiet bus proves nothing (#246 review)', () => {
		// Chromium leaves an idle GainNode's value where it was: no hit, no glide.
		const quiet = { ...graze, mutedHits: 0, mutedGain: 1 };
		expect(judgeAudio(withShield({ ...shield, graze: quiet })).problems).toEqual([
			'shield: no hit landed while muted, so the mute went unheard'
		]);
	});
});

describe('shieldUrl', () => {
	it('starts at the close pass, which grazes the hull, keeping the rest of the query', () => {
		expect(shieldUrl('http://h/')).toBe('http://h/?intro=0&at=close');
		expect(shieldUrl('http://h/?engine=-6&intro=1&at=flank')).toBe(
			'http://h/?engine=-6&intro=0&at=close'
		);
		expect(shieldUrl('http://h/?shield=on')).toBe('http://h/?shield=on&intro=0&at=close');
	});

	it('is null when the query turns the shield off', () => {
		expect(shieldUrl('http://h/?shield=off')).toBeNull();
		expect(shieldUrl('http://h/?shield=OFF')).toBeNull();
	});

	it('is null when the query turns the shield hit sound off (#720)', () => {
		expect(shieldUrl('http://h/?shieldsfx=off')).toBeNull();
	});
});
