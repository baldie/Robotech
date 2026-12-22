/**
 * Another player's landing gear (#2501). Their own page works its gear out in
 * core (core/gear, `run.gear`); nothing of it crosses the wire, so this page's
 * copy used to fly with the wheels out, as the model is authored, and park with
 * the gear doors shut. End to end: a Fighter flown, landed, taxied, left parked
 * and flown off by core's own step on one side; its poses through the room; and
 * on the other side the model the page draws, its gear nodes where they show.
 */
import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGraze, defaultGrazeTuning } from '../../core/collision/graze';
import { FIGHTER_SHAPE } from '../../core/collision/fighterShape';
import { box } from '../../core/collision/proxy';
import { createArcadeModel } from '../../core/flight/arcade';
import { defaultGravity } from '../../core/flight/gravity';
import { defaultTuning } from '../../core/flight/model';
import { defaultGearTuning, GEAR_PARTS, gearPose, heightAbove } from '../../core/gear/gear';
import { defaultGuardianTuning, stepGuardian } from '../../core/guardian/guardian';
import type { InputIntent } from '../../core/input/intent';
import { levelAt } from '../../core/spare/takeoff';
import type { Vec3 } from '../../core/math';
import { defaultMissionTuning } from '../../core/mission/sequencer';
import { createHarness } from '../../core/net/mp/harness';
import { line, record } from '../../core/net/mp/script.checks';
import { seatPose } from '../../core/net/mp/seat';
import type { Pilot } from '../../core/onfoot/pilot';
import { createRun, stepRun, type Run, type RunRules } from '../../core/run';
import { createWaves, WAVES } from '../../core/waves/waves';
import { BATTLOID_CLIP } from '../transformMarks';
import { startMpTabs } from './tabs';

const TICK_MS = 1000 / 60;
/** The street, its top at y = 0: the same on both pages, as a room's city is. */
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 50000 });
const hull = createGraze([street], defaultGrazeTuning);
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: hull, open: hull },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	gravity: { ...defaultGravity },
	fighterShape: FIGHTER_SHAPE,
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	gear: { tuning: { ...defaultGearTuning }, ground: { sealed: [street], open: [street] } }
};
const height = (p: Vec3) => heightAbove([street], p);

/** The player's own gear nodes, as the low-power Veritech has them, and its clip holding the main doors. */
function veritech(scene: Scene): AssetContainer {
	const container = new AssetContainer(scene);
	const root = new TransformNode('__root__', scene);
	const nodes = GEAR_PARTS.map((name) => {
		const node = new TransformNode(name, scene);
		node.parent = root;
		return node;
	});
	const clip = new AnimationGroup(BATTLOID_CLIP, scene);
	for (const node of nodes.filter((n) => /^GearDoor\.Main/.test(n.name))) {
		node.rotationQuaternion = Quaternion.Identity();
		const turn = new Animation(
			'turn',
			'rotationQuaternion',
			60,
			Animation.ANIMATIONTYPE_QUATERNION
		);
		turn.setKeys([
			{ frame: 0, value: Quaternion.Identity() },
			{ frame: 100, value: Quaternion.RotationYawPitchRoll(0, 1, 0) }
		]);
		clip.addTargetedAnimation(turn, node);
	}
	container.transformNodes.push(root, ...nodes);
	container.animationGroups.push(clip);
	container.rootNodes.push(root);
	container.removeAllFromScene();
	return container;
}

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => veritech(scene)
}));

/** Just enough of an element for the tags. */
function element(): unknown {
	return {
		style: {},
		className: '',
		textContent: '',
		append() {},
		setAttribute() {},
		remove() {}
	};
}

let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
	const document = { createElement: element };
	vi.stubGlobal('document', document);
	vi.stubGlobal('addEventListener', () => {});
});
afterEach(() => {
	scene.dispose();
	vi.unstubAllGlobals();
});

/** What the player's hands do at `tick`. */
type Hands = (tick: number, run: Run) => Partial<InputIntent>;

/** One player flown by core from `from`; the other's page draws them. */
async function session(
	from: Partial<Run>,
	hands: Hands,
	out: (tick: number) => boolean = () => false,
	/** What befalls the run before its step at `tick`: a death, a victory, End run (#2564). */
	befalls: (tick: number, run: Run) => Run = (_, r) => r,
	law: RunRules = rules
) {
	let run: Run = { ...createRun(law, 'title'), ...from };
	/** The player's own run after each of their ticks. */
	const own: Run[] = [];
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 5,
		pipes: { delay: 30, jitter: 10 },
		script(player, tick) {
			if (player === 1) return { record: record(tick), pose: line(1, tick) };
			const intent = {
				pitch: 0,
				yaw: 0,
				roll: 0,
				throttle: 0.5,
				boost: false,
				...hands(tick, run)
			};
			run = stepRun(befalls(tick, run), { launch: () => false, intent: () => intent }, law).run;
			own.push(run);
			const p = run.craft.position;
			const foot = out(tick)
				? ({
						position: { x: p.x + 4, y: 0, z: p.z },
						facing: 0,
						grounded: true
					} as unknown as Pilot)
				: null;
			return { record: record(tick), pose: seatPose({ ...run, foot }, tick) };
		}
	});
	const body = { ...(element() as object), ownerDocument: document } as unknown as HTMLElement;
	const tabs = startMpTabs(scene, body, undefined, h.clients[1]!, null, 0, undefined, true);
	// The Veritech's model in.
	await new Promise((r) => setTimeout(r, 0));
	const project = () => ({ x: 0, y: 0, behind: true }) as never;
	let now = 0;
	/** Runs on to `seconds`, drawing at 60 frames a second. */
	const until = (seconds: number, frame: () => void = () => {}) => {
		while (now < seconds * 1000) {
			h.run(TICK_MS);
			now += TICK_MS;
			tabs.draw(now, project, { world: null, mine: null }, { x: 0, y: 0, z: 0 }, height);
			frame();
		}
	};
	const node = (part: string) =>
		scene.transformNodes.find((n) => n.name.endsWith(part) && n.isDescendantOf(craft()))!;
	const craft = () => scene.transformNodes.find((n) => n.name === 'mp-craft')!;
	return {
		until,
		own,
		drawnTick: () => Math.round(h.clients[1]!.remotes(now)[0]?.pose.tick ?? -1),
		/** The gear as drawn: legs shown, and how far each door has turned from shut (radians). */
		gear: () => ({
			legs: ['Gear.Nose', 'Gear.Main'].map((p) => node(p).isEnabled()),
			doors: GEAR_PARTS.filter((p) => p.startsWith('GearDoor.')).map((p) => {
				const q = node(p).rotationQuaternion ?? Quaternion.Identity();
				return 2 * Math.acos(Math.min(1, Math.abs(q.w)));
			})
		})
	};
}

