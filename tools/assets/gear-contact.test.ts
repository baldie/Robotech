/**
 * The landed Fighter's tyres rest on the pavement (#2487), and the parked one's
 * on the Prometheus's deck through the opening (#2500): the committed
 * models the game draws, put where the run puts a landed craft. Each tyre is
 * checked on its own (the nose wheel, each main wheel), with the pilot aboard
 * and once they have climbed out, on their own screen and on a room-mate's,
 * whose copy is posed from the poses the room passes on.
 */
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import draco3d from 'draco3dgltf';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { FIGHTER_SHAPE } from '../../src/core/collision/fighterShape';
import { createGraze, defaultGrazeTuning } from '../../src/core/collision/graze';
import { box, type Box } from '../../src/core/collision/proxy';
import { defaultShieldTuning } from '../../src/core/collision/shield';
import { CRAFTS, PLAYER_CRAFT } from '../../src/core/craft';
import { createArcadeModel } from '../../src/core/flight/arcade';
import { defaultGravity } from '../../src/core/flight/gravity';
import { defaultTuning } from '../../src/core/flight/model';
import { defaultGearTuning, gearPose } from '../../src/core/gear/gear';
import { defaultGuardianTuning, stepGuardian } from '../../src/core/guardian/guardian';
import { defaultIntroTuning, PROMETHEUS_DECK } from '../../src/core/intro/launch';
import { defaultMissionTuning } from '../../src/core/mission/sequencer';
import { createHarness } from '../../src/core/net/mp/harness';
import { line, record } from '../../src/core/net/mp/script.checks';
import { seatPose } from '../../src/core/net/mp/seat';
import * as onFoot from '../../src/core/onfoot';
import { createRun, stepRun, type Run, type RunRules } from '../../src/core/run';
import type { Vec3 } from '../../src/core/math';
import { rotateVector } from '../../src/core/math';
import { levelAt, TAKEOFF } from '../../src/core/spare/takeoff';
import { GAME_VARIANT, transformVariant } from '../../src/render/gameAssets';
import { CROUCH, crouchAngle, crouchedPose, noseLegLift } from '../../src/render/catapultCrouch';
import { createRemoteSeats, type CraftCopy } from '../../src/render/mp/remoteCraft';

const MODELS = resolve(
	fileURLToPath(import.meta.url),
	'../../../public/assets',
	CRAFTS[PLAYER_CRAFT].model
);
/** Every variant a page draws the Fighter from: space, the city, and a phone or a room-mate's copy. */
const VARIANTS = [GAME_VARIANT, transformVariant(false), transformVariant(true)];
const TYRES = ['nose', 'main left', 'main right'] as const;
type Tyre = (typeof TYRES)[number];
/** The most (m) a tyre may stand off the pavement or press into it: the three are 6 cm apart as modelled. */
const REST = 0.05;

/** Each tyre's lowest point under the craft's pivot (m), per variant, the gear as the game poses it when down. */
const lows = new Map<string, Record<Tyre, number>>();
/** And each tyre's lowest points, in the flight frame (nose +z): what can touch the deck as it tips (#2980). */
const treads = new Map<string, Record<Tyre, Vec3[]>>();
/** How far (m) up a tyre its `treads` go. */
const TREAD = 0.15;

beforeAll(async () => {
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const down = gearPose(1).turn;
	for (const variant of VARIANTS) {
		const low: Record<Tyre, number> = { nose: 0, 'main left': 0, 'main right': 0 };
		const points: Record<Tyre, Vec3[]> = { nose: [], 'main left': [], 'main right': [] };
		const doc = await io.read(join(MODELS, variant, 'scene.gltf'));
		const visit = (node: Node, leg: string | null) => {
			const name = node.getName();
			if (name === 'Gear.Nose' || name === 'Gear.Main') {
				leg = name;
				const q = down[name];
				node.setRotation([q.x, q.y, q.z, q.w]);
			}
			const m = node.getWorldMatrix();
			for (const p of (leg && node.getMesh()?.listPrimitives()) || []) {
				const at = p.getAttribute('POSITION')!;
				for (let i = 0; i < at.getCount(); i++) {
					const [x, y, z] = at.getElement(i, [0, 0, 0]) as [number, number, number];
					// The glTF's nose is -z and its up +y, so its -x is the craft's left.
					const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
					const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
					const tyre = leg === 'Gear.Nose' ? 'nose' : wx < 0 ? 'main left' : 'main right';
					low[tyre] = Math.min(low[tyre], wy);
					const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
					points[tyre].push({ x: wx, y: wy, z: -wz });
				}
			}
			for (const child of node.listChildren()) visit(child, leg);
		};
		for (const node of doc.getRoot().getDefaultScene()!.listChildren()) visit(node, null);
		lows.set(variant, low);
		for (const tyre of TYRES) points[tyre] = points[tyre].filter((p) => p.y < low[tyre] + TREAD);
		treads.set(variant, points);
	}
}, 60_000);

/** The pavement: its top at y = 0. */
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const hull = createGraze([street], defaultGrazeTuning);
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: hull, open: hull },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	shield: { ...defaultShieldTuning },
	gravity: { ...defaultGravity },
	fighterShape: FIGHTER_SHAPE,
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	gear: { tuning: { ...defaultGearTuning }, ground: { sealed: [street], open: [street] } },
	foot: {
		code: onFoot,
		tuning: { ...onFoot.PILOT },
		world: { near: () => [street] },
		facing: onFoot.USE_FACING
	}
};

/** Steps the run `seconds` on with the throttle shut, pressing Get out on the first step if asked. */
function wait(run: Run, seconds: number, exit = false): Run {
	for (let i = 0; i < seconds * 60; i++)
		run = stepRun(
			run,
			{
				launch: () => false,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
				exit: () => exit && i === 0
			},
			rules
		).run;
	return run;
}

