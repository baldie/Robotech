// Curiosity as core plays it (#4061), for the pose viewer: Scouts in the Earth town with nobody
// about, something to see put there by hand, and what they make of it (#4059). The rules, the
// senses and the choices are core's; only what there is to see, and that nobody is there, is
// this file's. Like ./replay it is a run of its own, and the game's is never asked for.
import { withColony } from '../../core/earth/colony';
import { withCuriosity } from '../../core/earth/colony/attend';
import type { Fact } from '../../core/earth/colony/evidence';
import { expressionOf } from '../../core/earth/colony/expression';
import { SCOUT, scoutAt, type Scout, type ScoutWorld } from '../../core/earth/scout';
import { skyOf } from '../../core/earth/scoutFly';
import type { Vec3 } from '../../core/math';
import { startRun } from '../../core/net/start';
import { applyHit, stepRun, type Run, type RunInput, type RunRules } from '../../core/run';
import { roomIn } from '../city/scoutMien';
import type { PoseMind, PoseMoment, PoseTape } from './poseTape';

/** The main street's west half, clear for a good way round in every town, looking down it. */
const STREET = { x: -120, z: 0 };
const EAST = Math.PI / 2;

/** Who is there, and where there is something to see. */
interface Staged {
	readonly scouts: readonly Scout[];
	readonly at: Vec3;
}
interface Scene {
	/** Ticks: when it begins to be there (they set off on their rounds at once, and may turn from it), how long it stays, and how long the replay is. */
	readonly from: number;
	readonly life: number;
	readonly ticks: number;
	readonly strength: number;
	/** The tick the first of them is hit from behind. */
	readonly hit?: number;
	stage(world: ScoutWorld): Staged;
}
const onStreet = (world: ScoutWorld): Staged => ({
	scouts: [scoutAt(world, { x: STREET.x - 24, z: 0 }, EAST)],
	at: { ...STREET, y: 1 }
});

/** One up on a roof, level or slanted, with something to see out over its edge. */
function onRoof(world: ScoutWorld, slanted: boolean): Staged {
	const sky = skyOf(world.layout, world.world);
	for (const [id, { parts }] of world.layout.buildings.entries()) {
		const roof = sky.roof(id);
		const [part] = parts;
		if (!roof || !part) continue;
		const p = roof.free({ x: (part.x0 + part.x1) / 2, z: (part.z0 + part.z1) / 2 });
		const y = roof.height(p.x, p.z);
		const steep = Math.hypot(
			roof.height(p.x + 0.5, p.z) - roof.height(p.x - 0.5, p.z),
			roof.height(p.x, p.z + 0.5) - roof.height(p.x, p.z - 0.5)
		);
		if (slanted ? steep < 0.03 || steep > 0.6 : steep > 0) continue;
		const position = { ...p, y };
		const s = { ...scoutAt(world, p, EAST), position, roof: id };
		return {
			scouts: [{ ...s, before: { position, heading: EAST } }],
			at: { x: p.x + 12, y: y + 5, z: p.z + 6 }
		};
	}
	throw new Error(`No ${slanted ? 'slanted' : 'level'} roof in this town`);
}

const SCENES = {
	smoke: { from: 40, life: 800, ticks: 900, strength: 0.6, stage: onStreet },
	startle: { from: 40, life: 800, ticks: 900, strength: 1, stage: onStreet },
	hit: { from: 40, life: 800, ticks: 420, strength: 0.6, hit: 190, stage: onStreet },
	roof: { from: 2, life: 200, ticks: 360, strength: 0.9, stage: (w) => onRoof(w, false) },
	slope: { from: 2, life: 200, ticks: 360, strength: 0.9, stage: (w) => onRoof(w, true) },
	crowd: {
		...{ from: 2, life: 800, ticks: 900, strength: 0.6 },
		stage: (world) => ({
			scouts: Array.from({ length: 16 }, (_, k) => {
				const spot = { x: STREET.x - 13 - 4.2 * Math.floor(k / 4), z: ((k % 4) - 1.5) * 4.2 };
				return scoutAt(world, spot, EAST, k + 1);
			}),
			at: { ...STREET, y: 1 }
		})
	}
} as const satisfies Readonly<Record<string, Scene>>;
type SceneName = keyof typeof SCENES;
const isScene = (w: string | undefined): w is SceneName => !!w && Object.hasOwn(SCENES, w);
export const CURIOUS_REPLAYS: readonly string[] = Object.keys(SCENES).map(
	(name) => `replay:curious:${name}`
);
/** The scene `what` names; null where it is none. */
export function curiousScene(what: string): SceneName | null {
	const [kind, word, name, ...more] = what.split(':');
	return kind === 'replay' && word === 'curious' && !more.length && isScene(name) ? name : null;
}

