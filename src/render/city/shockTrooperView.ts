// The Invid Shock Troopers of the Earth town, drawn (#3425): the model (./shockTrooperModel)
// held as each one's core record says (./shockTrooperLive), as deep in the ground as it is;
// the pink ball at each barrel, and every disc in the air (./discView). It changes nothing:
// where one comes up, what it fires at and what that hits are core's (core/earth/trooper,
// trooperStep), drawn between steps. The ground over it is ./ridgeView's.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';
import { swell, type Disc } from '../../core/earth/invidDiscs';
import type { RegisLine } from '../../core/earth/regis';
import { BODY_FALL, overBy } from '../../core/earth/bodyFall';
import { buried, scoutUp, TROOPER_SCALE, type Scout } from '../../core/earth/scout';
import { TROOPER } from '../../core/earth/trooper';
import { STEP_MS } from '../../core/loop';
import { barrelsOf } from './barrels';
import { createDiscView, type Ball } from './discView';
import { createLatePoses, reachOf } from './latePose';
import { followRegard, mindsNothing, regardOf, type Minding } from './regard';
import { armsOf, followSays, saysNothing, type Says } from './regisGesture';
import { wakes } from './hiveSleeper';
import { createTrooperLegs, type TrooperLegs } from './shockTrooperLegs';
import { clamp } from './jointedMoves';
import { liveAt, type TrooperLiving } from './shockTrooperLive';
import { createTrooperModel, loadShockTrooper, type TrooperModel } from './shockTrooperModel';
import { poseAt, strike } from './shockTrooperMoves';
import { feetUnder, footPlaces, tread, type Feet, type Stance } from './trooperFeet';

/** Its guns' way down and up, a pair's kick, walk/air easing, how long it feels a blow (ms); down: how long it slumps, and lies before it sinks away. */
const EASE = {
	aim: 420,
	grip: 380,
	walk: 160,
	air: 220,
	kick: 160,
	hit: 180,
	slump: 700,
	gone: 8000,
	sink: 2000
} as const;

/** How much slower its eye is than a Soldier's. */
const HEAVY = 1.3;

/** Bodies made at the load: as many as a wave ever has (core/earth/waveCounts `trooperCount`). */
const WAITING = 3;

/** What a body is still coming out of: eased here, never read by the rules. */
interface Motion {
	aim: number;
	/** Its left claw out for somebody (#4073). */
	grip: number;
	walk: number;
	air: number;
	health: number;
	/** Ms since it fell; 0 while it is up. */
	fallen: number;
	/** Since its last pair went (ms), and how many had. */
	sincePair: number;
	pairs: number;
	/** Its feet on the ground, and where its body was over them as last drawn (#4289, ./trooperFeet). */
	feet: Feet;
	over: Stance;
	/** The Regis speaking through it (#3916). */
	readonly says: Says;
	/** What its eye is on, and what it was told (#4060). */
	readonly minds: Minding;
}
const stanceOf = ({ position: { x, z }, heading }: Scout): Stance => ({ x, z, heading });
const settledOn = (s: Scout): Motion => ({
	aim: 0,
	grip: 0,
	walk: s.flight ? 0 : Math.min(1, s.speed / TROOPER.walk.chase),
	air: s.flight?.phase === 'air' ? 1 : 0,
	health: s.health.left,
	fallen: scoutUp(s) || s.drop ? 0 : EASE.gone,
	sincePair: Infinity,
	pairs: 0,
	over: stanceOf(s),
	feet: feetUnder(stanceOf(s)),
	says: saysNothing(),
	minds: mindsNothing()
});

const smooth = (k: number) => k * k * (3 - 2 * k);

