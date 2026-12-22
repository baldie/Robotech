/**
 * The breach's wreckage (#2456, David's verdict on #2440): nothing until the
 * hull blows, then torn plates, panels, struts and pipes burst out of the
 * hole, spread, and slow until they have all but stopped, some of them turning
 * slowly about an axis of their own.
 *
 * Where a piece is and how it lies is a pure function of the sim time since
 * the blow (mission/sequencer `openedMs`): pause, slow motion and a replay
 * need nothing of their own, and the fighter meets what the player sees.
 *
 * Every piece flies a straight line out of the hole, and the whole of that
 * line keeps clear of the way in and of every route the autopilot can take
 * (`routeReach`), so the way through is open at every moment of the burst.
 * The larger half is solid (`withWreck`); low power draws only that half, so
 * nothing solid is ever unseen.
 *
 * Engine-free: render/spaceDressView.ts draws them.
 */
import type { ItemRef } from './city/kits';
import { createGraze, type Graze, type GrazeTuning } from './collision/graze';
import { pushOut, shapeReach, type Box } from './collision/proxy';
import { hullProxies } from './collision/sdf1b';
import { seeded } from './breach/random';
import {
	add,
	cross,
	dot,
	length,
	multiply,
	normalizeQuat,
	rotateVector,
	scale,
	sub,
	type Quat,
	type Vec3
} from './math';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { shipLength } from './sdf1';

/** The tuning, in one place: every figure is a taste guess, cheap to change. */
export const WRECK_LOOK = {
	/** Pieces in the burst (half on low power, the larger half). */
	count: 150,
	/** How far from the hole a piece comes to rest, metres. */
	reach: [60, 480] as readonly [number, number],
	/** How steeply it leaves the hull: degrees up off its face. */
	rise: [12, 54] as readonly [number, number],
	/** Its speed falls to 1/e in this long, seconds. */
	slow: [2.2, 3.6] as readonly [number, number],
	/** The share of the pieces that spin, and how fast, radians a second. */
	spinShare: 0.55,
	spin: [0.06, 0.35] as readonly [number, number],
	/** Metres between a piece and the line down the way in. */
	lineClear: 30,
	/** Metres between a piece and the middle of a craft on the autopilot: half its span, and more. */
	craftClear: 10
} as const;

const WRECK_SEED = 2456;

/** One kind of wreckage: its item, its scale range, and how often it is picked. */
interface Kind {
	readonly item: ItemRef;
	readonly scale: readonly [number, number];
	readonly weight: number;
}

/** Warship-sized wreckage from the Kitbash plating, and a few spilled UN Spacy stores. */
const KINDS: readonly Kind[] = [
	{ item: 'holdjoin/plate', scale: [7, 16], weight: 3 },
	{ item: 'holdjoin/plate-b', scale: [7, 16], weight: 3 },
	{ item: 'holdjoin/plate-vented', scale: [6, 12], weight: 2 },
	{ item: 'holdjoin/radiator', scale: [8, 14], weight: 1.5 },
	{ item: 'holdjoin/louvre', scale: [8, 14], weight: 1 },
	{ item: 'holdjoin/greeble', scale: [10, 18], weight: 1.5 },
	{ item: 'holdjoin/piston', scale: [10, 20], weight: 1.5 },
	{ item: 'holdjoin/pipe', scale: [3, 5], weight: 1.5 },
	{ item: 'depotstores/container', scale: [1, 1], weight: 1 },
	{ item: 'depotstores/drum', scale: [1.5, 2], weight: 0.6 }
];

interface Extent {
	readonly min: readonly [number, number, number];
	readonly max: readonly [number, number, number];
}

/**
 * Each item's bounds in its pack's frame at scale 1, metres (held to the baked
 * models by spaceWreck.test). It is drawn with x negated (render/city/kitFrame).
 */
export const WRECK_EXTENT: Readonly<Record<ItemRef, Extent>> = {
	'holdjoin/plate': { min: [-0.5, 0, -0.5], max: [0.5, 0.12, 0.5] },
	'holdjoin/plate-b': { min: [-0.5, 0, -0.45], max: [0.5, 0.1512, 0.45] },
	'holdjoin/plate-vented': { min: [-0.5, 0, -0.5], max: [0.5, 0.043, 0.5] },
	'holdjoin/radiator': { min: [-0.35, 0, -0.2], max: [0.35, 0.12, 0.2] },
	'holdjoin/louvre': { min: [-0.3, 0, -0.25], max: [0.3, 0.06, 0.25] },
	'holdjoin/greeble': { min: [-0.2, 0, -0.15], max: [0.2, 0.1399, 0.15] },
	'holdjoin/piston': { min: [-0.03, 0, -0.0483], max: [0.93, 0.1233, 0.0483] },
	'holdjoin/pipe': { min: [0, -0.255, -0.255], max: [2, 0.255, 0.255] },
	'depotstores/container': { min: [-3.085, 0, -1.29], max: [3.085, 2.602, 1.29] },
	'depotstores/drum': { min: [-0.3, 0, -0.2925], max: [0.3, 0.9, 0.2925] }
};

