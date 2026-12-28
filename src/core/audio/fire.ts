/**
 * Fire on Earth, heard (#3452): David's `fire_crackle_loop`, looped from each
 * thing that burns near the ear: a car or a Cyclone on its fuse (drive/fuse)
 * and its wreck after, and the rubble of a fallen house. Engine-free: which
 * fires burn, which are heard, how loud and from which side. src/ui/fireAudio
 * plays them on the engine's bus, so the Sound mute, the hidden-tab suspend and
 * the MIA hush cover it.
 *
 * It reads the run's record and the step's events and changes nothing.
 *
 * Taste call (taste:audio): the sound is David's; the level, the fall-off and
 * how many sound at once are guesses, not yet heard by him.
 */
import type { CityLayout } from '../city/layout';
import { rubbleShape, type Ruins } from '../city/ruin';
import type { Placement } from '../city/dressing';
import type { MovedCar } from '../drive';
import type { Vec3 } from '../math';
import type { Run, RunStep } from '../run';
import { CAR_FIRE } from '../smoke/carFire';
import { alarmVoice } from './carAlarm';
import type { Ear } from './intruder';

/** Decibels the loop is encoded down: the master peaks over full scale. */
export const FIRE_HEADROOM_DB = 6;

/** The loop as shipped (mono, FIRE_HEADROOM_DB down), measured with ffmpeg's ebur128 on the Ogg. */
export const FIRE_CLIP = { name: 'fire_crackle_loop', lufs: -20.6 } as const;

export const FIRE = {
	/** Loudness at the ear right beside one, LUFS: just under the Cyclone's hum standing still (-20), as a car's crumple. */
	lufs: -22,
	/** Full within this (m), then falling 6 dB a doubling... */
	near: 3,
	/** ...and gone by this (m): a fire is something close by. */
	far: 50,
	/** Fires sounding at once, at most: the nearest. */
	voices: { desktop: 3, lowPower: 2 },
	/** Seconds one takes to come up, and to die down. */
	riseS: 0.4,
	dieS: 1.2
} as const;

/** One fire: what burns, and where. */
export interface Fire {
	/** The same thing's from its first flame to its last. */
	readonly key: string;
	readonly at: Vec3;
}

/** A car that blew, burning out where it stood, since `since` (ms of the run's clock). */
export interface BurningWreck extends Fire {
	readonly since: number;
}

const streetKey = (id: number) => `street:${id}`;
const carKey = (id: number) => `car:${id}`;

/**
 * The wrecks still in flames after `step`: `was`, with the cars it blew, less
 * those burnt out. As long as the picture's flames (smoke/carFire `burnS`). A
 * clock gone back is another run's: none of the last one's burn on.
 */
export function wrecksAfter(
	was: readonly BurningWreck[],
	{ run, carBlasts = [], street }: Pick<RunStep, 'run' | 'carBlasts' | 'street'>
): readonly BurningWreck[] {
	const { clock } = run;
	const blasts = street?.blasts ?? [];
	const lit = (w: BurningWreck) => w.since <= clock && clock - w.since < CAR_FIRE.burnS * 1000;
	if (!carBlasts.length && !blasts.length && was.every(lit)) return was;
	const blew = [
		...carBlasts.map(({ id, at }) => ({ key: carKey(id), at, since: clock })),
		...blasts.map(({ id, at }) => ({ key: streetKey(id), at, since: clock }))
	];
	return [...was.filter((w) => lit(w) && !blew.some((b) => b.key === w.key)), ...blew];
}

/** What of the city the fires are read off. */
export interface FireCity {
	readonly layout: CityLayout;
	/** Every prop of the street, by id (city/street). */
	readonly placements: readonly Pick<Placement, 'x' | 'y' | 'z'>[];
	/** The buildings' harm, standing at the run's record; null with `?buildings=off`. */
	readonly ruins: Pick<Ruins, 'fallenIds' | 'phase' | 'sinking'> | null;
}

/** Each layout's rubble fires, by building: the same all run. */
const pileFires = new WeakMap<CityLayout, Map<number, readonly Vec3[]>>();
function firesOn(layout: CityLayout, id: number): readonly Vec3[] {
	let piles = pileFires.get(layout);
	if (!piles) pileFires.set(layout, (piles = new Map()));
	let fires = piles.get(id);
	if (!fires) piles.set(id, (fires = rubbleShape(layout, id).fires));
	return fires;
}

const off = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Everything burning now, as heard from `eye`. A pile of rubble is one fire,
 * at its nearest flames. `cars` are the moved ones where they are drawn, the
 * driven one's among them or not.
 */
export function firesBurning(
	run: Pick<Run, 'clock' | 'drive' | 'street'>,
	cars: readonly MovedCar[],
	wrecks: readonly BurningWreck[],
	city: FireCity,
	eye: Vec3
): Fire[] {
	const { drive, street, clock } = run;
	const out: Fire[] = [];
	if (drive?.burning) out.push({ key: carKey(drive.id), at: drive });
	for (const c of cars) if (c.burning && c.id !== drive?.id) out.push({ key: carKey(c.id), at: c });
	for (const { key } of street?.damage.fuses ?? []) {
		const at = city.placements[key];
		if (at) out.push({ key: streetKey(key), at });
	}
	out.push(...wrecks);
	const { ruins, layout } = city;
	const s = clock / 1000;
	for (const id of ruins?.fallenIds() ?? []) {
		// Alight once it has sunk, as its flames are (render/city/ruinView).
		if (ruins!.phase(id, s) !== 'burning' || ruins!.sinking(id, s) !== null) continue;
		const [first, ...rest] = firesOn(layout, id);
		if (!first) continue;
		const at = rest.reduce((a, b) => (off(b, eye) < off(a, eye) ? b : a), first);
		out.push({ key: `rubble:${id}`, at });
	}
	return out;
}

/** 0..1: a fire's level `d` metres off. */
export function fireFalloff(d: number): number {
	if (!(d >= 0) || d >= FIRE.far) return 0;
	const law = d <= FIRE.near ? 1 : FIRE.near / d;
	const t = Math.max(0, (d - FIRE.far / 2) / (FIRE.far / 2));
	return law * (1 - t * t * (3 - 2 * t));
}

/** A fire as heard: its gain on the shipped loop, and its pan (-1..1). */
export interface HeardFire {
	readonly key: string;
	readonly gain: number;
	readonly pan: number;
}

const GAIN = 10 ** ((FIRE.lufs - FIRE_CLIP.lufs) / 20);

/** Of `fires`, those heard from `ear`: the nearest `voices`, nearest first. */
export function firesHeard(fires: readonly Fire[], ear: Ear | null, voices: number): HeardFire[] {
	if (!ear) return [];
	return fires
		.map((f) => ({ f, d: off(f.at, ear.eye) }))
		.filter(({ d }) => d < FIRE.far)
		.sort((a, b) => a.d - b.d)
		.slice(0, voices)
		.map(({ f, d }) => ({
			key: f.key,
			gain: GAIN * fireFalloff(d),
			// Within its heat it is all round: the side comes in as one steps back.
			pan: alarmVoice(f.at, ear).pan * Math.min(1, d / FIRE.near)
		}));
}

/** The kill switch, `view`: `?firesound=off` silences every fire. */
export function pickFireSound(search: string): boolean {
	const raw = new URLSearchParams(search).get('firesound')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