/** `m` `ms` on, after `s`, the Regis speaking `line`, the colony at tick `mind`. */
function follow(m: Motion, s: Scout, ms: number, line?: RegisLine | null, mind?: number): void {
	// While the Regis speaks through it, it is hers.
	followRegard(m.minds, s, ms, line?.who === s.id ? undefined : mind, HEAVY);
	followSays(m.says, line, s.id, ms);
	if (!scoutUp(s)) {
		m.fallen = Math.min(EASE.gone, overBy(m.fallen, s, 'shockTrooper', !!s.drop, ms));
		m.air += (0 - m.air) * (1 - Math.exp(-ms / EASE.air));
		return;
	}
	const { phase, gun, grab } = s.trooper!;
	const reaches = grab?.phase === 'raise' || grab?.phase === 'hold';
	m.grip = clamp(m.grip + (reaches ? ms : -ms) / EASE.grip);
	m.health += (s.health.left - m.health) * (1 - Math.exp(-ms / EASE.hit));
	const inAir = s.flight?.phase === 'air' ? 1 : 0;
	m.air += (inAir - m.air) * (1 - Math.exp(-ms / EASE.air));
	const pace = phase === 'up' && !s.flight ? Math.min(1, s.speed / TROOPER.walk.chase) : 0;
	m.walk += (pace - m.walk) * (1 - Math.exp(-ms / EASE.walk));
	const by = ms / EASE.aim;
	const wantsAim =
		phase === 'up' &&
		!s.flight &&
		!reaches &&
		// Its guns go up out of the way while she speaks.
		line?.who !== s.id &&
		(gun.heldMs !== null || (s.alert.state === 'spotted' && s.alert.sees));
	m.aim = wantsAim ? Math.min(1, m.aim + by) : Math.max(0, m.aim - by);
	m.sincePair += ms;
	if (gun.gone > m.pairs || (m.pairs > 0 && gun.heldMs === null)) m.sincePair = 0;
	m.pairs = gun.heldMs === null ? 0 : gun.gone;
}

/** `s` as a body to pose, `sunk` under the ground (m), `alpha` of the way through the step. */
export function livingOf(m: Motion, s: Scout, sunk: number, alpha = 1): TrooperLiving {
	const { under } = TROOPER.sunk;
	const { gun, phase, ms } = s.trooper!;
	const { position: a } = s.before;
	const back = Math.hypot(s.position.x - a.x, s.position.z - a.z) * (1 - alpha);
	return {
		out: Math.min(1, Math.max(0, (under - sunk) / under)),
		climbs: phase === 'climb' || phase === 'up',
		steps: (s.walked - back) / TROOPER.stride,
		walk: m.walk,
		air: smooth(m.air),
		aim: smooth(m.aim),
		grip: smooth(m.grip),
		kick: Math.max(0, 1 - m.sincePair / EASE.kick) ** 2,
		lit: swell(gun),
		struck: Math.max(
			Math.min(1, ((m.health - s.health.left) / TROOPER.health) * 4),
			s.knocked ? Math.min(1, s.knocked.ms / 700) : 0
		),
		fallen: smooth(Math.min(1, m.fallen / EASE.slump)),
		look:
			phase === 'up' && !s.flight && gun.heldMs === null && m.walk < 0.2 && m.grip === 0
				? 0.4 * Math.sin((ms / 900) * Math.PI)
				: 0,
		says: armsOf(m.says),
		// Its guns, its claw, a blow, flight and the ground come first.
		regard: regardOf(
			m.minds,
			phase !== 'up' || s.knocked ? 1 : Math.max(m.aim, m.air, m.grip, gun.heldMs === null ? 0 : 1)
		)
	};
}

/** Its feet under it at `body`, `ms` on: in step with its strides, and with it wherever it is off the ground or not yet out of it. */
export function treadOn(m: Motion, s: Scout, body: Stance, steps: number, ms: number): void {
	const stands = scoutUp(s) && s.trooper!.phase === 'up' && s.flight?.phase !== 'air';
	if (!stands) m.feet = feetUnder(body);
	else tread(m.feet, m.over, body, { steps, stride: TROOPER.stride, speed: s.speed }, ms);
	m.over = body;
}

export interface ShockTrooperView {
	/**
	 * The Shock Troopers among `invid` as they are `alpha` of the way through the step, and
	 * the `discs` in the air. `clock`: the effects' own (ms), which stands still when the game does.
	 */
	frame(
		invid: readonly Scout[],
		discs: readonly Disc[] | undefined,
		alpha: number,
		clock: number,
		/** The balls of any other Invid's guns (#3432, ./royalView), drawn with its own. */
		more?: readonly Ball[],
		/** What the Regis says through one of them (#3916). */
		line?: RegisLine | null,
		/** The colony's tick, where they show what they notice and are told (#4060). */
		mind?: number
	): void;
	/** Settles once there is something to draw them with. */
	readonly ready: Promise<void>;
	dispose(): void;
}

interface Drawn {
	readonly model: TrooperModel;
	readonly legs: TrooperLegs;
	readonly barrels: ReturnType<typeof barrelsOf>;
	/** The most any of it is from its root (m). */
	readonly reach: number;
	motion: Motion;
	up: boolean;
}

