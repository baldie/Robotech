import type { TouchScheme } from './touch';
import { fighterPairs } from './fighterKeys';

/**
 * The one binding table (#99): every key and pad button the game reads, and
 * the words the prompts and the controls list show for them. The device layer
 * (`src/render/devices/flightInput.ts`), the menu, the launch and the replay
 * read their inputs here, and every prompt is built from the same entries, so
 * a binding and its label cannot drift apart. Remapping can come later as a
 * write to this table rather than a refactor.
 */

/** Keyboard actions, by `KeyboardEvent.code`. */
export const KEYS = {
	/** W pushes the stick: nose down (#128). The arrows left it for the throttle (#920). */
	pitchForward: ['KeyW'],
	pitchBack: ['KeyS'],
	yawLeft: ['ArrowLeft'],
	yawRight: ['ArrowRight'],
	rollLeft: ['KeyA'],
	rollRight: ['KeyD'],
	/**
	 * ↑/↓ hold the throttle open or closed, for players without a wheel (#920,
	 * David: "throttle up & down can be the up and down arrows"; R/F before,
	 * and F is the Use key now). On their legs and on foot they walk and run, as W/S.
	 */
	throttleUp: ['ArrowUp'],
	throttleDown: ['ArrowDown'],
	boost: ['ShiftLeft', 'ShiftRight'],
	/**
	 * The transform (#218, #315): a tap goes between Fighter and Guardian, a hold
	 * stands up to Battloid. X (#729: David asked for X; the missiles, which held
	 * X, moved to Z); E no longer (#920). Space stays the page's.
	 */
	transform: ['KeyX'],
	/**
	 * The gun pod (#220), held, in Guardian and Battloid: Q, under the left
	 * hand with the mouse in the right (whose left button fires too). Like the
	 * transform, the device layer takes it only where Guardian is.
	 */
	fire: ['KeyQ'],
	/**
	 * The missiles (#221), a press, in the fighter: Z, under the left hand
	 * beside X (the transform, #729); the mouse's right button does the same.
	 * On foot on Earth, where there are none, Z fires the hand blaster (#2896), as
	 * the left button does there (#3376). On foot the right button, Q and the
	 * right trigger hold the suit's radar (#1158); in the city the left does too.
	 */
	missile: ['KeyZ'],
	/**
	 * The Use key (#920: F, G before): get out of Guardian or Battloid standing
	 * still, and back in from beside it (#222), and every context action on the
	 * same button (cover, reach, the tape, the kit, the repair's hold). Like the
	 * transform, taken only where Guardian is.
	 */
	exit: ['KeyF'],
	/**
	 * Drop what the pilot holds (#918), on foot: G (#924, David: "Let's go
	 * with G"), beside F, the Use key that picks things up; never F, so a
	 * stray Use press never loses the disc. Taken only while the pilot is out.
	 * Under `?usekey=old`, where G is the Use key again, V.
	 */
	drop: ['KeyG'],
	/**
	 * On foot (#416): Space jumps, C held crouches. In the machine Space hops a
	 * Battloid on its thrusters (#705), and C held kneels it (#1108). There the gun's Q, its right trigger and the mouse's left button
	 * press what the reticle is on: a lift's floor button (#577).
	 */
	jump: ['Space'],
	crouch: ['KeyC'],
	/**
	 * The depot's store (#1616, on for everyone, #1777 A): on
	 * foot at a depot in the countdown, 1 to 7 buy its lines in core/economy
	 * STORE_ITEMS order (#1822): Swarm Missiles, Heavy Rockets, the beacon,
	 * rate of fire, gun capacity, damage, armour plating.
	 */
	buy: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7'],
	/** Ready (#1616): the countdown between waves ends now. N, for "next wave". */
	ready: ['KeyN'],
	/** Opens the settings menu and closes it again (#128). */
	menu: ['Escape'],
	/** Try again, once the run has ended (#3683): the action button, the Use key's own (F; G under `?usekey=old`). */
	replay: ['KeyF'],
	/** Launch from the title. */
	launch: ['Space', 'Enter']
} as const satisfies Record<string, readonly string[]>;

