import { MODE_CAPS, type PlayerMode } from '../../core/playerMode';
import {
	FLIGHT_KEYS,
	KEYS,
	PAD,
	PAD_AXES,
	useKeyScheme,
	type KeyAction
} from '../../core/input/bindings';
import { createButton } from '../../core/input/tapHold';
import { createTiltCentre } from '../../core/input/tiltCentre';
import { keyPitch, wheelNotches } from '../../core/input/desktop';
import { defaultCameraZoom, stepCameraZoom, type CameraZoom } from '../../core/camera/zoom';
import { keyYawRoll } from '../../core/input/fighterKeys';
import type { InputDevice, InputIntent } from '../../core/input/intent';
import { STORE_ITEMS, type Goods } from '../../core/economy/economy';
import { gamepads } from './gamepads';
import { isPhone } from './phone';
import { addGround, keyGround, padGround, type GroundSteer } from '../../core/input/strafe';
import {
	defaultTouchTuning,
	formScheme,
	isQuickSlide,
	tiltHandover,
	touchCommands,
	touchFingerRole,
	touchReticle,
	type TouchCommands,
	type TouchScheme
} from '../../core/input/touch';
import {
	footLook,
	footStick,
	FOOT_INPUT,
	onRadar,
	isTap,
	lockOnClick,
	lockOnFoot,
	lockOnResume,
	unlockOnTouch,
	type FootIntent
} from '../../core/input/foot';

type Commands = Omit<InputIntent, 'throttle'> & { throttleRate: number };
const clampAxis = (value: number) => Math.max(-1, Math.min(1, value));

function stick(value = 0) {
	if (Math.abs(value) <= 0.15) return 0;
	return Math.sign(value) * ((Math.min(1, Math.abs(value)) - 0.15) / 0.85);
}

/**
 * A standard pad. The stick pitches flight-stick style (#128): forward (axis
 * negative) noses down, matching W. Read as it stands: the step applies the
 * invert setting, to the fighter's nose only (#4001).
 */
function readPad(pad: Gamepad, armed = false): Commands {
	const button = (action: 'rollLeft' | 'rollRight' | 'throttleUp' | 'throttleDown') =>
		Math.max(0, ...PAD[action].map((index) => pad.buttons[index]?.value ?? 0));
	const yaw = stick(pad.axes[PAD_AXES.yaw]);
	const roll = button('rollRight') - button('rollLeft');
	return {
		yaw,
		pitch: stick(pad.axes[PAD_AXES.pitch] ?? 0),
		roll,
		// Guardian and Battloid (#657): the left stick's x strafes, the right's turns.
		ground: padGround({ leftX: yaw, rightX: stick(pad.axes[PAD_AXES.lookX]), shoulders: roll }),
		// The gun pod armed (#220), the right trigger fires it and leaves the throttle be.
		throttleRate: (armed ? 0 : button('throttleUp')) - button('throttleDown'),
		boost: PAD.boost.some((index) => pad.buttons[index]?.pressed ?? false)
	};
}

/**
 * The pad's trigger for the gun pod (#220): the right trigger, past half. In
 * Fighter (#547) the right trigger is the throttle, so B fires.
 */
const padFires = (pad: Gamepad, fighter = false) =>
	(fighter ? PAD.fighterFire : PAD.fire).some((index) => (pad.buttons[index]?.value ?? 0) > 0.5);

function active(command: Commands) {
	return !!(
		command.yaw ||
		command.pitch ||
		command.roll ||
		command.throttleRate ||
		command.boost ||
		command.ground?.turn
	);
}

// Compare with the last deliberate position so stick jitter cannot steal control.
function moved(a: Commands, b: Commands) {
	return (
		a.boost !== b.boost ||
		(['yaw', 'pitch', 'roll', 'throttleRate'] as const).some(
			(key) => Math.abs(a[key] - b[key]) > 0.025
		) ||
		Math.abs((a.ground?.turn ?? 0) - (b.ground?.turn ?? 0)) > 0.025
	);
}

/** iOS 13+ gates motion behind a prompt that only a user gesture may raise. */
type PermissionGate = { requestPermission?: () => Promise<string> };
/** Compatibility mouse events trail a tap; a real mouse waits longer than this. */
const TOUCH_MOUSE_QUIET_MS = 800;

/**
 * How long tilt waits for a first sensor reading, once allowed, before it
 * calls the sensor missing and steers by drag (#182). Readings arrive at 60 Hz
 * where there is a sensor; a device with none (or a desktop) never sends one.
 */
const NO_READING_MS = 1500;

function screenAngle() {
	const angle =
		(globalThis.screen as Screen | undefined)?.orientation?.angle ??
		(globalThis as { orientation?: number }).orientation ??
		0;
	return Number(angle) || 0;
}

export interface FlightInputOptions {
	/** Touch scheme (#76): tilt by default on phones and tablets (#182), else drag; `?touch=` or the menu. */
	scheme?: TouchScheme;
	/** `?pitch=invert` (#123): W and the stick forward nose up instead of down (#128). Fighter only: elsewhere they walk (#4001). */
	invertPitch?: boolean;
	/** `?wheel=invert` (#123, #3396): natural scrolling, flips the mouse wheel. */
	invertWheel?: boolean;
	/** Whether the mouse wheel may adjust the gameplay camera right now (#3396): false while a menu or overlay is open. Default: always true. */
	canZoom?: () => boolean;
	/** Guardian mode is on (#218): E, X and the pad's Y transform. Otherwise both stay inert. */
	guardian?: boolean;
	/** On foot (#222): F (#920) and the pad's B get out, where Guardian is. */
	foot?: boolean;
	/** The mouse looks on foot, pointer locked (#397); false with `?mouseaim=off`. Default on. */
	mouseLook?: boolean;
	/**
	 * Strafing in Guardian and Battloid (#657, core/input/strafe): the step's
	 * intent carries the ground reading. False with `?strafe=off`. Default on.
	 */
	strafe?: boolean;
	/**
	 * The fighter's keys (#908, core/input/fighterKeys): in Fighter the arrows
	 * roll and A/D yaw. False with `?fighterkeys=old`. Default on.
	 */
	fighterKeys?: boolean;
	/**
	 * The trigger outside Guardian too (#855): the left button and Q fire the
	 * Fighter's gun in space, as they do in the city. False with
	 * `?mousefire=off` (a debug kill switch): only where Guardian is, as before.
	 */
	mouseFire?: boolean;
	/** `?tiltall=on` (#931, core/input/touch formScheme): tilt steers Guardian and Battloid too. Default off: Fighter only. */
	tiltAll?: boolean;
	/** Steering by tilt, a finger's sideways slide rolls the fighter (#2845, core/input/touch pickSlideRoll; false with `?slideroll=off`). Absent, it does not. */
	slideRoll?: boolean;
	/**
	 * Where the radar is drawn (#1477, core/input/foot onRadar), null while it
	 * is not: a finger landing on it on foot holds the suit's radar button.
	 * Default: the `#radar` canvas's box, unless hidden.
	 */
	radarAt?: () => { left: number; top: number; width: number; height: number } | null;
}

/** The radar canvas's box (ui/hud/radar `#radar`), null while hidden or not mounted. */
function radarBox() {
	const el = (document as Partial<Document>).getElementById?.('radar');
	return el && !el.hidden ? el.getBoundingClientRect() : null;
}

