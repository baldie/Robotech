// What the audio smoke check (#109) treats as broken, kept apart from
// Playwright so it can be unit tested. It catches *broken*, never judges
// *good*: silence, clipping, a mute that does not mute, an engine that does not
// answer the throttle, a file that will not decode. Mix balance is David's
// (constitution §6, §7); nothing here is a target for it.

import { ALARM_PLAYS, FILM_CLIPS, FILM_USES, pickFilmSet } from '../../src/core/audio/film';
import { pickShieldSfx } from '../../src/core/audio/shield';

/** One stretch of the master bus, linear full scale (1 = 0 dBFS). */
export interface Level {
	readonly rms: number;
	readonly peak: number;
	readonly finite: boolean;
}

/** The engine graph's AudioParams, as window.__robotechAudio.params() reads them. */
export interface Params {
	readonly master: number;
	readonly jetGain: number;
	readonly jetRate: number;
	readonly burnerGain: number;
	readonly burnerRate: number;
	/** The intruder's flight loop (#145). */
	readonly intruderGain?: number;
	readonly intruderPan?: number;
	/** The battle ambience's gain (#228). */
	readonly ambienceGain?: number;
}

export interface Phase {
	readonly level: Level;
	readonly params: Params | null;
	/**
	 * For a level held on the audio thread (#168 review): the span it covers
	 * and when the catapult's kick started, in context seconds.
	 */
	readonly held?: { readonly from: number; readonly to: number; readonly kickAt: number | null };
	/** A layer's own tap, read alongside the master (#228 review: the whoosh during the roll). */
	readonly tap?: Level;
}

/** How long after the kick the stroke's hold must reach: the catapult's sound. */
export const KICK_SPAN_S = 1.5;

export type Decoded =
	| {
			readonly duration: number;
			readonly channels: number;
			readonly rms: number;
			readonly peak: number;
	  }
	| { readonly error: string };

/**
 * The shield's hit sound (#241), read from window.__robotechShield: the
 * shield plays through its own small context, off the engine's probe.
 */
export interface ShieldMeasurements {
	/** Its AudioContext's state shortly after the launch press. */
	readonly state: string;
	/** The codec its hit decoded in, null if it never did. */
	readonly codec: string | null;
	/**
	 * A page started on a close pass that grazes the hull (shieldUrl): null if
	 * no hit ever played there. Absent, it was not provoked: that fails too.
	 */
	readonly graze?: {
		/** Hits started before the mute. */
		readonly hits: number;
		/** The shield's own bus, loudest window from the first hit on. */
		readonly hit: Level;
		/** Its master gain once muted. */
		readonly mutedGain: number | null;
		/** Hits started while muted: 0 means the mute was heard on a quiet bus only. */
		readonly mutedHits: number;
		/** The shield's bus, loudest window while muted. */
		readonly muted: Level;
	} | null;
}