/** Nobody's hands. */
const NOBODY: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};
/** Where the record's craft lies, which it cannot be without. No Invid is ever shown it. */
const NOWHERE = { x: 0, y: 0, z: 0 };

/** `scene` by `base`, a town's rules, and the run it starts from. */
export function beginCurious(name: SceneName, base: RunRules): { rules: RunRules; run: Run } {
	const scene: Scene = SCENES[name];
	const { storm, scouts: kit } = base;
	if (!storm || !kit) throw new Error('Only the Earth town has Scouts to be curious');
	const { scouts, at } = scene.stage(kit.world);
	const fact: Fact = {
		...{ source: 'script', key: 'seen', at, life: scene.life },
		channels: { sight: { strength: scene.strength, reach: 160 } }
	};
	const alone: RunRules = {
		...base,
		storm: {
			...storm,
			stormHides: (a, b) => (b.x === NOWHERE.x && b.z === NOWHERE.z) || storm.stormHides(a, b)
		},
		// Neither the waves, the opening nor the player's own things have anybody to be for.
		...{ invid: null, opening: null, scrap: null, cells: null }
	};
	const evident = withColony(alone, [({ tick }) => (tick === scene.from ? [fact] : [])]);
	const { rules, why } = withCuriosity(evident, { tells: true });
	if (why) throw new Error(why);
	const made = startRun(base, { from: 'deck', speed: 0, stages: [], opened: true });
	const still = { ...made.craft, position: NOWHERE, speed: 0 };
	const run: { -readonly [K in keyof Run]: Run[K] } = {
		...made,
		...{ craft: still, craftBefore: still, foot: null, footBefore: null, waves: null, scouts }
	};
	for (const key of ['drive', 'scrap', 'regis', 'opening'] as const) delete run[key];
	return { rules, run };
}

/** One tick of `name`: the `t`th, from 0. */
export function stepCurious(name: SceneName, run: Run, rules: RunRules, t: number): Run {
	const { hit }: Scene = SCENES[name];
	let now = run;
	if (t === hit) {
		const s = run.scouts![0]!;
		const source = { ...s.position, x: s.position.x - 40, y: 1.5 };
		const victim = { kind: 'scout', id: s.id } as const;
		now = applyHit(run, { victim, damage: 1, source, shooter: source }, rules).run;
	}
	return stepRun(now, NOBODY, rules).run;
}

/** `name` by `base`, played only as far as it is asked for. */
export function curiousTape(name: SceneName, base: RunRules): PoseTape {
	const begun = beginCurious(name, base);
	const { rules } = begun;
	let { run } = begun;
	const world = rules.scouts!.world;
	const room = roomIn(world);
	const { at } = SCENES[name].stage(world);
	const { from, life, ticks }: Scene = SCENES[name];
	const momentOf = (now: Run, t: number): PoseMoment => {
		const invid = now.scouts ?? [];
		const tick = now.colony?.tick ?? 0;
		const mindOf = (s: Scout): PoseMind => {
			const expression = expressionOf(s, tick);
			return { expression, tick, room: room(s, expression?.bearing ?? s.heading) };
		};
		return {
			invid,
			// The post stands where there is something to see, while there is.
			quarry: t >= from && t < from + life ? { ...at, y: at.y - 1 } : null,
			minds: new Map(invid.map((s) => [s.id, mindOf(s)]))
		};
	};
	const played = [momentOf(run, 0)];
	return {
		label: `Replay: curious, ${name}`,
		ticks,
		high: SCOUT.size.y,
		at(tick) {
			const t = Math.min(ticks, Math.max(0, tick));
			while (played.length <= t) {
				run = stepCurious(name, run, rules, played.length - 1);
				played.push(momentOf(run, played.length));
			}
			return played[t]!;
		}
	};
}