export type KeyAction = keyof typeof KEYS;

/**
 * The Use key's scheme (#920). 'new', what ships: F uses, ↑/↓ throttle, X
 * alone transforms, and the centred prompt (ui/hud/usePrompt). 'old',
 * `?usekey=old`'s kill switch: G uses, R/F throttle, the arrows pitch too, E
 * transforms too, and the Get in box at the side of the thumb column.
 */
export type UseKeyScheme = 'new' | 'old';

/** `?usekey=old` brings back G and the side box; anything else is the new scheme. `sim`: its Use never taps (core/run `useAtOnce`). */
export function pickUseKey(search: string): UseKeyScheme {
	return new URLSearchParams(search).get('usekey')?.trim().toLowerCase() === 'old' ? 'old' : 'new';
}

/** The keyboard before #920, for the kill switch. */
const OLD_KEYS: Partial<Record<KeyAction, readonly string[]>> = {
	pitchForward: ['KeyW', 'ArrowUp'],
	pitchBack: ['KeyS', 'ArrowDown'],
	throttleUp: ['KeyR'],
	throttleDown: ['KeyF'],
	transform: ['KeyE', 'KeyX'],
	exit: ['KeyG'],
	// #924: G drops in the new scheme; here G uses, so drop falls back to V (#918's key).
	drop: ['KeyV'],
	// #3683: the retry is the action button, so it follows the Use key.
	replay: ['KeyG']
};
const NEW_KEYS: Partial<Record<KeyAction, readonly string[]>> = Object.fromEntries(
	Object.keys(OLD_KEYS).map((action) => [action, KEYS[action as KeyAction]])
);

let useKey: UseKeyScheme = 'new';
/** The scheme in force: 'new' unless `useKeyScheme('old')` was called at boot. */
export const useKeyScheme = (): UseKeyScheme => useKey;

/**
 * Puts a scheme in force (#920): a write to the table, as its header foresaw
 * for remapping. main.ts calls it once at boot, before anything reads a key;
 * tests call it and put 'new' back.
 */
export function setUseKeyScheme(scheme: UseKeyScheme) {
	useKey = scheme;
	const table = KEYS as unknown as Record<KeyAction, readonly string[]>;
	for (const [action, codes] of Object.entries(scheme === 'old' ? OLD_KEYS : NEW_KEYS))
		table[action as KeyAction] = codes;
	const flight = FLIGHT_KEYS as Set<string>;
	flight.clear();
	for (const code of flightCodes()) flight.add(code);
}

/**
 * The keys that fly the craft: the canvas swallows these and nothing else.
 * The transform key is not one: the device layer takes it only with Guardian
 * mode on (#252 review), so without it X stays the page's.
 */
const flightCodes = () =>
	(
		[
			'pitchForward',
			'pitchBack',
			'yawLeft',
			'yawRight',
			'rollLeft',
			'rollRight',
			'throttleUp',
			'throttleDown',
			'boost'
		] as const
	).flatMap((action) => KEYS[action]);
export const FLIGHT_KEYS: ReadonlySet<string> = new Set(flightCodes());