export interface AudioMeasurements {
	/** AudioContext state shortly after the launch press. */
	readonly state: string;
	/** The codec the engine loops play in. */
	readonly codec: string | null;
	readonly idle: Phase;
	readonly full: Phase;
	readonly boost: Phase;
	readonly muted: Phase;
	readonly unmuted: Phase;
	/** With only the Music button pressed (#274): the sound effects still play. Absent if not listened for. */
	readonly musicMuted?: Phase;
	/**
	 * The bus once the intruder's flight sound has started (#145), on a page
	 * loaded with `?engine=off` so it is the only sound there: null if it was
	 * waited for and never started, absent if it was not listened for.
	 */
	readonly intruder?: Phase | null;
	/** Every encoded loop and one-shot, decoded by the browser, by file name. */
	readonly files: Readonly<Record<string, Decoded>>;
	/** loops.json: where each loop sits in its file, in seconds. */
	readonly loops: Readonly<Record<string, { readonly start: number; readonly end: number }>>;
	/** Sounds played whole, with no loop points (#168, tools/audio/sfx-loops SFX_ONESHOTS). */
	readonly oneShots?: readonly string[];
	/** Times the catapult's one-shot started in the one launch (#168); absent if not read. */
	readonly catapults?: number;
	/**
	 * David's film clips (#310), as counted by the probe: alarms sounded by the
	 * end of the launch (null when the run had no deck beat to sound one), and
	 * boost ignitions by the end of the boost phase. Absent with `?film=off`.
	 */
	readonly film?: { readonly alarms: number | null; readonly ignitions: number };
	/**
	 * The bus from the catapult's kick through the stroke (#168 review): the
	 * one-shot over the jet and the full burner. Null if the stroke was
	 * listened for and never came, absent if not listened for.
	 */
	readonly kick?: Phase | null;
	/**
	 * The battle ambience (#228) on its own tap, before the master, with the
	 * engine at idle over it. Absent if it was not listened for.
	 */
	readonly ambience?: Phase;
	/** The master bus while the craft rolls hard (#228); absent if not listened for. */
	readonly roll?: Phase;
	/**
	 * Whooshes started by that roll: none since #1382, which moved the whoosh
	 * from turns and rolls to fly-bys. Absent if not read.
	 */
	readonly rollWhooshes?: number;
	/**
	 * The fly-by (#1382), on a page started low in a city street and boosted
	 * past its walls: null if no fly-by ever whooshed, absent if not listened for.
	 */
	readonly flyby?: FlybyMeasurements | null;
	/** The shield's hit (#241): null if the build exposes no probe, absent with ?shield=off. */
	readonly shield?: ShieldMeasurements | null;
	/**
	 * The disc going into the boombox (#993), on foot indoors at the stereo:
	 * null if the press never played the click, absent if not listened for.
	 */
	readonly insert?: InsertMeasurements | null;
}

/** The fly-by's whoosh (#1382): how many played and the last one's gain, on the whoosh's own tap. */
export interface FlybyMeasurements {
	readonly whooshes: { readonly count: number; readonly gain: number };
	/** The gain the build should play it at: FLYBY_GAIN times the `?whoosh=` trim. */
	readonly expectedGain: number;
	/** The whoosh's own tap, held on the audio thread through the rush; null if the hold never covered it. */
	readonly tap: Level | null;
}

/** The disc's insert click (#993) at the ear: the master bus round one real Use press at the boombox. */
export interface InsertMeasurements {
	/** The master's analyser windows over a second before the press: the shop's own bed. */
	readonly before: Level;
	/** The master's peak held on the audio thread from just before the press through the click's loud part. */
	readonly click: Level;
	/** The pilot was under a roof (the muffle's indoors) when the disc went in; null with the muffle off. */
	readonly indoors: boolean | null;
}

/**
 * How far under its own level (dB) the click's peak may reach the ear: the
 * stereo panner and the codec move a peak a little, never this far. The
 * indoor muffle's low-pass took 12 dB off it before #993.
 */
export const INSERT_SLACK_DB = 3;

/**
 * The peak (dBFS) the disc's insert click reaches the ear at, from beside the
 * boombox, at FILM_USES.discInsert's level: its clip's peak, turned to that
 * level, at full scale (core/audio/cassetteSong INSERT_NEAR).
 */
export function insertPeakDb(): number {
	const clip = FILM_CLIPS.boombox_disc_insert;
	return FILM_USES.discInsert.lufs + (clip.peakDb - clip.lufs);
}

export const dB = (linear: number): number => (linear > 0 ? 20 * Math.log10(linear) : -Infinity);

/** Below this RMS a playing engine counts as silent. The engine idles near -30 dBFS. */
export const SILENT_DBFS = -60;
/** A muted bus must stay under this peak. */
export const MUTED_DBFS = -80;
/**
 * Louder than this RMS is broken, not a mix choice: the engine is broadband
 * roar with about 10 dB between RMS and peak, so a bus this hot clips. The
 * loudest moment (boost) measures near -19 dBFS. Short listening windows can
 * miss the odd peak; this cannot.
 */