export interface WreckPiece {
	readonly item: ItemRef;
	readonly scale: number;
	/** How scorched it is, 0 to 1. */
	readonly char: number;
	/** Its middle as the hull blows, in the hole. */
	readonly from: Vec3;
	/** The unit way it flies, and how far it goes before it has stopped, metres. */
	readonly way: Vec3;
	readonly run: number;
	/** Its speed falls to 1/e in this long, milliseconds. */
	readonly slowMs: number;
	/** How it lies as the hull blows; the unit axis (world) it turns about, and how fast, radians a second: 0, not at all. */
	readonly lie: Quat;
	readonly axis: Vec3;
	readonly spin: number;
	/** Half its size along its own axes, and the ball that holds it at any lie, metres. */
	readonly half: Vec3;
	readonly radius: number;
	/** The fighter cannot fly through it. */
	readonly solid: boolean;
}

/** A piece's middle and how it lies. */
export interface WreckPose {
	readonly position: Vec3;
	readonly orientation: Quat;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (range: readonly [number, number], t: number) => lerp(range[0], range[1], t);

/** The hole's half size on the hull (core/breach/tear's HALF_U, HALF_V). */
const HOLE_HALF = { u: shipLength(7.5), v: shipLength(5.75) };

/**
 * How far off the breach's normal the autopilot can carry the craft's middle,
 * `out` metres in front of the opening: a little wider than its cone, since a
 * craft taken with its nose turned away swings out before it turns in
 * (mission/autopilot; spaceWreck.test flies the routes).
 */
const routeReach = (out: number) => 10 + 0.66 * Math.max(0, out);

function pickKind(rnd: () => number): Kind {
	let r = rnd() * KINDS.reduce((s, k) => s + k.weight, 0);
	for (const k of KINDS) if ((r -= k.weight) <= 0) return k;
	return KINDS[KINDS.length - 1]!;
}

/** A unit vector any way at all, evenly. */
function anyWay(rnd: () => number): Vec3 {
	const y = rnd() * 2 - 1;
	const a = rnd() * Math.PI * 2;
	const r = Math.sqrt(1 - y * y);
	return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
}

const turn = (axis: Vec3, angle: number): Quat => ({
	...scale(axis, Math.sin(angle / 2)),
	w: Math.cos(angle / 2)
});

function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
	const d = sub(b, a);
	const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1)));
	return length(sub(p, add(a, scale(d, t))));
}

/** Whether a ball flown from `from` for `run` metres along `way` leaves the way in open, and meets no hull. */
function clear(from: Vec3, way: Vec3, run: number, radius: number): boolean {
	const { breach, wayIn } = NEW_SDF1_LAYOUT;
	const line = [...wayIn, breach.center];
	// The far end first: it is what fails the most, and the rest is then not looked at.
	const steps = Math.ceil(run / 10);
	for (let i = steps; i >= 0; i--) {
		const p = add(from, scale(way, (run * i) / steps));
		const off = sub(p, breach.center);
		const out = dot(off, breach.normal);
		const across = length(sub(off, scale(breach.normal, out)));
		if (across - radius < routeReach(out + radius) + WRECK_LOOK.craftClear) return false;
		// Out of the hole's own middle, the line in is wider still.
		if (out > 60)
			for (let k = 0; k + 1 < line.length; k++)
				if (toSegment(p, line[k]!, line[k + 1]!) - radius < WRECK_LOOK.lineClear) return false;
	}
	// It leaves through the hull's torn edge; from there on it touches nothing.
	// The dearer test, so last, and coarser: the ship's boxes are far bigger than its stride.
	const { open } = hullProxies();
	const rise = dot(way, breach.normal);
	for (let along = run; along * rise > radius * 2; along -= 20)
		if (pushOut(open, add(from, scale(way, along)), radius)) return false;
	return true;
}