const at = (y: number, speed: number): Partial<Run> => {
	const craft = { position: { x: 0, y, z: 0 }, orientation: levelAt(0), speed };
	return { craft, craftBefore: craft, gear: { down: false, extension: 0 } };
};
const down: Partial<Run> = { gear: { down: true, extension: 1 } };

const open = (doors: number[]) => doors.every((d) => Math.abs(d - Math.PI / 2) < 0.01);
const shut = (doors: number[]) => doors.every((d) => d < 0.01);

describe("another player's landing gear on this page's screen (#2501)", () => {
	it('flying: stowed, the doors shut', async () => {
		const s = await session(at(200, 140), () => ({ throttle: 0.7 }));
		s.until(3);
		expect(s.own.at(-1)!.gear).toEqual({ down: false, extension: 0 });
		const { legs, doors } = s.gear();
		expect(legs, 'legs drawn in flight').toEqual([false, false]);
		expect(shut(doors), `doors ${doors}`).toBe(true);
	});

	it('landed: down with every door open, rolling and stopped', async () => {
		const s = await session({ ...at(15, 60), ...down }, () => ({ throttle: 0 }));
		s.until(4);
		expect(s.own.at(-1)!.wheels, 'landed on its wheels').toBeTruthy();
		expect(s.gear().legs).toEqual([true, true]);
		expect(open(s.gear().doors), `rolling: doors ${s.gear().doors}`).toBe(true);
		s.until(14);
		expect(s.own.at(-1)!.craft.speed).toBe(0);
		expect(s.gear().legs).toEqual([true, true]);
		expect(open(s.gear().doors), `stopped: doors ${s.gear().doors}`).toBe(true);
	});

	it('left parked, the pilot out: down with every door open', async () => {
		const s = await session(
			{ ...at(15, 60), ...down },
			() => ({ throttle: 0 }),
			(t) => t > 660
		);
		s.until(14);
		expect(s.gear().legs).toEqual([true, true]);
		expect(open(s.gear().doors), `doors ${s.gear().doors}`).toBe(true);
	});

	it('keeps to what the player themselves sees: a landing, a taxi, a take-off', async () => {
		// Slowing over the street, down on the wheels, a taxi, then full throttle and up.
		const s = await session(at(38, 120), (tick) =>
			tick < 720 ? { throttle: 0.1 } : { throttle: 0.9, pitch: 0.3 }
		);
		let off = 0;
		const seen = new Set<string>();
		s.until(24, () => {
			const now = s.drawnTick();
			const run = s.own[now];
			if (!run || now < 5) return;
			const { legsShown } = gearPose(run.gear!.extension);
			seen.add(`${legsShown ? 'down' : 'up'}${run.wheels ? ' on wheels' : ''}`);
			if (s.gear().legs.some((l) => l !== legsShown)) off++;
		});
		expect([...seen], 'the flight covers it').toEqual(['up', 'down', 'down on wheels']);
		expect(s.own.at(-1)!.gear, 'and away again').toEqual({ down: false, extension: 0 });
		// The 20 Hz poses blur when a threshold is crossed by a few frames, never more.
		expect(off, 'frames whose legs differ from their own').toBeLessThan(12);
	});

	/** The run ended at tick 120, each way it freezes under the player (core/run `stepped`). */
	const waves = createWaves();
	const ends: Record<string, (run: Run) => Run> = {
		'being shot down': (run) => ({
			...run,
			death: {
				...run.death,
				mia: { atMs: run.clock, afoot: false, at: run.craft.position, from: null }
			}
		}),
		victory: (run) => ({ ...run, waves: { ...waves, phase: 'won', phaseMs: WAVES.victoryMs } }),
		'End run': (run) => ({ ...run, waves: { ...waves, quit: true } })
	};
	for (const [how, end] of Object.entries(ends))
		it(`frozen in the air by ${how}: stowed, the doors shut (#2564)`, async () => {
			const s = await session(
				at(200, 140),
				() => ({ throttle: 0.7 }),
				() => false,
				(tick, run) => (tick === 120 ? end(run) : run),
				{ ...rules, waves: WAVES }
			);
			s.until(5);
			const own = s.own.at(-1)!;
			expect(own.craft.position, 'the run holds still').toEqual(s.own.at(-60)!.craft.position);
			expect(own.gear, 'its own page').toEqual({ down: false, extension: 0 });
			const { legs, doors } = s.gear();
			expect(legs, 'legs drawn in the air').toEqual([false, false]);
			expect(shut(doors), `doors ${doors}`).toBe(true);
		});
});
