/**
 * One player mode (#971 S5, from the #966 audit): what the player is right
 * now, read in one place, and one table of what each mode means to every
 * system that cares. Before this, about 160 inline `run.foot` and `form ===`
 * checks each decided for themselves, and the chase camera was the silent
 * default whenever one forgot the pilot: tracers, pickups and sounds were
 * drawn and heard from behind a Veritech parked 100 m away, and Battloid broke
 * street props with Guardian's shorter legs.
 *
 * `MODE_CAPS` is a `Record` over every mode, so a new mode (a lift car, a
 * tram ride, a ladder) fails the build until someone has decided each row:
 * the eye that draws it and the ear that hears it, the body in the world, what
 * hurts it, which thumb buttons and side offers it shows, and how the input
 * reads. The tests iterate every mode.
 *
 * The machine's mode is its `form`, the form the last press asked for, as the
 * input and the buttons have always read it; how far the legs are down is the
 * body's business (`machineBody`), which reads `progress` and `stand`.
 */
import { FIGHTER_BODY, legsBody, type Body } from './city/breakThrough';
import { tuningAt, type GuardianTuning, type ModeState } from './guardian/mode';
import { wheelHeight } from './spare/takeoff';
import type { Vec3 } from './math';
import type { Run } from './run';

/** Every state the player can be in. */
export const PLAYER_MODES = ['fighter', 'guardian', 'battloid', 'foot'] as const;
export type PlayerMode = (typeof PLAYER_MODES)[number];

/** As much of the run as the mode is read from. */
export type ModeSource = Pick<Run, 'foot' | 'mode'>;

/**
 * The one place the run's `foot` and `mode.form` say what the player is.
 * Out of the machine is `foot` (riding the tram or a lift car is on foot
 * too: the pilot's eyes, the pilot's body); in it, the form asked for. With
 * no modes at all (space, or `?guardian=off`) it is the fighter.
 */
export function playerModeOf(run: ModeSource): PlayerMode {
	if (run.foot) return 'foot';
	return run.mode?.form ?? 'fighter';
}

/**
 * The thumb buttons a mode may show (ui/hud/usePrompt `ThumbButton`, plus the
 * crouch, on foot and in Battloid). Each still waits on its own conditions (armed, standing,
 * touch); outside its mode's list it never shows.
 */
export type ModeButton =
	'transform' | 'battloid' | 'fire' | 'missile' | 'hop' | 'crouch' | 'drop' | 'exit';

/** What the street sees of the machine: its body for breaking props (#413), or none. */
export type BodyOf = (
	run: Pick<Run, 'mode' | 'wheels' | 'craft'>,
	tuning: GuardianTuning | null
) => Body;

/** One mode's answers. */
export interface ModeCaps {
	/**
	 * The eye that draws the frame and is heard from (#966 §2.1–2.3): `chase`,
	 * the seat behind the machine; `shoulder`, the pilot's own camera. Shake,
	 * billboards (tracers, stars, loot beams, supplies), the ear and its pans
	 * all follow it.
	 */
	readonly observer: 'chase' | 'shoulder';
	/** Which body stands in the world: the machine's or the pilot's. */
	readonly body: 'machine' | 'pilot';
	/** The machine's body against the street's props (#413); null on foot, where cars are solid. */
	readonly breaks: BodyOf | null;
	/** What a hit does (#441): the shield, then the hull; or, on foot, one hit is MIA. */
	readonly damage: 'shield-hull' | 'one-hit';
	/** The machine's gun may be armed (#220, #547). */
	readonly gun: boolean;
	/** The aim's reticle shows (#983, #577: on foot the use pointer is the reticle). */
	readonly reticle: boolean;
	/**
	 * The offers always open in this state, which go on the side button, never
	 * the centre (#942: "reserved for those moments where its not an 'always on'
	 * kind of interaction"). Get out whenever the Veritech stands.
	 */
	readonly side: readonly 'out'[];
	/** The thumb buttons it may show. */
	readonly buttons: readonly ModeButton[];
	/** How the input reads (render/devices/flightInput). */
	readonly input: {
		/** `flight`: the arrows roll and A/D yaw (#908); `walker`: the walker's table; `foot`: the pilot runs and looks (#222). */
		readonly map: 'flight' | 'walker' | 'foot';
		/** The thumb's Jump button jumps (#705 Battloid's hop, #416 the pilot's). */
		readonly touchJump: boolean;
		/** The thumb's Crouch button, held, crouches (#416): the pilot, or kneels a Battloid (#1108). */
		readonly touchCrouch: boolean;
	};
}

/**
 * The machine's body on the street (#413, #966 §2.4): on its legs (past half
 * way down) the legs, as tall as the soles are below the pivot in the pose it
 * is in, Guardian's or Battloid's or kneeling (`tuningAt`); on its wheels
 * (#674) the fuselage reaching down to the street; otherwise the fuselage.
 */
export const machineBody: BodyOf = (run, tuning) => {
	const m: ModeState | null = run.mode;
	if (m && tuning && m.progress > 0.5)
		return legsBody(tuningAt(tuning, m.stand, m.park, m.crouch ?? 0).footHeight);
	return run.wheels ? { ...FIGHTER_BODY, below: wheelHeight(run.craft.orientation) } : FIGHTER_BODY;
};

const MACHINE = {
	observer: 'chase',
	body: 'machine',
	breaks: machineBody,
	damage: 'shield-hull',
	gun: true,
	reticle: true
} as const;

export const MODE_CAPS: Record<PlayerMode, ModeCaps> = {
	fighter: {
		...MACHINE,
		side: ['out'],
		buttons: ['transform', 'battloid', 'fire', 'missile', 'exit'],
		input: { map: 'flight', touchJump: false, touchCrouch: false }
	},
	guardian: {
		...MACHINE,
		side: ['out'],
		buttons: ['transform', 'battloid', 'fire', 'missile', 'exit'],
		input: { map: 'walker', touchJump: false, touchCrouch: false }
	},
	battloid: {
		...MACHINE,
		side: ['out'],
		buttons: ['transform', 'battloid', 'fire', 'missile', 'hop', 'crouch', 'exit'],
		input: { map: 'walker', touchJump: true, touchCrouch: true }
	},
	foot: {
		observer: 'shoulder',
		body: 'pilot',
		breaks: null,
		damage: 'one-hit',
		gun: false,
		reticle: false,
		side: [],
		buttons: ['hop', 'crouch', 'drop'],
		input: { map: 'foot', touchJump: true, touchCrouch: true }
	}
};

/** This run's row. */
export const capsOf = (run: ModeSource): ModeCaps => MODE_CAPS[playerModeOf(run)];

/** The mode allows this thumb button. */
export const modeShows = (mode: PlayerMode, button: ModeButton) =>
	MODE_CAPS[mode].buttons.includes(button);

/**
 * Where the player's body is (the `body` row): the pilot's soles on foot,
 * the machine's pivot in it. What hears a blast, takes a shell and is shaken.
 */
export function bodyAt(run: Pick<Run, 'foot' | 'mode' | 'craft'>): Vec3 {
	return MODE_CAPS[playerModeOf(run)].body === 'pilot' && run.foot
		? run.foot.position
		: run.craft.position;
}