export function createFlightInput(canvas: HTMLCanvasElement, opts: FlightInputOptions = {}) {
	let scheme = opts.scheme ?? 'drag';
	let invertPitch = opts.invertPitch ?? false;
	let invertWheel = opts.invertWheel ?? false;
	let canZoom = opts.canZoom ?? (() => true);
	let cameraZoom = defaultCameraZoom();
	let guardian = opts.guardian ?? false;
	const triggerEverywhere = opts.mouseFire ?? true;
	/** The gun's trigger is taken (#220): where Guardian is, or everywhere (#855). */
	const triggerLive = () => guardian || triggerEverywhere;
	const strafe = opts.strafe ?? true;
	const fighterKeys = opts.fighterKeys ?? true;
	/** In Fighter (#908), where the keys may read the other way round; set each frame by the run. */
	let fighterKeysForm = true;
	const tiltAll = opts.tiltAll ?? false;
	const slideRoll = opts.slideRoll ?? false;
	/** The last step's fingers rolled by sliding (#2845): tilt was steering a fighter. */
	let sliding = false;
	/** The scheme the fingers steer by in this form (#931): tilt only in Fighter. */
	const formTouch = () => formScheme(scheme, fighterKeysForm, tiltAll);
	const transformKey = (code: string) =>
		guardian && (KEYS.transform as readonly string[]).includes(code);
	const touchTuning = { ...defaultTouchTuning };
	const events = new AbortController();
	const options = { signal: events.signal };
	const keys = new Set<string>();
	const history = new Map<number, { last: Commands; sequence: number }>();
	const blocked = new Set<number>();
	let sequence = 0;
	let activePad: number | null = null;
	let padCommands: Commands | undefined;
	let throttle = 0.5;
	let reticle = { x: 0, y: 0 };
	// The cursor over the canvas (#397), normalised -1..1 each way, y down: the
	// gun's reticle in Guardian and Battloid. Null until the mouse first moves.
	let cursor: { x: number; y: number } | null = null;
	let awaitRelease = false;
	// Touch: fingers on the canvas in landing order, and the latest attitude.
	let pointer: 'mouse' | 'touch' = isPhone() ? 'touch' : 'mouse';
	const fingers = new Map<
		number,
		{
			x0: number;
			y0: number;
			x: number;
			y: number;
			/** `radar` (#1477): landed on the radar, it holds the suit's radar button until it lifts. */
			role: 'left' | 'right' | 'extra' | 'move' | 'look' | 'radar';
			/** When it landed (ms): a short still touch on the look half is a use press (#577). */
			t0: number;
			/** Step time since it landed, or since it last started fresh (#2845), ms. */
			heldMs: number;
			/** It slid sideways as it landed (#2845): it rolls and never boosts. */
			quick: boolean;
		}
	>();
	/** Every finger down starts over from where it is (#2845): no slide, no roll. */
	function freshFingers() {
		for (const f of fingers.values()) {
			f.x0 = f.x;
			f.y0 = f.y;
			f.heldMs = 0;
			f.quick = false;
		}
	}
	// On foot (#222): the mouse's travel and the look thumb's, gathered between steps.
	let foot = false;
	let lookX = 0;
	let lookY = 0;
	// A locked mouse's travel on foot (#397), gathered between steps.
	let mouseX = 0;
	let mouseY = 0;
	const mouseLook = opts.mouseLook ?? true;
	const radarAt = opts.radarAt ?? radarBox;
	const locked = () => document.pointerLockElement === canvas;
	/** Whether the canvas held pointer lock at the last check, and whether the game asked to drop it (#4585). */
	let wasLocked = locked();
	let releasingLock = false;
	let onLookLost: (() => void) | null = null;
	/**
	 * Ask for the lock (#397); a refusal (no gesture yet) waits for a click.
	 * Raw travel (#1008): `unadjustedMovement` leaves out the OS's pointer
	 * acceleration, so the same hand travel always turns the same, as in
	 * Quake. A browser without it rejects with NotSupportedError, or ignores
	 * the option; then the plain lock.
	 */
	function requestLock() {
		releasingLock = false;
		const plain = () => {
			try {
				const asked = canvas.requestPointerLock?.() as unknown;
				if (asked instanceof Promise) asked.catch(() => {});
			} catch {
				// No gesture yet: a click on the canvas asks again.
			}
		};
		try {
			const lock = canvas.requestPointerLock as
				((options?: { unadjustedMovement?: boolean }) => unknown) | undefined;
			const asked = lock?.call(canvas, { unadjustedMovement: true });
			if (asked instanceof Promise)
				asked.catch((error: unknown) => {
					if ((error as { name?: string } | null)?.name === 'NotSupportedError') plain();
				});
		} catch {
			plain();
		}
		if (locked()) wasLocked = true;
	}
	function releaseLock() {
		mouseX = mouseY = 0;
		if (locked()) {
			if (typeof document.exitPointerLock === 'function') releasingLock = true;
			document.exitPointerLock?.();
		}
	}
	let padLook = { x: 0, y: 0 };
	// In Guardian and Battloid the right stick (#546) and right thumb (#4580) look up and down, up positive.
	let padTilt = 0;
	let lastPadTilt = 0;
	let touchTilt = 0;
	let padMove = { x: 0, y: 0, sprint: false };
	let exitPending = false;
	// The on-screen button held down (#446: hold to repair).
	let buttonExitHeld = false;
	// A press of the Use not let go yet (#920): its release is told once. Whether
	// that was a tap or a hold is the run's to say (#2430, core/input/tapHold).
	let useArmed = false;
	/** A press of the Use: G's, F's, the pad's B or the on-screen button. */
	const useDown = () => {
		exitPending = true;
		useArmed = true;
	};
	// Jump and crouch on foot (#416): Space and C, the pad's X and LB.
	let jumpPending = false;
	let padJump = false;
	let padCrouch = false;
	// The thumb's Jump and Crouch buttons held (#416, #971 S5, #3596): touch's hold on foot and in armour.
	let buttonJump = false;
	let buttonCrouch = false;
	let buttonGas = false;
	const padJumpHeld = new Set<number>();
	// The use press on foot (#577): the gun's Q and RT, the mouse's left button, a tap.
	let usePending = false;
	const padUseHeld = new Set<number>();
	// The suit's radar button (#1158): the same press, read as held for the step's
	// edge (core/onfoot/suitRadar). The left button held since its use click, and
	// a latch so a click or a tap between steps still reads as held for one.
	let mouseUse = false;
	/** The mouse's right button held for the radar (#3376), on foot in every biome. */
	let mouseRadar = false;
	let radarLatch = false;
	// The drop press on foot (#918): G (#924; V under `?usekey=old`), the pad's Y (the transform's, idle out of the machine).
	let dropPending = false;
	const padDropHeld = new Set<number>();
	/** On something Transform changes (#2915, the Cyclone): the pad's Y is Transform there, not Drop. */
	let changes = false;
	const footKey = (code: string) =>
		foot &&
		([...KEYS.jump, ...KEYS.crouch, ...KEYS.fire, ...KEYS.drop] as readonly string[]).includes(
			code
		);
	const padExitHeld = new Set<number>();
	// The hand blaster (#2896), on foot where the pilot has one: a press each, by
	// the mouse's left button (#3376), Z, the pad's RB or the on-screen Fire button.
	let blaster = false;
	/** On foot the left button fires (#3376, Earth) and never holds the radar, which it does elsewhere. */
	let leftFires = false;
	let shootPending = false;
	const padShootHeld = new Set<number>();
	const shoot = () => {
		if (foot && blaster) shootPending = true;
	};
	// The depot's store (#1616): 1 to 4 on foot buy (core/economy STORE_ITEMS order), N is Ready.
	const buyPending = new Set<Goods>();
	/** What the store lists (`setStock`): a depot's goods, or a truck's on Earth (#2903). */
	let stock: readonly Goods[] = STORE_ITEMS;
	/** The pad's cursor in the store's lines (#1822), an index into `stock`: view state, never the run's. */
	let storeCursor = 0;
	let readyPending = false;
	const buyItem = (code: string): Goods | null => {
		const i = (KEYS.buy as readonly string[]).indexOf(code);
		return foot && i >= 0 ? (stock[i] ?? null) : null;
	};
	const readyKey = (code: string) => (KEYS.ready as readonly string[]).includes(code);
	// The pad's store buttons held (#1687), `pad:button`: each buys once a press.
	const padStoreHeld = new Set<string>();
	const footOn = opts.foot ?? false;
	const exitKey = (code: string) =>
		footOn && guardian && (KEYS.exit as readonly string[]).includes(code);
	let lastTouchMs = -Infinity;
	// Tilt's centre, re-taken in the new axes when the screen turns (#325).
	const tiltCentre = createTiltCentre();
	let calibrated = false;
	let asked = false;
	let motionDenied = false;
	// When tilt began waiting for its first reading: null until motion is allowed.
	let waitingSince: number | null = null;
	let touchStick = { x: 0, y: 0 };
	// The transform press (#218): one per key press, pad press or button tap.
	let transformPending = false;
	// The Battloid button's tap (#324): touch only, Guardian and Battloid.
	let battloidPending = false;
	const padTransformHeld = new Set<number>();
	// The one button taps or holds (#315): the run tells them apart (#2430, core/input/tapHold).
	const transformButton = createButton();
	/** A press went down. */
	const pressDown = (source: string) => {
		if (guardian) transformButton.down(source);
		else transformPending = true;
	};
	const pressUp = (source: string) => transformButton.up(source);
	// The gun pod's trigger (#220): Q, the mouse's left button on the canvas, the
	// on-screen Fire button, or the active pad's right trigger while it is armed.
	const fireKey = (code: string) =>
		triggerLive() && (KEYS.fire as readonly string[]).includes(code);
	let armed = false;
	/** Armed in Fighter (#547): the right trigger stays the throttle, and B fires. */
	let armedFighter = false;
	/** In Fighter, or no Guardian at all: main.ts says so each frame through setArmed. */
	let fighterForm = true;
	let mouseFire = false;
	let buttonFire = false;
	let padFire = false;
	// The missiles' press (#221): Z, the mouse's right button on the canvas, the
	// pad's X or the on-screen Missiles button. One salvo a press, consumed by
	// the run, which fires it only from the fighter. Taken everywhere: there
	// is a fighter in every run.
	const missileKey = (code: string) => (KEYS.missile as readonly string[]).includes(code);
	let missilePending = false;
	const padMissileHeld = new Set<number>();
	// Battloid's thruster hop (#705): the jump's own control, as on foot (#416),
	// Space and the pad's X, where Guardian is and the pilot is in the machine;
	// on a phone its own button. One hop a press, consumed by the step's intent.
	const hopKey = (code: string) =>
		guardian && !foot && (KEYS.jump as readonly string[]).includes(code);
	let hopPending = false;
	const padHopHeld = new Set<number>();
	// Battloid's crouch (#1108): the pilot's C (#416), held, where Guardian is
	// and the pilot is in the machine; the pad's left stick pressed in (its LB
	// turns a Battloid); on a phone the thumb's Crouch button, held.
	const machineCrouchKey = (code: string) =>
		guardian && !foot && (KEYS.crouch as readonly string[]).includes(code);
	let padMachineCrouch = false;
	/**
	 * Focus left with a pad held (#4003): the held sets keep their members, so a
	 * trigger still down on return is no new press, but nothing reads them as held
	 * until the first poll back with focus.
	 */
	let padBlind = false;

	const flightFocused = () =>
		!document.hidden &&
		document.hasFocus() &&
		(document.activeElement === canvas || document.activeElement === document.body);
	function dropPad() {
		activePad = null;
		padCommands = undefined;
	}
	function useMouse() {
		dropPad();
		pointer = 'mouse';
		touchTilt = 0;
	}
	function useTouch() {
		dropPad();
		pointer = 'touch';
		lastTouchMs = performance.now();
	}
	function center() {
		reticle = { x: 0, y: 0 };
	}
	function clear() {
		transformPending = false;
		battloidPending = false;
		missilePending = false;
		hopPending = false;
		jumpPending = false;
		exitPending = false;
		dropPending = false;
		shootPending = false;
		padJump = false;
		buttonJump = false;
		buttonCrouch = false;
		buttonGas = false;
		buttonExitHeld = false;
		useArmed = false;
		lookX = 0;
		lookY = 0;
		padTilt = 0;
		touchTilt = 0;
		mouseFire = false;
		mouseUse = mouseRadar = false;
		radarLatch = false;
		buttonFire = false;
		padFire = false;
		padMove = { x: 0, y: 0, sprint: false };
		padLook = { x: 0, y: 0 };
		padCrouch = false;
		padMachineCrouch = false;
		padBlind = true;
		transformButton.clear();
		keys.clear();
		fingers.clear();
		center();
		dropPad();
		history.clear();
		blocked.clear();
		awaitRelease = true;
	}

	/** A mouse button goes down on the canvas. */
	function mouseDown(button: number) {
		// On foot (#397): a click locks the pointer, and the mouse looks. That click does nothing else.
		const locks = lockOnClick(foot, mouseLook, locked());
		if (locks) {
			requestLock();
			return;
		}
		if (foot) {
			if (button === 0) {
				// The left button presses what the reticle is on (#577), and fires the
				// hand blaster or the saddle gun on Earth, or holds the radar elsewhere (#3376).
				usePending = true;
				if (leftFires) shoot();
				else mouseUse = radarLatch = true;
			}
			// The right button holds the radar in every biome (#3376).
			if (button === 2) mouseRadar = radarLatch = true;
		}
		// The mouse's left button holds the gun's trigger (#220): in the city, and
		// in space too (#855), where the Fighter's gun fires down the nose.
		if (button === 0 && triggerLive()) mouseFire = true;
		// Its right button launches the missiles (#221).
		if (button === 2) missilePending = true;
	}
	/** A mouse button is let go. */
	function mouseUp(button: number) {
		if (button === 0) mouseFire = mouseUse = false;
		if (button === 2) mouseRadar = false;
	}
	/**
	 * A mouse button pressed or let go while another is down (#3376) comes as a
	 * `pointermove` that names it, not as a `pointerdown` or `pointerup`.
	 */
	const chord = (event: PointerEvent) =>
		event.pointerType === 'mouse' && (event.button === 0 || event.button === 2)
			? { button: event.button, down: (event.buttons & (event.button === 0 ? 1 : 2)) !== 0 }
			: null;

	canvas.addEventListener(
		'pointerdown',
		(event) => {
			canvas.focus({ preventScroll: true });
			if (event.pointerType === 'mouse') mouseDown(event.button);
			if (event.pointerType !== 'touch') return;
			// Cancelling the touch's pointerdown also cancels its compatibility mouse events.
			event.preventDefault();
			// A mouse's lock still held (#1474) puts every finger at (0, 0): let it go.
			if (unlockOnTouch(event.pointerType, locked())) releaseLock();
			useTouch();
			center();
			const { clientX: x, clientY: y } = event;
			// A role is fixed on landing, by the half it lands on (#2054). On
			// foot (#222), by where it lands: the radar holds the radar (#1477), the
			// left half moves, the right looks. The right half is the camera's alone,
			// even where the enlarged radar reaches over it (#1583 review).
			const taken = new Set([...fingers.values()].map((f) => f.role));
			const box = canvas.getBoundingClientRect();
			const left = x < box.left + box.width / 2;
			const role = foot
				? left && onRadar(x, y, radarAt())
					? 'radar'
					: left && !taken.has('move')
						? 'move'
						: 'look'
				: touchFingerRole(left, taken);
			// A touch on the radar between two steps still holds it for one (#1477).
			if (role === 'radar') radarLatch = true;
			fingers.set(event.pointerId, {
				x0: x,
				y0: y,
				x,
				y,
				role,
				t0: performance.now(),
				heldMs: 0,
				quick: false
			});
		},
		options
	);
	canvas.addEventListener(
		'pointermove',
		(event) => {
			const finger = fingers.get(event.pointerId);
			if (!finger) return;
			lastTouchMs = performance.now();
			if (finger.role === 'look') {
				lookX += event.clientX - finger.x;
				lookY += event.clientY - finger.y;
			}
			finger.x = event.clientX;
			finger.y = event.clientY;
		},
		options
	);
	const lift = (event: PointerEvent) => {
		const finger = fingers.get(event.pointerId);
		// On foot, a tap on the look half presses what the reticle is on (#577).
		if (finger && foot && finger.role === 'look' && isTap(finger, performance.now())) {
			usePending = true;
			radarLatch = true;
		}
		if (fingers.delete(event.pointerId)) {
			lastTouchMs = performance.now();
			// Lifting the right thumb stops tilting at once so the view stays where it was left (#4580).
			if (finger?.role === 'right') touchTilt = 0;
			// The brake's other finger may have drifted: it must not lurch into a roll (#2845).
			if (sliding) freshFingers();
		}
	};
	canvas.addEventListener('pointerup', lift, options);
	// Let go anywhere: a drag off the canvas must not leave the gun firing.
	const releaseMouse = (event: PointerEvent) => {
		if (event.pointerType === 'mouse') mouseUp(event.button);
	};
	window.addEventListener('pointerup', releaseMouse, options);
	window.addEventListener(
		'pointercancel',
		(event) => {
			if (event.pointerType !== 'mouse') return;
			mouseUp(0);
			mouseUp(2);
		},
		options
	);
	canvas.addEventListener(
		'pointermove',
		(event) => {
			const other = chord(event);
			if (other?.down) mouseDown(other.button);
		},
		options
	);
	window.addEventListener(
		'pointermove',
		(event) => {
			const other = chord(event);
			if (other && !other.down) mouseUp(other.button);
		},
		options
	);
	canvas.addEventListener('pointercancel', lift, options);
	// No scrolling, zooming, callout or magnifier on the canvas: belt to the CSS braces.
	const stopGesture = (event: Event) => event.preventDefault();
	canvas.addEventListener('touchstart', stopGesture, { ...options, passive: false });
	canvas.addEventListener('touchmove', stopGesture, { ...options, passive: false });
	// iOS only lets touchend (not pointerup) raise the motion prompt. Without the
	// launch intro, the first tap on the canvas is the calibrating gesture.
	canvas.addEventListener(
		'touchend',
		() => {
			if (!calibrated) calibrate();
		},
		options
	);
	window.addEventListener(
		'deviceorientation',
		(event) => {
			const { beta, gamma } = event as DeviceOrientationEvent;
			if (motionDenied || beta === null || gamma === null) return;
			if (beta === undefined || gamma === undefined) return;
			tiltCentre.reading({ beta, gamma }, screenAngle(), performance.now());
		},
		options
	);
	const recentre = () => tiltCentre.recentre();
	// A turned screen swaps the axes, so it needs a new centre (#82, #325).
	// Browsers announce a turn differently (either event, both, or the angle
	// changing a beat after), so every announcement and every change of angle
	// starts the settle: tilt holds level until the grip comes to rest, then
	// centres in the new axes (core/input/tiltCentre).
	const turned = () => tiltCentre.turned(performance.now());
	(globalThis.screen as Screen | undefined)?.orientation?.addEventListener?.(
		'change',
		turned,
		options
	);
	window.addEventListener('orientationchange', turned, options);
	window.addEventListener(
		'resize',
		() => tiltCentre.observe(screenAngle(), performance.now()),
		options
	);

	/**
	 * Centre tilt on the current attitude, asking iOS for motion first if needed.
	 * Call from a gesture. Settles once any answer is in, so a caller can show it.
	 */
	function calibrate(): Promise<void> {
		if (scheme !== 'tilt') return Promise.resolve();
		calibrated = true;
		recentre();
		const gate = (globalThis as { DeviceOrientationEvent?: PermissionGate }).DeviceOrientationEvent;
		if (typeof gate?.requestPermission !== 'function') {
			waitingSince ??= performance.now();
			return Promise.resolve();
		}
		if (asked) return Promise.resolve();
		asked = true;
		return gate.requestPermission().then(
			(state) => {
				// Chromium answers 'prompt' when it has nothing to ask: readings decide then.
				if (state === 'denied') {
					motionDenied = true;
					tiltCentre.forget();
				} else {
					waitingSince ??= performance.now();
					if (state !== 'granted') asked = false;
				}
			},
			// Outside a gesture iOS rejects rather than answers: try again on the next tap.
			() => {
				asked = false;
				calibrated = false;
			}
		);
	}

	canvas.addEventListener(
		'mousemove',
		() => {
			if (fingers.size > 0 || performance.now() - lastTouchMs < TOUCH_MOUSE_QUIET_MS) return;
			if (!flightFocused()) return;
			// The cursor no longer turns (David, 2026-12-09): the arrows do. A move
			// still says the player is on mouse and keyboard, for the hints. In
			// Guardian and Battloid it aims the gun (#397), and never turns the view.
			useMouse();
		},
		options
	);
	// The mouse's aim and look (#397) ride pointermove, not mousemove: with a
	// button held (the trigger) the scene cancels the pointerdown, and the
	// browser then sends no compatibility mousemove until it is let go.
	canvas.addEventListener(
		'pointermove',
		(event) => {
			if (event.pointerType !== 'mouse') return;
			if (performance.now() - lastTouchMs < TOUCH_MOUSE_QUIET_MS) return;
			// Locked, on foot: its travel is the look, and there is no cursor.
			if (locked()) {
				if (foot) {
					mouseX += event.movementX;
					mouseY += event.movementY;
				}
				useMouse();
				return;
			}
			// Where it is, even with focus on a HUD button: the gun's reticle.
			const box = canvas.getBoundingClientRect();
			if (box.width > 0 && box.height > 0) {
				cursor = {
					x: ((event.clientX - box.left) / box.width) * 2 - 1,
					y: ((event.clientY - box.top) / box.height) * 2 - 1
				};
			}
		},
		options
	);
	// The wheel adjusts third-person camera distance and switches to first person at full zoom (#3396).
	// Only the canvas's own wheel while gameplay is active: menus and overlays keep their scroll.
	canvas.addEventListener(
		'wheel',
		(event) => {
			// Ctrl + wheel stays the browser's page zoom.
			if (event.ctrlKey) return;
			// A hidden tab or an open menu/overlay keeps its scroll and leaves the camera be.
			if (document.hidden || !canZoom()) return;
			// No page scroll over the gameplay surface.
			event.preventDefault();
			const notches = wheelNotches(event, invertWheel);
			if (notches === 0) return;
			cameraZoom = stepCameraZoom(cameraZoom, notches);
			useMouse();
		},
		{ ...options, passive: false }
	);
	canvas.addEventListener('mouseleave', center, options);
	canvas.addEventListener(
		'keydown',
		(event) => {
			if (
				!flightFocused() ||
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				!(
					FLIGHT_KEYS.has(event.code) ||
					transformKey(event.code) ||
					fireKey(event.code) ||
					missileKey(event.code) ||
					exitKey(event.code) ||
					footKey(event.code) ||
					hopKey(event.code) ||
					machineCrouchKey(event.code) ||
					buyItem(event.code) ||
					readyKey(event.code)
				)
			)
				return;
			event.preventDefault();
			if (!event.repeat) {
				keys.add(event.code);
				if (foot && (KEYS.jump as readonly string[]).includes(event.code)) jumpPending = true;
				if (foot && (KEYS.fire as readonly string[]).includes(event.code)) {
					usePending = true;
					radarLatch = true;
				}
				if (foot && (KEYS.drop as readonly string[]).includes(event.code)) dropPending = true;
				if (exitKey(event.code)) useDown();
				if (transformKey(event.code)) pressDown('key');
				if (missileKey(event.code)) {
					missilePending = true;
					shoot();
				}
				if (hopKey(event.code)) hopPending = true;
				const item = buyItem(event.code);
				if (item) buyPending.add(item);
				if (readyKey(event.code)) readyPending = true;
				useMouse();
			}
		},
		options
	);
	canvas.addEventListener(
		'keyup',
		(event) => {
			keys.delete(event.code);
			if (transformKey(event.code)) pressUp('key');
		},
		options
	);
	canvas.addEventListener('blur', clear, options);
	window.addEventListener('blur', clear, options);
	document.addEventListener(
		'focusin',
		() => {
			if (!flightFocused()) clear();
		},
		options
	);
	document.addEventListener(
		'visibilitychange',
		() => {
			if (document.hidden) clear();
		},
		options
	);
	document.addEventListener(
		'pointerlockchange',
		() => {
			const nowLocked = locked();
			const lost = wasLocked && !nowLocked;
			wasLocked = nowLocked;
			const expected = releasingLock;
			releasingLock = false;
			if (!nowLocked) mouseX = mouseY = 0;
			// Unexpected unlock (e.g. Esc on foot, #4585): tell the page so single player can open the menu.
			if (lost && !expected && foot && mouseLook && pointer === 'mouse') onLookLost?.();
		},
		options
	);

	function pollFrame() {
		if (!flightFocused()) return;
		padBlind = false;
		const pads = gamepads();
		const connected = new Map<number, Commands>();
		padMachineCrouch = false;
		for (const pad of pads) {
			if (!pad?.connected || pad.mapping !== 'standard') continue;
			const commands = readPad(pad, armed && !armedFighter);
			connected.set(pad.index, commands);
			// On foot (#918) Y drops what the pilot holds: once a press, never a transform.
			// Held on into the machine, it stays the drop's until let go.
			const padDrop = PAD.drop.some((index) => pad.buttons[index]?.pressed ?? false);
			if (
				foot &&
				!changes &&
				padDrop &&
				!padDropHeld.has(pad.index) &&
				!padTransformHeld.has(pad.index)
			) {
				if (!awaitRelease) dropPending = true;
				padDropHeld.add(pad.index);
			} else if (!padDrop) padDropHeld.delete(pad.index);
			// The depot's store (#1687, #1822): on foot the d-pad's up and down move the
			// cursor through its lines, right buys the one it is on, and Back is Ready
			// anywhere, as 1 to 7 and N are; once a press.
			const lines = stock.length;
			if (PAD.storeUp.some((b) => padStorePress(pad, b, foot)))
				storeCursor = (storeCursor + lines - 1) % lines;
			if (PAD.storeDown.some((b) => padStorePress(pad, b, foot)))
				storeCursor = (storeCursor + 1) % lines;
			if (PAD.buy.some((b) => padStorePress(pad, b, foot))) buyPending.add(stock[storeCursor]!);
			if (PAD.ready.some((button) => padStorePress(pad, button, true))) readyPending = true;
			const transform =
				guardian &&
				!padDropHeld.has(pad.index) &&
				PAD.transform.some((index) => pad.buttons[index]?.pressed ?? false);
			if (transform && !padTransformHeld.has(pad.index)) {
				// A button held through a reset needs a fresh press: it is marked held, not pressed.
				if (!awaitRelease) pressDown(`pad${pad.index}`);
				padTransformHeld.add(pad.index);
			} else if (!transform && padTransformHeld.delete(pad.index)) pressUp(`pad${pad.index}`);
			// The pad's B gets out and back in (#222): once a press.
			// Armed in Fighter (#547) B is the gun's; there is no getting out of a fighter anyway.
			const exit =
				footOn &&
				guardian &&
				!(armed && armedFighter) &&
				PAD.exit.some((index) => pad.buttons[index]?.pressed ?? false);
			if (exit && !padExitHeld.has(pad.index)) {
				if (!awaitRelease) useDown();
				padExitHeld.add(pad.index);
			} else if (!exit) padExitHeld.delete(pad.index);
			// The pad's X launches the missiles (#221): once a press. On foot X jumps, and RB
			// launches the Cyclone's in armour (#3299).
			const launcher: readonly number[] = foot ? PAD.armourMissile : PAD.missile;
			const missile = launcher.some((index) => pad.buttons[index]?.pressed ?? false);
			if (missile && !padMissileHeld.has(pad.index)) {
				if (!awaitRelease) missilePending = true;
				padMissileHeld.add(pad.index);
			} else if (!missile) padMissileHeld.delete(pad.index);
			// The pad's X hops a Battloid (#705), once a press: the missiles' button, idle on its legs.
			const hop =
				guardian && !foot && PAD.jump.some((index) => pad.buttons[index]?.pressed ?? false);
			if (hop && !padHopHeld.has(pad.index)) {
				if (!awaitRelease) hopPending = true;
				padHopHeld.add(pad.index);
			} else if (!hop) padHopHeld.delete(pad.index);
			// The pad's left stick pressed in, held, kneels a Battloid (#1108).
			if (
				guardian &&
				!foot &&
				PAD.battloidCrouch.some((index) => pad.buttons[index]?.pressed ?? false)
			)
				padMachineCrouch = true;
			if (awaitRelease && active(commands)) blocked.add(pad.index);
			if (!active(commands)) blocked.delete(pad.index);
			if (blocked.has(pad.index)) continue;
			const prev = history.get(pad.index);
			if (active(commands) && (!prev || !active(prev.last) || moved(commands, prev.last))) {
				history.set(pad.index, { last: commands, sequence: ++sequence });
				activePad = pad.index;
				center();
			} else if (!active(commands) && prev) {
				prev.last = commands;
			}
		}
		const wasAwait = awaitRelease;
		awaitRelease = false;
		// A pad unplugged with Y down lets go of it.
		for (const index of padTransformHeld)
			if (!connected.has(index)) {
				padTransformHeld.delete(index);
				pressUp(`pad${index}`);
			}
		for (const index of blocked) if (!connected.has(index)) blocked.delete(index);
		for (const index of padMissileHeld) if (!connected.has(index)) padMissileHeld.delete(index);
		for (const index of padHopHeld) if (!connected.has(index)) padHopHeld.delete(index);
		for (const index of padDropHeld) if (!connected.has(index)) padDropHeld.delete(index);
		for (const key of padStoreHeld)
			if (!connected.has(Number(key.split(':')[0]))) padStoreHeld.delete(key);
		for (const index of history.keys()) if (!connected.has(index)) history.delete(index);
		if (activePad !== null && !connected.has(activePad)) {
			activePad = null;
			let latest = 0;
			for (const [index, previous] of history) {
				if (previous.sequence > latest && active(connected.get(index)!)) {
					activePad = index;
					latest = previous.sequence;
				}
			}
		}
		padCommands = activePad === null ? undefined : connected.get(activePad);
		for (const index of padExitHeld) if (!connected.has(index)) padExitHeld.delete(index);
		// On foot (#222): the left stick runs, the right one looks, A sprints.
		const pad = foot ? padInUse(pads) : null;
		if (pad) {
			// A pad no longer in use holds nothing: its next press is a fresh one.
			for (const held of [padJumpHeld, padUseHeld, padShootHeld])
				for (const index of held) if (index !== pad.index) held.delete(index);
			const axis = (i: number) => stick(pad.axes[i] ?? 0);
			padMove = {
				x: axis(PAD_AXES.yaw),
				y: -axis(PAD_AXES.pitch),
				sprint: PAD.boost.some((index) => pad.buttons[index]?.pressed ?? false)
			};
			padLook = { x: axis(PAD_AXES.lookX), y: axis(PAD_AXES.lookY) };
			if (padMove.x || padMove.y || padLook.x || padLook.y) {
				activePad = pad.index;
			}
			// X jumps, once a press, and stays held for variable jump (#416, #3596); LB held crouches.
			const jump = PAD.jump.some((index) => pad.buttons[index]?.pressed ?? false);
			if (jump && !padJumpHeld.has(pad.index)) {
				jumpPending = true;
				padJumpHeld.add(pad.index);
			} else if (!jump) padJumpHeld.delete(pad.index);
			padJump = jump;
			padCrouch = PAD.crouch.some((index) => pad.buttons[index]?.pressed ?? false);
			const use = PAD.fire.some((index) => (pad.buttons[index]?.value ?? 0) > 0.5);
			if (use && !padUseHeld.has(pad.index)) {
				usePending = true;
				radarLatch = true;
				padUseHeld.add(pad.index);
			} else if (!use) padUseHeld.delete(pad.index);
			const shot = PAD.shoot.some((index) => pad.buttons[index]?.pressed ?? false);
			if (shot && !padShootHeld.has(pad.index)) {
				shoot();
				padShootHeld.add(pad.index);
			} else if (!shot) padShootHeld.delete(pad.index);
		} else {
			padMove = { x: 0, y: 0, sprint: false };
			padLook = { x: 0, y: 0 };
			padJump = false;
			padCrouch = false;
			padJumpHeld.clear();
			padUseHeld.clear();
			padShootHeld.clear();
		}
		// In the machine, Guardian and Battloid (#546): the right stick tilts the view.
		const looker =
			!foot && guardian ? padInUse(pads.filter((p) => p && !blocked.has(p.index))) : null;
		padTilt = looker ? 0 - stick(looker.axes[PAD_AXES.lookY] ?? 0) : 0;
		if (
			!wasAwait &&
			looker &&
			padTilt !== 0 &&
			!fighterKeysForm &&
			Math.abs(padTilt - lastPadTilt) > 0.025
		) {
			activePad = looker.index;
			center();
		}
		lastPadTilt = padTilt;
		padFire =
			armed &&
			pads.some(
				(pad) =>
					!!pad?.connected &&
					pad.mapping === 'standard' &&
					!blocked.has(pad.index) &&
					padFires(pad, armedFighter)
			);
	}

	/**
	 * The one pad the pilot's sticks and the view's tilt are read from (#3048):
	 * one being touched, else the last that flew, else the first. An idle or
	 * virtual pad the browser lists first must not stand in for the player's.
	 */
	function padInUse(pads: readonly (Gamepad | null)[]): Gamepad | undefined {
		const readable = pads.filter((p) => !!p?.connected && p.mapping === 'standard') as Gamepad[];
		return (
			readable.find(
				(p) => p.buttons.some((b) => b.pressed) || p.axes.some((value) => stick(value) !== 0)
			) ??
			readable.find((p) => p.index === activePad) ??
			readable[0]
		);
	}

	/** A store button's fresh press on `pad` (#1687): true once, on the press, when `on`. */
	function padStorePress(pad: Gamepad, button: number, on: boolean): boolean {
		const key = `${pad.index}:${button}`;
		const pressed = pad.buttons[button]?.pressed ?? false;
		if (!pressed) {
			padStoreHeld.delete(key);
			return false;
		}
		if (padStoreHeld.has(key)) return false;
		padStoreHeld.add(key);
		return on && !awaitRelease;
	}

	const down = (action: KeyAction) => KEYS[action].some((code) => keys.has(code));
	const held = (action: KeyAction) => Number(down(action));
	function touchNow(dtMs: number): TouchCommands {
		const box = canvas.getBoundingClientRect();
		const radius = Math.max(1, Math.min(box.width, box.height) * touchTuning.radiusFraction);
		// Tilt that is wanted and not yet known impossible holds level until it has
		// a reading and a centre, so the fingers do what the tilt hint says
		// (#182 review). Once it is known impossible, drag steers.
		const inForm = formTouch();
		const tilt =
			inForm !== 'tilt' || !tiltReady()
				? null
				: tiltCentre.stick(screenAngle(), performance.now(), touchTuning);
		// Sliding rolls (#2845) only while tilt steers a fighter. As that begins (a
		// change of form, a late sensor), a finger's old travel is not a slide.
		const slides = slideRoll && fighterKeysForm && tilt !== null;
		if (slides && !sliding) freshFingers();
		sliding = slides;
		if (slides)
			for (const f of fingers.values()) {
				f.quick ||= isQuickSlide(f.x - f.x0, f.heldMs, radius, touchTuning);
				f.heldMs += dtMs;
			}
		const commands = touchCommands(
			{
				scheme: inForm,
				fingers: [...fingers.values()].flatMap((f) =>
					f.role === 'move' || f.role === 'look' || f.role === 'radar'
						? []
						: [{ dx: f.x - f.x0, dy: f.y - f.y0, role: f.role, quick: f.quick }]
				),
				radius,
				tilt,
				throttle,
				fighter: fighterKeysForm,
				slideRoll
			},
			touchTuning
		);
		touchStick = touchReticle(commands);
		touchTilt = guardian ? (commands.aimPitch ?? 0) : 0;
		return commands;
	}
	/** Tilt is wanted and not known to be impossible: no refusal, no silent sensor. */
	function tiltReady() {
		if (scheme !== 'tilt' || motionDenied) return false;
		if (tiltCentre.hasReading || waitingSince === null) return true;
		return performance.now() - waitingSince < NO_READING_MS;
	}
	/** The jump's press, once (#416). */
	function consumeJump() {
		const pressed = jumpPending;
		jumpPending = false;
		return pressed;
	}
	function consumeUse() {
		const pressed = usePending;
		usePending = false;
		return pressed;
	}
	/**
	 * A finger on the radar (#1477, core/input/foot onRadar): the suit's radar
	 * button held on a phone until it lifts, as the mouse's button is held. The
	 * look half never holds it: a finger resting there only looks.
	 */
	function touchRadarHeld(): boolean {
		if (!foot) return false;
		for (const f of fingers.values()) if (f.role === 'radar') return true;
		return false;
	}
	/** The suit's radar button held this step (#1158): held now, or pressed since the last step. */
	function readRadar() {
		const mouse = mouseUse || mouseRadar;
		const held =
			radarLatch || mouse || down('fire') || (!padBlind && padUseHeld.size > 0) || touchRadarHeld();
		radarLatch = false;
		return held;
	}
	/**
	 * The look's travel gathered since the last step, not consumed (#1008):
	 * the mouse's and the look thumb's, so the frame can turn the view every
	 * rendered frame. The step still takes the same travel (`sampleFoot`), so
	 * nothing is counted twice. The stick and the arrows are rates, and the
	 * step's alone.
	 */
	function pendingLook(): { turn: number; tilt: number } {
		if (!foot) return { turn: 0, tilt: 0 };
		return footLook(
			{
				thumb: { x: lookX, y: lookY },
				stick: { x: 0, y: 0 },
				keys: { x: 0, y: 0 },
				mouse: { x: mouseX, y: mouseY }
			},
			0
		);
	}
	/** The on-foot stick and look for one step (#222), the look's travel consumed. */
	function sampleFoot(dtMs: number): FootIntent {
		if (!foot) {
			lookX = lookY = 0;
			mouseX = mouseY = 0;
			jumpPending = false;
			usePending = false;
			radarLatch = false;
			return { forward: 0, right: 0, turn: 0, tilt: 0, sprint: false };
		}
		const box = canvas.getBoundingClientRect();
		const radius = Math.max(1, Math.min(box.width, box.height) * FOOT_INPUT.thumbFraction);
		const mover = [...fingers.values()].find((f) => f.role === 'move');
		const touch = mover ? footStick(mover.x - mover.x0, mover.y - mover.y0, radius) : null;
		// ↑/↓ run too (#920): the throttle's arrows, on foot, as W/S.
		const arrowsF = walkArrows() ? held('throttleUp') - held('throttleDown') : 0;
		const keysF = clampAxis(held('pitchForward') - held('pitchBack') + arrowsF);
		const keysR = held('rollRight') - held('rollLeft');
		const forward = clampAxis(keysF + (touch?.forward ?? 0) + padMove.y);
		const right = clampAxis(keysR + (touch?.right ?? 0) + padMove.x);
		const look = footLook(
			{
				thumb: { x: lookX, y: lookY },
				stick: padLook,
				// The arrows: ← → turn the look; ↑ ↓ run, as W and S.
				keys: { x: held('yawRight') - held('yawLeft'), y: 0 },
				mouse: { x: mouseX, y: mouseY }
			},
			dtMs
		);
		lookX = lookY = 0;
		mouseX = mouseY = 0;
		return {
			forward,
			right,
			turn: look.turn,
			tilt: look.tilt,
			sprint: down('boost') || padMove.sprint || !!touch?.sprint,
			jump: consumeJump(),
			up: down('jump') || padJump || buttonJump,
			use: consumeUse(),
			radar: readRadar(),
			// Never the thumb's far push, which only sprints (#3294).
			gas: down('boost') || padMove.sprint || buttonGas,
			crouch: down('crouch') || padCrouch || buttonCrouch
		};
	}
	/**
	 * The throttle's arrows walk rather than throttle (#920): on foot, or in
	 * Guardian or Battloid, where the throttle means nothing. Not under
	 * `?usekey=old`, where the arrows pitch (walk) already and R/F throttle.
	 */
	function walkArrows(): boolean {
		return useKeyScheme() !== 'old' && (foot || (guardian && !fighterForm));
	}
	/** Held now, whatever the scheme: the key, the pad's button or the on-screen one. */
	function useHeldNow(): boolean {
		if (!footOn || !guardian) return false;
		if (buttonExitHeld || (!padBlind && padExitHeld.size > 0)) return true;
		return (KEYS.exit as readonly string[]).some((code) => keys.has(code));
	}
	function sampleStep(dtMs: number): InputIntent {
		const steer = pointer === 'touch' && !foot ? touchNow(dtMs) : null;
		if (!steer) touchTilt = 0;
		const turnRoll = keyYawRoll(held, fighterKeysForm, fighterKeys);
		// On their legs and on foot (#920) the throttle's arrows walk, as W/S do.
		const walk = walkArrows();
		// Invert is about the fighter's nose: on their legs, forward stays forward (#4001).
		const invert = invertPitch && fighterKeysForm;
		const fromPad = padCommands && {
			...padCommands,
			pitch: invert ? -padCommands.pitch : padCommands.pitch
		};
		const commands = fromPad ?? {
			pitch: clampAxis(
				(steer?.pitch ?? 0) +
					keyPitch(
						down('pitchForward') || (walk && down('throttleUp')),
						down('pitchBack') || (walk && down('throttleDown')),
						invert
					)
			),
			yaw: clampAxis((steer ? steer.yaw : reticle.x) + turnRoll.yaw),
			roll: clampAxis((steer?.roll ?? 0) + turnRoll.roll),
			boost: !!steer?.boost || down('boost'),
			// ↑/↓ (#920; R/F before) hold the throttle at the old W/S rate, for players without a wheel.
			throttleRate: clampAxis(
				(steer?.throttleRate ?? 0) + (walk ? 0 : held('throttleUp') - held('throttleDown'))
			)
		};
		throttle = Math.max(0, Math.min(1, throttle + (commands.throttleRate * dtMs) / 2000));
		const { pitch, yaw, roll, boost } = commands;
		// The hop's press (#705), consumed here: the run reads it from the intent.
		const hop = hopPending && guardian && !foot;
		hopPending = false;
		// The crouch (#1108), held: the run reads it from the intent too.
		const crouch = guardian && !foot && (down('crouch') || padMachineCrouch || buttonCrouch);
		const pressed = { ...(hop ? { hop } : {}), ...(crouch ? { crouch } : {}) };
		if (!strafe) return { pitch, yaw, roll, boost, throttle, ...pressed };
		// Guardian and Battloid (#657): the same devices, read for the ground.
		const keysGround = keyGround({
			left: down('rollLeft'),
			right: down('rollRight'),
			turnLeft: down('yawLeft'),
			turnRight: down('yawRight')
		});
		const ground: GroundSteer =
			padCommands?.ground ?? (steer ? addGround(keysGround, steer.ground) : keysGround);
		return { pitch, yaw, roll, boost, throttle, ground, ...pressed };
	}
	return {
		pollFrame,
		sampleStep,
		clear,
		/**
		 * Lets go of the presses and the look only a step reads (#3304): made where nobody
		 * could see the world, they must not fire as it shows. What is held stays held.
		 */
		dropPresses() {
			hopPending = jumpPending = usePending = radarLatch = false;
			lookX = lookY = mouseX = mouseY = 0;
		},
		reset() {
			clear();
			throttle = 0.5;
			cameraZoom = defaultCameraZoom();
			recentre();
		},
		/** Current mouse-wheel camera distance scale and first-person flag (#3396). */
		get cameraZoom(): CameraZoom {
			return { scale: cameraZoom.scale, firstPerson: cameraZoom.firstPerson };
		},
		/** Updates whether wheel events on the canvas may move the gameplay camera (#3396). */
		setCanZoom(allowed: () => boolean) {
			canZoom = allowed;
		},
		calibrate,
		/** A press of the transform that is a tap outright (#218: a keyboard click, or no Guardian), once. */
		consumeTransform(): boolean {
			const pressed = transformPending;
			transformPending = false;
			return pressed;
		},
		/** The gun pod's trigger (#220): held now, by any device. */
		get firing(): boolean {
			return down('fire') || mouseFire || buttonFire || padFire;
		},
		/**
		 * Whether the gun pod is ready (#220, core/gun gunReady): main.ts says so
		 * each frame. While it is, the pad's right trigger fires instead of
		 * opening the throttle, which a walker does not use. In Fighter (#547)
		 * the throttle keeps it, and B fires.
		 */
		setArmed(on: boolean, fighter = false) {
			armed = on;
			armedFighter = fighter;
			fighterForm = fighter;
		},
		/**
		 * What the player is (#971 S5, core/playerMode): main.ts says so each
		 * frame, and the mode's input row decides how the keys, sticks and
		 * fingers read: the pilot's (`foot`), the fighter's (`flight`), or the walker's.
		 */
		setMode(mode: PlayerMode) {
			const map = MODE_CAPS[mode].input.map;
			this.setFoot(map === 'foot');
			this.setFighter(map === 'flight');
		},
		/** The Veritech is a fighter now (#908): the arrows roll and A/D yaw. Guardian, Battloid and on foot keep the table's reading. */
		setFighter(on: boolean) {
			const before = formTouch();
			fighterKeysForm = on;
			if (on) touchTilt = 0;
			// Tilt steers only the fighter (#931): hand the fingers over cleanly.
			const handover = tiltHandover(before, formTouch());
			if (handover.reanchor)
				for (const f of fingers.values()) {
					f.x0 = f.x;
					f.y0 = f.y;
				}
			if (handover.recentre) recentre();
		},
		/** The on-screen Fire button (#220): a finger or mouse down on it, and up. */
		pressFire(down: boolean) {
			buttonFire = down;
			// On foot (#2896) it is the hand blaster's: a press, one shot.
			if (down) shoot();
		},
		/** The transform's button is down now (#315), by any device: the run times it (#2430). */
		get transformDown(): boolean {
			return transformButton.pressed;
		},
		/** It was let go since the last call; never the hold chip's (#1480), nor a press `clear` dropped. */
		consumeTransformUp(): boolean {
			return transformButton.consumeUp();
		},
		/** The on-screen Transform button (#218): one tap, for a keyboard click. */
		pressTransform() {
			transformPending = true;
		},
		/** The on-screen Hop button's tap (#705); on foot (#416, #971 S5), the pilot's jump. */
		pressHop() {
			if (foot) jumpPending = true;
			else hopPending = true;
		},
		/** The on-screen Jump button held down or let go (#3596). */
		holdHop(down: boolean) {
			buttonJump = down;
		},
		/** The on-screen Crouch button held down or let go (#416, #971 S5): on foot, and Battloid's (#1108). */
		pressCrouch(down: boolean) {
			buttonCrouch = down;
		},
		/** The on-screen Accelerate button held down or let go (#3294). */
		pressGas(down: boolean) {
			buttonGas = down;
		},
		/** The on-screen Missiles button's tap (#221). */
		pressMissile() {
			missilePending = true;
		},
		/** A missile press since the last call (#221): consumed, so one press is one salvo. */
		consumeMissile(): boolean {
			const pressed = missilePending;
			missilePending = false;
			return pressed;
		},
		/** The Battloid button (#324): one tap, Guardian and Battloid. Inert out of the city. */
		pressBattloid() {
			if (guardian) battloidPending = true;
		},
		/** The on-foot step's stick and look (#222). */
		sampleFoot,
		/** The look's travel since the last step, for the frame (#1008); not consumed. */
		pendingLook,
		/** A get-out or get-in press since the last call (#222): G, the pad's B, the button. */
		consumeExit(): boolean {
			const pressed = exitPending;
			exitPending = false;
			return pressed;
		},
		/** A drop press since the last call (#918): G (#924), the pad's Y on foot, the Drop button. */
		consumeDrop(): boolean {
			const pressed = dropPending;
			dropPending = false;
			return pressed;
		},
		/** A buy press for `item` since the last call (#1616): 1 to 4 or the pad's d-pad on foot (#1687), or its store chip. */
		consumeBuy(item: Goods): boolean {
			return buyPending.delete(item);
		},
		/** A Ready press since the last call (#1616): N, the pad's Back (#1687), or the Ready chip. */
		consumeReady(): boolean {
			const pressed = readyPending;
			readyPending = false;
			return pressed;
		},
		/** The line the pad's cursor is on in the store (#1822), an index into what it lists. */
		storeCursor(): number {
			return storeCursor;
		},
		/** What the store lists now (#2903): a depot's goods, or a truck's. */
		setStock(items: readonly Goods[]) {
			if (items.length === stock.length && items.every((g, i) => g === stock[i])) return;
			stock = items;
			storeCursor = 0;
			buyPending.clear();
		},
		/** A store chip tapped or clicked (#1616). */
		pressBuy(item: Goods) {
			buyPending.add(item);
		},
		/** The Ready chip tapped or clicked (#1616). */
		pressReady() {
			readyPending = true;
		},
		/** Riding what Transform folds into armour (#2915): main.ts says so each frame. */
		setChanges(on: boolean) {
			changes = on;
		},
		/** The pilot has the hand blaster (#2896): its buttons fire it on foot. Without, they do nothing there. */
		setBlaster(on: boolean) {
			if (on === blaster) return;
			blaster = on;
			shootPending = false;
		},
		/**
		 * The biome's mouse on foot (#3376): on Earth the left button fires what the
		 * pilot has, elsewhere it holds the radar, as the right one does everywhere.
		 */
		setLeftFires(on: boolean) {
			if (on === leftFires) return;
			leftFires = on;
			// A button held across the change is the old biome's.
			mouseUse = radarLatch = false;
		},
		/** The hand blaster's press since the last call (#2896): the mouse's left button on Earth, Z, the pad's RB, or Fire on touch. */
		consumeShoot(): boolean {
			const pressed = shootPending && foot;
			shootPending = false;
			return pressed;
		},
		/** The on-screen Drop button (#918). */
		pressDrop() {
			dropPending = true;
		},
		/** The on-screen Get out / Get in button (#222). */
		pressExit() {
			useDown();
		},
		/** The on-screen button held down, or let go (#446: hold to repair). */
		holdExit(on: boolean) {
			buttonExitHeld = on;
		},
		/**
		 * The context button down now (#446: hold to repair), however long: F,
		 * the pad's B or the on-screen button. Read, not consumed.
		 */
		exitDown: useHeldNow,
		/** The Use let go since the last call (#920). */
		consumeExitUp(): boolean {
			if (!useArmed || useHeldNow()) return false;
			useArmed = false;
			return true;
		},
		/**
		 * On foot or not (#222): main.ts says so as the pilot gets out and back
		 * in. Out, the keys, the fingers, the sticks and a locked mouse (#397)
		 * look and move; in, they fly, and the mouse never turns anything (#360).
		 */
		setFoot(on: boolean) {
			if (on === foot) return;
			// The lock (#397): asked for on getting out, let go on getting in.
			const lock = lockOnFoot(foot, on, mouseLook, pointer);
			if (lock === 'request') requestLock();
			else if (lock === 'release') releaseLock();
			foot = on;
			jumpPending = false;
			padJump = false;
			dropPending = false;
			shootPending = false;
			buttonJump = false;
			buttonCrouch = false;
			buttonGas = false;
			fingers.clear();
			touchTilt = 0;
			// The thumbs run and look now: none of them slides to roll (#2845).
			sliding = false;
			lookX = lookY = 0;
			mouseFire = false;
			mouseUse = mouseRadar = false;
			radarLatch = false;
		},
		get onFoot() {
			return foot;
		},
		/** A tap of the Battloid button, once. */
		consumeBattloid(): boolean {
			const pressed = battloidPending;
			battloidPending = false;
			return pressed;
		},
		/** A finger or mouse goes down on the on-screen button (#315). */
		pressTransformDown() {
			pressDown('button');
		},
		/** And lets go, or the touch is cancelled. */
		pressTransformUp() {
			pressUp('button');
		},
		/**
		 * Transform's hold chip (#1480) down or up: a hold only, so let go
		 * early it resets and never taps. Guardian only, as the hold is.
		 */
		pressTransformHold(on: boolean) {
			if (on) {
				if (guardian) transformButton.down('chip', { holdOnly: true });
			} else transformButton.up('chip');
		},
		/**
		 * Guardian comes and goes with the city (#302): on as an arrival enters
		 * it, off as a replay leaves. A press left over never carries across.
		 */
		setGuardian(on: boolean) {
			guardian = on;
			if (!on) touchTilt = 0;
			exitPending = false;
			transformPending = false;
			battloidPending = false;
			mouseFire = false;
			buttonFire = false;
			transformButton.clear();
		},
		/** Centre tilt on how the device is held now: control is handed over (#182). */
		recentre,
		/**
		 * The settings menu's tilt switch (#182). A fresh tilt forgets an earlier
		 * refusal and asks again at the next calibrate(), which must be a gesture.
		 */
		setScheme(next: TouchScheme): boolean {
			if (next === scheme) return false;
			scheme = next;
			calibrated = false;
			asked = false;
			motionDenied = false;
			waitingSince = null;
			return true;
		},
		/** The settings menu's invert toggles (#128) take effect at once. */
		setInvert(prefs: { invertPitch: boolean; invertWheel: boolean }) {
			invertPitch = prefs.invertPitch;
			invertWheel = prefs.invertWheel;
		},
		/** The touch scheme in force: tilt only while a usable reading exists, and only in Fighter (#931). */
		get touchScheme(): TouchScheme {
			return formTouch() === 'tilt' && tiltReady() ? 'tilt' : 'drag';
		},
		/** A finger's slide rolls now (#2845): tilt steers, in Fighter, without `?slideroll=off`. */
		get slideRolls(): boolean {
			return slideRoll && fighterKeysForm && this.touchScheme === 'tilt';
		},
		/** Tilt was wanted, but motion is refused or the sensor silent: drag steers (#182). */
		get tiltUnavailable() {
			return scheme === 'tilt' && !tiltReady();
		},
		/** The menu opens (#397): the pointer is the menu's again. A click on the canvas re-locks. */
		releaseLook: releaseLock,
		/** Returning to live on-foot play (#4585): ask for the pointer lock back when mouse look is active. */
		requestLook() {
			if (lockOnResume(foot, mouseLook, pointer, locked())) requestLock();
		},
		/** Whether this canvas holds the pointer lock right now (#4585). */
		get lookLocked() {
			return locked();
		},
		/** Called when pointer lock drops without the game releasing it (#4585). */
		setOnLookLost(listener: (() => void) | null) {
			onLookLost = listener;
		},
		dispose() {
			releaseLock();
			events.abort();
			clear();
		},
		get device(): InputDevice {
			return activePad === null ? pointer : 'gamepad';
		},
		get throttle() {
			return throttle;
		},
		/**
		 * The look's tilt from the pad's right stick (#546) or the right touch
		 * thumb (#4580), -1..1, up positive: in the machine with Guardian on.
		 * The run tilts only Guardian and Battloid.
		 */
		get lookTilt() {
			return activePad === null ? clampAxis(padTilt + touchTilt) : padTilt;
		},
		/** Where the player aims: the mouse, or the touch stick's deflection. */
		get reticle() {
			return pointer === 'touch' ? touchStick : reticle;
		},
		/**
		 * The cursor on the canvas (#397), -1..1 each way, y down, while the
		 * mouse is what the player uses; null on touch, a pad, or before it moves.
		 */
		get cursor() {
			return activePad === null && pointer === 'mouse' ? cursor : null;
		}
	};
}
