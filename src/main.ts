import { removeCdnDependencies } from './render/decoders';
import { Engine } from '@babylonjs/core/Engines/engine';
import { advance, createAccumulator, frameDelta, STEP_MS } from './core/loop';
import { defaultTuning } from './core/flight/model';
import { createArcadeModel } from './core/flight/arcade';
import { createGraze, defaultGrazeTuning } from './core/collision/graze';
import { sdf1Proxies, sdf1SealedProxies } from './core/collision/sdf1';
import { pickSpawn } from './core/sdf1';
import { interpolatePose, chaseCamera, type ChaseView } from './core/camera/chase';
import { leanOrientation, stepLean } from './core/camera/roll';
import {
	canReplay,
	catapultFired,
	controlHandedOver,
	createRun,
	doorsShut,
	msSinceEnd,
	runThrust,
	stepRun,
	suspendRun,
	type RunInput,
	type RunRules
} from './core/run';
import { createFlightInput } from './render/devices/flightInput';
import { isLowPower, isPhone } from './render/devices/phone';
import { gearRules, missionRules, pickBiome } from './core/city/pick';
import { createScene } from './render/scene';
import { createGrazeFeedback } from './render/graze';
import { createShieldBubble } from './render/shield';
import { defaultShieldTuning, pickShield } from './core/collision/shield';
import { chainSfx, createShieldAudio } from './ui/shieldAudio';
import { startMusic } from './ui/music';
import { createEngineAudio } from './ui/engineAudio';
import { intruderVoice, pickRolloff } from './core/audio/intruder';
import { turnRate } from './core/audio/ambience';
import { createReadySignal } from './ui/ready';
import { SDF1_BREACH } from './core/mission/breach';
import { doorsClosed } from './core/mission/doors';
import { holdLine, holdOutside, type Hold } from './core/camera/hold';
import { createTargetMarker } from './ui/hud/targetMarker';
import { createEnding } from './ui/hud/ending';
import { mountInstruments } from './ui/hud/instruments';
import { mountFps } from './ui/hud/fps';
import { mountHandover } from './ui/hud/handover';
import { createPadReplay } from './ui/hud/replay';
import { introCamera, introEnabled, pickIntroTuning } from './core/intro/launch';
import { catapultShudder, pickShudderScale } from './core/intro/shudder';
import { gearPose } from './core/gear/gear';
import { shakeView } from './core/collision/shake';
import { prefersReducedMotion } from './render/motes';
import { createIntroOverlay, NO_WEBGL } from './ui/intro';
import {
	browserStore,
	effectivePrefs,
	loadSaved,
	savePrefs,
	urlOverrides
} from './core/input/prefs';
import { KEYS } from './core/input/bindings';
import { createSettingsMenu } from './ui/settings/menu';
import { applyPrefs } from './ui/settings/applyPrefs';
import { menuMayOpen } from './ui/settings/controller';
import {
	EXPERIMENTS,
	experimentSearch,
	loadExperiments,
	saveExperiments
} from './core/experiments';

removeCdnDependencies();

// The link plus the menu's Experimental switches (#255): every picker reads
// this, so a stored experiment reads as its link word (?biome=city), and a
// word in the link still wins for the visit.
const bootExperiments = loadExperiments(browserStore());
const search = experimentSearch(location.search, bootExperiments);
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const music = document.querySelector<HTMLButtonElement>('#music')!;
const instruments = mountInstruments(document);
const fps = mountFps(document, search);
// The handover from the catapult to free flight (#180); ?cue= picks the cue.
const handover = mountHandover(document, search);
// Touch flight (#76): tilt steers by default on phones and tablets, the
// touch-first devices isPhone() matches (#182), and drag elsewhere;
// the menu's switch stores the player's pick, and ?touch=tilt|drag forces it.
// Desktop (#123): W noses down, flight-stick style (#128). The settings menu's
// invert toggles are stored; ?pitch= and ?wheel= (invert or normal) override
// them for the visit without being stored.
const savedPrefs = loadSaved(browserStore());
const prefOverrides = urlOverrides(search);
const prefDefaults = { tilt: isPhone() };
const startPrefs = effectivePrefs(savedPrefs, prefOverrides, prefDefaults);
const input = createFlightInput(canvas, {
	...startPrefs,
	scheme: startPrefs.tilt ? 'tilt' : 'drag'
});
// Macross City (#216; its Experimental switch, or ?biome=city) flies the fighter
// inside the city instead: no intro, no mission, the city's own collision. The
// default is the space run.
const biome = pickBiome(search);
// Beats 1-3 (load, deck, launch) open the run (#65); ?intro=0 skips to free flight.
const intro = introEnabled(search);
const engineSound = createEngineAudio(search);
// The graze shield (#190): a bubble and a hit sound on every graze; ?shield=off for
// neither.
const shieldOn = pickShield(search);
const shieldSound = createShieldAudio(shieldOn);
// ?rolloff=<dB per doubling> tries another slope for the intruder's sound (#145).
const intruderRolloff = pickRolloff(search);
// One launch press and one mute for every sound (#190).
const sfx = chainSfx(engineSound, shieldSound);
const soundtrack = startMusic(music, { onLaunch: intro, sfx });
// A click on the overlay moves focus to <body>; flight keys listen on the
// canvas, so hand focus back as the craft launches (#66 review).
const overlay = intro
	? createIntroOverlay(
			() => {
				soundtrack.play();
				canvas.focus({ preventScroll: true });
				// The launch tap is the gesture iOS needs for motion. Tilt centres here
				// for now, and again when the craft leaves the catapult (#182).
				input.calibrate();
			},
			input.device,
			() => input.touchScheme
		)
	: null;

