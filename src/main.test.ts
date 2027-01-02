import { ScriptTarget, transpileModule } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { garageDoorGain, tailgateGain } from './core/audio/earthDoors';
import { spareBaySample } from './core/audio/liftDeck';
import {
	BOOM_CLIP,
	boxCaster,
	CHASE_BOOM,
	chaseCamera,
	clipBoom,
	PADDED_BOOM_CLIP,
	type ChaseView
} from './core/camera/chase';
import {
	cityHold,
	floorVolume,
	HOLD_CLEARANCE,
	holdVolume,
	hullCast,
	keepInHull,
	nearestCast,
	type HullVolume
} from './core/camera/hull';
import { nearCorners } from './core/camera/hull.checks';
import { holdClearance } from './core/camera/lens';
import { boomReach as miaBoom, clearTurn, MIA_CLEAR, turnToKiller } from './core/camera/miaTurn';
import { CASSETTE, createCassette, playDisc, songOn, takeDisc } from './core/cassette/cassette';
import type { CassetteSites, Shop } from './core/cassette/sites';
import {
	buildingHeight,
	COLLAPSE_SHAKE,
	collapseDone,
	collapseShakeAt,
	type CollapseClock
} from './core/city/collapseShake';
import { footprintOf } from './core/city/ruin';
import { defaultGrazeTuning } from './core/collision/graze';
import { box, type Box } from './core/collision/proxy';
import { createShake, kick, settle } from './core/collision/shake';
import { garageFront } from './core/earth/garage';
import { EARTH_TOWN, townLayout, townSpawn } from './core/earth/town';
import { truckTail } from './core/earth/trucks';
import type { FlightState } from './core/flight/model';
import { STEP_MS } from './core/loop';
import { gunner, SMALL } from './core/net/mp/coop.checks';
import { record } from './core/net/mp/script.checks';
import { createSharedRoom } from './core/net/mp/sharedRoom.checks';
import * as onFoot from './core/onfoot';
import { worldJolt } from './core/onfoot/footShake';
import { clockHeld, endlessRun, quitRun, type Run, type RunRules } from './core/run';
import { CAMERA_NEAR } from './core/sdf1';
import { riseOf, SPARE } from './core/spare/spare';
import { TAKEOFF } from './core/spare/takeoff';
import { streetView } from './core/guardian/view';
import { length, sub } from './core/math';
import { WAVES } from './core/waves/waves';
import { isFootPose } from './core/camera/lens';
import type { Pose } from './core/net/mp/messages';
import { interiorFocusOf, type StreamPoint } from './render/city/interiorFocus';
import { createCassetteAudio, type SongElement } from './ui/cassetteAudio';
import { runSoundEnded } from './ui/soundWire';
import source from './main.ts?raw';
import spaceRulesSource from './core/net/rules.ts?raw';

/**
 * `src/main.ts`'s wiring, asserted on its source text.
 *
 * It cannot be imported here and executed: it reaches for `document`, builds a
 * real `Engine` against a WebGL canvas and starts a render loop. So this is a
 * text assertion, which is a weaker thing than a test and is said plainly rather
 * than dressed up — but it is a tripwire where otherwise there is none, and the
 * thing it guards is a line that can vanish in a merge with every other test
 * still green. Only wiring lives here: the run's rules are core/run.ts, tested
 * by running them in run.test.ts.
 *
 * `removeCdnDependencies` is the call in question: without it the game fetches
 * its geometry decoders and its loading-screen logo from `cdn.babylonjs.com`,
 * and a blocked network means no mech at all.
 */
describe('the entry point', () => {
	it('calls removeCdnDependencies', () => {
		expect(source).toContain("from './render/decoders'");
		expect(source).toContain('removeCdnDependencies();');
	});

	it('calls it before anything that could load a model', () => {
		// A decoder cannot be re-pointed once it has been built, so the ordering is
		// the whole point of the call being here rather than in createScene.
		const configured = source.indexOf('removeCdnDependencies();');
		const sceneBuilt = source.indexOf('createScene(');
		const loopStarted = source.indexOf('runRenderLoop');
		expect(configured).toBeGreaterThan(-1);
		expect(sceneBuilt).toBeGreaterThan(configured);
		expect(loopStarted).toBeGreaterThan(configured);
	});
});

describe('the ready signal', () => {
	it('marks a frame after rendering it', () => {
		// The release boot check waits on window.__robotechReady and counts
		// window.__robotechFrames (spec §4); without this line no build promotes.
		expect(source).toContain('createReadySignal(window)');
		const loop = source.slice(source.indexOf('runRenderLoop'));
		const rendered = loop.indexOf('game.render(');
		expect(rendered).toBeGreaterThan(-1);
		expect(loop.indexOf('frame();')).toBeGreaterThan(rendered);
	});
});

