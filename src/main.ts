import { removeCdnDependencies } from './render/decoders';
import { Engine } from '@babylonjs/core/Engines/engine';
import { advance, createAccumulator, frameDelta, STEP_MS } from './core/loop';
import { defaultTuning, type FlightState } from './core/flight/model';
import { createArcadeModel } from './core/flight/arcade';
import { createGraze, defaultGrazeTuning, type Graze } from './core/collision/graze';
import { sdf1Proxies, sdf1SealedProxies } from './core/collision/sdf1';
import { interpolatePose, chaseCamera, type ChaseView } from './core/camera/chase';
import { leanOrientation, pickRoll, stepLean } from './core/camera/roll';
import { createFlightInput } from './render/devices/flightInput';
import { createScene } from './render/scene';
import { createGrazeFeedback } from './render/graze';
import { startMusic } from './ui/music';
import { createEngineAudio } from './ui/engineAudio';
import { createReadySignal } from './ui/ready';
import {
	createMission,
	defaultMissionTuning,
	endingVisual,
	stepMission
} from './core/mission/sequencer';
import { createTargetMarker } from './ui/hud/targetMarker';
import { createEnding } from './ui/hud/ending';
import { mountSegments } from './ui/hud/segments';
import { createPadReplay } from './ui/hud/replay';
import {
	createIntro,
	introCamera,
	introEnabled,
	pickIntroTuning,
	stepIntro
} from './core/intro/launch';
import { SPAWN_POSITION } from './core/sdf1';
import { createIntroOverlay, NO_WEBGL } from './ui/intro';
import { controlsHint } from './ui/hud/controls';
import { touchScheme } from './core/input/touch';
import {
	browserStore,
	effectivePrefs,
	loadSaved,
	savePrefs,
	urlOverrides
} from './core/input/prefs';
import { KEYS } from './core/input/bindings';
import { createSettingsMenu } from './ui/settings/menu';
import { menuMayOpen } from './ui/settings/controller';
import { BOOST_THRUST, thrustTarget } from './core/exhaust/plume';

removeCdnDependencies();

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const music = document.querySelector<HTMLButtonElement>('#music')!;
const reticle = document.querySelector<HTMLElement>('#reticle')!;
const speed = document.querySelector<HTMLElement>('#speed')!;
mountSegments(speed);
const throttle = document.querySelector<HTMLElement>('#throttle')!;
const controls = document.querySelector<HTMLElement>('#controls')!;
// Touch flight (#76): drag steers by default (#83 = B); ?touch=tilt for tilt.
// Desktop (#123): W noses down, flight-stick style (#128). The settings menu's
// invert toggles are stored; ?pitch= and ?wheel= (invert or normal) override
// them for the visit without being stored.
const savedPrefs = loadSaved(browserStore());
const prefOverrides = urlOverrides(location.search);
const input = createFlightInput(canvas, {
	scheme: touchScheme(location.search),
	...effectivePrefs(savedPrefs, prefOverrides)
});
// Beats 1-3 (load, deck, launch) open the run (#65); ?intro=0 skips to free flight.
const intro = introEnabled(location.search);
// Rolling turns the world by default (#75); ?roll=model restores the level
// camera and ?lean=<deg> sets the model's lean, until David answers the card.
const rollLook = pickRoll(location.search);
const maxLean = (rollLook.leanDeg * Math.PI) / 180;
const engineSound = createEngineAudio(location.search);
const playMusic = startMusic(music, { onLaunch: intro, sfx: engineSound });
// A click on the overlay moves focus to <body>; flight keys listen on the
// canvas, so hand focus back as the craft launches (#66 review).
const overlay = intro
	? createIntroOverlay(
			document.body,
			() => {
				playMusic();
				canvas.focus({ preventScroll: true });
				// The launch tap is the gesture iOS needs for motion, and tilt's centre.
				input.calibrate();
			},
			input.device,
			() => input.touchScheme
		)
	: null;