/** Flown down onto the street, gear out, and stopped. */
function landed(): Run {
	const craft = { position: { x: 0, y: 15, z: 0 }, orientation: levelAt(0), speed: 60 };
	const run = wait(
		{
			...createRun(rules, 'title'),
			craft,
			craftBefore: craft,
			gear: { down: true, extension: 1 }
		},
		14
	);
	expect(run.wheels).toBeTruthy();
	expect(run.craft.speed).toBe(0);
	expect(run.gear).toEqual({ down: true, extension: 1 });
	return run;
}

/** The same Fighter, its pilot climbed out and standing by for two seconds. */
function left(): Run {
	const run = wait(landed(), 2, true);
	expect(run.foot).not.toBeNull();
	return run;
}

/** How high (m) a room-mate's page draws the Fighter of a player whose run is `run`. */
function drawnByRoomMate(run: Run): number {
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 3,
		pipes: { delay: 30, jitter: 10 },
		script: (player, tick) =>
			tick >= 60
				? null
				: {
						record: record(tick),
						pose:
							player === 0
								? seatPose({ craft: run.craft, foot: run.foot, mode: run.mode }, tick)
								: line(player, tick)
					}
	});
	h.run(2000);
	const scene = new Scene(new NullEngine());
	const crafts: TransformNode[] = [];
	const copy = (into: TransformNode[]) => (): CraftCopy => {
		const root = new TransformNode('copy', scene);
		into.push(root);
		return { root, meshes: [], form: () => {}, dispose: () => root.dispose() };
	};
	createRemoteSeats({ craft: copy(crafts), pilot: copy([]) }).update(h.clients[1]!.remotes(1900));
	expect(crafts).toHaveLength(1);
	return crafts[0]!.position.y;
}

describe.each(VARIANTS)("the landed Fighter's tyres on the pavement (#2487), %s", (variant) => {
	describe.each(TYRES)('%s', (tyre) => {
		const gap = (y: number) => Math.abs(y + lows.get(variant)![tyre]);

		it('rests on it with the pilot aboard', () => {
			expect(gap(landed().craft.position.y)).toBeLessThan(REST);
		});

		it('still rests on it once the pilot has climbed out', () => {
			expect(gap(left().craft.position.y)).toBeLessThan(REST);
		});
	});
});

describe("the same Fighter on a room-mate's screen (#2487)", () => {
	const low = (tyre: Tyre) => lows.get(transformVariant(true))![tyre];

	it.each(TYRES)('%s rests on the pavement with the pilot aboard', (tyre) => {
		expect(Math.abs(drawnByRoomMate(landed()) + low(tyre))).toBeLessThan(REST);
	});

	it.each(TYRES)('%s still rests on it once the pilot has climbed out', (tyre) => {
		expect(Math.abs(drawnByRoomMate(left()) + low(tyre))).toBeLessThan(REST);
	});
});

/**
 * The opening's run from the title through the launch press to the last step
 * over the level deck: every height (m) the pivot rides over the deck, per beat.
 */
function openingHeights(): Record<'title' | 'deck' | 'launch', number[]> {
	const opening: RunRules = { ...rules, intro: { ...defaultIntroTuning } };
	const heights = { title: [] as number[], deck: [] as number[], launch: [] as number[] };
	let run = createRun(opening, 'title');
	for (let i = 0; i < 60 * 30; i++) {
		const phase = run.intro!.phase;
		if (phase === 'flight' || run.craft.position.x > PROMETHEUS_DECK.deckEndX) break;
		heights[phase].push(run.craft.position.y - PROMETHEUS_DECK.top);
		run = stepRun(
			run,
			{
				launch: () => i === 30,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
			},
			opening
		).run;
	}
	return heights;
}

describe.each(VARIANTS)("the opening Fighter's tyres on the Prometheus's deck (#2500), %s", (v) => {
	describe.each(TYRES)('%s', (tyre) => {
		it.each(['title', 'deck', 'launch'] as const)('rests on it through the %s beat', (beat) => {
			const heights = openingHeights()[beat];
			expect(heights.length).toBeGreaterThan(20);
			const gaps = heights.map((y) => Math.abs(y + lows.get(v)![tyre]));
			expect(Math.max(...gaps)).toBeLessThan(REST);
		});
	});
});

/** Every angle (radians) the crouch is drawn at, from its start to level again, one a frame. */
const crouchAngles = (reducedMotion: boolean): number[] => {
	const deckMs = defaultIntroTuning.deckSeconds * 1000;
	const frames = Array.from({ length: 300 }, (_, i) => (i * 1000) / 60);
	return (['deck', 'launch'] as const).flatMap((phase) =>
		frames.map((ms) => crouchAngle(phase, ms, deckMs, reducedMotion))
	);
};

describe.each(VARIANTS)('the crouch before the catapult keeps them there (#2980), %s', (v) => {
	it.each(TYRES)('%s stays on the deck from the first dip to level again', (tyre) => {
		const angles = [...crouchAngles(false), ...crouchAngles(true)];
		expect(Math.max(...angles)).toBe(CROUCH.angle);
		expect(Math.min(...angles)).toBeLessThan(0);
		const parked = { position: { x: 0, y: TAKEOFF.rideHeight, z: 0 }, orientation: levelAt(0) };
		for (const angle of new Set(angles)) {
			const { position, orientation } = crouchedPose(parked, angle);
			const lift = tyre === 'nose' ? noseLegLift(angle) : 0;
			let low = Infinity;
			for (const p of treads.get(v)![tyre])
				low = Math.min(low, position.y + rotateVector(orientation, { ...p, y: p.y + lift }).y);
			expect(Math.abs(low)).toBeLessThan(REST);
		}
	});
});