const flightTuning = { ...defaultTuning, lag: 0.12 };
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
const game = await createScene(engine, overlay?.progress, { biome, search }).catch(
	(error: unknown) => failLoad('Flight models could not load. Reload to retry.', error)
);
const grazeTuning = { ...defaultGrazeTuning };
// The city's code is its own chunk, fetched only here (render/city/biome.ts).
const city =
	biome === 'city'
		? await import('./render/city/biome')
				.then(({ loadCityBiome }) =>
					loadCityBiome(game.scene, search, { lowPower: isLowPower(), graze: grazeTuning })
				)
				.catch((error: unknown) => failLoad('The city could not load. Reload to retry.', error))
		: null;
loading.remove();
overlay?.ready();
const rules: RunRules = {
	// Looking round a building's inside (#217; its switch, ?interior= or ?at=inside): the fighter waits where it spawned.
	fly: city?.interior ? (state) => state : createArcadeModel(flightTuning),
	hull: city
		? { sealed: city.graze, open: city.graze }
		: {
				sealed: createGraze(sdf1SealedProxies, grazeTuning),
				open: createGraze(sdf1Proxies, grazeTuning)
			},
	flight: flightTuning,
	graze: grazeTuning,
	// ?run=<metres> moves the start along the Prometheus deck (#93).
	intro: intro ? pickIntroTuning(search) : null,
	// ?at=breach starts ?intro=0 in front of the breach, to look at the hull (#144).
	spawn: city ? city.spawn : pickSpawn(search),
	// The mission, the breach autopilot (#200, its switch or ?autopilot=on) and
	// ?mission=entry; the city has none (pick.ts).
	...missionRules(biome, search),
	// The landing gear comes and goes on its own (#229), over the city's boxes in
	// the city; ?gear=off leaves it as modelled.
	gear: gearRules(search, city ? city.proxies : null)
};
const runInput: RunInput = {
	launch: () => overlay?.consume() ?? false,
	intent: () => input.sampleStep(STEP_MS)
};
const graze = createGrazeFeedback(game.scene, city ? city.proxies : sdf1Proxies, grazeTuning);
const shield = shieldOn
	? createShieldBubble(game.scene, { ...defaultShieldTuning }, grazeTuning.radius)
	: null;