export const LOUD_DBFS = -12;
/** Anything at or over full scale clips at the output. */
export const CLIP = 1;
/** Full thrust must out-level idle by at least this; the mix gives about 6 dB. */
export const THRUST_STEP_DB = 1;
/** Lighting the afterburner must add at least this. */
export const BOOST_STEP_DB = 0.5;
/**
 * Below this RMS the battle ambience (#228) is dead, not quiet. It is a
 * sparse recording, whose gaps between distant thumps fall near -65 dBFS on
 * its tap, so the engine's silence floor would fail it on a quiet second.
 */
export const AMBIENCE_SILENT_DBFS = -90;
/** Encoder priming may move a file's length; more than a guard band means a stale encode. */
export const DURATION_SLACK_S = 0.1;

const fmt = (linear: number) => `${dB(linear).toFixed(1)} dBFS`;

export interface AudioVerdict {
	/** Broken: any of these fails the check. */
	readonly problems: string[];
	/** Worth a look, not broken. */
	readonly notes: string[];
}

/** What is broken (empty means the audio works) and what is merely worth a look. */
export function judgeAudio(m: AudioMeasurements): AudioVerdict {
	const problems: string[] = [];
	const notes: string[] = [];
	if (m.state !== 'running') {
		problems.push(`AudioContext is '${m.state}' after the launch press, not 'running'`);
	}
	if (m.codec === null) problems.push('The engine loops never started playing');

	if (m.catapults !== undefined && m.catapults !== 1) {
		problems.push(
			`The catapult played ${m.catapults} time${m.catapults === 1 ? '' : 's'} in one launch, not once`
		);
	}
	if (m.kick === null) problems.push('The catapult stroke was never heard');
	if (m.film) {
		// Sounded once, which is ALARM_PLAYS plays of the clip: twice running since #390.
		if (m.film.alarms !== null && m.film.alarms !== ALARM_PLAYS) {
			problems.push(
				`The SDF-1 alarm played ${m.film.alarms} times in one launch, not ${ALARM_PLAYS} (once, twice running)`
			);
		}
		if (m.film.ignitions < 1) problems.push("Boost never played the afterburner's ignition");
	}
	if (m.kick) {
		const { level } = m.kick;
		if (!level.finite) problems.push('kick: the master bus carries NaN or infinite samples');
		if (!(dB(level.rms) > SILENT_DBFS)) {
			problems.push(`kick: silent (RMS ${fmt(level.rms)}, floor ${SILENT_DBFS} dBFS)`);
		}
		if (!(level.peak < CLIP)) problems.push(`kick: clips (peak ${fmt(level.peak)})`);
		const { held } = m.kick;
		if (held) {
			if (held.kickAt === null) problems.push('kick: the hold saw no kick');
			else if (held.from > held.kickAt) problems.push('kick: the hold started after the kick');
			else if (!(held.to - held.kickAt >= KICK_SPAN_S)) {
				problems.push(
					`kick: the hold covers ${(held.to - held.kickAt).toFixed(1)} s after the kick, not ${KICK_SPAN_S}`
				);
			}
		}
	}
	if (m.insert === null) problems.push('The disc went into the boombox and its click never played');
	if (m.insert) {
		const { click, before, indoors } = m.insert;
		const want = insertPeakDb() - INSERT_SLACK_DB;
		if (indoors === false) problems.push('insert: the pilot was not indoors at the boombox');
		if (!click.finite) problems.push('insert: the master bus carries NaN or infinite samples');
		if (!(click.peak < CLIP)) problems.push(`insert: clips (peak ${fmt(click.peak)})`);
		if (!(dB(click.peak) >= want)) {
			problems.push(
				`insert: the click reaches the ear at ${fmt(click.peak)} peak, under ${want.toFixed(1)} dBFS: swallowed on its way`
			);
		}
		notes.push(
			`insert: click peak ${fmt(click.peak)} at the ear (its level says ${insertPeakDb().toFixed(1)} dBFS), the shop's bed ${fmt(before.peak)} peak`
		);
	}
	if (m.intruder === null) problems.push("The intruder's flight sound never started");
	if (m.intruder) {
		// Only the intruder may be playing, or the engine could pass for it.
		const p = m.intruder.params;
		if (!p || p.jetGain > 0 || p.burnerGain > 0) {
			problems.push('intruder: not heard alone; the engine was playing (load it with ?engine=off)');
		}
		if (!((p?.intruderGain ?? 0) > 0)) problems.push('intruder: its gain never came up');
	}
	if (m.ambience) {
		const { level, params } = m.ambience;
		if (!level.finite) problems.push('ambience: the battle carries NaN or infinite samples');
		if (!((params?.ambienceGain ?? 0) > 0)) problems.push('ambience: its gain never came up');
		if (!(dB(level.rms) > AMBIENCE_SILENT_DBFS)) {
			problems.push(`ambience: silent (RMS ${fmt(level.rms)}, floor ${AMBIENCE_SILENT_DBFS} dBFS)`);
		}
		if (!(level.peak < CLIP)) problems.push(`ambience: clips (peak ${fmt(level.peak)})`);
	}
	if (m.rollWhooshes !== undefined && m.rollWhooshes > 0)
		problems.push(
			`roll: a hard roll whooshed ${m.rollWhooshes} time(s); turns and rolls are silent since #1382`
		);
	if (m.flyby === null) problems.push('flyby: a fast pass by a building never whooshed');
	if (m.flyby) {
		const { whooshes, expectedGain, tap } = m.flyby;
		if (whooshes.count < 1) problems.push('flyby: a fast pass by a building never whooshed');
		else if (!(Math.abs(whooshes.gain - expectedGain) < 1e-6))
			problems.push(
				`flyby: the whoosh played at gain ${whooshes.gain.toFixed(3)}, not ${expectedGain.toFixed(3)}`
			);
		else if (!tap || !(dB(tap.peak) > SILENT_DBFS))
			problems.push(
				`flyby: the whoosh never reached the bus (tap peak ${fmt(tap?.peak ?? 0)}, floor ${SILENT_DBFS} dBFS)`
			);
		else if (!tap.finite) problems.push('flyby: the whoosh carries NaN or infinite samples');
		else if (!(tap.peak < CLIP)) problems.push(`flyby: clips (peak ${fmt(tap.peak)})`);
	}
	if (m.shield === null) problems.push('The build exposes no window.__robotechShield');
	if (m.shield) judgeShield(m.shield, problems);
	const playing = {
		...(m.roll ? { roll: m.roll } : {}),
		idle: m.idle,
		full: m.full,
		boost: m.boost,
		unmuted: m.unmuted,
		...(m.musicMuted ? { musicMuted: m.musicMuted } : {}),
		...(m.intruder ? { intruder: m.intruder } : {})
	};
	for (const [name, { level }] of Object.entries({ ...playing, muted: m.muted })) {
		if (!level.finite) problems.push(`${name}: the master bus carries NaN or infinite samples`);
	}
	for (const [name, { level }] of Object.entries(playing)) {
		if (!(dB(level.rms) > SILENT_DBFS)) {
			problems.push(`${name}: silent (RMS ${fmt(level.rms)}, floor ${SILENT_DBFS} dBFS)`);
		}
		if (!(level.peak < CLIP)) problems.push(`${name}: clips (peak ${fmt(level.peak)})`);
		if (!(dB(level.rms) < LOUD_DBFS)) {
			problems.push(
				`${name}: too hot to have headroom (RMS ${fmt(level.rms)}, ceiling ${LOUD_DBFS} dBFS)`
			);
		}
	}

	if (!(dB(m.full.level.rms) - dB(m.idle.level.rms) >= THRUST_STEP_DB)) {
		problems.push(
			`full thrust (${fmt(m.full.level.rms)}) is not ${THRUST_STEP_DB} dB over idle (${fmt(m.idle.level.rms)})`
		);
	}
	if (!(dB(m.boost.level.rms) - dB(m.full.level.rms) >= BOOST_STEP_DB)) {
		problems.push(
			`boost (${fmt(m.boost.level.rms)}) is not ${BOOST_STEP_DB} dB over full thrust (${fmt(m.full.level.rms)})`
		);
	}
	const [idle, full, boost] = [m.idle.params, m.full.params, m.boost.params];
	if (!idle || !full || !boost) problems.push('The engine graph reported no parameters');
	else {
		if (!(full.jetRate > idle.jetRate)) problems.push('The jet loop does not pitch up with thrust');
		if (!(full.jetGain > idle.jetGain))
			problems.push('The jet loop does not get louder with thrust');
		if (!(boost.burnerGain > full.burnerGain))
			problems.push('Boost does not light the afterburner layer');
	}

	if (!(dB(m.muted.level.peak) < MUTED_DBFS)) {
		problems.push(
			`muted: not silent (peak ${fmt(m.muted.level.peak)}, ceiling ${MUTED_DBFS} dBFS)`
		);
	}

	const oneShots = m.oneShots ?? [];
	const lengths = new Map<string, number[]>();
	for (const [file, decoded] of Object.entries(m.files)) {
		if ('error' in decoded) {
			problems.push(`${file} does not decode: ${decoded.error}`);
			continue;
		}
		const name = file.replace(/\.[^.]+$/, '');
		const loop = m.loops[name];
		if (oneShots.includes(name)) {
			// Played whole: no loop points to fall short of.
		} else if (!loop) problems.push(`${file} has no loop points in loops.json`);
		else if (decoded.duration < loop.end) {
			problems.push(
				`${file} is ${decoded.duration.toFixed(3)} s, shorter than its loop end ${loop.end} s`
			);
		}
		if (!(dB(decoded.rms) > SILENT_DBFS))
			problems.push(`${file} is silent (RMS ${fmt(decoded.rms)})`);
		// The game plays every loop well under unity gain, so a file over full
		// scale only clips if the mix is pushed; the bus check above catches that.
		if (!(decoded.peak < CLIP)) notes.push(`${file} peaks over full scale (${fmt(decoded.peak)})`);
		lengths.set(name, [...(lengths.get(name) ?? []), decoded.duration]);
	}
	for (const name of [...Object.keys(m.loops), ...oneShots]) {
		const found = codecsFound(name, m.files);
		if (found.length < CODECS.length) {
			const missing = CODECS.filter((codec) => !found.includes(codec)).map((c) => `.${c}`);
			problems.push(
				`${name}: expected an .ogg and an .m4a, found ${found.length}` +
					(found.length ? ` (no ${missing.join(', ')})` : '')
			);
		}
		const ds = lengths.get(name) ?? [];
		if (ds.length > 1 && Math.max(...ds) - Math.min(...ds) > DURATION_SLACK_S) {
			problems.push(
				`${name}: the codecs decode to different lengths (${ds.map((d) => d.toFixed(3)).join(', ')} s)`
			);
		}
	}
	return { problems, notes };
}