/** Standard-mapping gamepad buttons (w3c.github.io/gamepad/#remapping). */
export const PAD = {
	boost: [0],
	/** Y transforms (#218): tap or hold, like E (#315). */
	transform: [3],
	rollLeft: [4],
	rollRight: [5],
	throttleDown: [6],
	throttleUp: [7],
	/**
	 * The right trigger fires the gun pod (#220) while it is ready in Guardian
	 * or Battloid on its legs, where the throttle means nothing; in Fighter it is
	 * the throttle, as before...
	 */
	fire: [7],
	/**
	 * ...so in Fighter (#547) B fires the pod: beside X's missiles, and free
	 * there (B gets out only standing still in Guardian or Battloid).
	 */
	fighterFire: [1],
	/** X launches the missiles (#221), in the fighter. */
	missile: [2],
	/** The Cyclone's, in armour (#3299): RB, the saddle gun's button, for X jumps there as everywhere on foot. */
	armourMissile: [5],
	/** B gets out and back in (#222); in play it does nothing else (it is the menu's back). */
	exit: [1],
	/**
	 * Drop what the pilot holds (#918), on foot: Y, the transform's button,
	 * which does nothing out of the machine. In it, Y transforms as ever.
	 */
	drop: [3],
	/**
	 * On foot (#416): X jumps (the missiles' button, idle out of the fighter),
	 * LB held crouches. In Battloid X hops it on its thrusters (#705).
	 */
	jump: [2],
	crouch: [4],
	/** The hand blaster (#2896), on foot on Earth: RB, beside the radar's trigger. In the machine it turns. */
	shoot: [5],
	/**
	 * Battloid's crouch (#1108), held: the left stick pressed in. LB, the
	 * pilot's crouch, turns a Battloid (#657), so in the machine it stays a turn.
	 */
	battloidCrouch: [10],
	/** Start opens the menu in flight. */
	menu: [9],
	confirm: [0],
	/** B or Start closes the menu. */
	back: [1, 9],
	up: [12],
	down: [13],
	/**
	 * The depot's store (#1687, #1822), on foot at a depot in the countdown:
	 * seven lines are more than the d-pad's four directions, so up and down
	 * move the store's cursor through its lines (core/economy STORE_ITEMS
	 * order) and right buys the line it is on.
	 */
	storeUp: [12],
	storeDown: [13],
	buy: [15],
	/** Ready (#1687): Back, idle everywhere else, ends the countdown, as N does. */
	ready: [8],
	replay: [0, 9],
	launch: [0, 9]
} as const satisfies Record<string, readonly number[]>;

export type PadAction = keyof typeof PAD;

/** The stick: left stick x turns, y pitches. */
export const PAD_AXES = { yaw: 0, pitch: 1, lookX: 2, lookY: 3 } as const;

const PAD_NAMES: Record<number, string> = {
	0: 'A',
	1: 'B',
	2: 'X',
	3: 'Y',
	4: 'LB',
	5: 'RB',
	6: 'LT',
	7: 'RT',
	8: 'Back',
	9: 'Start',
	10: 'LS',
	12: 'D-pad up',
	13: 'D-pad down',
	14: 'D-pad left',
	15: 'D-pad right'
};

/** What a key is called on screen: `KeyW` is W, `ShiftLeft` is Shift. */
export function keyName(code: string): string {
	if (code.startsWith('Key')) return code.slice(3);
	if (code.startsWith('Digit')) return code.slice(5);
	if (code.startsWith('Arrow'))
		return { Up: '↑', Down: '↓', Left: '←', Right: '→' }[code.slice(5)]!;
	if (code.startsWith('Shift')) return 'Shift';
	if (code === 'Escape') return 'Esc';
	return code;
}

/** The first key of an action, by name: the one a prompt shows. */
export const keyOf = (action: KeyAction) => keyName(KEYS[action][0]);
/** Every key of an action, by name, as the controls list shows them: `E / X`. */
export const keysOf = (action: KeyAction) => KEYS[action].map(keyName).join(' / ');
/**
 * The fighter's turn and roll keys as a prompt shows them (#908): `A/D` and
 * `←/→`, or the old way round under `?fighterkeys=old`.
 */
export function fighterKeyLabels(swapped = true, between = '/'): { turn: string; roll: string } {
	const { yaw, roll } = fighterPairs(swapped);
	return {
		turn: `${keyOf(yaw[0])}${between}${keyOf(yaw[1])}`,
		roll: `${keyOf(roll[0])}${between}${keyOf(roll[1])}`
	};
}
/** A pad button's glyph in a chip's cap (#1687): the d-pad as arrowheads, the rest by name. */
const PAD_CAPS: Record<number, string> = { 12: '▲', 13: '▼', 14: '◀', 15: '▶' };
export const padCap = (button: number) => PAD_CAPS[button] ?? PAD_NAMES[button]!;
/** The first pad button of an action, by name. */
export const padOf = (action: PadAction) => PAD_NAMES[PAD[action][0]]!;