function burst(seed: number): readonly WreckPiece[] {
	const L = WRECK_LOOK;
	const { center, normal, up } = NEW_SDF1_LAYOUT.breach;
	const side = cross(normal, up);
	const rnd = seeded(seed);
	const out: Omit<WreckPiece, 'solid'>[] = [];
	for (let tries = 0; out.length < L.count && tries < L.count * 60; tries++) {
		const kind = pickKind(rnd);
		const size = between(kind.scale, rnd());
		const { min, max } = WRECK_EXTENT[kind.item]!;
		const half = {
			x: ((max[0] - min[0]) / 2) * size,
			y: ((max[1] - min[1]) / 2) * size,
			z: ((max[2] - min[2]) / 2) * size
		};
		const radius = length(half);
		// From just inside the hole's edge, out the way that edge faces, give or take.
		const at = rnd() * Math.PI * 2;
		const edge = lerp(0.9, 1, rnd());
		const from = add(
			center,
			add(
				scale(side, Math.cos(at) * HOLE_HALF.u * edge),
				scale(up, Math.sin(at) * HOLE_HALF.v * edge)
			)
		);
		const round = at + (rnd() - 0.5) * 0.7;
		const rise = (between(L.rise, rnd()) * Math.PI) / 180;
		const flat = add(scale(side, Math.cos(round)), scale(up, Math.sin(round)));
		const way = add(scale(flat, Math.cos(rise)), scale(normal, Math.sin(rise)));
		const run = between(L.reach, Math.sqrt(rnd()));
		const spins = rnd() < L.spinShare;
		const piece = {
			item: kind.item,
			scale: size,
			char: kind.item.startsWith('depotstores') ? 0.2 * rnd() : 0.1 + 0.45 * rnd(),
			from,
			way,
			run,
			slowMs: between(L.slow, rnd()) * 1000,
			lie: turn(anyWay(rnd), rnd() * Math.PI * 2),
			axis: anyWay(rnd),
			spin: spins ? between(L.spin, rnd()) : 0,
			half,
			radius
		};
		if (clear(from, way, run, radius)) out.push(piece);
	}
	// The larger half first: solid, and what low power draws.
	return out.sort((a, b) => b.radius - a.radius).map((p, i) => ({ ...p, solid: i < L.count / 2 }));
}

const bursts = new Map<number, readonly WreckPiece[]>();

/** Every piece of the burst, the largest first: the same for the same seed. */
export function wreckPieces(seed = WRECK_SEED): readonly WreckPiece[] {
	let pieces = bursts.get(seed);
	if (!pieces) bursts.set(seed, (pieces = burst(seed)));
	return pieces;
}

/** The pieces drawn: on low power the larger half, every solid one among them. */
export function wreckDrawn(lowPower: boolean): readonly WreckPiece[] {
	const pieces = wreckPieces();
	return lowPower ? pieces.slice(0, WRECK_LOOK.count / 2) : pieces;
}

function middle(piece: WreckPiece, sinceMs: number): Vec3 {
	return add(piece.from, scale(piece.way, piece.run * (1 - Math.exp(-sinceMs / piece.slowMs))));
}

function lieAt(piece: WreckPiece, sinceMs: number): Quat {
	if (!piece.spin) return piece.lie;
	return normalizeQuat(multiply(turn(piece.axis, (piece.spin * sinceMs) / 1000), piece.lie));
}

/** Where a piece is `sinceMs` after the hull blew; null before it has. */
export function wreckPose(piece: WreckPiece, sinceMs: number | null): WreckPose | null {
	if (sinceMs === null) return null;
	return { position: middle(piece, sinceMs), orientation: lieAt(piece, sinceMs) };
}

/** The box a piece is solid in. */
export function wreckBox(piece: WreckPiece, pose: WreckPose): Box {
	return { center: pose.position, half: piece.half, orientation: pose.orientation };
}

/**
 * Where a piece's own origin is, for drawing it: its model's origin is not its
 * middle, and the model is drawn with the pack's x negated.
 */
export function wreckOrigin(piece: WreckPiece, pose: WreckPose): Vec3 {
	const { min, max } = WRECK_EXTENT[piece.item]!;
	const mid = {
		x: (-(min[0] + max[0]) / 2) * piece.scale,
		y: ((min[1] + max[1]) / 2) * piece.scale,
		z: ((min[2] + max[2]) / 2) * piece.scale
	};
	return sub(pose.position, rotateVector(pose.orientation, mid));
}

/** Nothing of the burst is further from the hole than this. */
const FARTHEST = WRECK_LOOK.reach[1] + 60;

/**
 * The hull's collision with the solid wreckage added, as it lies `sinceMs`
 * after the blow: the craft slides off a piece as off the hull. Before the
 * blow (null) it is the hull's alone. Only the pieces by the craft are looked at.
 */
export function withWreck(base: Graze, sinceMs: number | null, tuning: GrazeTuning): Graze {
	if (sinceMs === null) return base;
	return (previous, next, dtMs, shape) => {
		const hull = base(previous, next, dtMs, shape);
		const { position } = hull.state;
		const reach =
			(shape ? shapeReach(shape) : tuning.radius) + length(sub(position, previous.position));
		if (length(sub(position, NEW_SDF1_LAYOUT.breach.center)) > FARTHEST + reach) return hull;
		const near: Box[] = [];
		for (const p of wreckPieces()) {
			// The solid ones come first.
			if (!p.solid) break;
			const at = middle(p, sinceMs);
			if (length(sub(at, position)) > p.radius + reach) continue;
			near.push(wreckBox(p, { position: at, orientation: lieAt(p, sinceMs) }));
		}
		if (!near.length) return hull;
		const met = createGraze(near, tuning)(previous, hull.state, dtMs, shape);
		if (!met.contact) return hull;
		// Both at once: the harder of the two is the one felt.
		const harder = hull.contact && hull.contact.impactSpeed > met.contact.impactSpeed;
		return { state: met.state, contact: harder ? hull.contact : met.contact };
	};
}