/** The codecs every sound ships in (tools/audio): Vorbis, and AAC for Safari. */
const CODECS = ['ogg', 'm4a'] as const;

/**
 * Which of a sound's two codecs the check decoded (#570). The files are keyed
 * by the plain names the game's probes give them (`door_1.ogg`), never by the
 * hashed URL Vite builds, so the match is exact: `afterburner` must not take
 * `afterburner_loop.ogg`, nor a stray `door_1.wav` stand in for the .m4a. A
 * file that did not decode still counts as found; that is its own problem.
 */
export function codecsFound(
	name: string,
	files: Readonly<Record<string, unknown>>
): ('ogg' | 'm4a')[] {
	return CODECS.filter((codec) => Object.hasOwn(files, `${name}.${codec}`));
}

function judgeShield(s: ShieldMeasurements, problems: string[]): void {
	if (s.state !== 'running') {
		problems.push(`shield: AudioContext is '${s.state}' after the launch press, not 'running'`);
	}
	if (s.codec === null) problems.push('shield: the hit sound never decoded');
	if (s.graze === null) problems.push('shield: a graze never played the hit');
	if (s.graze === undefined) {
		problems.push('shield: no graze was provoked, so its hit and mute went unheard');
	}
	if (!s.graze) return;
	const { hit, muted, mutedGain, mutedHits } = s.graze;
	if (!hit.finite || !muted.finite)
		problems.push('shield: the bus carries NaN or infinite samples');
	if (!(dB(hit.peak) > SILENT_DBFS)) {
		problems.push(
			`shield: the hit never reached the bus (peak ${fmt(hit.peak)}, floor ${SILENT_DBFS} dBFS)`
		);
	}
	if (!(hit.peak < CLIP)) problems.push(`shield: the hit clips (peak ${fmt(hit.peak)})`);
	if (!(dB(muted.peak) < MUTED_DBFS)) {
		problems.push(
			`shield: muted, not silent (peak ${fmt(muted.peak)}, ceiling ${MUTED_DBFS} dBFS)`
		);
	}
	if (mutedHits === 0) {
		// A bus is quiet with no hit whether the mute works or not; and Chromium
		// does not run an idle GainNode's glide, so its gain proves nothing either.
		problems.push('shield: no hit landed while muted, so the mute went unheard');
	} else if (mutedGain === null || !(mutedGain < 1e-3)) {
		// The gain glides to 0 in 20 ms; the check reads it long after.
		problems.push(`shield: the mute left its gain at ${mutedGain}`);
	}
}