describe('collision wiring', () => {
	it('hands the run the sealed hull and the open one the right way round', () => {
		// #57 review: an always-open notch let a craft push 8 m into the chest
		// before the intruder had gone in. run.test.ts tests when each is used;
		// sdf1.test.ts pins both proxy sets.
		// The hull is the SDF-1's (#282): core/collision/sdf1b.ts hullProxies
		// with the deck's hardware on it (#2457, core/deckGear.ts spaceHull),
		// and the mission's breach and way in are the same ship's (#589).
		// The space rules are built from data (#835 slice 3, core/net/rules.ts).
		expect(spaceRulesSource).toContain('const hull = spaceHull();');
		expect(spaceRulesSource).toContain('ship: NEW_SDF1_LAYOUT,');
		expect(spaceRulesSource).toContain('sealed: createGraze(hull.sealed, data.graze)');
		expect(spaceRulesSource).toContain('open: createGraze(hull.open, data.graze)');
		expect(source).toContain('graze: grazeTuning,');
		expect(source.match(/input\.sampleStep\(/g)).toHaveLength(1);
	});
});

describe('the launch intro (beats 1-3)', () => {
	it('opens the run by default, with ?intro=0 as the skip (#65)', () => {
		// `search` is the link plus the stored Experimental switches (#255).
		expect(source).toContain('experimentSearch(location.search, bootExperiments)');
		// "Reload to apply" leaves a one-shot flag that reads as ?intro=0 (#290).
		expect(source).toContain('consumeSkipIntroOnce(sessionStore())');
		expect(source).toContain('markSkipIntroOnce(sessionStore());');
		expect(source).toContain('const intro = introEnabled(search);');
		expect(source).toMatch(/const overlay = intro\s*\?\s*createIntroOverlay\(/);
		expect(spaceRulesSource).toContain(
			'intro: introEnabled(search) ? pickIntroTuning(search) : null'
		);
		expect(source).toContain(
			"{ from: 'title', speed: 0, stages: [...spareStage(), ...chaseStages(), ...grabStage()] }"
		);
		expect(source).toMatch(/let run = begin\(/);
		expect(source).toMatch(/startMusic\(music, soundMute, \{\s*onLaunch: intro,\s*sfx,/);
	});

	it('takes down a title the page left up, before anything loads or can fail (#3302)', () => {
		const cleared = source.indexOf('if (!intro) clearLeftoverTitle(document);');
		expect(cleared).toBeGreaterThan(source.indexOf('const intro = introEnabled(search);'));
		expect(cleared).toBeLessThan(source.indexOf('new Engine('));
	});

	it('restarts from the deck on instant replay', () => {
		const reset = source.slice(source.indexOf('function reset('));
		expect(reset.slice(0, reset.indexOf('\n}'))).toContain('run = begin(replayStart(back));');
		const start = source.slice(source.indexOf('function replayStart('));
		expect(start.slice(0, start.indexOf('\n}'))).toContain("return { from: 'deck', speed: 0");
	});
});

describe('launching by click', () => {
	it('hands keyboard focus back to the canvas (#66 review)', () => {
		// Clicking the title overlay moved focus to <body>, and flight keys listen
		// on the canvas: a click launch left the arrows and W/S dead.
		const start = source.indexOf('createIntroOverlay(');
		expect(source.slice(start, source.indexOf(': null', start))).toContain('canvas.focus(');
	});
});

describe('touch flight (#76)', () => {
	it('picks the scheme from the prefs and builds input before the launch overlay needs it', () => {
		// #182: tilt by default on phones and tablets; a stored pick or ?touch= wins (prefs.ts).
		expect(source).toContain('const prefDefaults = { tilt: isPhone() }');
		expect(source).toContain("scheme: startPrefs.tilt ? 'tilt' : 'drag'");
		// #128: stored invert settings, with ?pitch=invert and ?wheel=invert on top (prefs.ts).
		// Stored and link settings stay apart (#131 review): only the saved ones are stored.
		expect(source).toContain('effectivePrefs(savedPrefs, prefOverrides, prefDefaults)');
		expect(source).toContain('savePrefs(browserStore(), saved)');
		expect(source.indexOf('loadSaved(')).toBeLessThan(source.indexOf('createFlightInput('));
		expect(source.indexOf('createFlightInput(')).toBeLessThan(
			source.indexOf('createIntroOverlay(')
		);
	});

	it('calibrates tilt, and asks iOS for motion, inside the launch gesture', () => {
		const start = source.indexOf('createIntroOverlay(');
		expect(source.slice(start, source.indexOf(': null', start))).toContain('input.calibrate()');
	});

	it('centres tilt when control is handed over, and when the menu resumes (#182)', () => {
		// The handover itself is controlHandedOver's test (core/run.test.ts), told as `controls` (core/players/events).
		expect(source).toMatch(/if \(step\.controls\) \{[^}]*input\.recentre\(\);[^}]*\}/);
		expect(source).toMatch(/onClose\(\) \{[^}]*input\.recentre\(\);[^}]*\}/);
	});

	it('hands the menu switch to applyPrefs (#182; behaviour in applyPrefs.test.ts)', () => {
		expect(source).toContain(
			'onPrefs: applyPrefs(input, (saved) => savePrefs(browserStore(), saved))'
		);
	});
});

describe('one list of events (#2428)', () => {
	it('works nothing out by comparing two runs: core tells it, with whose it is', () => {
		const diffs =
			/\b(catapultFired|doorsShut|controlHandedOver|formChanged|tookOff|alarmDue|breachTorn|maxGains)\(/g;
		// The breach's sound shares its name with the predicate.
		const calls = [...source.matchAll(diffs)].filter(
			(m) => source.slice(m.index - 5, m.index) !== 'film.'
		);
		expect(calls.map((m) => m[1])).toEqual([]);
		// The raid's tear is the step's word, not two holes compared by identity.
		expect(source).toContain('step.waves.newHole');
	});
});

describe('engine sound (#92)', () => {
	it('starts and mutes with the music, and follows the thrust the plumes are drawn from', () => {
		expect(source).toContain('const sfx = chainSfx(engineSound, shieldSound);');
		expect(source).toMatch(/startMusic\(music, soundMute, \{\s*onLaunch: intro,\s*sfx,/);
		const loop = source.slice(source.indexOf('const thrust ='));
		const beforeRender = loop.slice(0, loop.indexOf('game.render('));
		expect(beforeRender).toContain(
			'engineSound.update(thrust, dt, engineSoundLit(run, rules, { enginesLit, craftGone }));'
		);
		// #4395: distant battle ambience and fire fall silent on wave endings only (not space flight-in).
		expect(beforeRender).toContain('const waveEnded = waveSoundEnded(run, rules);');
		expect(beforeRender).toContain('engineSound.ambience(!waveEnded);');
		expect(beforeRender).toContain(
			'engineSound.film.frame(run.boost && !waveEnded, dt, !waveEnded);'
		);
	});

	it('shuts the waiting spare down, sound and flame alike, from the one verdict (#730)', () => {
		const loop = source.slice(source.indexOf('const thrust ='));
		expect(loop).toContain('const enginesLit = engineLit(run, spareTuning);');
		const render = loop.slice(loop.indexOf('game.render('), loop.indexOf('frame();'));
		expect(render).toMatch(/enginesLit,?\n/);
	});
});

describe('the graze shield (#190), the player’s health (#227)', () => {
	it('sounds every shield hit the run fires, lands a hit with it down hard, and clears on reset', () => {
		expect(source).toContain('if (step.contact) graze.contact(step.contact);');
		const step = source.slice(source.indexOf('if (step.hit)'));
		expect(step.slice(0, step.indexOf('const handoff'))).toMatch(
			/shieldSound\.hit\(step\.hit\.strength\);[\s\S]*if \(step\.hit\.down\) graze\.jolt\(shieldTuning\.downShake\);/
		);
		// Its warning, like every warning beep, is the run's one alarm (#1173, core/death/alarm).
		expect(source).toContain('if (step.alarm) shieldSound.warn();');
		expect(source.match(/shieldSound\.warn\(\)/g)).toHaveLength(1);
		// The run owns the shield; the bubble draws it at the run's clock.
		expect(source).toContain('shield?.frame(pose.position, run.shield, fxClock);');
		expect(spaceRulesSource).toContain('shield: pickShield(search) ? data.shield : null,');
		expect(source).toContain('shield: shieldTuning,');
		expect(source).toMatch(
			/createShieldBubble\(game\.scene, shieldTuning, grazeTuning\.radius[,)]/
		);
		const reset = source.slice(source.indexOf('function reset('));
		expect(reset.slice(0, reset.indexOf('}'))).toContain('shield?.reset();');
		expect(reset.slice(0, reset.indexOf('}'))).toContain('shieldSound.stop();');
	});
});

describe('the settings menu pause (#128)', () => {
	/** The settings menu's `onOpen` and `onClose` in main.ts. */
	const opens = () => source.slice(source.indexOf('\tonOpen() {'), source.indexOf('\tonClose() {'));
	const closes = () =>
		source.slice(source.indexOf('\tonClose() {'), source.indexOf('// No browser menu, callout'));
	it('feeds the sim no time and reads no flight input while paused', () => {
		// core/feel/hitstop screenFrame: the pause gives the sim no time (its own test).
		expect(source).toContain('const flags = { paused, held, discard: discardDelta };');
		expect(source).toContain('if (!menu.up) input.pollFrame();');
		// A player alone is paused as ever: the clock stopped, the stick let go, both ways.
		expect(opens()).toMatch(/paused = (true|!sharedWorld);/);
		expect(opens()).toContain('suspend();');
		expect(source).toMatch(/onClose\(\) \{\s*paused = false;/);
		expect(closes()).toContain('suspend();');
	});
	it('stops nothing in a shared world: the page steps on with the stick let go (#3029)', () => {
		expect(opens()).toContain('paused = !sharedWorld;');
		expect(opens()).toMatch(/if \(sharedWorld\) \{\s*letGo\(\);\s*netClient\.away\?\.\(true\);/);
		expect(closes()).toMatch(
			/netClient\.away\?\.\(false\);\s*if \(sharedWorld\) input\.clear\(\);/
		);
		// Letting go drops no step: that is a pause's (`suspend`), and would leave the page behind the room.
		const letGo = source.slice(source.indexOf('function letGo()'));
		const body = letGo.slice(0, letGo.indexOf('\n}'));
		expect(body).toContain("actOn({ kind: 'suspend' });");
		expect(body).not.toContain('discardDelta');
		// The pad is the menu's while it is up, paused or not.
		const pad = source.slice(source.indexOf('const padAct = replayAction('));
		const padBlock = pad.slice(0, pad.indexOf("else if (padAct === 'next')"));
		expect(padBlock).toContain('menuUp: menu.up,');
		expect(padBlock).toContain('canReplay: canReplay(run),');
		expect(padBlock).toContain('retryDue: retryDue()');
		expect(padBlock).toContain("if (padAct === 'replay') reset();");
		expect(padBlock).toContain("else if (padAct === 'retry') reset(true);");
	});
	it('asks menuMayOpen, with the intro phase and the end of the run', () => {
		expect(source).toContain(
			"!worldCover.on &&\n\t\tmenuMayOpen(document.body.dataset['intro'], msSinceEnd(run) !== null, via, entryGate.up())"
		);
		// Start that closes the entry is that frame's, so the menu is fed the pad as it was (#3222).
		expect(source).toContain('entryGate.frame(pads, menu);');
		expect(source).not.toContain('menu.pollPads(nameEntry.open ? [] : pads);');
	});
});

describe('the world covered (#3304, behaviour in ui/worldCover.test.ts)', () => {
	it('covers the sounds before the music can start one', () => {
		const made = source.indexOf('createWorldCover(document.body, [engineSound, shieldSound])');
		expect(made).toBeGreaterThan(-1);
		expect(made).toBeLessThan(source.indexOf('startMusic('));
	});

	it('asks once a frame, after the join cover, the arrival and the card, and before the picture', () => {
		expect(source.match(/worldCover\.frame\(/g)).toHaveLength(1);
		const at = source.indexOf('worldCover.frame(');
		expect(at).toBeGreaterThan(source.indexOf("{ kind: 'card', entry: raised.entry"));
		expect(at).toBeGreaterThan(source.indexOf('loadingCover ? 1 : cardCover('));
		expect(at).toBeLessThan(source.indexOf('game.render('));
	});

	it('keeps the hands off a covered world, but for the launch, and drops what was pressed', () => {
		expect(source).toContain('() => worldCover.on || (mpChat?.open ?? false)');
		expect(source).toContain('runInput.launch = () => overlay?.consume() ?? false;');
		expect(source).toMatch(
			/if \(step\.held === 'card'\) \{[^}]*if \(worldCover\.on\) input\.dropPresses\(\);/
		);
	});

	it('is covered as Continue to next level leaves the page', () => {
		const onward = source.slice(source.indexOf('function goOnward()'));
		expect(onward.slice(0, onward.indexOf('\n}'))).toContain('worldCover.leave();');
	});

	it('offers Earth after every single-player win, asking no switch, and boots into what core/continue names (#3413)', () => {
		expect(source).toContain('const canLeave = canMark(sessionStore());');
		expect(source).toContain(
			'nextBiome({ canLeave, from: biome, shared: sharedWorld || !!joinedCity })'
		);
		expect(source).toContain('onward: goOnward,');
		expect(source).toContain(
			'titleSearch(continued ? continueSearch(linkSearch) : linkSearch, document)'
		);
	});
});

describe('hit-stop and the impact frame (#263), on the screen only (#1604)', () => {
	it('is always built; the frame holds, the sim never does', () => {
		expect(source).toContain('const impactFrame = createImpactFrame(document.body);');
		expect(source).toContain('const held = !!perf?.held;');
		// The sim's frame time: the menu's pause and the bench's hold only, never the hit-stop.
		// Through core/feel/hitstop's screenFrame, the call worldStep.test's headless frame makes.
		expect(source).toContain('const flags = { paused, held, discard: discardDelta };');
		expect(source).toContain('const screen = screenFrame(hitStop, engine.getDeltaTime(), flags);');
		expect(source).toContain('const { holdFrame, frozen, simMs: dt } = screen;');
		expect(source).not.toContain('frameDelta(');
		expect(source).toContain('const impact = hitStopFlash(hitStop);');
		expect(source).toContain('impactFrame.show(impact);');
		// The bubble's flare would swallow the inked fighter: hidden for the flash only.
		expect(source).toContain('if (impact) shield?.reset();');
		// The held frame: the last one drawn stays up; the view eases back onto the sim after.
		expect(source).toMatch(/if \(!holdFrame\)\s*game\.render\(/);
		expect(source).toContain('hitStopCatchUp(hitStop)');
	});
	it('starts on the shield hit, honours reduced motion, and drops no step', () => {
		expect(source).toContain(
			'hitStop = startHitStop(hitStop, step.hit, defaultHitStopTuning, prefersReducedMotion());'
		);
		// No step of the frame is dropped for it: the sim steps on at 60 Hz.
		expect(source).not.toMatch(/if \(hitStop !== before\) break;/);
		const reset = source.slice(source.indexOf('function reset('));
		expect(reset.slice(0, reset.indexOf('}'))).toContain('hitStop = createHitStop();');
	});
});

describe('MIA slow motion on the screen only (#1604)', () => {
	it('feeds the sim the frame time unscaled', () => {
		expect(source).not.toContain('miaSimScale');
		expect(source).toContain('accumulator = advance(accumulator, dt);');
	});

	it('stamps every boom on the effects’ clock, so one born in the slow blow shows (#1604 review)', () => {
		expect(source).toContain(
			// (Watching a teammate while down, #3032, the picture runs on the run's own clock.)
			'const fxNow = (): number =>\n\tdowned?.watching\n\t\t? run.clock\n\t\t: miaFxClock(run.death, run.clock, MIA_TIMELINE, collapseShotPlays());'
		);
		expect(source).toContain(
			'startBoom(kind.size < 0.5 ? bigBoom.small : bigBoom.booms, at, fxNow(), kind);'
		);
		expect(source).toContain('startBoom(bigBoom.booms, at, fxNow(), { size });');
		expect(source).toContain('const fxClock = fxNow();');
		expect(source).not.toMatch(/startBoom\([^;]*run\.clock/);
	});
});

describe('individual Invid explosions (#3693)', () => {
	it('passes BOOM_SIZE.invid for step.scouts.down and keeps intruder kills at BOOM_SIZE.kill', () => {
		expect(source).toContain(
			'function intruderDown(at: Vec3, voiced = false, size: number = BOOM_SIZE.kill)'
		);
		expect(source).toContain('gunView.kill(at, size);');
		expect(source).toContain('startBoom(bigBoom.booms, at, fxNow(), { size });');
		expect(source).toMatch(
			/for \(const at of step\.scouts\.down \?\? \[\]\)\s+intruderDown\([\s\S]*?step\.scouts\.enforcerDown[\s\S]*?BOOM_SIZE\.invid\s*:\s*BOOM_SIZE\.invidSmall\s*\);/
		);
		expect(source).toContain('intruderDown(e.at);');
	});
});

describe('instant replay', () => {
	it('waits for the prompt on the keyboard and the pad alike, and leaves a press meant for the menu', () => {
		// The Use key is also a play key (#3683): repeats and menu presses never restart the run.
		const keyStart = source.indexOf("window.addEventListener('keydown', (event) => {");
		const keyBlock = source.slice(keyStart, source.indexOf('\n});', keyStart));
		expect(keyBlock).toContain(
			'!event.repeat && (KEYS.replay as readonly string[]).includes(event.code)'
		);
		expect(keyBlock).toContain('menuUp: menu.open,');
		expect(keyBlock).toContain('canReplay: canReplay(run),');
		expect(keyBlock).toContain("if (action === 'replay') reset();");
		const padStart = source.indexOf('const padAct = replayAction(');
		const padBlock = source.slice(
			padStart,
			source.indexOf("else if (padAct === 'next')", padStart)
		);
		expect(padBlock).toContain('menuUp: menu.up,');
		expect(padBlock).toContain('canReplay: canReplay(run),');
		expect(padBlock).toContain("if (padAct === 'replay') reset();");
	});

	it('does not let the replay key bypass the Victory or Run over choice screen (#3756)', () => {
		const start = source.indexOf("window.addEventListener('keydown', (event) => {");
		expect(start).toBeGreaterThan(-1);
		const block = source.slice(start, source.indexOf('\n});', start));
		expect(block).toContain('replayAction(');
		expect(block).toContain('waves.victoryScreen.choosing');
		expect(block).toContain('canGoAgain(run.waves, rules.waves)');
	});

	it("leaves a press meant for the name entry or Earth's ending, on the keyboard and the pad (#3411)", () => {
		expect(source).toContain('entryOpen: nameEntry.open || earthEnding.open,');
		expect(source).toContain('const padEntryOpen = nameEntry.open || earthEnding.open;');
		expect(source).toContain('entryOpen: padEntryOpen,');
	});
});

describe('the arrival in the city (#215)', () => {
	it('fetches the city only when it is needed: no static import into the space boot', () => {
		expect(source).toContain("import('./render/arrival')");
		expect(source).not.toMatch(/^import \{[^}]*\} from '\.\/render\/arrival';/m);
		expect(source).not.toMatch(/^import \{[^}]*\} from '\.\/render\/city\/biome';/m);
	});

	it('hands the loop to the arrival flow, which builds under the black and enters the city', () => {
		const loop = source.slice(source.indexOf('runRenderLoop'));
		expect(loop).toContain('arrivalFlow.frame(run, paused)');
		expect(source).toContain('begin(handoffStart(from))');
		expect(source).toMatch(/enter\([^)]*\) \{[\s\S]*game\.showSpace\(false\)/);
	});

	it('a restart leaves the city only through the flow: ?biome=city stays put (#253 review)', () => {
		const reset = source.slice(source.indexOf('function reset('));
		const body = reset.slice(0, reset.indexOf('\n}'));
		expect(body).toContain('arrivalFlow.reset();');
		expect(body).not.toContain('spaceRules');
		const leave = source.slice(source.indexOf('leave(built)'));
		expect(leave).toMatch(/rules = spaceRules;[\s\S]*game\.showSpace\(true\)/);
	});

	it('drops strikeView on leave and clears it in beaconFrame when no beacon is in play (#3654)', () => {
		const leaveStart = source.indexOf('leave(built) {');
		expect(leaveStart).toBeGreaterThan(-1);
		const leaveEnd = source.indexOf('\n\t},', leaveStart);
		const leaveBody = source.slice(leaveStart, leaveEnd);
		expect(leaveBody).toContain('strikeView?.dispose();');
		expect(leaveBody).toContain('strikeView = null;');

		const bfStart = source.indexOf('function beaconFrame(');
		expect(bfStart).toBeGreaterThan(-1);
		const bfGuardEnd = source.indexOf('return;', bfStart);
		const bfEarlyReturn = source.slice(bfStart, bfGuardEnd + 'return;'.length);
		expect(bfEarlyReturn).toContain('strikeView?.frame(');
		expect(bfEarlyReturn).toContain("delete document.body.dataset['beacon']");
	});

	it('clears the intruder wake on reset so a retry does not draw the dead run’s trail (#2095)', () => {
		const reset = source.slice(source.indexOf('function reset('));
		const body = reset.slice(0, reset.indexOf('\n}'));
		expect(body).toContain('clearTrail(leadTrail);');
	});
});

describe('the multiplayer join’s city (#2238)', () => {
	/** main.ts's `onJoin` handler: from the join to its failure catch. */
	function joinBody(): string {
		const start = source.indexOf('onJoin: (joined) =>');
		expect(start).toBeGreaterThan(-1);
		const end = source.indexOf("console.error('Could not enter multiplayer city'", start);
		expect(end).toBeGreaterThan(start);
		return source.slice(start, end);
	}

	it('hands the city it builds to the frame, so getting out builds the pilot’s foot stage', () => {
		// The frame draws the pilot on foot, and puts the camera on them, only through the
		// foot stage it makes from the city it is in (`const cityNow = …` in the frame). A join
		// that keeps its city in a local leaves `cityNow` null: F gets the pilot out in the
		// sim, but no pilot is drawn and the camera stays on the Veritech (#2238).
		const frameCity = /const cityNow = ([^;]+);/.exec(source);
		expect(frameCity).not.toBeNull();
		const names = [...new Set(frameCity![1]!.match(/[A-Za-z_$][\w$]*/g) ?? [])];
		const assigned = names.filter((n) => new RegExp(`^\\s*${n}\\s*=[^=]`, 'm').test(joinBody()));
		expect(assigned, `the join assigns none of ${names.join(', ')}`).not.toEqual([]);
	});

	it('asks the barrier’s gate with the rules in play, which the join swaps (#2510)', () => {
		// The gate itself is render/barrier.ts, run in barrier.test.ts.
		expect(source).toContain('barrier?.frame(dt, barrierAllowed({ run, rules, spaceRules }));');
	});

	it('watches the joined city’s protoculture, as the boot and the arrival do', () => {
		expect(joinBody()).toMatch(/watchProtoculture\(/);
	});
});

describe('air rushing out of a raid’s hole (#2583)', () => {
	it('bends both rings of explosions: the blast is one big and five small round its edge', () => {
		expect(source).toContain('bigBoom?.view.frame(fxClock, eyeNow, airRush);');
		expect(source).toContain('bigBoom?.smallView.frame(fxClock, eyeNow, airRush);');
	});
	it('draws the last wisps of smoke in the big explosions’ own pool (#2776)', () => {
		expect(source).toContain('view: createBoomView(game.scene, booms, wispPuffs(isLowPower())),');
	});
	it('leaves the rush and its howl behind out of the city', () => {
		expect(source).toMatch(
			/else if \(airRush\) \{[^}]*airRush = null;\s*airRushAudio\?\.frame\(0, 0\);/
		);
	});
});

describe("the end of the disc's song (#3581)", () => {
	it('fades it out on what core said, not on what the last frame looked like', () => {
		expect(source).toContain('if (step.cassette.ended) discSongEnded = true;');
		expect(source).toContain('cassetteAudio?.frame(songFrom, playingNow, ear, discSongEnded, mia)');
		// A restart drops one not yet heard.
		expect(source).toMatch(/discInserted = false;\s*discSongEnded = false;/);
	});
});

describe('down and watching a teammate (#3193)', () => {
	it('hears every sound from the eye that draws', () => {
		expect(source).toContain('const listener = listenerOf(watchEye, downed?.who ?? null, {');
		expect(source).toContain('const hearer = listener.ear;');
		// The song, the trams, the siren and the beacon: the watched eye where the draw has it.
		const heard = source.slice(source.indexOf('// From the eye that drew:'));
		expect(heard.slice(0, heard.indexOf('cassetteFrame('))).toMatch(
			/interior\?\.view\(0\) \?\?\s+watchEye \?\?\s+collapseEye/
		);
	});

	it('goes dull and echoes by the walls round whoever is watched', () => {
		expect(source).toContain('shelterOf(world, listener.soles)');
		expect(source).toContain('inTunnel(tunnel, listener.at)');
	});

	it('passes the city places to createDowned so a teammate below in a hangar is never watched (#4428)', () => {
		expect(source).toContain('sharedMod?.createDowned(joined.client, rules.places)');
	});

	it('uses the watched teammate body for lensNear, last-gate hold clearance and boom cast (#4565)', () => {
		expect(source).toContain('const watchFoot = !!watchEye && isFootPose(downed?.who?.pose);');
		expect(source).toContain(
			'const near = lensNear(shotNear, watchEye ? watchFoot : !!footFrame, nearClose);'
		);
		expect(source).toMatch(/const shotNear = watchEye\s*\?\s*null/);
		expect(source).toMatch(
			/keepInHull\(\s*miaView\(seen, miaSeat\),\s*gateHold,\s*holdClearance\(gateFoot, gateClose\)\s*\)/
		);
		expect(source).toContain(
			'const gateHold = openSky && seen === view ? openGroundHold : holdOf(cityNow);'
		);
		expect(source).toContain('watchEye && seen === watchEye && watchFoot');
		expect(source).toContain('cityCast(joinedCity, true)');
	});

	it('streams interiors and street doors round the watched teammate in every local/remote body combination (#4566)', () => {
		const loop = source.slice(source.indexOf('engine.runRenderLoop('));
		const slice = (from: string, to: string, includeFrom = false) => {
			const start = loop.indexOf(from);
			const end = loop.indexOf(to, start);
			if (start < 0 || end < 0) throw new Error(`main.ts no longer holds "${from}" … "${to}"`);
			return loop.slice(includeFrom ? start : start + from.length, end);
		};
		const afterBattloid = loop.indexOf('}', loop.indexOf('modeNow = playerMode;')) + 1;
		const stageEnd = loop.indexOf("// The Cyclone's armour lost off", afterBattloid);
		if (afterBattloid <= 0 || stageEnd < 0)
			throw new Error('main.ts no longer holds the footStage init block');
		const stageInit = loop.slice(afterBattloid, stageEnd);
		const footCall = slice('climbs = null;', '// On foot too, the shoulder camera');
		const aroundBlock = slice(
			'// Every building inside (#629): round the Veritech too',
			'// Every building inside (#629): what is drawn and held',
			true
		);
		const js = transpileModule(`${stageInit}\n${footCall}\n${aroundBlock}\nreturn { footStage };`, {
			compilerOptions: { target: ScriptTarget.ES2022 }
		}).outputText;

		const runFrame = (opts: {
			localFoot: boolean;
			watched: Pose | null;
			deadCraftPos?: { x: number; y: number; z: number };
			existingStage?: boolean;
			withAround?: boolean;
		}) => {
			const aroundCalls: { x: number; y: number; z: number }[] = [];
			const focusCalls: { x: number; z: number }[] = [];
			const stageCalls: {
				pilot: unknown;
				streamAt: StreamPoint | null | undefined;
			}[] = [];
			let stageCreated = 0;
			const makeStage = () => ({
				frame(
					pilot: unknown,
					_dt: number,
					_zoom: unknown,
					_ownEyes: unknown,
					streamAt?: StreamPoint | null
				) {
					stageCalls.push({ pilot, streamAt });
					return null;
				}
			});
			const deadCraftPos = opts.deadCraftPos ?? { x: 0, y: 200, z: 0 };
			const localPilot = opts.localFoot ? onFoot.createPilot({ x: 10, y: 0, z: 20 }, 0) : null;
			const watchEye = opts.watched
				? {
						eye: { x: opts.watched.x - 5, y: opts.watched.y + 3, z: opts.watched.z },
						target: { x: opts.watched.x, y: opts.watched.y, z: opts.watched.z },
						up: { x: 0, y: 1, z: 0 }
					}
				: null;
			const cityNow = {
				foot: {
					stage: () => {
						stageCreated++;
						return makeStage();
					},
					...(opts.withAround !== false
						? {
								around: {
									frame(x: number, y: number, z: number) {
										aroundCalls.push({ x, y, z });
									}
								}
							}
						: {}),
					world: {
						interiors: {
							focus(x: number, z: number) {
								focusCalls.push({ x, z });
							},
							step: () => {}
						}
					}
				}
			};
			const out = new Function(
				'run',
				'rules',
				'cityNow',
				'pose',
				'pilotNow',
				'fell',
				'watchEye',
				'downed',
				'dt',
				'camZoom',
				'ownEyes',
				'ownLivery',
				'lowered',
				'isFootPose',
				'interiorFocusOf',
				'footStage',
				js
			)(
				{ foot: localPilot, mode: { form: 'fighter', grounded: false } },
				{ foot: { tuning: onFoot.PILOT } },
				cityNow,
				{ position: deadCraftPos },
				localPilot,
				null,
				watchEye,
				opts.watched ? { who: { id: 2, pose: opts.watched } } : null,
				16,
				undefined,
				false,
				'red',
				(p: unknown) => p,
				isFootPose,
				interiorFocusOf,
				opts.existingStage ? makeStage() : null
			) as { footStage: unknown };
			return { aroundCalls, focusCalls, stageCalls, stageCreated, footStage: out.footStage };
		};

		const teammateBase: Pose = {
			tick: 1,
			body: 'craft',
			form: 'battloid',
			progress: 1,
			stand: 1,
			park: 0,
			x: 600,
			y: 12,
			z: 400,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		const teammateCraft = teammateBase;
		const teammateFoot: Pose = { ...teammateBase, body: 'pilot', y: 0 };

		// 1. Local died in Veritech (> ALL_HIGH), watching teammate in Veritech across town.
		const craftWatchesCraft = runFrame({ localFoot: false, watched: teammateCraft });
		expect(craftWatchesCraft.aroundCalls).toEqual([{ x: 600, y: 12, z: 400 }]);

		// 2. Local died in Veritech (never got out on foot), watching teammate on foot across town.
		const craftWatchesFoot = runFrame({ localFoot: false, watched: teammateFoot });
		expect(craftWatchesFoot.stageCreated).toBe(1);
		expect(craftWatchesFoot.stageCalls).toHaveLength(1);
		expect(craftWatchesFoot.stageCalls[0]!.pilot).toBeNull();
		expect(craftWatchesFoot.stageCalls[0]!.streamAt).toMatchObject({ x: 600, y: 0, z: 400 });
		expect(craftWatchesFoot.aroundCalls).toEqual([]);

		// 3. Local died on foot, watching teammate on foot across town.
		const footWatchesFoot = runFrame({
			localFoot: true,
			existingStage: true,
			watched: teammateFoot
		});
		expect(footWatchesFoot.stageCalls).toHaveLength(1);
		expect(footWatchesFoot.stageCalls[0]!.pilot).not.toBeNull();
		expect(footWatchesFoot.stageCalls[0]!.streamAt).toMatchObject({ x: 600, y: 0, z: 400 });
		expect(footWatchesFoot.aroundCalls).toEqual([]);

		// 4. Local died on foot, watching teammate in Veritech across town.
		const footWatchesCraft = runFrame({
			localFoot: true,
			existingStage: true,
			watched: teammateCraft
		});
		expect(footWatchesCraft.stageCalls).toHaveLength(1);
		expect(footWatchesCraft.stageCalls[0]!.streamAt).toBeNull();
		expect(footWatchesCraft.aroundCalls).toEqual([{ x: 600, y: 12, z: 400 }]);

		// 5. Fallback when `all` is off (`around` absent): grounded Battloid teammate still focuses interior stream.
		const fallback = runFrame({
			localFoot: false,
			watched: teammateCraft,
			withAround: false
		});
		expect(fallback.focusCalls).toEqual([{ x: 600, z: 400 }]);

		// 6. Lift chimes pan from listener.ear (not footView, which is null/corpse while watching).
		expect(source).toContain('alarmVoice(chime.at, listener.ear).pan');
	});
});

describe('spatial audio listener on Earth and on foot (#3644)', () => {
	function frozenEarthEye(search: string) {
		const spawn = townSpawn(search);
		const pose = {
			position: spawn.position,
			orientation: spawn.orientation,
			speed: 0,
			bank: 0
		};
		const dummy = {
			eye: spawn.position,
			target: spawn.position,
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: spawn.orientation
		};
		return streetView(dummy, pose, 1, 0, 0).eye;
	}

	it('hears Earth truck tailgates, spare garages and street spare bays from heardFrom/hearer, not watchEye ?? eye', () => {
		// On Earth (`noMachine: true`), `run.craft` stays at `rules.spawn.position`, so `eye`
		// (`streetView`) stays 22 m behind spawn for the whole run: > 60 m from every shop truck
		// in all entry modes, and > 700 m from every garage after "Continue to next level" (`?at=opening`).
		const layout = townLayout(1);
		const trucks = layout.trucks ?? [];
		const garages = layout.garages ?? [];
		expect(trucks.length).toBe(3);
		expect(garages.length).toBeGreaterThan(0);

		for (const search of ['?biome=earth', '?biome=earth&at=opening', '?biome=earth&at=chase']) {
			const eyeAtSpawn = frozenEarthEye(search);
			for (const t of trucks) {
				const tail = truckTail(t, 0);
				const fromFrozenEye = length(sub({ x: tail.x, y: 1, z: tail.z }, eyeAtSpawn));
				expect(fromFrozenEye).toBeGreaterThanOrEqual(60);
				expect(tailgateGain('down', fromFrozenEye)).toBe(0);
			}
		}
		expect(tailgateGain('down', 3)).toBeGreaterThan(0);

		const openingEye = frozenEarthEye('?biome=earth&at=opening');
		for (const g of garages) {
			const front = garageFront(g, 0);
			const fromFrozenEye = length(sub({ x: front.x, y: 2, z: front.z }, openingEye));
			expect(fromFrozenEye).toBeGreaterThanOrEqual(700);
			expect(garageDoorGain(fromFrozenEye)).toBe(0);
		}
		expect(garageDoorGain(5)).toBeGreaterThan(0);

		// Earth garage doors and truck tailgates play David's files via earthDoorAudio from heardFrom() / hearer (#3460).
		// Its wire (ui/earthDoorAudio.wire) gets those ears from the shared sound wires (#3721).
		const stepCall = source.slice(source.indexOf('earthSounds.step({'));
		expect(stepCall.slice(0, stepCall.indexOf('});'))).toContain('ear: heardFrom(),');
		const frameCall = source.slice(source.indexOf('earthSounds.frame({'));
		expect(frameCall.slice(0, frameCall.indexOf('});'))).toContain('ear: hearer,');
		expect(source).not.toContain('garageSample');
		expect(source).not.toContain('truckSample');

		const start = source.indexOf('const activeLift = pickActiveLiftDeck(');
		expect(start).toBeGreaterThan(-1);
		const end = source.indexOf('\n\t}', start);
		const block = source.slice(start, end);
		expect(block).not.toContain('watchEye ?? eye');
		expect(block).toContain('hearer.eye');
		expect(block).toMatch(/liftDeckAudio\?\.frame\(activeLift, hearer\b/);
	});

	it('hears arrival blast doors, raid shutter slams and air rush from listener.ear on foot and while watching', () => {
		expect(source).not.toContain(
			'blastDoorAudio?.frame(open, rules.arrival.hole, watchEye ?? eye)'
		);
		expect(source).toContain('blastDoorAudio?.frame(open, rules.arrival.hole, listener.ear);');
		expect(source).not.toContain('const ear = raidEye ?? eye;');
		expect(source).toContain('const ear = raidEye ?? listener.ear;');
	});
});

describe('liftDeckAudio pause and run-end gate (#3655)', () => {
	it('silences Macross City street spare bay groans while paused or ended', () => {
		// The moving street spare bay freezes in `phase: 'rising'` when pause freezes `fxClock` and sim steps.
		const bay = { at: { x: 0, y: 0, z: 0 }, atMs: 1000 };
		expect(spareBaySample(bay, riseOf(bay, 1000 + SPARE.doorsMs + 500, SPARE))?.phase).toBe(
			'rising'
		);

		const start = source.indexOf('if (liftDeckAudioOn &&');
		expect(start).toBeGreaterThan(-1);
		const end = source.indexOf('\n\t}', start);
		const block = source.slice(start, end);
		expect(block).toContain('!audioEnded && !paused');
		expect(block).toContain('liftDeckAudio?.frame(activeLift, hearer, !audioEnded && !paused);');
	});
});

describe('releases on-foot pointer lock on end-of-run and chat screens (#3757)', () => {
	it('wires input.releaseLook() into miaScreen, nameEntry, earthEnding, and mpChat in main.ts', () => {
		const miaStart = source.indexOf('const miaScreen = createMia(');
		expect(miaStart).toBeGreaterThan(-1);
		const miaEnd = source.indexOf('\n// The shared high-score board', miaStart);
		expect(miaEnd).toBeGreaterThan(miaStart);
		expect(source.slice(miaStart, miaEnd)).toContain('input.releaseLook()');

		const nameStart = source.indexOf('const nameEntry = createNameEntry(');
		expect(nameStart).toBeGreaterThan(-1);
		const nameEnd = source.indexOf('});', nameStart);
		expect(source.slice(nameStart, nameEnd)).toContain('input.releaseLook()');

		const endingStart = source.indexOf('const earthEnding = createEarthEnding(');
		expect(endingStart).toBeGreaterThan(-1);
		const endingEnd = source.indexOf('\n});', endingStart);
		expect(source.slice(endingStart, endingEnd)).toContain('onOpen: () => input.releaseLook()');

		const chatStart = source.indexOf('mpChat = mountChat({');
		expect(chatStart).toBeGreaterThan(-1);
		const chatEnd = source.indexOf('});', chatStart);
		expect(source.slice(chatStart, chatEnd)).toContain('input.releaseLook()');
	});
});

describe('re-acquires on-foot pointer lock after menu, handles Esc unlock, and shows Click to look (#4585)', () => {
	it('requests pointer lock back when closing the menu or chat, opens menu on unexpected unlock outside shared worlds, and mounts the Click to look prompt', () => {
		const menuStart = source.indexOf('const menu = createSettingsMenu({');
		expect(menuStart).toBeGreaterThan(-1);
		const menuEnd = source.indexOf('// No browser menu, callout', menuStart);
		expect(menuEnd).toBeGreaterThan(menuStart);
		const menuBlock = source.slice(menuStart, menuEnd);
		expect(menuBlock).toContain('onResume()');
		expect(menuBlock).toContain('input.requestLook()');

		const chatRefocusStart = source.indexOf('const chatRefocus =');
		expect(chatRefocusStart).toBeGreaterThan(-1);
		const chatRefocusBlock = source.slice(
			chatRefocusStart,
			source.indexOf('\nconst lobbyDemo', chatRefocusStart)
		);
		expect(chatRefocusBlock).toContain('input.requestLook()');

		expect(source).toContain('input.setOnLookLost(');
		expect(source).toContain('openMenuOnLookLost(');
		expect(source).toContain("menu.show('key')");

		expect(source).toContain('createLookPrompt(');
		expect(source).toContain('lookPrompt.update(');
		expect(source).toContain('showLookPrompt(');
	});
});

describe('silences Earth loops, town bed, and soundtrack on Victory, credits, and End run (#3791)', () => {
	it('silences soundtrack in onSilence instead of a single duck(0) undone by cassetteFrame', () => {
		const start = source.indexOf('onSilence() {');
		expect(start).toBeGreaterThan(-1);
		const end = source.indexOf('\t},', start);
		const body = source.slice(start, end);
		expect(body).toContain('soundtrack.silence();');
		expect(body).not.toContain('soundtrack.duck(0);');
	});

	it('gates town bed, drive audio, earthSounds, and SFX hush on wave ending and earthEnding.open', () => {
		expect(source).toContain(
			'const audioEnded = ended !== null || runSoundEnded(run, rules) || earthEnding.open;'
		);
		expect(source).toContain('cityAudio?.frame(cityClock, inCity, audioEnded);');
		// #4189: ship hits stop under Victory and End run, not only the space mission's end.
		expect(source).toMatch(/shipHitsArmed\(\{[^}]*ended: audioEnded,/s);
		// #4395: co-op mates' jet loops also silence when audioEnded.
		expect(source).toMatch(
			/if \(sharedWorld\) \{\s*if \(audioEnded\) \{\s*mateHeard\.length = 0;\s*engineSound\.mates\(\[\]\);/s
		);
		expect(source).toContain('const hushed = miaHushed(miaHushOn, fxDown) || earthEnding.open;');
		expect(source).toContain('!paused && !audioEnded && run.drive.cls !==');
	});
});

describe("shared-world return keeps the disc's song in sync (#3759)", () => {
	function resetBody(): string {
		const start = source.indexOf('function reset(');
		expect(start).toBeGreaterThan(-1);
		return source.slice(start, source.indexOf('\n}', start));
	}

	/** Whether `reset()` in `main.ts` rewinds `cassetteAudio` under `(inWorld, sharedWorld)`. */
	function mainResetRewindsCassette(body: string, inWorld: boolean, sharedWorld: boolean): boolean {
		const guarded = /if\s*\(([^)]+)\)\s*\{\s*cassetteAudio\?\.rewind\(\);/.exec(body);
		if (!guarded) return body.includes('cassetteAudio?.rewind();');
		const cond = guarded[1]!.replace(/\s+/g, '');
		if (cond === '!inWorld&&!sharedWorld' || cond === '!sharedWorld&&!inWorld')
			return !inWorld && !sharedWorld;
		if (cond === '!inWorld') return !inWorld;
		if (cond === '!sharedWorld') return !sharedWorld;
		throw new Error(`unexpected cassette rewind guard in reset(): ${guarded[1]}`);
	}

	function fakeSongPlayer() {
		const param = () => ({
			value: 0,
			setTargetAtTime() {},
			cancelScheduledValues() {},
			setValueAtTime() {},
			linearRampToValueAtTime() {}
		});
		const node = () => ({ connect: (to: unknown) => to, disconnect() {} });
		const ctx = {
			state: 'running',
			currentTime: 0,
			sampleRate: 8000,
			createMediaElementSource: () => node(),
			createGain: () => Object.assign(node(), { gain: param() }),
			createStereoPanner: () => Object.assign(node(), { pan: param() })
		};
		const out = node();
		let time = 0;
		const el: SongElement & { paused: boolean; ended: boolean } = {
			src: '',
			loop: false,
			preload: '',
			get currentTime() {
				return time;
			},
			// A seek clears `ended`, as in the page.
			set currentTime(t: number) {
				time = t;
				this.ended = false;
			},
			paused: true,
			ended: false,
			canPlayType: (type) => (type.includes('ogg') ? 'probably' : ''),
			play() {
				this.paused = false;
				return Promise.resolve();
			},
			pause() {
				this.paused = true;
			}
		};
		const audio = createCassetteAudio(
			{ bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode }) },
			{ element: () => el, verb: false, song: { ogg: 'song.ogg', aac: 'song.m4a' } }
		);
		return { audio, el };
	}

	it('skips rewinding cassetteAudio and clearing disc flags when returning in a shared world', () => {
		expect(source).toMatch(
			/if \(downed && prev\.death\.mia && !run\.death\.mia\) \{\s*reset\(true, true\);\s*\}/
		);
		const body = resetBody();
		expect(body).toMatch(
			/if \(!inWorld && !sharedWorld\) \{\s*cassetteAudio\?\.rewind\(\);\s*discInserted = false;\s*discSongEnded = false;\s*\}/
		);
		expect(mainResetRewindsCassette(body, true, true)).toBe(false);
		expect(mainResetRewindsCassette(body, false, true)).toBe(false);
		expect(mainResetRewindsCassette(body, false, false)).toBe(true);
	});

	// The game's own song, and a returning player's own file in the disc slot (#3581, #3744).
	it.each([
		["the game's song", null],
		['their own song in the disc slot', 'blob:own-disc']
	])(
		'keeps a returning player level with their teammate on a playing disc in a real shared room: %s',
		async (_, own) => {
			const shop: Shop = {
				building: 0,
				door: { a: [0, 0], b: [2, 0], out: [0, 1], y0: 0, y1: 3, shop: true, street: true },
				at: { x: 0, y: 0, z: 5 },
				out: { x: 0, z: 1 },
				sign: 'RADIO',
				top: 0.8,
				yaw: 0
			};
			const sites: CassetteSites = { stores: [shop], stereos: [shop] };
			const rules: RunRules = {
				...SMALL,
				cassette: { sites, tops: () => 0, tuning: CASSETTE }
			};
			let seated = 0;
			const startSeat = (): Run => {
				const i = seated++;
				const base = gunner(i, rules);
				const cassette = playDisc(takeDisc(createCassette(sites), 0), 0, base.clock - 30_000);
				if (i === 1) {
					const at = base.craft.position;
					return {
						...base,
						cassette,
						death: {
							hits: 3,
							hitAt: base.clock,
							mia: { atMs: base.clock, afoot: false, at, from: null, wave: 0 }
						}
					};
				}
				return { ...base, cassette };
			};

			const h = createSharedRoom({
				players: 2,
				rules,
				world: { start: startSeat },
				script: (i, t) => record(t, { fire: i === 0 && t > 20 })
			});
			const body = resetBody();
			const ear = {
				eye: { x: 0, y: 0, z: 0 },
				target: { x: 0, y: 0, z: 1 },
				up: { x: 0, y: 1, z: 0 }
			};
			const players = [fakeSongPlayer(), fakeSongPlayer()] as const;
			if (own) players[1].audio.setOverride(own);
			// Both players have been listening for 30 s when the wave finishes.
			for (const p of players) p.el.currentTime = 30;

			let prevMia = true;
			let returned = false;
			const frameBoth = async () => {
				for (let i = 0; i < 2; i++) {
					const run = h.pages[i]!.run;
					if (!run) continue;
					const playing = songOn(run.cassette, run.clock);
					players[i]!.audio.frame(shop.at, playing, ear, false);
					await Promise.resolve();
					if (!players[i]!.el.paused && !players[i]!.el.ended)
						players[i]!.el.currentTime += STEP_MS / 1000;
				}
			};

			for (let t = 0; t < 260 && !returned; t++) {
				h.run(1);
				const p1 = h.pages[1]!.run;
				if (p1 && prevMia && !p1.death.mia) {
					returned = true;
					if (mainResetRewindsCassette(body, true, true)) players[1]!.audio.rewind();
					// Another moment's slot changing hands the disc its same file again (`syncCustomMusic`).
					if (own) players[1]!.audio.setOverride(own);
				}
				if (p1) prevMia = !!p1.death.mia;
				await frameBoth();
			}

			expect(returned, 'seat 1 should return after wave 1 clears').toBe(true);
			if (own) expect(players[1]!.el.src).toBe(own);
			expect(players[1]!.el.currentTime).toBeGreaterThan(30);
			expect(Math.abs(players[1]!.el.currentTime - players[0]!.el.currentTime)).toBeLessThan(0.05);

			// Sibling path: retrying after MIA in a shared world without waves (`inWorld = false, sharedWorld = true`).
			const beforeNoWaves = players[1]!.el.currentTime;
			if (mainResetRewindsCassette(body, false, true)) players[1]!.audio.rewind();
			expect(players[1]!.el.currentTime).toBe(beforeNoWaves);

			// Single-player restart (`inWorld = false, sharedWorld = false`) still rewinds to 0:00.
			if (mainResetRewindsCassette(body, false, false)) players[1]!.audio.rewind();
			expect(players[1]!.el.currentTime).toBe(0);
		}
	);

	it.each([
		['song 1 ran to its end', { cut: false, lateSec: 0 }],
		['song 1 ran to its end while the teammate copy was 1 s late', { cut: false, lateSec: 1 }],
		['song 1 was cut short when its boombox blew up', { cut: true, lateSec: 0 }]
	])(
		'rewinds a teammate on a second disc and sounds the insert click in a real shared room: %s (#4392)',
		async (_, { cut, lateSec }) => {
			// Guard the main.ts wiring that this test drives against the real shared room.
			expect(source).toMatch(
				/if \(step\.cassette\.played\) \{\s*discInserted = true;\s*discSongEnded = false;\s*cassetteAudio\?\.rewind\(\);\s*\}/
			);
			const songSec = 5;
			const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
			const post = gunner(0, SMALL).lead!.position;
			// Place the shops 10 m beside WEAK (well within CASSETTE.foeBlast = 80 m) and clear of seat 1's line of fire.
			const shopAt = { x: post.x + 10, y: 0, z: post.z };
			const makeShop = (building: number): Shop => ({
				building,
				door: {
					a: [shopAt.x - 1, shopAt.z - 0.5],
					b: [shopAt.x + 1, shopAt.z - 0.5],
					out: [0, 1],
					y0: 0,
					y1: 3,
					shop: true,
					street: true
				},
				at: shopAt,
				out: { x: 0, z: 1 },
				sign: 'RADIO',
				top: 0.8,
				yaw: 0
			});
			const sites: CassetteSites = {
				stores: [makeShop(0), makeShop(1)],
				stereos: [makeShop(2), makeShop(3)]
			};
			const rules: RunRules = {
				...SMALL,
				foot: {
					tuning: onFoot.PILOT,
					world: { near: () => [street] },
					code: onFoot
				},
				cassette: {
					sites,
					tops: () => 0,
					tuning: { ...CASSETTE, songMs: songSec * 1000 }
				}
			};

			let seated = 0;
			const startSeat = (): Run => {
				const i = seated++;
				if (i === 0) {
					// Seat 0 on foot beside both shops; craft parked far off so Use never boards it.
					const base = gunner(0, rules);
					const craft = {
						...base.craft,
						position: { ...base.craft.position, x: shopAt.x + 40, z: shopAt.z }
					};
					const pilot = onFoot.createPilot({ x: shopAt.x, y: 0, z: shopAt.z - 0.5 }, 0);
					return { ...base, craft, craftBefore: craft, foot: pilot, footBefore: pilot };
				}
				// Seat 1 in Battloid aimed at WEAK (within CASSETTE.foeBlast of stereo 0).
				return gunner(0, rules);
			};

			const state: {
				stage: 'take1' | 'play1' | 'song1' | 'cut1' | 'take2' | 'play2' | 'song2';
			} = { stage: 'take1' };
			let fireAt = -1;
			let pressAt = 2;
			let song2StartTick = -1;
			const h = createSharedRoom({
				players: 2,
				rules,
				world: { start: startSeat },
				script: (i, t) => {
					if (i === 0 && t === pressAt) return record(t, { presses: ['exit'] });
					if (i === 1 && fireAt >= 0 && t >= fireAt && t < fireAt + 10)
						return record(t, { fire: true });
					return record(t);
				}
			});

			const ear = {
				eye: { x: 0, y: 0, z: 0 },
				target: { x: 0, y: 0, z: 1 },
				up: { x: 0, y: 1, z: 0 }
			};
			vi.useFakeTimers();
			try {
				const players = [fakeSongPlayer(), fakeSongPlayer()] as const;
				const seen: [number, number] = [0, 0];
				const taken: [number, number] = [0, 0];
				const inserted: [number, number] = [0, 0];
				const discSongEnded: [boolean, boolean] = [false, false];
				const song2StartAt: [number | null, number | null] = [null, null];
				const song2Heard: [number, number] = [0, 0];
				let lagged = false;
				let song1Started = false;
				let song1Ticks = 0;
				let cutTime = 0;

				const tickOnce = async (t: number) => {
					h.run(1);
					for (const i of [0, 1] as const) {
						const page = h.pages[i]!;
						while (seen[i] < page.heard.length) {
							const step = page.heard[seen[i]++]!;
							if (step.cassette) {
								if (step.cassette.taken) taken[i]++;
								if (step.cassette.played) {
									inserted[i]++;
									discSongEnded[i] = false;
									players[i].audio.rewind();
								}
								if (step.cassette.ended) discSongEnded[i] = true;
							}
						}
						const run = page.run;
						if (!run) continue;
						const playing = songOn(run.cassette, run.clock);
						players[i].audio.frame(sites.stereos[0]!.at, playing, ear, discSongEnded[i], false);
						discSongEnded[i] = false;
					}
					await vi.advanceTimersByTimeAsync(STEP_MS);
					for (const i of [0, 1] as const) {
						const el = players[i].el;
						if (!el.paused && !el.ended) {
							// Simulate teammate's audio running `lateSec` behind during song 1.
							if (
								i === 1 &&
								!lagged &&
								lateSec > 0 &&
								state.stage === 'song1' &&
								el.currentTime >= 2
							) {
								el.currentTime = Math.max(0, el.currentTime - lateSec);
								lagged = true;
							}
							if (state.stage === 'song2' && song2StartAt[i] === null)
								song2StartAt[i] = el.currentTime;
							el.currentTime += STEP_MS / 1000;
							if (state.stage === 'song2') song2Heard[i] += STEP_MS / 1000;
							if (el.currentTime >= songSec) {
								el.currentTime = songSec;
								el.paused = true;
								el.ended = true;
							}
						}
					}
					const c = h.inside.world?.cassette;
					if (!c) return;
					if (state.stage === 'take1' && c.phase === 'carried') {
						state.stage = 'play1';
						pressAt = t + 4;
					} else if (state.stage === 'play1' && c.phase === 'playing') {
						state.stage = 'song1';
					} else if (state.stage === 'song1') {
						if (songOn(c, h.inside.world!.clock)) {
							song1Started = true;
							song1Ticks++;
							if (cut && song1Ticks === 100) {
								state.stage = 'cut1';
								fireAt = t + 2;
							}
						} else if (song1Started && c.phase === 'shelf') {
							state.stage = 'take2';
							pressAt = t + 40;
						}
					} else if (state.stage === 'cut1' && !c.stereos[0]!.standing && c.phase === 'shelf') {
						cutTime = players[1].el.currentTime;
						state.stage = 'take2';
						pressAt = t + 20;
					} else if (state.stage === 'take2' && c.phase === 'carried') {
						state.stage = 'play2';
						pressAt = t + 4;
					} else if (state.stage === 'play2' && c.phase === 'playing') {
						state.stage = 'song2';
						song2StartTick = t;
					}
				};

				for (let t = 0; t < 1200; t++) {
					await tickOnce(t);
					if (
						state.stage === 'song2' &&
						song2StartTick >= 0 &&
						t > song2StartTick + 60 &&
						h.inside.world?.cassette?.phase === 'silent'
					)
						break;
				}

				expect(state.stage).toBe('song2');
				if (cut) {
					expect(cutTime).toBeGreaterThan(1);
					expect(cutTime).toBeLessThan(3);
				}
				// Both players start song 2 from 0 and hear the full 5 s track.
				expect(song2StartAt[0]).not.toBeNull();
				expect(song2StartAt[0]!).toBeLessThan(0.1);
				expect(song2Heard[0]!).toBeGreaterThan(4.5);
				expect(song2StartAt[1], 'teammate should start song 2, not stay silent').not.toBeNull();
				expect(song2StartAt[1]!, 'teammate should start song 2 from 0').toBeLessThan(0.1);
				expect(song2Heard[1]!, 'teammate should hear the full song 2').toBeGreaterThan(4.5);
				// Taking stays private to seat 0; playing (insert click + rewind) reaches both seats.
				expect(taken).toEqual([2, 0]);
				expect(inserted).toEqual([2, 2]);
			} finally {
				vi.useRealTimers();
			}
		}
	);
});

describe('scoreOffer and retryDue wiring (#3939)', () => {
	it('holds retryDue while a high-score board check or pending entry is out, clears it on reset, and opens on retryReady', () => {
		expect(source).toContain('const scoreOffer = createScoreOffer({');
		const retryDueStart = source.indexOf('function retryDue(): boolean {');
		expect(retryDueStart).toBeGreaterThan(-1);
		const retryDueBlock = source.slice(retryDueStart, source.indexOf('\n}', retryDueStart));
		expect(retryDueBlock).toContain('isRetryDue(');
		expect(retryDueBlock).toContain('scoreHolding: scoreOffer.holding');
		expect(retryDueBlock).toContain('earthPending: !!earthOverPending');

		expect(source).toContain(
			'else if (step.over.score > 0 && !sharedWorld) scoreOffer.ask(step.over);'
		);

		const resetStart = source.indexOf('function reset(');
		const resetBlock = source.slice(resetStart, source.indexOf('\n}', resetStart));
		expect(resetBlock).toContain('scoreOffer.clear();');

		expect(source).toContain('const over = scoreOffer.take();');
		expect(source).toContain('if (earthOverPending && retryReady()) {');
	});
});

describe('collapse shake stops under Victory, Run over, and pause (#4564)', () => {
	function cut(from: string, to: string): string {
		const start = source.indexOf(from);
		const end = source.indexOf(to, start);
		if (start < 0 || end < 0) throw new Error(`main.ts no longer holds "${from}" … "${to}"`);
		return source.slice(start, end);
	}

	function buildHarness(state: {
		run: Run;
		rules: RunRules;
		earthEndingOpen?: boolean;
		paused?: boolean;
		frozen?: boolean;
		fxDt?: number;
	}) {
		const def = cut(
			'const collapsing = new Set<number>();',
			'/** The rocks come loose over the way into the Earth town'
		);
		const call = cut(
			'// A building coming down shakes the view hard nearby (#1869)',
			'// An air conditioner smashing on the sidewalk'
		);
		const code = `
			${def}
			let run = init.run;
			let audioEnded = init.audioEnded;
			let paused = init.paused;
			let frozen = init.frozen;
			let fxDt = init.fxDt;
			return {
				collapsing,
				set(next) {
					if ('run' in next) run = next.run;
					if ('audioEnded' in next) audioEnded = next.audioEnded;
					if ('paused' in next) paused = next.paused;
					if ('frozen' in next) frozen = next.frozen;
					if ('fxDt' in next) fxDt = next.fxDt;
				},
				frame(ruins, eyeNow) {
					${call}
				}
			};
		`;
		const js = transpileModule(code, {
			compilerOptions: { target: ScriptTarget.ES2022 }
		}).outputText;
		const building = {
			parts: [{ x0: -10, x1: 10, z0: -10, z1: 10, y0: 0, y1: 24 }]
		};
		let shake = createShake();
		let jolts = 0;
		const graze = {
			jolt(amp: number) {
				jolts++;
				shake = kick(shake, amp);
			}
		};
		const audioEnded = runSoundEnded(state.run, state.rules) || !!state.earthEndingOpen;
		const fn = new Function(
			'cityHere',
			'collapseDone',
			'collapseShakeAt',
			'footprintOf',
			'buildingHeight',
			'graze',
			'worldJolt',
			'init',
			js
		) as (
			cityHere: () => { layout: { buildings: (typeof building)[] } },
			collapseDoneFn: typeof collapseDone,
			collapseShakeAtFn: typeof collapseShakeAt,
			footprintOfFn: typeof footprintOf,
			buildingHeightFn: typeof buildingHeight,
			grazeObj: typeof graze,
			worldJoltFn: typeof worldJolt,
			init: {
				run: Run;
				audioEnded: boolean;
				paused: boolean;
				frozen: boolean;
				fxDt: number;
			}
		) => {
			collapsing: Set<number>;
			set(next: {
				run?: Run;
				audioEnded?: boolean;
				paused?: boolean;
				frozen?: boolean;
				fxDt?: number;
			}): void;
			frame(
				ruins: { collapse(id: number): CollapseClock },
				eyeNow: { x: number; y: number; z: number }
			): void;
		};
		const harness = fn(
			() => ({ layout: { buildings: [building] } }),
			collapseDone,
			collapseShakeAt,
			footprintOf,
			buildingHeight,
			graze,
			worldJolt,
			{
				run: state.run,
				audioEnded,
				paused: state.paused ?? false,
				frozen: state.frozen ?? false,
				fxDt: state.fxDt ?? STEP_MS
			}
		);
		return {
			harness,
			get jolts() {
				return jolts;
			},
			get shake() {
				return shake;
			},
			resetJolts() {
				jolts = 0;
			},
			kickInitial(amp: number) {
				shake = kick(shake, amp);
			},
			stepSettle(dtMs: number) {
				shake = settle(shake, dtMs, defaultGrazeTuning.shakeDecay);
			}
		};
	}

	const rules = { waves: WAVES } as unknown as RunRules;
	const makeRun = (
		waves: NonNullable<Run['waves']>,
		extra?: { drive?: Run['drive']; foot?: Run['foot'] }
	): Run =>
		({
			waves,
			death: { mia: null },
			drive: extra?.drive ?? null,
			foot: extra?.foot ?? null
		}) as unknown as Run;

	const victoryRun = (extra?: { drive?: Run['drive']; foot?: Run['foot'] }) =>
		makeRun(
			{
				wave: 2,
				phase: 'won',
				phaseMs: WAVES.victoryMs + 500,
				over: null,
				quit: false,
				endless: false,
				score: 100
			} as unknown as NonNullable<Run['waves']>,
			extra
		);

	const eye = { x: 20, y: 10, z: 0 };

	it('stops kicking collapse shake under Victory and lets active shake settle to zero', () => {
		const won = victoryRun();
		expect(clockHeld(won, rules)).toBe(true);
		expect(runSoundEnded(won, rules)).toBe(true);

		const ctx = buildHarness({ run: won, rules, fxDt: STEP_MS });
		// Building 0 was mid-collapse when Victory froze run.clock (fallT stays stuck at 1.0 s).
		ctx.harness.collapsing.add(0);
		// Camera was already shaking hard on the last live frame before the stamp landed.
		ctx.kickInitial(COLLAPSE_SHAKE.max);
		const frozenRuins = { collapse: (): CollapseClock => ({ rumbleT: null, fallT: 1.0 }) };

		for (let i = 0; i < 300; i++) {
			ctx.stepSettle(STEP_MS);
			ctx.harness.frame(frozenRuins, eye);
		}

		expect(ctx.jolts).toBe(0);
		expect(ctx.shake.amplitude).toBe(0);
		// Building stays tracked so choosing "Go for high score" resumes its remaining collapse shake.
		expect(ctx.harness.collapsing.has(0)).toBe(true);
	});

	it('stops kicking collapse shake on Pause -> End run (both mid-rumble and mid-fall) and in cars/on foot', () => {
		const endless = endlessRun(victoryRun());
		const quit = quitRun(endless);
		expect(clockHeld(quit, rules)).toBe(true);
		expect(runSoundEnded(quit, rules)).toBe(true);

		for (const clock of [
			{ rumbleT: 1.0, fallT: null },
			{ rumbleT: null, fallT: 1.0 }
		] as const) {
			for (const mode of [
				{},
				{ drive: { id: 0, x: 20, y: 0, z: 0 } as unknown as Run['drive'] },
				{ foot: { position: { x: 20, y: 0, z: 0 } } as unknown as Run['foot'] }
			]) {
				const run = { ...quit, ...mode } as Run;
				const ctx = buildHarness({ run, rules, fxDt: STEP_MS });
				ctx.harness.collapsing.add(0);
				const frozenRuins = { collapse: (): CollapseClock => clock };

				for (let i = 0; i < 300; i++) {
					ctx.stepSettle(STEP_MS);
					ctx.harness.frame(frozenRuins, eye);
				}

				expect(ctx.jolts).toBe(0);
				expect(ctx.shake.amplitude).toBe(0);
			}
		}
	});

	it('resumes collapse shake after Victory when the player chooses Go for high score, then clears when done', () => {
		const won = victoryRun();
		const ctx = buildHarness({ run: won, rules, fxDt: STEP_MS });
		ctx.harness.collapsing.add(0);
		let fallT = 1.0;
		const ruins = { collapse: (): CollapseClock => ({ rumbleT: null, fallT }) };

		// Held behind Victory: no jolts.
		ctx.harness.frame(ruins, eye);
		expect(ctx.jolts).toBe(0);

		// Go for high score lifts the Victory hold: shake resumes.
		const endless = endlessRun(won);
		expect(runSoundEnded(endless, rules)).toBe(false);
		ctx.harness.set({ run: endless, audioEnded: runSoundEnded(endless, rules) });
		ctx.harness.frame(ruins, eye);
		expect(ctx.jolts).toBe(1);
		expect(ctx.shake.amplitude).toBeGreaterThan(0);

		// Once the collapse finishes, the building is removed from `collapsing`.
		fallT = 10;
		ctx.resetJolts();
		ctx.harness.frame(ruins, eye);
		expect(ctx.jolts).toBe(0);
		expect(ctx.harness.collapsing.size).toBe(0);
	});

	it('holds collapse shake during Earth ending, pause, hit-stop, and MIA freeze', () => {
		const live = endlessRun(victoryRun());
		const ruins = { collapse: (): CollapseClock => ({ rumbleT: null, fallT: 1.0 }) };

		for (const opts of [
			{ earthEndingOpen: true },
			{ paused: true },
			{ frozen: true },
			{ fxDt: 0 }
		]) {
			const ctx = buildHarness({ run: live, rules, ...opts });
			ctx.harness.collapsing.add(0);
			for (let i = 0; i < 60; i++) {
				ctx.stepSettle(STEP_MS);
				ctx.harness.frame(ruins, eye);
			}
			expect(ctx.jolts).toBe(0);
			expect(ctx.shake.amplitude).toBe(0);
		}
	});

	it('clears collapsing on single-player wholeCity reset and gates adjacent ruin dust timers on ending', () => {
		const wholeCityStart = source.indexOf('function wholeCity() {');
		expect(wholeCityStart).toBeGreaterThan(-1);
		const wholeCityBody = source.slice(wholeCityStart, source.indexOf('\n}', wholeCityStart));
		expect(wholeCityBody).toContain('collapsing.clear();');

		const ruinBlock = cut(
			'// The building the pilot is in rumbling (#581): heavier dust, again and again (#806).',
			"if (import.meta.env.MODE !== 'production') {"
		);
		expect(ruinBlock).toContain('!audioEnded');
	});
});

describe('Earth Alpha Fighter camera floor clamp past 900 m (#4567)', () => {
	function cut(from: string, to: string): string {
		const start = source.indexOf(from);
		const end = source.indexOf(to, start);
		if (start < 0 || end < 0) throw new Error(`main.ts no longer holds "${from}" … "${to}"`);
		return source.slice(start, end);
	}

	function runMainCamera(opts: {
		pose: FlightState;
		shaken?: ChaseView;
		inAlpha?: boolean;
		solids?: readonly Box[];
		mia?: {
			progress: number;
			at: { x: number; y: number; z: number };
			from: { x: number; y: number; z: number } | null;
		};
		watchEye?: ChaseView | null;
		watchFoot?: boolean;
	}): { view: ChaseView; gated: ChaseView } {
		const castSlice = cut('let boomCast:', "/** The player's Veritech is not drawn:");
		const openHoldLine = source.includes('const openGroundHold:')
			? cut('const openGroundHold:', "/** The city's solids filed for the boom's cast")
			: '';
		const clipsLine = source.includes('const CLIPS_WITHIN =')
			? cut('const CLIPS_WITHIN =', '/** How much further one sees')
			: '';
		const chaseSlice = cut('let view = shaken;', '// Riding the U.N. Spacy hangar');
		const miaSlice = cut('const miaHold =', "// The draw's own clocks");
		const gateSlice = cut('const miaSeat = footDrawn && seen === footDrawn', '// After a hit-stop');
		const code = `
			${openHoldLine}
			${castSlice}
			${clipsLine}
			let boomReach = null;
			${chaseSlice}
			${miaSlice}
			const seen = watchEye ?? view;
			${gateSlice}
			return { view, gated };
		`;
		const js = transpileModule(code, {
			compilerOptions: { target: ScriptTarget.ES2022 }
		}).outputText;

		const earthHold = holdVolume(cityHold(0, EARTH_TOWN));
		const cityNow = { solid: opts.solids ?? [], holdVolume: earthHold };
		const holdOf = (c: { readonly holdVolume: HullVolume } | null | undefined) =>
			c?.holdVolume ?? earthHold;
		const shaken = opts.shaken ?? chaseCamera(opts.pose, null, STEP_MS, 0.2);
		const run = {
			arrival: null,
			intro: null,
			drive: null,
			death: {
				mia: opts.mia
					? { atMs: 0, afoot: false, at: opts.mia.at, from: opts.mia.from, wave: 0 }
					: null
			}
		};

		const fn = new Function(
			'boxCaster',
			'nearestCast',
			'hullCast',
			'floorVolume',
			'holdOf',
			'HOLD_CLEARANCE',
			'holdClearance',
			'inAlphaNow',
			'pose',
			'shaken',
			'camClipOn',
			'cityNow',
			'arrivalOver',
			'run',
			'caps',
			'clipBoom',
			'BOOM_CLIP',
			'PADDED_BOOM_CLIP',
			'walkerClose',
			'watchWalker',
			'fxDt',
			'keepInHull',
			'miaProgress',
			'footStage',
			'wallReach',
			'miaBoom',
			'clearTurn',
			'turnToKiller',
			'MIA_CLEAR',
			'footDrawn',
			'watchEye',
			'watchFoot',
			'freeEye',
			'openingEye',
			'regisEye',
			js
		);

		return fn(
			boxCaster,
			nearestCast,
			hullCast,
			floorVolume,
			holdOf,
			HOLD_CLEARANCE,
			holdClearance,
			() => opts.inAlpha ?? true,
			opts.pose,
			shaken,
			true,
			cityNow,
			() => true,
			run,
			{ observer: 'chase' },
			clipBoom,
			BOOM_CLIP,
			PADDED_BOOM_CLIP,
			false,
			false,
			STEP_MS,
			keepInHull,
			opts.mia?.progress ?? 0,
			null,
			() => null,
			miaBoom,
			clearTurn,
			turnToKiller,
			MIA_CLEAR,
			null,
			opts.watchEye ?? null,
			opts.watchFoot ?? false,
			null,
			null,
			null
		) as { view: ChaseView; gated: ChaseView };
	}

	const noseUp = (deg: number) => {
		const rad = (deg * Math.PI) / 180;
		return { x: -Math.sin(rad / 2), y: 0, z: 0, w: Math.cos(rad / 2) };
	};

	it('keeps the chase camera above the ground plane when flying low past 900 m pitched nose-up', () => {
		const pose: FlightState = {
			position: { x: 920, y: 6, z: 0 },
			orientation: noseUp(30),
			speed: 80
		};
		const shaken = chaseCamera(pose, null, STEP_MS, 0.2);
		expect(shaken.eye.y).toBeLessThan(0);

		const { gated } = runMainCamera({ pose, shaken });
		expect(gated.eye.y).toBeGreaterThanOrEqual(HOLD_CLEARANCE.craft - 1e-3);
		for (const corner of nearCorners(gated, CAMERA_NEAR)) expect(corner.y).toBeGreaterThan(0);
	});

	it('keeps the chase camera above the ground plane when rolled inverted or zoomed out past 900 m', () => {
		const inverted: FlightState = {
			position: { x: 920, y: 6, z: 0 },
			orientation: { x: 0, y: 0, z: 1, w: 0 },
			speed: 80
		};
		const invShaken = chaseCamera(inverted, null, STEP_MS, 0.2);
		expect(invShaken.eye.y).toBeLessThan(0);
		expect(runMainCamera({ pose: inverted, shaken: invShaken }).gated.eye.y).toBeGreaterThanOrEqual(
			HOLD_CLEARANCE.craft - 1e-3
		);

		const zoomedPose: FlightState = {
			position: { x: 920, y: 12, z: 0 },
			orientation: noseUp(30),
			speed: 80
		};
		const zoomedShaken = chaseCamera(zoomedPose, null, STEP_MS, 0.2, {
			scale: 1.5,
			firstPerson: false
		});
		expect(zoomedShaken.eye.y).toBeLessThan(0);
		expect(
			runMainCamera({ pose: zoomedPose, shaken: zoomedShaken }).gated.eye.y
		).toBeGreaterThanOrEqual(HOLD_CLEARANCE.craft - 1e-3);
	});

	it('keeps the camera above ground past EARTH_TOWN.ground without clamping horizontally to x1 = 1175', () => {
		const lowFar: FlightState = {
			position: { x: 1500, y: 6, z: 0 },
			orientation: noseUp(30),
			speed: 85
		};
		const low = runMainCamera({ pose: lowFar }).gated;
		expect(low.eye.y).toBeGreaterThanOrEqual(HOLD_CLEARANCE.craft - 1e-3);
		expect(low.eye.x).toBeGreaterThan(1450);

		const highFar: FlightState = {
			position: { x: 1500, y: 200, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 85
		};
		const high = runMainCamera({ pose: highFar }).gated;
		expect(high.eye.x).toBeCloseTo(1500, 3);
		expect(high.eye.y).toBeCloseTo(200 + CHASE_BOOM.up, 3);

		// Landed on wheels out in the desert keeps the full chase boom behind and above.
		const landed: FlightState = {
			position: { x: 1500, y: TAKEOFF.rideHeight, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 0
		};
		const wheels = runMainCamera({ pose: landed }).gated;
		expect(wheels.eye.y).toBeGreaterThanOrEqual(TAKEOFF.rideHeight + CHASE_BOOM.up - 1e-3);
		expect(wheels.eye.x).toBeCloseTo(1500, 3);
	});

	it('clips against solid terrain past 900 m (such as the mesa) and clamps MIA turns above ground', () => {
		const mesaPose: FlightState = {
			position: { x: -920, y: 20, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 80
		};
		const mesaRock = box({ x: -920, y: 18, z: -18 }, { x: 20, y: 18, z: 6 });
		const byMesa = runMainCamera({ pose: mesaPose, solids: [mesaRock] }).gated;
		// Without solid clipping the eye sits at z = -32 (past the rock at z = -12..-24).
		expect(byMesa.eye.z).toBeGreaterThan(-12);

		const miaPose: FlightState = {
			position: { x: 920, y: 6, z: 0 },
			orientation: noseUp(30),
			speed: 0
		};
		const miaGated = runMainCamera({
			pose: miaPose,
			mia: { progress: 0.6, at: miaPose.position, from: { x: 950, y: 2, z: 20 } }
		}).gated;
		expect(miaGated.eye.y).toBeGreaterThanOrEqual(HOLD_CLEARANCE.craft - 1e-3);
	});

	it('still uses holdOf(cityNow) for non-Alpha craft and co-op watchEye', () => {
		const outsideWall: ChaseView = {
			eye: { x: EARTH_TOWN.ground.x1 + 20, y: 12, z: 0 },
			target: { x: EARTH_TOWN.ground.x1 - 10, y: 12, z: 0 },
			up: { x: 0, y: 1, z: 0 },
			boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const watched = runMainCamera({
			pose: {
				position: { x: 2500, y: 100, z: 0 },
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				speed: 0
			},
			inAlpha: true,
			watchEye: outsideWall,
			watchFoot: false
		}).gated;
		expect(watched.eye.x).toBeLessThanOrEqual(EARTH_TOWN.ground.x1 - HOLD_CLEARANCE.craft + 1e-3);
	});
});
