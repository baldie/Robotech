import { describe, expect, it } from 'vitest';
import { chaseCamera } from '../camera/chase';
import { defaultGrazeTuning } from '../collision/graze';
import { sdf1Proxies } from '../collision/sdf1';
import { rotateVector, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { shipLength } from '../sdf1';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import {
	PROMETHEUS_DECK,
	catapultX,
	handingOver,
	handoverThrottle,
	createIntro,
	defaultIntroTuning,
	introCamera,
	SKIP_INTRO_KEY,
	consumeSkipIntroOnce,
	introEnabled,
	markSkipIntroOnce,
	skipIntroOnce,
	withSkipIntro,
	pickIntroTuning,
	releaseX,
	stepIntro,
	type IntroState,
	type IntroTuning
} from './launch';

const tuning = defaultIntroTuning;
/** The live graze radius the launch releases the craft clear of. */
const R = defaultGrazeTuning.radius;

function run(state: IntroState, steps: number, launch = false) {
	for (let i = 0; i < steps; i++) state = stepIntro(state, STEP_MS, launch, tuning, R);
	return state;
}

/** Steps until the phase changes, with a ceiling so a broken machine fails rather than hangs. */
function until(state: IntroState, phase: IntroState['phase']) {
	const states: IntroState[] = [];
	for (let i = 0; i < 60 * 60 && state.phase !== phase; i++) {
		state = stepIntro(state, STEP_MS, false, tuning, R);
		states.push(state);
	}
	return { state, states };
}

/** Distance from a point to the nearest SDF-1 collision proxy (all axis-aligned). */
function clearance(p: Vec3) {
	return Math.min(
		...sdf1Proxies.map((b) => {
			const d = (['x', 'y', 'z'] as const).map((axis) =>
				Math.max(0, Math.abs(p[axis] - b.center[axis]) - b.half[axis])
			);
			return Math.hypot(d[0]!, d[1]!, d[2]!);
		})
	);
}

const near = (a: Vec3, b: Vec3, eps = 1e-6) =>
	Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;

describe('the launch intro (beats 1-3)', () => {
	it('opens on the title, the craft parked at the catapult, stationary', () => {
		const intro = createIntro();
		expect(intro.phase).toBe('title');
		expect(intro.craft.speed).toBe(0);
		expect(intro.craft.position.x).toBe(catapultX(tuning));
	});

	it('parks the craft on the Prometheus: over carrier 1011, the +Z arm, just above its deck', () => {
		const { position, orientation } = createIntro().craft;
		// The 1011 deck proxy in sdf1.ts, canon size: x -395..-47, y -202..-118,
		// z 114..245, the island at x -360..-290. All of it scales with the ship.
		expect(position.x).toBeGreaterThan(shipLength(-290)); // ahead of the island
		expect(position.x).toBeLessThan(shipLength(-47));
		expect(position.z).toBeGreaterThan(shipLength(120));
		expect(position.z).toBeLessThan(shipLength(220));
		// On its gear: the craft is its own size, whatever the ship's scale.
		expect(position.y).toBeGreaterThan(shipLength(-118));
		expect(position.y).toBeLessThan(shipLength(-118) + 8);
		// Nose toward the bow (+X), wings level.
		const nose = rotateVector(orientation, { x: 0, y: 0, z: 1 });
		const up = rotateVector(orientation, { x: 0, y: 1, z: 0 });
		expect(near(nose, { x: 1, y: 0, z: 0 })).toBe(true);
		expect(near(up, { x: 0, y: 1, z: 0 })).toBe(true);
	});

	it('parks well back from the bow, with a real takeoff run ahead of it (#93)', () => {
		const { position } = createIntro().craft;
		// Further back since David's word on #2440 (#2457): most of the level deck lies ahead of it.
		expect(PROMETHEUS_DECK.bowX - position.x).toBeGreaterThanOrEqual(700);
		expect(PROMETHEUS_DECK.deckEndX - position.x).toBeGreaterThan(
			(PROMETHEUS_DECK.deckEndX - PROMETHEUS_DECK.islandX) / 2
		);
	});

	it('waits on the title for as long as it takes, then the launch press goes to the deck', () => {
		const waited = run(createIntro(), 60 * 120);
		expect(waited.phase).toBe('title');
		const pressed = stepIntro(waited, STEP_MS, true, tuning, R);
		expect(pressed.phase).toBe('deck');
		expect(pressed.phaseMs).toBe(0);
	});

	it('holds the deck shot for deckSeconds with no input and the craft still', () => {
		const deck = createIntro('deck');
		expect(deck.phase).toBe('deck');
		const { state, states } = until(deck, 'launch');
		expect(states.length * STEP_MS).toBeCloseTo(tuning.deckSeconds * 1000, -2);
		for (const s of states.slice(0, -1)) expect(s.craft).toEqual(deck.craft);
		expect(state.phase).toBe('launch');
	});

	it('ignores the launch press once past the title', () => {
		const deck = createIntro('deck');
		expect(run(deck, 10, true)).toEqual(run(deck, 10, false));
	});

	it('throws the craft down the deck, accelerating, and hands over the instant it clears the bow', () => {
		const { state: launch } = until(createIntro('deck'), 'launch');
		const { state: flight, states } = until(launch, 'flight');
		expect(flight.phase).toBe('flight');
		for (let i = 1; i < states.length; i++) {
			expect(states[i]!.craft.position.x).toBeGreaterThan(states[i - 1]!.craft.position.x);
			expect(states[i]!.craft.speed).toBeGreaterThan(states[i - 1]!.craft.speed);
			expect(states[i]!.craft.position.y).toBe(launch.craft.position.y);
			expect(states[i]!.craft.position.z).toBe(launch.craft.position.z);
		}
		// Off the deck, not far beyond it: the step that clears is the step that hands over.
		const x = flight.craft.position.x;
		const prior = states[states.length - 2]!.craft.position.x;
		const release = releaseX(defaultGrazeTuning.radius);
		expect(x).toBeGreaterThanOrEqual(release);
		expect(prior).toBeLessThan(release);
		// A takeoff run down the deck (#93: it started next to the edge), but not
		// so long that the first ten seconds drag.
		const seconds = states.length * (STEP_MS / 1000);
		expect(seconds).toBeGreaterThan(3.5);
		expect(seconds).toBeLessThan(8);
		expect(flight.craft.speed).toBeCloseTo(tuning.launchSpeed, -1);
	});

	it('throws harder than the old constant pull: a faster stroke, front-loaded (#168)', () => {
		const stroke = (t: IntroTuning) => {
			let state = createIntro('deck', t);
			const speeds: number[] = [];
			for (let i = 0; i < 60 * 60 && state.phase !== 'flight'; i++) {
				state = stepIntro(state, STEP_MS, false, t, R);
				if (state.phase === 'launch' || state.phase === 'flight') speeds.push(state.craft.speed);
			}
			return { seconds: (speeds.length - 1) * (STEP_MS / 1000), speeds, end: state };
		};
		const now = stroke(tuning);
		const before = stroke({ ...tuning, stroke: 1, launchSpeed: 120 });
		// The old pull down today's 800 m run: far too long.
		expect(before.seconds).toBeGreaterThan(13);
		// Now about 5.5 s (#2457; 4.2 s when the run was 350 m), over twice the deck.
		expect(now.seconds).toBeGreaterThan(5);
		expect(now.seconds).toBeLessThan(6);
		expect(now.end.craft.speed).toBeCloseTo(tuning.launchSpeed, -1);
		expect(now.end.craft.position.x).toBeGreaterThanOrEqual(releaseX(R));
		// The kick: half launch speed inside the first second.
		expect(now.speeds[60]!).toBeGreaterThan(tuning.launchSpeed / 2);
		expect(before.speeds[60]!).toBeLessThan(tuning.launchSpeed / 4);
		// Hardest at the kick, easing off, still pulling at release.
		const accel = now.speeds.slice(1).map((v, i) => v - now.speeds[i]!);
		expect(accel[0]!).toBeGreaterThan(accel[60]!);
		expect(accel[60]!).toBeGreaterThan(accel[accel.length - 3]!);
		expect(accel[accel.length - 3]!).toBeGreaterThan(0);
	});

	it('releases the craft clear of the hull, so the first free-flight step is not a graze', () => {
		const { state } = until(createIntro('deck'), 'flight');
		expect(clearance(state.craft.position)).toBeGreaterThan(defaultGrazeTuning.radius);
	});

	it('releases clear of the hull at any graze radius, so raising it cannot scrape the deck', () => {
		for (const radius of [defaultGrazeTuning.radius, 12, 30, 80]) {
			let state = until(createIntro('deck'), 'launch').state;
			for (let i = 0; i < 60 * 60 && state.phase !== 'flight'; i++) {
				state = stepIntro(state, STEP_MS, false, tuning, radius);
			}
			expect(state.phase).toBe('flight');
			expect(clearance(state.craft.position)).toBeGreaterThan(radius);
		}
	});

	it('fixes the release point when the stroke starts, so a radius change mid-throw cannot jump it (#89)', () => {
		let steady = until(createIntro('deck'), 'launch').state;
		let tuned = steady;
		for (let i = 0; i < 60 * 60 && steady.phase !== 'flight'; i++) {
			steady = stepIntro(steady, STEP_MS, false, tuning, R);
			// The dev panel raises the graze radius a few steps into the stroke.
			tuned = stepIntro(tuned, STEP_MS, false, tuning, i < 10 ? defaultGrazeTuning.radius : 80);
			expect(tuned.craft).toEqual(steady.craft);
			expect(tuned.phase).toBe(steady.phase);
		}
		expect(steady.phase).toBe('flight');
	});

	it('is deterministic on fixed steps', () => {
		const a = until(createIntro('deck'), 'flight').states;
		const b = until(createIntro('deck'), 'flight').states;
		expect(a).toEqual(b);
	});
});

describe('the handover to the player off the bow (#2457)', () => {
	/** Speeds step by step from the bow, the player holding `throttle`. */
	const speeds = (throttle: number, t: IntroTuning = tuning) => {
		const fly = createArcadeModel(defaultTuning);
		let intro = until(createIntro('deck'), 'flight').state;
		let craft = intro.craft;
		const out = [craft.speed];
		for (let i = 0; i < 60 * 6; i++) {
			const eased = handingOver(intro, t)
				? handoverThrottle(intro, throttle, t, defaultTuning)
				: throttle;
			intro = stepIntro(intro, STEP_MS, false, t, R);
			craft = fly(craft, { pitch: 0, yaw: 0, roll: 0, throttle: eased, boost: false }, STEP_MS);
			out.push(craft.speed);
		}
		return out;
	};
	const hardest = (v: readonly number[]) =>
		Math.max(...v.slice(1).map((x, i) => (v[i]! - x) / (STEP_MS / 1000)));

	it('comes down to the cruise without a visible brake', () => {
		const eased = speeds(0.5);
		expect(eased.at(-1)).toBeCloseTo(120, 0);
		// Nothing at the bow itself, and never a hard pull: with no easing it is over 350 m/s^2.
		expect(eased[0]! - eased[6]!).toBeLessThan(1);
		expect(hardest(eased)).toBeLessThan(40);
		expect(hardest(speeds(0.5, { ...tuning, handoverSeconds: 0 }))).toBeGreaterThan(300);
	});

	it('keeps the speed for a player already at full throttle', () => {
		for (const v of speeds(1)) expect(v).toBeGreaterThan(195);
	});

	it('is over after handoverSeconds, and never on the deck', () => {
		const flight = until(createIntro('deck'), 'flight').state;
		expect(handingOver(flight, tuning)).toBe(true);
		expect(handingOver({ ...flight, phaseMs: tuning.handoverSeconds * 1000 }, tuning)).toBe(false);
		expect(handingOver(createIntro('deck'), tuning)).toBe(false);
		expect(handingOver(null, null)).toBe(false);
	});
});

describe('the intro camera', () => {
	it('holds the opening deck shot on the title', () => {
		const title = createIntro();
		const deck = createIntro('deck');
		expect(introCamera(title)).toEqual(introCamera(deck));
	});

	it('opens ahead of the craft and ends the deck beat exactly where the chase camera sits', () => {
		const deck = createIntro('deck');
		const opening = introCamera(deck)!;
		expect(opening.eye.x).toBeGreaterThan(deck.craft.position.x); // in front, looking back
		const last = until(deck, 'launch').states.at(-2)!;
		const end = introCamera(last)!;
		const chase = chaseCamera(last.craft, null, 0, 0.12);
		expect(near(end.eye, chase.eye, 0.05)).toBe(true);
		expect(near(end.target, chase.target, 0.05)).toBe(true);
		expect(near(end.up, chase.up, 1e-6)).toBe(true);
	});

	it('stays above the deck through the whole move', () => {
		for (const s of until(createIntro('deck'), 'launch').states) {
			const view = introCamera(s);
			if (view) expect(view.eye.y).toBeGreaterThan(PROMETHEUS_DECK.top + 1);
		}
	});

	it('hands the camera to the chase camera for the throw', () => {
		const { state } = until(createIntro('deck'), 'launch');
		expect(introCamera(state)).toBeNull();
		expect(introCamera(until(state, 'flight').state)).toBeNull();
	});
});

describe('the takeoff run', () => {
	it('defaults to the tuned run, and ?run= sets it in metres from the bow', () => {
		expect(pickIntroTuning('')).toEqual(defaultIntroTuning);
		expect(pickIntroTuning('?run=600').takeoffRun).toBe(600);
		expect(pickIntroTuning('?run=nonsense')).toEqual(defaultIntroTuning);
		expect(pickIntroTuning('?run=600&stroke=1')).toEqual({
			...defaultIntroTuning,
			takeoffRun: 600,
			stroke: 1
		});
		expect(catapultX(pickIntroTuning('?run=600'))).toBe(PROMETHEUS_DECK.bowX - 600);
	});

	it('keeps the start on the deck, ahead of the island and short of the bow', () => {
		for (const run of [-50, 0, 10, 1e6]) {
			const x = catapultX({ ...tuning, takeoffRun: run });
			expect(x).toBeGreaterThan(PROMETHEUS_DECK.islandX);
			expect(x).toBeLessThan(PROMETHEUS_DECK.bowX - 40);
		}
	});

	it('throws the craft from wherever ?run= parks it, through the same release', () => {
		const long = pickIntroTuning('?run=900');
		let state = createIntro('deck', long);
		expect(state.craft.position.x).toBe(PROMETHEUS_DECK.bowX - 900);
		for (let i = 0; i < 60 * 60 && state.phase !== 'flight'; i++) {
			state = stepIntro(state, STEP_MS, false, long, R);
		}
		expect(state.phase).toBe('flight');
		expect(state.craft.position.x).toBeGreaterThanOrEqual(releaseX(defaultGrazeTuning.radius));
		expect(state.craft.speed).toBeCloseTo(long.launchSpeed, -1);
	});
});

describe('the takeoff run, edge cases (#125 review)', () => {
	it('falls back to the default run for an empty or blank ?run=', () => {
		for (const search of ['?run=', '?run=%20%20', '?run']) {
			expect(pickIntroTuning(search)).toEqual(defaultIntroTuning);
		}
	});

	it('keeps the camera out of the island however long the run, through the deck move and the throw', () => {
		const longest = pickIntroTuning('?run=100000');
		let state = createIntro('deck', longest);
		for (let i = 0; i < 60 * 60 && state.phase !== 'flight'; i++) {
			const view = introCamera(state, longest) ?? chaseCamera(state.craft, null, 0, 0.12);
			expect(view.eye.x).toBeGreaterThan(PROMETHEUS_DECK.islandX + 5);
			state = stepIntro(state, STEP_MS, false, longest, R);
		}
		expect(state.phase).toBe('flight');
	});
});

describe('?stroke= (#168)', () => {
	it('sets the stroke curve; 1 is the old constant pull', () => {
		expect(pickIntroTuning('?stroke=1').stroke).toBe(1);
		expect(pickIntroTuning('?stroke=0.6').stroke).toBe(0.6);
	});

	it('ignores a curve that would not reach the bow, or is not a number', () => {
		for (const search of ['?stroke=', '?stroke=0', '?stroke=-1', '?stroke=abc', '?stroke=9']) {
			expect(pickIntroTuning(search).stroke).toBe(defaultIntroTuning.stroke);
		}
	});
});

describe('introEnabled', () => {
	it('opens with the intro by default (#65, verdict A)', () => {
		expect(introEnabled('')).toBe(true);
		expect(introEnabled('?touch=tilt')).toBe(true);
		expect(introEnabled('?intro=1')).toBe(true);
	});

	it('skips straight to free flight with ?intro=0, the fast debug path', () => {
		expect(introEnabled('?intro=0')).toBe(false);
		expect(introEnabled('?stars=dense&intro=0')).toBe(false);
		expect(introEnabled('?intro=off')).toBe(false);
	});

	it('has no intro in the city biome (#216): the fighter starts inside', () => {
		expect(introEnabled('?biome=city')).toBe(false);
		expect(introEnabled('?biome=City&intro=1')).toBe(false);
		expect(introEnabled('?biome=space')).toBe(true);
	});

	it('has none in the Earth town either (#2889): the pilot starts in its street', () => {
		expect(introEnabled('?biome=earth')).toBe(false);
	});
});

describe('the skip-once flag (#290)', () => {
	const memory = () => {
		const data = new Map<string, string>();
		return {
			getItem: (k: string) => data.get(k) ?? null,
			setItem: (k: string, v: string) => void data.set(k, v),
			removeItem: (k: string) => void data.delete(k),
			data
		};
	};
	const blocked = {
		getItem: () => {
			throw new Error('SecurityError');
		},
		setItem: () => {
			throw new Error('SecurityError');
		},
		removeItem: () => {
			throw new Error('SecurityError');
		}
	};

	it('is consumed once: the next plain boot shows the title', () => {
		const store = memory();
		markSkipIntroOnce(store);
		expect(store.data.get(SKIP_INTRO_KEY)).toBe('1');
		expect(skipIntroOnce(store)).toBe(true);
		expect(consumeSkipIntroOnce(store)).toBe(true);
		expect(consumeSkipIntroOnce(store)).toBe(false);
	});

	it('is not set on a first visit', () => {
		expect(consumeSkipIntroOnce(memory())).toBe(false);
		expect(consumeSkipIntroOnce(null)).toBe(false);
	});

	it('falls back to the title when storage is blocked', () => {
		expect(() => markSkipIntroOnce(blocked)).not.toThrow();
		expect(skipIntroOnce(blocked)).toBe(false);
		expect(consumeSkipIntroOnce(blocked)).toBe(false);
		expect(() => markSkipIntroOnce(null)).not.toThrow();
	});

	it('reads as ?intro=0 once consumed, and leaves the link alone otherwise', () => {
		expect(introEnabled(withSkipIntro('', true))).toBe(false);
		expect(withSkipIntro('?stars=dense', true)).toBe('?stars=dense&intro=0');
		expect(withSkipIntro('?intro=1', true)).toBe('?intro=1');
		expect(withSkipIntro('?stars=dense', false)).toBe('?stars=dense');
		expect(introEnabled(withSkipIntro('', false))).toBe(true);
	});
});