// The catapult's shudder (#168): ?shudder=<scale> or off; a quarter for reduced motion.
const shudder = pickShudderScale(search, prefersReducedMotion());
const frame = createReadySignal(window);
let run = createRun(rules, 'title');
let camera: ChaseView | null = null;
/** Where the chase eye stops outside the breach (#200), set as the hold starts. */
let holdAt: Hold | null = null;
let lean = 0;
let accumulator = createAccumulator();
let discardDelta = true;
const marker = createTargetMarker(document.body);
const ending = createEnding(document.body);
const padReplay = createPadReplay();
function reset() {
	run = createRun(rules, 'deck');
	camera = null;
	holdAt = null;
	lean = 0;
	accumulator = createAccumulator();
	input.reset();
	graze.reset();
	shield?.reset();
	shieldSound.stop();
	handover.reset();
	// Every restart path (the Restart button, R, the pad) starts the music over (#181).
	soundtrack.restart();
	// The doors' slam must not play on into the new run (#234 review).
	engineSound.stopDoors();
	discardDelta = true;
}
document.querySelector('#reset')!.addEventListener('click', () => {
	reset();
	canvas.focus({ preventScroll: true });
});
if (import.meta.env.DEV || import.meta.env.VITE_FLIGHT_REVIEW === '1') {
	void import('./ui/tuning/flightPanel').then(({ mountPanel, mountGrazePanel }) => {
		mountPanel(flightTuning, rules.mission);
		mountGrazePanel(grazeTuning, graze.showProxies);
	});
}
function suspend() {
	input.clear();
	run = suspendRun(run);
	accumulator = createAccumulator();
	discardDelta = true;
}
// The settings menu (#128) pauses the run while it is open. Not on the title or
// during the launch: the first ten seconds stay as they were.
let paused = false;
const menu = createSettingsMenu({
	saved: savedPrefs,
	overrides: prefOverrides,
	defaults: prefDefaults,
	// The switch's click is a gesture: turning tilt on may ask iOS for motion (#182).
	onPrefs: applyPrefs(input, (saved) => savePrefs(browserStore(), saved)),
	scheme: () => input.touchScheme,
	touch: () => isPhone() || input.device === 'touch',
	tiltUnavailable: () => input.tiltUnavailable,
	canOpen: (via) => menuMayOpen(document.body.dataset['intro'], msSinceEnd(run) !== null, via),
	experiments: {
		registry: EXPERIMENTS,
		search: location.search,
		booted: bootExperiments,
		save: (stored) => saveExperiments(browserStore(), stored),
		reload: () => location.reload()
	},
	onOpen() {
		paused = true;
		suspend();
	},
	onClose() {
		paused = false;
		suspend();
		// Resuming hands control back: tilt centres on the device as it is held now.
		input.recentre();
		// Flight keys listen on the canvas (flightInput.ts), and focus left in the
		// closed dialog would leave W/S and the arrows dead until a click.
		canvas.focus({ preventScroll: true });
	}
});
window.addEventListener('blur', suspend);
window.addEventListener('focus', suspend);
document.addEventListener('visibilitychange', suspend);
// Instant replay (spec, "Settled after the builder check"): R once the prompt shows.
window.addEventListener('keydown', (event) => {
	const replay = (KEYS.replay as readonly string[]).includes(event.code);
	if (replay && !event.repeat && !menu.open && canReplay(run)) reset();
});
canvas.focus({ preventScroll: true });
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
	if (padRestart && !paused && canReplay(run)) reset();
	accumulator = advance(accumulator, dt);
	for (let i = 0; i < accumulator.steps; i++) {
		const step = stepRun(run, runInput, rules);
		// The kick: the sound's hit lands on the shudder's jolt (#168).
		if (catapultFired(run, step.run)) engineSound.catapult();
		if (doorsShut(run, step.run)) engineSound.doors();
		// Control is the player's now: tilt's neutral is how they hold the device
		// (#182), and the HUD calls it (#180).
		if (controlHandedOver(run, step.run)) {
			input.recentre();
			handover.handedOver();
		}
		run = step.run;
		if (step.contact) {
			graze.contact(step.contact);
			const hit = shield?.contact(step.contact);
			if (hit) shieldSound.hit(hit.strength);
		}
	}
	const alpha = accumulator.carry / STEP_MS;
	const pose = interpolatePose(run.craftBefore, run.craft, alpha);
	shield?.frame(pose.position, dt);
	// A reset clears the chase camera: the motes take the jump as a cut (#154).
	game.motes.frame(dt, camera === null);
	camera =
		(run.intro && introCamera(run.intro, rules.intro!)) ||
		chaseCamera(pose, camera, dt, flightTuning.lag);
	// The autopilot flies the craft in; the chase seat stays outside to watch
	// it go and the doors close (#200).
	const ended = msSinceEnd(run);
	if (run.doors && (run.autopilot || ended !== null)) {
		holdAt ??= holdLine(camera, SDF1_BREACH);
		camera = holdOutside(camera, SDF1_BREACH, holdAt);
	}
	if (run.doors) game.mission.doors(ended === null ? 0 : doorsClosed(ended));
	lean = stepLean(lean, run.roll, dt);
	if (run.intro) overlay!.update(run.intro.phase, input.device);
	handover.frame(dt);
	game.mission.update(run.missionBefore, run.mission, alpha);
	const thrust = runThrust(run, input.throttle);
	engineSound.update(thrust, dt);
	// Banking and turning whoosh (#228): the held roll or yaw is the turn rate (core/flight/arcade).
	engineSound.bank(turnRate(run.roll, run.yaw), dt);
	// Heard from the camera, where the player's eye is (#145).
	engineSound.intruder(
		intruderVoice(run.missionBefore, run.mission, alpha, camera, intruderRolloff)
	);
	const view = graze.frame(
		shakeView(catapultShudder(run.intro, accumulator.carry, shudder), camera),
		dt
	);
	game.render(
		{ ...pose, orientation: leanOrientation(pose.orientation, lean) },
		// ?interior= (#217): a free eye inside one building instead of the chase seat.
		city?.interior?.view(dt) ?? view,
		thrust,
		run.gear && gearPose(run.gear.extension)
	);
	frame();
	marker.update(game.mission.markerTarget(run.mission));
	ending.update(ended, input.device, run.doors);
	instruments.update({
		speed: run.craft.speed,
		throttle: input.throttle,
		device: input.device,
		scheme: input.touchScheme,
		tiltUnavailable: input.tiltUnavailable,
		reticle: input.reticle
	});
	// The raw delta, not the game's: a paused menu still draws frames (#167).
	fps.frame(engine.getDeltaTime());
});
window.addEventListener('resize', () => engine.resize());