/**
 * Where the shield's hit (#241) is provoked: the same build started on the
 * close pass (`?intro=0&at=close`), whose spawn grazes the hull at once. Null
 * when the query turns the shield off, or its hit sound (`?shieldsfx=off`,
 * #720): neither is then judged.
 */
export function shieldUrl(url: string): string | null {
	const u = new URL(url);
	if (u.searchParams.get('shield')?.trim().toLowerCase() === 'off') return null;
	if (!pickShieldSfx(u.search)) return null;
	u.searchParams.set('intro', '0');
	u.searchParams.set('at', 'close');
	return u.href;
}

/**
 * Where the fly-by (#1382) is listened to: the same build in city 5, started
 * low down its street of shopfronts (`?at=lowrise`), which the check boosts
 * along past the walls. Null when the query turns the whoosh off.
 */
export function flybyUrl(url: string): string | null {
	const u = new URL(url);
	if (u.searchParams.get('whoosh')?.trim().toLowerCase() === 'off') return null;
	u.searchParams.set('biome', 'city');
	u.searchParams.set('cityseed', '5');
	u.searchParams.set('intro', '0');
	u.searchParams.set('at', 'lowrise');
	return u.href;
}

/**
 * Where the disc's insert click (#993) is listened to: the same build started
 * on the chase with the pilot on foot in the stereo's shop, the disc in hand a
 * step from the boombox (`?repairpose=stereo`). Null when the query has no
 * click to hear: the film clips off, the cassette off, or the previous sounds.
 */
export function insertUrl(url: string): string | null {
	const u = new URL(url);
	const off = (key: string) => {
		const v = u.searchParams.get(key)?.trim().toLowerCase();
		return v === 'off' || v === '0' || v === 'false';
	};
	if (off('film') || off('cassette') || !pickFilmSet(u.search).fresh) return null;
	u.searchParams.set('at', 'chase');
	u.searchParams.set('repairpose', 'stereo');
	return u.href;
}

/**
 * Where the intruder (#145) is listened to: the same build with `?engine=off`
 * (and the ambience and whoosh off, #228),
 * so the intruder is the only sound on the bus. Null when the query turns the
 * intruder off, which is then not judged at all.
 */
export function intruderUrl(url: string): string | null {
	const u = new URL(url);
	if (u.searchParams.get('intruder')?.trim().toLowerCase() === 'off') return null;
	u.searchParams.set('engine', 'off');
	// The ambience and the whoosh (#228) would pass for it too.
	u.searchParams.set('ambience', 'off');
	u.searchParams.set('whoosh', 'off');
	// So would David's film clips (#310): the alarm, the battle's distant fire.
	u.searchParams.set('film', 'off');
	return u.href;
}
