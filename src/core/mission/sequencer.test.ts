import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { add, cross, dot, rotateVector, scale, sub, type Quat, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { shipLength, shipPoint, SPAWN_POSITION } from '../sdf1';
import { NEW_SDF1_LAYOUT, OLD_SDF1_LAYOUT, crossedPortal } from './breach';
import {
	CONTACT_MS,
	createMission,
	dashRoute,
	defaultMissionTuning,
	endingVisual,
	intruderRoute,
	lookRotation,
	pickMissionStart,
	stepMission,
	type MissionState,
	type MissionTuning,
	type PlayerPose
} from './sequencer';
import { defaultIntruderAi, outsideHull, type IntruderAi } from './tactics';

// The standard ship's (#589); the old one's own run is at the end.
const {
	breach: SDF1_BREACH,
	hull: SDF1_HULL,
	wayIn: SDF1_WAY_IN,
	wayInLength: SDF1_WAY_IN_LENGTH
} = NEW_SDF1_LAYOUT;

const level: Quat = { x: 0, y: 0, z: 0, w: 1 };
const spawn: PlayerPose = { position: SPAWN_POSITION, orientation: level };
const { min: lo, max: hi } = SDF1_HULL;
/** Inside the hull's bounding box, grown by `pad`. */
const inside = (p: Vec3, pad = 0) =>
	p.x > lo.x - pad &&
	p.x < hi.x + pad &&
	p.y > lo.y - pad &&
	p.y < hi.y + pad &&
	p.z > lo.z - pad &&
	p.z < hi.z + pad;
/** The sequencer's HULL_PAD: 60 m at canon size. */
const PAD = shipLength(60);
const tuning: MissionTuning = { ...defaultMissionTuning, freeFlightSeconds: 2 };

function distance(a: Vec3, b: Vec3) {
	return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function run(state: MissionState, player: PlayerPose, steps: number, t = tuning) {
	for (let i = 0; i < steps; i++) state = stepMission(state, player, STEP_MS, t);
	return state;
}

/** Steps until the phase changes, with a ceiling so a broken machine fails rather than hangs. */
function untilPhase(state: MissionState, player: () => PlayerPose, phase: MissionState['phase']) {
	for (let i = 0; i < 60 * 600 && state.phase !== phase; i++) {
		state = stepMission(state, player(), STEP_MS, tuning);
	}
	return state;
}

/**
 * A stand-in pilot: holds station a fixed distance behind the intruder along
 * its route, then flies straight through the breach once it has gone in.
 */
function chaseToTheEnd(
	start: MissionState,
	ai: IntruderAi | null = null,
	aim: (i: number, toward: Quat) => Quat = () => level,
	foe = 1,
	/** The step at which the first damaging hit lands (#390). */
	woundedAt = Infinity
): { states: MissionState[]; final: MissionState } {
	let state = start;
	let pose = spawn;
	const states: MissionState[] = [];
	const { center, normal } = start.ship.breach;
	for (let i = 0; i < 60 * 600 && state.phase !== 'ended'; i++) {
		const entered = state.phase === 'entry';
		if (state.intruder && !entered) {
			const p = state.intruder.position;
			const toward = {
				x: pose.position.x - p.x,
				y: pose.position.y - p.y,
				z: pose.position.z - p.z
			};
			const d = Math.hypot(toward.x, toward.y, toward.z) || 1;
			const keep = Math.min(d, 150);
			pose = {
				position: {
					x: p.x + (toward.x / d) * keep,
					y: p.y + (toward.y / d) * keep,
					z: p.z + (toward.z / d) * keep
				},
				orientation: aim(i, lookRotation({ x: -toward.x / d, y: -toward.y / d, z: -toward.z / d }))
			};
		} else if (entered) {
			// Line up 100 m out on the breach axis, then close at 3 m per step.
			const out = Math.max(-20, dot(sub(pose.position, center), normal) - 3);
			pose = {
				position: add(center, scale(normal, Math.min(out, 100))),
				orientation: level
			};
		}
		state = stepMission(state, pose, STEP_MS, tuning, ai, foe, i >= woundedAt);
		states.push(state);
	}
	return { states, final: state };
}

/**
 * A chase run once and read by every test that needs that same run (#472): a
 * run is a few hundred milliseconds, and the file ran the same ones over and
 * over. The tests that hold a run deterministic still make a fresh second one.
 */
function once<T>(make: () => T): () => T {
	let made: { value: T } | null = null;
	return () => (made ??= { value: make() }).value;
}
/**
 * `toEqual` on two runs' states, with a fast path: vitest's deep equality takes
 * seconds over a whole run (#472). Strictly equal runs are equal to `toEqual`
 * too; anything else goes to `toEqual`, which decides and prints the diff.
 */
function expectSameRun(actual: readonly MissionState[], expected: readonly MissionState[]) {
	if (!isDeepStrictEqual(actual, expected)) expect(actual).toEqual(expected);
}
/** A pilot who keeps the intruder in their sights, then looks away for a while, by turns. */
const fickle = (i: number, toward: Quat) => (Math.floor(i / 300) % 2 === 0 ? toward : level);
const plainRun = once(() => chaseToTheEnd(createMission()));
const tacticalRun = once(() => chaseToTheEnd(createMission(), defaultIntruderAi, fickle));

describe('the mission sequencer', () => {
	it('starts in free flight with no intruder', () => {
		const state = createMission();
		expect(state.phase).toBe('free-flight');
		expect(state.intruder).toBeNull();
	});

	it('holds free flight for the tuned duration, then makes contact', () => {
		const steps = Math.round((tuning.freeFlightSeconds * 1000) / STEP_MS);
		const before = run(createMission(), spawn, steps - 1);
		expect(before.phase).toBe('free-flight');
		const after = run(before, spawn, 1);
		expect(after.phase).toBe('contact');
		expect(after.intruder).not.toBeNull();
	});

	it('brings the intruder in ahead of the player, inside its view', () => {
		const contact = untilPhase(createMission(), () => spawn, 'contact');
		const p = contact.intruder!.position;
		// Spawn faces +Z: ahead means larger z, and within a ~45° cone.
		const ahead = p.z - spawn.position.z;
		expect(ahead).toBeGreaterThan(200);
		expect(Math.abs(p.x - spawn.position.x)).toBeLessThan(ahead);
	});

	it('crosses the view from one side to the other during contact', () => {
		const contact = untilPhase(createMission(), () => spawn, 'contact');
		const startX = contact.intruder!.position.x;
		const later = run(contact, spawn, Math.round(CONTACT_MS / STEP_MS) - 1);
		expect(later.phase).toBe('contact');
		expect(Math.sign(later.intruder!.position.x - spawn.position.x)).not.toBe(
			Math.sign(startX - spawn.position.x)
		);
	});

	it('moves on to the chase after contact', () => {
		const contact = untilPhase(createMission(), () => spawn, 'contact');
		const chase = run(contact, spawn, Math.round(CONTACT_MS / STEP_MS));
		expect(chase.phase).toBe('chase');
	});

	it('waits for a player who has fallen behind', () => {
		const chase = untilPhase(createMission(), () => spawn, 'chase');
		const far: PlayerPose = {
			position: { ...SPAWN_POSITION, y: SPAWN_POSITION.y + 5000 },
			orientation: level
		};
		const a = run(chase, far, 1);
		const b = run(a, far, 120);
		expect(b.phase).toBe('chase');
		expect(b.travelled).toBe(a.travelled);
		expect(b.intruder!.position).toEqual(a.intruder!.position);
	});

	it('runs at its tuned speed for a player who keeps up', () => {
		const chase = untilPhase(createMission(), () => spawn, 'chase');
		const near: PlayerPose = { position: chase.intruder!.position, orientation: level };
		const next = stepMission(chase, near, STEP_MS, tuning);
		expect(next.travelled - chase.travelled).toBeCloseTo(
			(tuning.intruderSpeed * STEP_MS) / 1000,
			6
		);
	});

	it('ignores the breach until the intruder has gone through it', () => {
		const chase = untilPhase(createMission(), () => spawn, 'chase');
		const { center, normal } = SDF1_BREACH;
		const outside: PlayerPose = {
			position: add(center, scale(normal, 5)),
			orientation: level
		};
		const inside: PlayerPose = {
			position: add(center, scale(normal, -5)),
			orientation: level
		};
		const a = stepMission(chase, outside, STEP_MS, tuning);
		const b = stepMission(a, inside, STEP_MS, tuning);
		expect(b.phase).toBe('chase');
	});

	it('enters the breach ahead of the player and ends when the player follows', () => {
		const { states, final } = plainRun();
		expect(final.phase).toBe('ended');
		const entered = states.findIndex((s) => s.phase === 'entry');
		const ended = states.findIndex((s) => s.phase === 'ended');
		expect(entered).toBeGreaterThan(-1);
		expect(ended).toBeGreaterThan(entered);
		// The intruder reached the breach: it is at the portal when it goes in.
		expect(distance(states[entered]!.intruder!.position, SDF1_BREACH.center)).toBeLessThan(10);
	});

	it('hides the intruder once it is inside', () => {
		const { states } = plainRun();
		const entry = states.filter((s) => s.phase === 'entry');
		expect(entry.length).toBeGreaterThan(0);
		expect(entry.at(-1)!.intruder!.visible).toBe(false);
	});

	it('routes the intruder around the hull when contact happens behind the ship', () => {
		const behind: PlayerPose = {
			position: shipPoint({ x: -900, y: 0, z: -1200 }),
			orientation: level
		};
		const contact = untilPhase(createMission(), () => behind, 'contact');
		const path = contact.path!;
		// No sample of the route may pass through the hull's bounding box before
		// the way in's mouth (#391), the last point outside it.
		const mouth = path.knots[path.knots.length - SDF1_WAY_IN.length - 2]!;
		const inHull = path.samples.filter((p, i) => path.lengths[i]! < mouth && inside(p));
		expect(inHull).toHaveLength(0);
	});

	it('never spawns the intruder on top of a player admiring the hull (#64 review)', () => {
		const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
		// 5 m outside the padded bow face, looking straight at it.
		const close: PlayerPose = {
			position: { x: hi.x + PAD + 5, y: 0, z: 0 },
			orientation: lookRotation({ x: -1, y: 0, z: 0 })
		};
		const poses: PlayerPose[] = [close];
		// And a ring of poses just outside the padding, all facing the ship.
		for (let i = 0; i < 48; i++) {
			const a = (i / 48) * Math.PI * 2;
			const position = shipPoint({
				x: -350 + Math.cos(a) * 380,
				y: (i % 7) * 80 - 240,
				z: Math.sin(a) * 380
			});
			const centre = shipPoint({ x: -350, y: 0, z: 0 });
			poses.push({
				position,
				orientation: lookRotation({ x: centre.x - position.x, y: 0, z: -position.z })
			});
		}
		for (const pose of poses) {
			for (const p of intruderRoute(pose).slice(0, 2)) {
				expect(inside(p, PAD)).toBe(false);
				expect(dist(p, pose.position)).toBeGreaterThanOrEqual(200);
			}
		}
	});

	it('never brings the intruder in inside the hull, even facing it close in', () => {
		// 150 m outside the padded bow, looking straight at it: the usual 420
		// m-ahead offsets would put the intruder deep inside the ship.
		const facing: PlayerPose = {
			position: { x: hi.x + PAD + 150, y: 0, z: 0 },
			orientation: lookRotation({ x: -1, y: 0, z: 0 })
		};
		const [start, cross] = intruderRoute(facing);
		for (const p of [start!, cross!]) {
			expect(inside(p, PAD)).toBe(false);
			// Still ahead of the player, where contact can be seen.
			expect(p.x).toBeLessThan(facing.position.x);
		}
		const contact = untilPhase(createMission(), () => facing, 'contact');
		const path = contact.path!;
		const crossing = path.samples.filter((p, i) => path.lengths[i]! <= path.knots[1]! && inside(p));
		expect(crossing).toHaveLength(0);
	});

	it('is deterministic under fixed steps', () => {
		const a = plainRun();
		const b = chaseToTheEnd(createMission());
		expectSameRun(b.states, a.states);
	});

	it('restarts from scratch: a fresh mission replays the same run', () => {
		const first = plainRun();
		expect(first.final.phase).toBe('ended');
		const replay = createMission();
		expect(replay).toEqual(createMission());
		expect(replay.phase).toBe('free-flight');
		expect(replay.intruder).toBeNull();
		expectSameRun(chaseToTheEnd(replay).states, first.states);
	});

	it('stays ended once over', () => {
		const { final } = plainRun();
		const later = run(final, spawn, 600);
		expect(later.phase).toBe('ended');
		expect(later.phaseMs).toBeGreaterThan(final.phaseMs);
	});
});

describe('the portal', () => {
	const { center, normal } = SDF1_BREACH;
	// `dz` is across the opening, along cross(normal, up).
	const across = cross(normal, SDF1_BREACH.up);
	const at = (out: number, dy = 0, dz = 0) =>
		add(add(add(center, scale(normal, out)), { x: 0, y: dy, z: 0 }), scale(across, dz));

	it('triggers when crossed inward through the opening', () => {
		expect(crossedPortal(SDF1_BREACH, at(4), at(-4))).toBe(true);
	});

	it('does not trigger outward, beside the opening, or short of it', () => {
		expect(crossedPortal(SDF1_BREACH, at(-4), at(4))).toBe(false);
		expect(
			crossedPortal(
				SDF1_BREACH,
				at(4, 0, SDF1_BREACH.halfWidth + 30),
				at(-4, 0, SDF1_BREACH.halfWidth + 30)
			)
		).toBe(false);
		expect(crossedPortal(SDF1_BREACH, at(20), at(4))).toBe(false);
	});
});

describe('the ending', () => {
	it('flashes, then cuts to black, then offers a replay', () => {
		expect(endingVisual(0).flash).toBeGreaterThan(0.9);
		expect(endingVisual(0).black).toBe(0);
		expect(endingVisual(2000).flash).toBe(0);
		expect(endingVisual(2000).black).toBe(1);
		expect(endingVisual(0).prompt).toBe(false);
		expect(endingVisual(2000).prompt).toBe(true);
	});
});

describe('lookRotation', () => {
	it('turns +Z onto the direction of travel with +Y kept upward', () => {
		for (const f of [
			{ x: 0, y: 0, z: 1 },
			{ x: 0, y: 0, z: -1 },
			{ x: 1, y: 0, z: 0 },
			{ x: -0.6, y: 0.48, z: 0.64 },
			{ x: 0, y: 1, z: 0 }
		]) {
			const q = lookRotation(f);
			const forward = rotateVector(q, { x: 0, y: 0, z: 1 });
			expect(forward.x).toBeCloseTo(f.x, 6);
			expect(forward.y).toBeCloseTo(f.y, 6);
			expect(forward.z).toBeCloseTo(f.z, 6);
			expect(Math.hypot(q.x, q.y, q.z, q.w)).toBeCloseTo(1, 6);
			if (Math.abs(f.y) < 0.9) expect(rotateVector(q, { x: 0, y: 1, z: 0 }).y).toBeGreaterThan(0);
		}
	});
});

describe('?mission=entry', () => {
	it('is the only start it picks besides the default', () => {
		expect(pickMissionStart('')).toBe('free-flight');
		expect(pickMissionStart('?mission=chase')).toBe('free-flight');
		expect(pickMissionStart('?intro=0&mission=entry')).toBe('entry');
	});

	it('starts with the breach open and the intruder already gone in', () => {
		const state = createMission('entry');
		expect(state.phase).toBe('entry');
		expect(state.intruder?.visible).toBe(false);
		const next = stepMission(state, spawn, STEP_MS, tuning);
		expect(next.phase).toBe('entry');
		expect(next.intruder?.visible).toBe(false);
	});

	it('leaves the default start as it was', () => {
		expect(createMission('free-flight')).toEqual(createMission());
	});
});

describe('the tactical intruder (#192)', () => {
	const ai = defaultIntruderAi;

	it('is off unless asked for: the chase is as it was', () => {
		const { states } = plainRun();
		expect(states.every((s) => s.tactics === null)).toBe(true);
	});

	it('still ends the run: it reaches the breach and goes in at the portal', () => {
		const { states, final } = tacticalRun();
		expect(final.phase).toBe('ended');
		const entered = states.findIndex((s) => s.phase === 'entry');
		expect(entered).toBeGreaterThan(0);
		expect(distance(states[entered]!.intruder!.position, SDF1_BREACH.center)).toBeLessThan(10);
	});

	it('is deterministic under fixed steps', () => {
		const a = tacticalRun();
		const b = chaseToTheEnd(createMission(), ai, fickle);
		expectSameRun(b.states, a.states);
	});

	it('reads as a plan: it uses more than one move, and leaves its route to do it', () => {
		const { states } = tacticalRun();
		const actions = new Set(states.map((s) => s.tactics?.brain.action).filter(Boolean));
		expect(actions.size).toBeGreaterThanOrEqual(2);
		const off = Math.max(
			...states.map((s) =>
				s.tactics ? Math.hypot(s.tactics.offset.x, s.tactics.offset.y, s.tactics.offset.z) : 0
			)
		);
		expect(off).toBeGreaterThan(100);
	});

	it('never changes its engage move before it has held it for the hold time', () => {
		const { states } = tacticalRun();
		let held = 0;
		for (let i = 1; i < states.length; i++) {
			const a = states[i - 1]!.tactics?.brain;
			const b = states[i]!.tactics?.brain;
			if (!a || !b) continue;
			held += STEP_MS;
			if (a.mode === 'engage' && b.mode === 'engage' && a.action !== b.action) {
				expect(held).toBeGreaterThanOrEqual(ai.brain.holdMs - 1e-6);
			}
			if (a.action !== b.action || a.mode !== b.mode) held = 0;
		}
	});

	it('turns smoothly and never flies through the hull', () => {
		const { states } = tacticalRun();
		for (let i = 1; i < states.length; i++) {
			const s = states[i]!;
			if (s.phase !== 'chase') continue;
			const q = s.intruder!.orientation;
			expect(Math.hypot(q.x, q.y, q.z, q.w)).toBeCloseTo(1, 6);
			const p = s.intruder!.position;
			// Before its run-in it is clear of the hull's box.
			if (s.tactics && s.breachAt - s.travelled > ai.homeRun) {
				expect(outsideHull(SDF1_HULL, p, 0)).toEqual(p);
			}
			const before = states[i - 1]!.intruder!.orientation;
			const turn = Math.abs(q.x * before.x + q.y * before.y + q.z * before.z + q.w * before.w);
			// Less than about 6 degrees a step.
			expect(turn).toBeGreaterThan(Math.cos((3 * Math.PI) / 180));
		}
	});

	it("presses harder when the player's shield is low", () => {
		const attacking = (foe: number) => {
			const { states } = chaseToTheEnd(createMission(), ai, (_, toward) => toward, foe);
			const engaged = states.filter((s) => s.tactics?.brain.mode === 'engage');
			return engaged.filter((s) => s.tactics!.brain.action === 'attack').length / engaged.length;
		};
		expect(attacking(0.1)).toBeGreaterThan(attacking(1) + 0.3);
	});
});

describe('a wounded intruder breaks for the breach (#390)', () => {
	const ai = defaultIntruderAi;
	const norm = (v: Vec3) => Math.hypot(v.x, v.y, v.z);
	const baseline = tacticalRun();
	/** The chase step where it is furthest off its route, mid-flank: the worst place to be hit. */
	const offs = baseline.states.map((s) =>
		s.phase === 'chase' && s.tactics ? norm(s.tactics.offset) : 0
	);
	const flanking = offs.indexOf(Math.max(...offs));
	const woundedRun = once(() => chaseToTheEnd(createMission(), ai, fickle, 1, flanking));
	const woundedOffRun = once(() =>
		chaseToTheEnd(createMission(), { ...ai, woundedBreak: false }, fickle, 1, flanking)
	);
	const hitAt = new Map<number, ReturnType<typeof chaseToTheEnd>>();
	const hitAtRun = (at: number) => {
		if (!hitAt.has(at)) hitAt.set(at, chaseToTheEnd(createMission(), ai, fickle, 1, at));
		return hitAt.get(at)!;
	};

	it('has a mid-flank step to be hit on', () => {
		expect(offs[flanking]).toBeGreaterThan(100);
	});

	it('changes nothing before the hit', () => {
		const hit = woundedRun();
		expectSameRun(hit.states.slice(0, flanking), baseline.states.slice(0, flanking));
		expect(hit.states[flanking]).not.toEqual(baseline.states[flanking]);
	});

	it('flees on the very step of the hit, at the retreat pace or faster', () => {
		const hit = woundedRun();
		const at = hit.states[flanking]!;
		expect(at.tactics!.brain.mode).toBe('flee');
		expect(at.tactics!.brain.action).toBe('retreat');
		const stride = (defaultMissionTuning.intruderSpeed * STEP_MS) / 1000;
		const moved = at.travelled;
		expect(moved).toBeGreaterThanOrEqual(stride * ai.pace.retreat - 1e-9);
	});

	it('collapses its offset smoothly onto the route and never enters the hull', () => {
		const hit = woundedRun();
		const top = ai.lateralSpeed * ai.woundedLateral;
		for (let i = flanking + 1; i < hit.states.length; i++) {
			const a = hit.states[i - 1]!;
			const b = hit.states[i]!;
			if (b.phase !== 'chase' || !a.tactics || !b.tactics) continue;
			const d = norm({
				x: b.tactics.offset.x - a.tactics.offset.x,
				y: b.tactics.offset.y - a.tactics.offset.y,
				z: b.tactics.offset.z - a.tactics.offset.z
			});
			// No snap: the offset never moves faster than the lateral speed allows.
			expect(d).toBeLessThanOrEqual((top * STEP_MS) / 1000 + 1e-6);
			// Wherever it is, it keeps clear of the hull until it is on its run-in.
			if (b.breachAt - b.travelled > ai.homeRun) expect(inside(b.intruder!.position)).toBe(false);
		}
		const last = [...hit.states].reverse().find((s) => s.phase === 'chase')!;
		expect(norm(last.tactics!.offset)).toBeLessThan(1);
	});

	it('still crosses the breach portal and the mission reaches entry', () => {
		const hit = woundedRun();
		expect(hit.final.phase).toBe('ended');
		const entered = hit.states.findIndex((s) => s.phase === 'entry');
		expect(entered).toBeGreaterThan(flanking);
		expect(distance(hit.states[entered]!.intruder!.position, SDF1_BREACH.center)).toBeLessThan(10);
		// And sooner than the duel would have got there.
		expect(entered).toBeLessThan(baseline.states.findIndex((s) => s.phase === 'entry'));
	});

	it('runs for home even when the player has lost it', () => {
		const far = woundedRun();
		expect(
			far.states
				.slice(flanking)
				.filter((s) => s.phase === 'chase')
				.every((s) => s.tactics!.brain.mode === 'flee')
		).toBe(true);
	});

	it('is as it was with the kill switch (?wounded=off)', () => {
		const off = { ...ai, woundedBreak: false };
		const hit = woundedOffRun();
		const duel = chaseToTheEnd(createMission(), off, fickle);
		expectSameRun(hit.states, duel.states);
	});

	describe('the dash for the breach', () => {
		const chaseSteps = baseline.states.flatMap((s, i) => (s.phase === 'chase' ? [i] : []));
		const spots = [0, 0.25, 0.5, 0.75, 0.95].map(
			(f) => chaseSteps[Math.floor(f * (chaseSteps.length - 1))]!
		);

		it('takes 10 to 30 s from the hit to the intruder going in, from anywhere in the chase', () => {
			for (const at of spots) {
				const hit = hitAtRun(at);
				const entered = hit.states.findIndex((s) => s.phase === 'entry');
				expect(entered).toBeGreaterThan(at);
				const seconds = ((entered - at) * STEP_MS) / 1000;
				// The longest case goes the long way round the hull from the far side.
				expect(seconds).toBeLessThanOrEqual(30);
			}
		});

		it('never enters the hull box on the way, and never jumps', () => {
			for (const at of spots) {
				const hit = hitAtRun(at);
				const top = (defaultMissionTuning.intruderSpeed * STEP_MS * ai.dashMaxPace) / 1000;
				// The duel's own run-in can already have it inside the box: not the dash's doing.
				const clear = !inside(hit.states[at]!.intruder!.position);
				for (let i = at + 1; i < hit.states.length; i++) {
					const s = hit.states[i]!;
					if (s.phase !== 'chase' || !s.intruder) continue;
					// Until it reaches the way in's mouth (the way in itself is inside the box, #391).
					if (clear && s.breachAt - s.travelled > SDF1_WAY_IN_LENGTH * 1.05) {
						expect(inside(s.intruder.position)).toBe(false);
					}
					const before = hit.states[i - 1]!.intruder!.position;
					expect(distance(before, s.intruder.position)).toBeLessThanOrEqual(top + 1e-6);
				}
			}
		});

		it('is a route from where it is to the mouth of the way in, then down it and through (#391)', () => {
			const from = { x: SDF1_BREACH.center.x - 4000, y: 300, z: 3000 };
			const points = dashRoute(from);
			expect(points[0]).toEqual(from);
			const last = points.slice(-(SDF1_WAY_IN.length + 2));
			expect(last.slice(0, SDF1_WAY_IN.length)).toEqual(SDF1_WAY_IN);
			expect(last.at(-2)).toEqual(SDF1_BREACH.center);
		});

		it('carries on down the way in when it is hit already in it (#391)', () => {
			const { center: c, normal: n } = SDF1_BREACH;
			const from = add(SDF1_WAY_IN.at(-1)!, scale(n, -shipLength(10)));
			const points = dashRoute(from);
			expect(points[0]).toEqual(from);
			expect(points.slice(1)).toEqual([c, add(c, scale(n, -shipLength(60)))]);
		});
	});

	describe('the breach stays shut until it is torn open', () => {
		it('is plain hull before any hit, all through the contact and chase until the home run', () => {
			for (const s of baseline.states) {
				if (
					s.phase === 'contact' ||
					(s.phase === 'chase' && s.breachAt - s.travelled >= ai.homeRun)
				)
					expect(s.opened).toBe(false);
			}
			expect(createMission().opened).toBe(false);
			expect(createMission('entry').opened).toBe(true);
		});

		it('opens on the very step of the first hit, with the flee', () => {
			const hit = woundedRun();
			expect(hit.states[flanking - 1]!.opened).toBe(false);
			expect(hit.states[flanking]!.opened).toBe(true);
			expect(hit.states[flanking]!.tactics!.brain.mode).toBe('flee');
			expect(hit.states.slice(flanking).every((s) => s.opened)).toBe(true);
		});

		it('opens anyway at the home run when the player never hits it, and goes in as today', () => {
			const first = baseline.states.findIndex((s) => s.opened);
			const s = baseline.states[first]!;
			expect(s.phase).toBe('chase');
			expect(s.breachAt - s.travelled).toBeLessThan(ai.homeRun);
			expect(baseline.states[first - 1]!.opened).toBe(false);
			expect(baseline.final.phase).toBe('ended');
		});

		it('is as it was with the kill switch: no early opening, only at entry', () => {
			const off = woundedOffRun();
			const first = off.states.findIndex((s) => s.opened);
			expect(off.states[first]!.phase).toBe('entry');
		});

		it('ends the run if the player flies through the open hole ahead of the intruder', () => {
			const hit = woundedRun();
			const s = hit.states[flanking + 5]!;
			const { center, normal } = SDF1_BREACH;
			const before = { position: add(center, scale(normal, 20)), orientation: level };
			const after = { position: add(center, scale(normal, -20)), orientation: level };
			const primed = stepMission(s, before, STEP_MS, tuning, ai, 1, true);
			expect(stepMission(primed, after, STEP_MS, tuning, ai, 1, true).phase).toBe('ended');
		});
	});
});

describe('on the old SDF-1 (#589, Options > Experimental > Old SDF-1)', () => {
	const old = OLD_SDF1_LAYOUT;
	it.each([
		['the route', null],
		['the tactical intruder', defaultIntruderAi]
	] as const)('%s runs for the old breach and goes in there', (_, ai) => {
		const { states, final } = chaseToTheEnd(createMission('free-flight', old), ai, fickle);
		expect(final.phase).toBe('ended');
		const entered = states.findIndex((s) => s.phase === 'entry');
		expect(entered).toBeGreaterThan(-1);
		expect(distance(states[entered]!.intruder!.position, old.breach.center)).toBeLessThan(10);
		// Its way in is the old one's, down to the last point.
		const route = intruderRoute(spawn, old);
		expect(route.slice(-(old.wayIn.length + 2), -2)).toEqual(old.wayIn);
	});
});