const settings = { ...defaultTuning, lag: 0.12 };
const fly = createArcadeModel(settings);
const loading = document.querySelector<HTMLElement>('#loading')!;
/** Say why the game stopped, on the title and on the loading line (?intro=0). */
function failLoad(message: string, error: unknown): never {
	loading.textContent = message;
	overlay?.fail(message);
	throw error;
}
// No WebGL (blocklisted GPU, acceleration off) throws here, not in createScene (#115).
let engine: Engine;
try {
	engine = new Engine(canvas, true);
} catch (error) {
	failLoad(NO_WEBGL, error);
}
const game = await createScene(engine, overlay?.progress).catch((error: unknown) =>
	failLoad('Flight models could not load. Reload to retry.', error)
);
loading.remove();
overlay?.ready();
const grazeTuning = { ...defaultGrazeTuning };
const collideSealed = createGraze(sdf1SealedProxies, grazeTuning);
const collideOpen = createGraze(sdf1Proxies, grazeTuning);
// The breach notch is solid until the intruder has gone in (#57 review).
const collide: Graze = (before, after, dtMs) =>
	(mission.phase === 'entry' ? collideOpen : collideSealed)(before, after, dtMs);
const graze = createGrazeFeedback(game.scene, sdf1Proxies, grazeTuning);
const frame = createReadySignal(window);
function spawn(): FlightState {
	return {
		position: { ...SPAWN_POSITION },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: (settings.minSpeed + settings.maxSpeed) / 2
	};
}
// ?run=<metres> moves the start along the Prometheus deck (#93).
const introTuning = pickIntroTuning(location.search);
let opening = intro ? createIntro('title', introTuning) : null;
let current = opening?.craft ?? spawn(),
	previous = current;
let camera: ChaseView | null = null;
let heldRoll = 0,
	lean = 0,
	boosting = false;
let accumulator = createAccumulator();
let discardDelta = true;
const missionTuning = { ...defaultMissionTuning };
let mission = createMission(),
	missionBefore = mission;
