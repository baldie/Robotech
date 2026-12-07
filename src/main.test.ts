import { describe, expect, it } from 'vitest';
import source from './main.ts?raw';

/**
 * `src/main.ts`'s wiring, asserted on its source text.
 *
 * It cannot be imported here and executed: it reaches for `document`, builds a
 * real `Engine` against a WebGL canvas and starts a render loop. So this is a
 * text assertion, which is a weaker thing than a test and is said plainly rather
 * than dressed up — but it is a tripwire where otherwise there is none, and the
 * thing it guards is a line that can vanish in a merge with every other test
 * still green. `codex/flight-core` rewrites this file too.
 *
 * `removeCdnDependencies` is the call in question: without it the game fetches
 * its geometry decoders and its loading-screen logo from `cdn.babylonjs.com`,
 * and a blocked network means no mech at all. Its companion,
 * `storeBoneMatricesInTexture`, is called from `createScene` and is tested by
 * running it - see `src/render/scene.test.ts`.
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
	it('runs inside the same guard as flight, so it freezes when the run ends', () => {
		// #57 review: collide() on the frozen state can report contacts every step,
		// shaking and sparking through the whole ending screen.
		const guard = source.indexOf("if (mission.phase !== 'ended') {");
		const collide = source.indexOf('collide(current, fly(current, intent');
		const mission = source.indexOf('stepMission(mission, current');
		expect(guard).toBeGreaterThan(-1);
		expect(collide).toBeGreaterThan(guard);
		expect(mission).toBeGreaterThan(collide);
		expect(source.slice(guard, collide)).not.toContain('}');
		expect(source.match(/input\.sampleStep\(/g)).toHaveLength(1);
	});

	it('keeps the breach sealed until the entry phase', () => {
		// #57 review: an always-open notch let a craft push 8 m into the chest
		// before the intruder had gone in. sdf1.test.ts pins both proxy sets.
		expect(source).toContain('createGraze(sdf1SealedProxies, grazeTuning)');
		expect(source).toContain('createGraze(sdf1Proxies, grazeTuning)');
		expect(source).toContain("mission.phase === 'entry' ? collideOpen : collideSealed");
	});
});

describe('the launch intro (beats 1-3)', () => {
	it('opens the run by default, with ?intro=0 as the skip (#65)', () => {
		expect(source).toContain('const intro = introEnabled(location.search);');
		expect(source).toMatch(/const overlay = intro\s*\?\s*createIntroOverlay\(/);
		expect(source).toContain("let opening = intro ? createIntro('title', introTuning) : null;");
		expect(source).toContain('startMusic(music, { onLaunch: intro, ');
	});

	it('restarts from the deck on instant replay', () => {
		const reset = source.slice(source.indexOf('function reset()'));
		expect(reset.slice(0, reset.indexOf('\n}'))).toContain("createIntro('deck', introTuning)");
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
	it('picks the scheme from ?touch= and builds input before the launch overlay needs it', () => {
		expect(source).toContain('scheme: touchScheme(location.search)');
		// #128: stored invert settings, with ?pitch=invert and ?wheel=invert on top (prefs.ts).
		// Stored and link settings stay apart (#131 review): only the saved ones are stored.
		expect(source).toContain('...effectivePrefs(savedPrefs, prefOverrides)');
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
});

describe('engine sound (#92)', () => {
	it('starts and mutes with the music, and follows the thrust the plumes are drawn from', () => {
		expect(source).toContain('sfx: engineSound');
		const loop = source.slice(source.indexOf('const thrust ='));
		expect(loop.slice(0, loop.indexOf('game.render('))).toContain(
			'engineSound.update(thrust, dt);'
		);
	});
});

describe('the cel-cockpit HUD (Decisions/0011)', () => {
	it('draws the speed as segment numerals that follow the text main.ts writes', () => {
		expect(source).toContain('mountSegments(speed);');
		expect(source).toContain('show(speed, ');
	});
});

describe('the settings menu pause (#128)', () => {
	it('feeds the sim no time and reads no flight input while paused', () => {
		expect(source).toContain(
			'frameDelta(engine.getDeltaTime(), { paused, discard: discardDelta })'
		);
		expect(source).toContain('if (!paused) input.pollFrame();');
		expect(source).toMatch(/onOpen\(\) \{\s*paused = true;/);
		expect(source).toMatch(/onClose\(\) \{\s*paused = false;/);
	});
	it('asks menuMayOpen, with the intro phase and the end of the run', () => {
		expect(source).toContain(
			"canOpen: (via) => menuMayOpen(document.body.dataset['intro'], mission.phase === 'ended', via)"
		);
	});
	it('keeps the replay away from a press meant for the menu', () => {
		expect(source).toContain('!menu.open && mission.phase');
		expect(source).toContain('padRestart && !paused');
	});
});