/** The second keys of a pitch pair, when it has them (`?usekey=old`'s arrows, #920). */
function pitchArrows(down: KeyAction, up: KeyAction): string[] {
	const [d, u] = [(KEYS[down] as readonly string[])[1], (KEYS[up] as readonly string[])[1]];
	return d && u ? [`${keyName(d)} ${keyName(u)}`] : [];
}

/**
 * On touch the Use actions are one button (#920): the prompt in the centre,
 * tapped or held. `?usekey=old` keeps each its own side button's words.
 */
function useTouch(old: string, hold = false): string {
	if (useKey === 'old') return old;
	return hold ? 'Hold the prompt in the centre' : 'Tap the prompt in the centre';
}

/** One row of the controls list: what it does, and how on each device. */
export interface ControlRow {
	action: string;
	keys: string;
	pad: string;
	touch: string;
}

/**
 * The controls list in the settings menu, built from the table above. The
 * pitch row follows the invert toggle, and the touch column the scheme in force.
 */
export function controlRows(
	scheme: TouchScheme,
	invertPitch: boolean,
	/** Guardian is there (#218): the transform, its hold (Battloid, #219, #315) and the gun (#220) get rows. */
	guardian = false,
	/** On foot is on too (#222, Options > Experimental): getting out, running and looking get rows. */
	foot = false,
	/** Repair is on too (#446, standard since #605 A): holding the Use key to repair gets a row (#754). */
	repair = false,
	/** The pilot's hand (#918, standard, `?hand=off`): picking up and dropping get a row. */
	hand = false,
	/** The fighter's arrows roll and A/D turn (#908); false under `?fighterkeys=old`. */
	fighterKeys = true,
	/** Drivable cars (#810, standard since #1385): getting in and out (on the Use, #1383) and driving get rows. */
	drive = false,
	/** Steering by tilt, a finger's slide rolls (#2845): the Roll row says so. */
	slideRoll = false,
	/** The pilot has the hand blaster (#2896, on Earth): firing it gets a row. */
	blaster = false,
	/** A held button drives (#3294); false under `?gasbutton=off`, where the stick forward does. */
	gasButton = true
): ControlRow[] {
	const tilt = scheme === 'tilt';
	const fighter = fighterKeyLabels(fighterKeys, ' / ');
	const [down, up] = invertPitch
		? (['pitchBack', 'pitchForward'] as const)
		: (['pitchForward', 'pitchBack'] as const);
	const transform: ControlRow[] = guardian
		? [
				{
					action: 'Transform',
					keys: keysOf('transform'),
					pad: padOf('transform'),
					touch: 'Transform button'
				},
				{
					action: 'Battloid',
					keys: `Hold ${keysOf('transform')}`,
					pad: `Hold ${padOf('transform')}`,
					touch: 'Hold the Transform button'
				},
				// On their legs A/D strafe (#657, core/input/strafe); the arrows, the mouse and the right stick turn.
				{
					action: 'Guardian / Battloid: strafe',
					keys: `${keyOf('rollLeft')} / ${keyOf('rollRight')}`,
					pad: 'Left stick left / right',
					touch: 'Left thumb left / right'
				},
				{
					action: 'Guardian / Battloid: turn',
					keys: `${keyOf('yawLeft')} ${keyOf('yawRight')} · mouse to the edge`,
					pad: `Right stick · ${padOf('rollLeft')} / ${padOf('rollRight')}`,
					touch: 'Right thumb left / right'
				},
				// The gun pod (#220): Guardian and Battloid, on their legs; Fighter (#547) too.
				{
					action: 'Fire',
					keys: `Click · ${keyOf('fire')}`,
					pad: `${padOf('fire')} · ${padOf('fighterFire')} in Fighter`,
					touch: 'Hold the Fire button'
				},
				// Battloid's crouch (#1108, core/guardian/cover): held, as on foot (#416), anywhere.
				{
					action: 'Battloid: crouch',
					keys: `hold ${keyOf('crouch')} · move to stand`,
					pad: `hold ${padOf('battloidCrouch')} · move to stand`,
					touch: 'Hold the Crouch button'
				},
				// Battloid's thruster hop (#705, core/guardian/hop): the jump's own control.
				{
					action: 'Battloid: thruster hop',
					keys: keyOf('jump'),
					pad: padOf('jump'),
					touch: 'Jump button'
				},
				// Reaching in (#701): the same button, facing a window, a door or rubble with a pickup.
				{
					action: 'Battloid: reach in for a pickup',
					keys: `${keyOf('exit')} facing a window, door or rubble`,
					pad: `${padOf('exit')} facing a window, door or rubble`,
					touch: useTouch('Reach in button')
				}
			]
		: [];
	const onFoot: ControlRow[] =
		guardian && foot
			? [
					// On foot (#222): out of Guardian or Battloid standing still.
					{
						action: 'Get out / in',
						keys: keyOf('exit'),
						pad: padOf('exit'),
						touch: useTouch('Get out button')
					},
					{
						action: 'On foot: run',
						keys: `${keyOf('pitchForward')} ${keyOf('rollLeft')} ${keyOf('pitchBack')} ${keyOf('rollRight')} · ${keyOf('boost')} sprints`,
						pad: `Left stick · ${padOf('boost')} sprints`,
						touch: 'Left thumb; push far to sprint'
					},
					{
						action: 'On foot: look',
						keys: `Mouse (click to lock) · ${keyOf('yawLeft')} ${keyOf('yawRight')} turn`,
						pad: 'Right stick',
						touch: 'Drag on the right half'
					},
					// Jump and crouch (#416); on touch, the thumb column's buttons (#971 S5).
					{
						action: 'On foot: jump / crouch',
						keys: `${keyOf('jump')} / hold ${keyOf('crouch')}`,
						pad: `${padOf('jump')} / hold ${padOf('crouch')}`,
						touch: 'Jump button / hold the Crouch button'
					},
					// Repair (#446, #754): the same button, held beside the damaged Veritech with a kit.
					...(repair
						? [
								{
									action: 'On foot: repair the jet fighter',
									keys: `Hold ${keyOf('exit')} beside it with a repair kit`,
									pad: `Hold ${padOf('exit')} beside it with a repair kit`,
									// A tap there gets in (#920); under `?usekey=old` only the hold does anything.
									touch: useTouch('Hold the repair button', true)
								}
							]
						: []),
					// The pilot's hand (#918): one item; pick up with the context press, drop to swap.
					...(hand
						? [
								{
									action: 'On foot: pick up / drop (one item in hand)',
									keys: `${keyOf('exit')} / ${keyOf('drop')}`,
									pad: `${padOf('exit')} / ${padOf('drop')}`,
									touch: `${useTouch('Pick up button')} / Drop button`
								}
							]
						: []),
					// Drivable cars (#810): the Use gets in beside a car and out once it stops (#1383).
					...(drive
						? [
								{
									action: 'On foot: get in / out of a car',
									keys: `${keyOf('exit')} beside a car`,
									pad: `${padOf('exit')} beside a car`,
									touch: 'Get in / Get out button'
								},
								{
									action: blaster ? 'On the Cyclone: ride' : 'In a car: drive',
									keys: `${gasButton ? `Hold ${keyOf('boost')} accelerate` : `${keyOf('pitchForward')} throttle`} · ${keyOf('pitchBack')} brake, reverse · ${keyOf('rollLeft')} ${keyOf('rollRight')} steer`,
									pad: gasButton
										? `Hold ${padOf('boost')} accelerate · Left stick back brake, reverse, sideways steer`
										: 'Left stick: forward throttle, back brake, sideways steer',
									touch: gasButton
										? 'Hold the Accelerate button · left thumb down brake, sideways steer'
										: 'Left thumb: up throttle, down brake, sideways steer'
								}
							]
						: []),
					// The lift (#577): the use press on the floor button under the reticle, as footHint says.
					{
						action: 'On foot: lift',
						keys: `Aim at a floor button · Click or ${keyOf('fire')}`,
						pad: `Aim at a floor button · ${padOf('fire')}`,
						touch: 'Look at a floor button, then tap'
					},
					// The suit's radar button (#1158): the same press, where no lift's button takes it,
					// held to keep the radar enlarged (#1236); on touch, a finger on the radar (#1477).
					{
						action: 'On foot: radar, hold to enlarge',
						keys: `Hold ${blaster ? 'right click' : 'click or right click'} · ${keyOf('fire')}`,
						pad: `Hold ${padOf('fire')}`,
						touch: 'Touch the radar to enlarge it'
					}
				]
			: [];
	if (blaster)
		onFoot.push({
			action: 'On foot: hand blaster',
			keys: `Click · ${keyOf('missile')}`,
			pad: padOf('shoot'),
			touch: 'Fire button'
		});
	// The Cyclone's armour (#2915), where the blaster is: on Earth.
	if (blaster)
		onFoot.push(
			{
				// Its saddle gun (#3270).
				action: 'On the Cyclone: clear debris ahead',
				keys: `Click · ${keyOf('missile')}`,
				pad: padOf('shoot'),
				touch: 'Fire button'
			},
			{
				action: 'On the Cyclone: into armour and back',
				keys: keyOf('transform'),
				pad: padOf('transform'),
				touch: 'Transform button'
			},
			{
				action: 'In armour: gun',
				keys: `Hold click · ${keyOf('fire')}`,
				pad: `Hold ${padOf('fire')}`,
				touch: 'Hold the Fire button'
			},
			{
				action: 'In armour: missiles',
				keys: `Right click · ${keyOf('missile')}`,
				pad: padOf('armourMissile'),
				touch: 'Missiles button'
			},
			{
				// Onto a roof, three storeys at the most (#3299).
				action: 'In armour: thruster jump',
				keys: keyOf('jump'),
				pad: padOf('jump'),
				touch: 'Jump button'
			}
		);
	return [
		{
			// In the fighter (#908: A/D); Guardian and Battloid have their own rows (#657).
			action: 'Turn',
			keys: fighter.turn,
			pad: 'Left stick',
			touch: tilt ? 'Tilt left / right' : 'Right thumb left / right'
		},
		{
			action: 'Nose down / up',
			// The arrows pitch too only under `?usekey=old` (#920): they are the throttle now.
			keys: [`${keyOf(down)} / ${keyOf(up)}`, ...pitchArrows(down, up)].join(' · '),
			pad: invertPitch ? 'Left stick back / forward' : 'Left stick forward / back',
			touch: tilt ? 'Tip top edge away / toward you' : 'Right thumb down / up'
		},
		{
			action: 'Roll',
			keys: fighter.roll,
			pad: `${padOf('rollLeft')} / ${padOf('rollRight')}`,
			touch: tilt ? (slideRoll ? 'Slide one finger left / right' : '—') : 'Left thumb left / right'
		},
		{
			action: 'Throttle',
			keys: `${keyOf('throttleUp')} / ${keyOf('throttleDown')}`,
			pad: `${padOf('throttleDown')} / ${padOf('throttleUp')}`,
			touch: tilt ? 'Two fingers brake' : 'Left thumb up / down'
		},
		{
			action: 'Camera zoom / first person',
			keys: 'Mouse wheel',
			pad: '—',
			touch: '—'
		},
		{
			action: 'Boost',
			keys: keyOf('boost'),
			pad: padOf('boost'),
			touch: tilt ? 'Hold one finger' : 'Left thumb far up'
		},
		// The missiles (#221): the fighter's, in every run. One key fires what
		// the bay holds: the Swarm Missiles' salvo or the Heavy Rocket (#1298).
		{
			action: 'Swarm Missiles / Heavy Rocket',
			keys: `Right click · ${keyOf('missile')}`,
			pad: padOf('missile'),
			touch: 'Swarm Missiles button'
		},
		...transform,
		...onFoot,
		{
			action: 'Menu',
			keys: keyOf('menu'),
			pad: padOf('menu'),
			touch: 'Menu button'
		}
	];
}