const marker = createTargetMarker(document.body);
const ending = createEnding(document.body);
const padReplay = createPadReplay();
function reset() {
	mission = missionBefore = createMission();
	// Instant replay restarts from the deck, not the title.
	opening = intro ? createIntro('deck', introTuning) : null;
	current = opening?.craft ?? spawn();
	previous = current;
	camera = null;
	heldRoll = lean = 0;
	boosting = false;
	accumulator = createAccumulator();
	input.reset();
	graze.reset();
	discardDelta = true;
}
document.querySelector('#reset')!.addEventListener('click', () => {
	reset();
	canvas.focus({ preventScroll: true });
});
if (import.meta.env.DEV || import.meta.env.VITE_FLIGHT_REVIEW === '1') {
	void import('./ui/tuning/flightPanel').then(({ mountPanel, mountGrazePanel }) => {
		mountPanel(settings, reset, missionTuning);
		mountGrazePanel(grazeTuning, graze.showProxies);
	});
}
function suspend() {
	input.clear();
	heldRoll = 0;
	accumulator = createAccumulator();
	previous = current;
	discardDelta = true;
}
// The settings menu (#128) pauses the run while it is open. Not on the title or
// during the launch: the first ten seconds stay as they were.
let paused = false;
const menu = createSettingsMenu({
	saved: savedPrefs,
	overrides: prefOverrides,
	onPrefs(effective, saved) {
		input.setInvert(effective);
		savePrefs(browserStore(), saved);
	},
	scheme: () => input.touchScheme,
	canOpen: (via) => menuMayOpen(document.body.dataset['intro'], mission.phase === 'ended', via),
	onOpen() {
		paused = true;
		suspend();
	},
	onClose() {
		paused = false;
		suspend();
		// Flight keys listen on the canvas (flightInput.ts), and focus left in the
		// closed dialog would leave W/S and the arrows dead until a click.
		canvas.focus({ preventScroll: true });
	}
});
window.addEventListener('blur', suspend);
window.addEventListener('focus', suspend);
document.addEventListener('visibilitychange', suspend);
// Instant replay (spec, "Settled after the builder check"): R once the run has ended.
window.addEventListener('keydown', (event) => {
	const replay = (KEYS.replay as readonly string[]).includes(event.code);
	if (replay && !event.repeat && !menu.open && mission.phase === 'ended') reset();
});
canvas.focus({ preventScroll: true });
let lastHint = '';
function show(element: HTMLElement, text: string) {
	if (element.textContent !== text) element.textContent = text;
}
engine.runRenderLoop(() => {
	if (document.hidden) return;
	// Paused: the scene still draws, frozen, behind the menu.
	const dt = frameDelta(engine.getDeltaTime(), { paused, discard: discardDelta });
	discardDelta = false;
	if (!paused) input.pollFrame();
	// Polled every frame so a held button never counts as a fresh press.
	const pads = navigator.getGamepads?.() ?? [];
	const padRestart = padReplay.pressed(pads);
	menu.pollPads(pads);
	overlay?.pollPads(pads);
	if (padRestart && !paused && mission.phase === 'ended' && endingVisual(mission.phaseMs).prompt)
		reset();
	accumulator = advance(accumulator, dt);
	for (let i = 0; i < accumulator.steps; i++) {
		previous = current;
		// On the deck and down the catapult the craft is on rails; the mission
		// (free flight onward) starts the step after it clears the bow.
		if (opening && opening.phase !== 'flight') {
			opening = stepIntro(opening, STEP_MS, overlay!.consume(), introTuning, grazeTuning.radius);
			current = opening.craft;
			continue;
		}
		const intent = input.sampleStep(STEP_MS);
		heldRoll = mission.phase === 'ended' ? 0 : intent.roll;
		boosting = mission.phase !== 'ended' && intent.boost;
		// Collision runs with flight and freezes with it once the run ends, so a
		// craft resting on the hull cannot shake through the ending (#57 review).
		if (mission.phase !== 'ended') {
			const moved = collide(current, fly(current, intent, STEP_MS), STEP_MS);
			current = moved.state;
			if (moved.contact) graze.contact(moved.contact);
		}
		missionBefore = mission;
		mission = stepMission(mission, current, STEP_MS, missionTuning);
	}
	const pose = interpolatePose(previous, current, accumulator.carry / STEP_MS);
	camera =
		(opening && introCamera(opening, introTuning)) ||
		chaseCamera(pose, camera, dt, settings.lag, rollLook.mode);
	lean = stepLean(lean, heldRoll, dt, maxLean);
	if (opening) overlay!.update(opening.phase, input.device);
	game.mission.update(missionBefore, mission, accumulator.carry / STEP_MS);
	// The catapult stroke runs at full burner; the deck idles at the throttle.
	const thrust =
		opening?.phase === 'launch' ? BOOST_THRUST : thrustTarget(input.throttle, boosting);
	engineSound.update(thrust, dt);
	game.render(
		{ ...pose, orientation: leanOrientation(pose.orientation, lean) },
		graze.frame(camera, dt),
		thrust
	);
	frame();
	marker.update(game.mission.markerTarget(mission));
	ending.update(mission.phase === 'ended' ? mission.phaseMs : null, input.device);
	show(speed, String(Math.round(current.speed)));
	show(throttle, Math.round(input.throttle * 100) + '%');
	const pad = input.device === 'gamepad';
	reticle.hidden = pad;
	if (!pad) {
		const { x, y } = input.reticle;
		reticle.style.left = (x + 1) * 50 + '%';
		reticle.style.top = (y + 1) * 50 + '%';
	}
	const hint = controlsHint(input.device, input.touchScheme);
	if (lastHint !== hint) {
		lastHint = hint;
		document.body.classList.toggle('pad', pad);
		show(controls, hint);
	}
});
window.addEventListener('resize', () => engine.resize());
