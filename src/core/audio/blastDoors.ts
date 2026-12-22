/**
 * The blast doors' sound (#658, decision #610): David's own recording,
 * `blast_doors.wav`, played when the doors high on the end wall (#594,
 * core/arrival/doors) open: for the fighter's arrival and for every wave they
 * let in. Engine-free; src/ui/blastDoorAudio plays what this says, on the
 * engine's bus, so the Sound mute, the hidden-tab suspend and the MIA hush
 * (#637, core/audio/miaHush) all cover it.
 *
 * The recording is 3 s: a latch's clunk at 0 s, near silence to 0.6 s, then
 * the leaves' grind building to full by 1.3 s, holding to 2.5 s and dying
 * away, cut at 3 s. The doors open in DOORS.openMs (1.6 s) and stop dead.
 * Fitted, not stretched (a faster rate would lift the pitch of heavy doors
 * by semitones): the play starts `offsetS` in, just before the grind, so the
 * sound and the leaves start together; it holds at full while they travel,
 * then fades over `fadeS` once they are open, the grind settling as they
 * stop. Doors that turn back before they are open cut it short over `cutS`.
 * Closing plays nothing: the issue asks for the opening, and the clip's
 * build is an opening's.
 *
 * Taste call (taste:audio): the sound is David's; the trim, the level and the
 * falloff are guesses, cheap to change. Standard; `?doorsfx=off` is the kill
 * switch.
 */
import { DOORS } from '../arrival/doors';

/**
 * The file as supplied (assets/audio/sfx/blast_doors.wav; 48 kHz stereo, 3 s),
 * measured with ffmpeg's ebur128: -12.6 LUFS integrated, true peak -0.9 dBFS.
 * Encoded BLAST_HEADROOM_DB down, like David's door_1-3 (#420); `lufs` is the
 * file as shipped, with that taken off.
 */
export const BLAST_HEADROOM_DB = 4;
export const BLAST_CLIP = {
	name: 'blast_doors',
	lufs: -12.6 - BLAST_HEADROOM_DB,
	seconds: 3
} as const;

export const BLAST_DOORS = {
	/**
	 * Where it lands within `near` metres of the doors, in LUFS of the file:
	 * under the SDF-1's alarm (-25, core/audio/film), which the rumble sounds
	 * before the doors open, so it never masks it; over the battle bed (-41).
	 */
	lufs: -30,
	/** Within this (m) it is heard at `lufs`; past it, falling off as 1/distance. Doors 30 m high carry. */
	near: 60,
	/** Seconds into the file the play starts: past the clunk and the silence, just before the grind. */
	offsetS: 0.55,
	/** Seconds the play holds at full: the doors' travel. */
	holdS: DOORS.openMs / 1000,
	/** Seconds it then fades to nothing, the grind settling once the doors are open. */
	fadeS: 0.5,
	/** Seconds it takes to cut away when the doors turn back before they are open: never a click. */
	cutS: 0.12
} as const;

/** The gain that lands the clip at BLAST_DOORS.lufs, `distance` metres from the doors. */
export function blastGain(distance: number): number {
	const level = 10 ** ((BLAST_DOORS.lufs - BLAST_CLIP.lufs) / 20);
	if (!(distance >= 0)) return level;
	return (level * BLAST_DOORS.near) / Math.max(distance, BLAST_DOORS.near);
}

/** Whether the doors were opening the last step. */
export interface BlastCue {
	/** Whether they last moved toward open: true from the opening's first step until they turn back. */
	readonly opening: boolean;
	readonly open: number;
}
export const BLAST_IDLE: BlastCue = { opening: false, open: 0 };

/**
 * The doors moved from `state.open` to `open` (0 shut, 1 open) this step.
 * `start`: they began to open, once per opening, however many frames it
 * takes; `cut`: they turned back, or snapped shut, before they were open;
 * `null` otherwise, closing included.
 */
export function stepBlastCue(
	state: BlastCue,
	open: number
): { state: BlastCue; cue: 'start' | 'cut' | null } {
	// Not moving: held open, held shut, or a paused frame mid-travel. Nothing changes.
	if (open === state.open) return { state, cue: null };
	const opening = open > state.open;
	// Turning back once open is the close: the opening's fade is left to finish.
	const cue =
		opening && !state.opening
			? 'start'
			: !opening && state.opening && state.open < 1
				? 'cut'
				: null;
	return { state: { opening, open }, cue };
}

/** `?doorsfx=off` (or 0, false) silences the blast doors; anything else leaves them on. */
export function pickBlastDoors(search: string): boolean {
	const raw = new URLSearchParams(search).get('doorsfx')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