/** `file` is a test's; the game fetches it. */
export function createShockTrooperView(
	scene: Scene,
	{ lowPower }: { readonly lowPower: boolean },
	file = loadShockTrooper(scene)
): ShockTrooperView {
	let from: AssetContainer | null = null;
	let disposed = false;
	let last: number | null = null;
	const drawn = new Map<number, Drawn>();
	const spare: Drawn[] = [];
	const poses = createLatePoses(scene);
	// Built now, so the first shot builds no shader.
	const shots = createDiscView(scene, { lowPower });
	const make = (container: AssetContainer) => {
		const model = createTrooperModel(scene, container, true);
		return {
			model,
			legs: createTrooperLegs(model),
			barrels: barrelsOf(model, 'muzzles', ['Gun.L', 'Gun.R']),
			reach: reachOf(model.meshes)
		};
	};
	const loaded = file.then(
		(it) => {
			if (disposed) return it.dispose();
			from = it;
			// Copied now, and not in the frame each first climbs out (#3627).
			for (let k = 0; k < WAITING; k++) {
				const body = make(it);
				body.model.root.setEnabled(false);
				spare.push({ ...body, motion: null!, up: false });
			}
		},
		(error: unknown) => console.error('The Invid Shock Trooper could not load', error)
	);
	const bodyFor = (s: Scout, container: AssetContainer): Drawn =>
		Object.assign(spare.pop() ?? make(container), { motion: settledOn(s), up: scoutUp(s) });
	return {
		ready: Promise.all([loaded, shots.ready]).then(() => undefined),
		frame(invid, discs, alpha, clock, more = [], line, mind) {
			const ms = last === null ? 0 : Math.min(250, Math.max(0, clock - last));
			last = clock;
			const balls: Ball[] = [...more];
			const troopers = invid.filter((s) => s.trooper);
			for (const [id, d] of drawn)
				if (!troopers.some((s) => s.id === id)) {
					d.model.root.setEnabled(false);
					spare.push(d);
					drawn.delete(id);
				}
			for (const s of from ? troopers : []) {
				const had = drawn.get(s.id);
				const up = scoutUp(s);
				// Under the ground there is nothing to draw, nor to make till there is.
				if (!had && (buried(s) || !up)) continue;
				const d = had ?? bodyFor(s, from!);
				if (!had) drawn.set(s.id, d);
				if (up && (!d.up || s.health.left > d.motion.health + 1e-6)) d.motion = settledOn(s);
				d.up = up;
				follow(d.motion, s, ms, line, mind);
				const { sunk, sunkBefore } = s.trooper!;
				const { model, legs } = d;
				const { root } = model;
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				const { fallen } = d.motion;
				// Down, it sinks away into the hole it made.
				const away = Math.max(0, fallen - (EASE.gone - EASE.sink)) / EASE.sink;
				const deep = sunkBefore + (sunk - sunkBefore) * alpha;
				const seen = fallen < EASE.gone && !(up && buried(s));
				if (root.isEnabled(false) !== seen) root.setEnabled(seen);
				if (!seen) continue;
				root.position.set(
					a.x + (b.x - a.x) * alpha,
					a.y + (b.y - a.y) * alpha - deep - away * TROOPER.sunk.under,
					a.z + (b.z - a.z) * alpha
				);
				const turn = s.heading - h;
				root.rotation.y = h + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
				const under = livingOf(d.motion, s, deep, alpha);
				const body = { x: root.position.x, z: root.position.z, heading: root.rotation.y };
				if (up) treadOn(d.motion, s, body, under.steps!, ms);
				const living = { ...under, feet: footPlaces(d.motion.feet, body, TROOPER_SCALE) };
				// Killed stood on the ground, on its way down out of the sky or from flight, it falls as the model does.
				const falls = !up && sunk < 1;
				poses.hold(root, d.reach, () =>
					strike(
						model,
						falls
							? poseAt('down', Math.min(1, fallen / BODY_FALL.shockTrooper.hitMs))
							: s.hatch
								? // Out of its pod in the hive's wall (#4502).
									wakes(s.hatch.ms, liveAt(living))
								: liveAt(living),
						legs
					)
				);
				if (up && living.lit > 0) {
					poses.settle(root);
					balls.push(...d.barrels().map((at) => ({ at, swell: living.lit })));
				}
			}
			shots.frame(balls, discs ?? [], (1 - alpha) * STEP_MS);
		},
		dispose() {
			disposed = true;
			poses.dispose();
			for (const { model } of [...drawn.values(), ...spare]) model.dispose();
			drawn.clear();
			spare.length = 0;
			shots.dispose();
			from?.dispose();
		}
	};
}
