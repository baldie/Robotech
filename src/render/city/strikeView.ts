/**
 * The targeting beacon and the Destroid strike, drawn (#927): David's beacon
 * model (kit `beacon`) on its shelf, lying where it was dropped, in the
 * pilot's fist or planted on a roof with its lamp blinking; the Destroid
 * Monster (kit `destroid`, three parts) walking on core/beacon/gait's stride
 * and rocking back as it fires; its rounds in flight; and a mark over each
 * Zentraedi the beacon has marked. With the strike a cutscene (#1030), the
 * floor hatch it comes up through: a hazard-striped frame, two steel doors
 * parting along the street, and under them the lift's shaft and deck, the
 * U.N. Spacy hangar's own (#1747, core/spacy/shaft, render/city/liftShaftView).
 *
 * The street is one plate, uncut, so the shaft shows through it as a portal
 * (render/portal): the opening clears the street's depth, then the shaft, the
 * deck and the Destroid draw after the rest of the world. Without a stencil
 * buffer the opening is the dark plate it was before.
 *
 * Engine-side only: what to draw comes from main.ts each frame.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { castShadow, noShadow } from '../shadowPolicy';
import { Mesh as BabylonMesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import { HATCH } from '../../core/beacon/hatch';
import type { LiftShaft } from '../../core/spacy/shaft';
import { plainMaterial, rankDraw } from '../portal';
import { hasStencil } from '../stencil';
import { deckModel, shaftModel } from './liftShaftView';
import { geometry as celGeometry, material as celMaterial, type Geometry } from './supplyView';
import { reachOf } from '../../core/city/budget';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { DestroidPose } from '../../core/beacon/beacon';
import type { DestroidGait } from '../../core/beacon/gait';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { cityLookOf } from './haze';
import type { CityLook } from './looks';
import { stanceMatrix } from './destroidStance';
import { InstanceSet, loadKit, type KitItems } from './kitView';

/** The beacon model somewhere: its foot and yaw. */
export interface BeaconShown {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	/** Held (#927, core/depot/carry carriedBeacon): turned about its own y, then its own x, before the yaw. */
	readonly spin?: number;
	readonly tip?: number;
}

/** A round in flight: where it is, and which way it is going. */
export interface RoundShown {
	readonly kind: 'shell' | 'missile';
	readonly at: Vec3;
	readonly heading: Vec3;
	/** Times its own size (#1030: the cutscene's rounds and their tracer trail, seen across the city). */
	readonly size?: number;
}

export interface StrikeFrame {
	readonly eye: Vec3;
	/** Real ms, for the lamp's blink and the marks' turn. */
	readonly ms: number;
	readonly beacons: readonly BeaconShown[];
	/** The planted beacon's lamp, blinking; null while it is not planted. */
	readonly lamp: Vec3 | null;
	readonly destroid: { readonly pose: DestroidPose; readonly gait: DestroidGait } | null;
	readonly rounds: readonly RoundShown[];
	/** Each marked Zentraedi's position. */
	readonly marks: readonly Vec3[];
	/**
	 * The cutscene's floor hatch (#1030, core/beacon/cutscene hatchAt): its
	 * centre on the street, its street's heading, how far open (0..1), the
	 * lift deck's top, and the shaft it rides (#1747). Null without one.
	 */
	readonly hatch?: {
		readonly at: Vec3;
		readonly yaw: number;
		readonly open: number;
		readonly deck: number;
		readonly shaft: LiftShaft;
	} | null;
}

export interface StrikeView {
	frame(f: StrikeFrame): void;
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

const BEACON_ITEM = 'beacon/beacon' as ItemRef;
const LEG_A = 'destroid/legA' as ItemRef;
const LEG_B = 'destroid/legB' as ItemRef;
const BODY = 'destroid/body' as ItemRef;

/**
 * Which way the baked Destroid faces in its own frame (kits.ts DESTROID_YAW):
 * +1 along +z. Its guns' recoil and its legs' swing follow it.
 */
export const DESTROID_FORWARD = 1;

/** The look of the rounds, the marks and the lamp. Taste guesses (colour-lighting), not yet seen by David. */
export const STRIKE_LOOK = {
	/** A 406 mm shell's glow (m across) and colour. */
	shell: 1.6,
	shellColour: [1, 0.62, 0.25] as const,
	/** A missile's body (m across, m long) and its exhaust colour. */
	missile: 0.9,
	missileLong: 3.2,
	missileColour: [1, 0.92, 0.7] as const,
	/** The mark over a marked Zentraedi: its size (m), height over its middle (m), colour, turn (rad/s). */
	mark: 2.6,
	markUp: 13,
	markColour: [1, 0.25, 0.2] as const,
	markSpin: 2.2,
	/** The planted beacon's lamp: size (m), over the foot (m), blink (Hz). */
	lamp: 0.16,
	lampUp: 0.52,
	lampHz: 1.6,
	/** The hatch (#1030): its opening across and along the street (m, core/beacon/hatch), the frame's width. */
	hatchWide: HATCH.wide,
	hatchLong: HATCH.long,
	hatchRim: 1.4,
	/**
	 * The doors' steel, the frame's hazard yellow, and, without a stencil
	 * buffer (no portal), the dark plate over the opening and the deck's grey.
	 */
	doorColour: [0.42, 0.44, 0.47] as const,
	rimColour: [0.95, 0.74, 0.12] as const,
	shaftColour: [0.04, 0.04, 0.05] as const,
	deckColour: [0.3, 0.31, 0.33] as const
} as const;

/**
 * The hatch's stencil bit (render/portal): its own, so the craft's
 * (render/reticle CRAFT_BIT, 0x80) is left as it is.
 */
const HATCH_BIT = 0x02;

const colour = (c: readonly [number, number, number]) => new Color3(c[0], c[1], c[2]);

function glow(scene: Scene, name: string, c: readonly [number, number, number]): StandardMaterial {
	const m = new StandardMaterial(name, scene);
	m.disableLighting = true;
	m.emissiveColor = colour(c);
	return m;
}

function pooled(make: (i: number) => Mesh): { list: Mesh[]; get(i: number): Mesh } {
	const list: Mesh[] = [];
	return {
		list,
		get(i) {
			while (list.length <= i) {
				const m = make(list.length);
				m.renderingGroupId = WORLD_GROUP;
				m.isPickable = false;
				m.setEnabled(false);
				list.push(m);
			}
			return list[i]!;
		}
	};
}

/** A part's hip or pivot, from its baked bounds: its middle on plan at `up` of its height. */
function pivotOf(items: KitItems, item: ItemRef, up: number): Vector3 {
	const parts = items.get(item)?.parts ?? [];
	let min = new Vector3(Infinity, Infinity, Infinity);
	let max = new Vector3(-Infinity, -Infinity, -Infinity);
	for (const { mesh } of parts) {
		const b = mesh.getBoundingInfo().boundingBox;
		min = Vector3.Minimize(min, b.minimum);
		max = Vector3.Maximize(max, b.maximum);
	}
	if (!Number.isFinite(min.x)) return Vector3.Zero();
	return new Vector3((min.x + max.x) / 2, min.y + (max.y - min.y) * up, (min.z + max.z) / 2);
}

export function createStrikeView(scene: Scene, look: CityLook = cityLookOf(scene)): StrikeView {
	let disposed = false;
	let beaconSet: InstanceSet | null = null;
	let destroidSet: InstanceSet | null = null;
	const pivots = { legA: Vector3.Zero(), legB: Vector3.Zero(), body: Vector3.Zero() };
	const at = new Vector3();
	const seed = (item: ItemRef): Placement => ({
		item,
		x: 0,
		y: 0,
		z: 0,
		yaw: 0,
		scale: 1,
		prop: -1
	});

	void loadKit(scene, 'beacon')
		.then((items) => {
			if (disposed || !items.has(BEACON_ITEM)) return;
			beaconSet = new InstanceSet(scene, items, [seed(BEACON_ITEM)], {
				name: 'Strike: beacon',
				look,
				parent: null,
				reach: (item) => reachOf(item, false)
			});
			beaconSet.replace([]);
			// The one in the fist is turned on its side (`prop` its index in the frame's list).
			beaconSet.setPoser((p, out, n) => {
				const b = shownBeacons[p.prop];
				if (!b || (!b.spin && !b.tip)) return false;
				Matrix.RotationYToRef(b.spin ?? 0, scratch.a);
				Matrix.RotationXToRef(b.tip ?? 0, scratch.b);
				scratch.a.multiplyToRef(scratch.b, scratch.c);
				Matrix.RotationYToRef(b.yaw, scratch.a);
				scratch.c.multiplyToRef(scratch.a, scratch.b);
				scratch.b.setTranslationFromFloats(b.x, b.y, b.z);
				scratch.b.copyToArray(out, n * 16);
				return true;
			});
		})
		.catch((e: unknown) => console.warn('Strike: the beacon model did not load', e));
	void loadKit(scene, 'destroid')
		.then((items) => {
			if (disposed || !items.has(BODY)) return;
			pivots.legA = pivotOf(items, LEG_A, 0.92);
			pivots.legB = pivotOf(items, LEG_B, 0.92);
			// The body turns about its hips: their height, its middle on plan.
			const body = pivotOf(items, BODY, 0);
			pivots.body = new Vector3(body.x, (pivots.legA.y + pivots.legB.y) / 2, body.z);
			destroidSet = new InstanceSet(scene, items, [seed(BODY), seed(LEG_A), seed(LEG_B)], {
				name: 'Strike: Destroid',
				look,
				parent: null,
				reach: (item) => reachOf(item, false),
				shaded: true
			});
			destroidSet.replace([]);
			destroidSet.setPoser((p, out, n) => {
				const m = matrices.get(p.item);
				if (!m) return false;
				m.copyToArray(out, n * 16);
				return true;
			});
		})
		.catch((e: unknown) => console.warn('Strike: the Destroid model did not load', e));

	const matrices = new Map<ItemRef, Matrix>();
	/** Each part as it stands, its soles flat (render/city/destroidStance, #1648). */
	const stances = new Map([BODY, LEG_A, LEG_B].map((item) => [item, stanceMatrix(item)]));
	const gaitPose = new Matrix();
	let shownBeacons: readonly BeaconShown[] = [];
	const scratch = { a: new Matrix(), b: new Matrix(), c: new Matrix() };
	/** The part's own pose about `pivot`, then the Destroid's place: `out`. */
	const pose = (
		out: Matrix,
		pivot: Vector3,
		pitch: number,
		roll: number,
		lift: Vector3,
		world: Matrix
	) => {
		Matrix.TranslationToRef(-pivot.x, -pivot.y, -pivot.z, out);
		Matrix.RotationXToRef(pitch, scratch.a);
		out.multiplyToRef(scratch.a, scratch.b);
		Matrix.RotationZToRef(roll, scratch.a);
		scratch.b.multiplyToRef(scratch.a, scratch.c);
		Matrix.TranslationToRef(pivot.x + lift.x, pivot.y + lift.y, pivot.z + lift.z, scratch.a);
		scratch.c.multiplyToRef(scratch.a, scratch.b);
		scratch.b.multiplyToRef(world, out);
	};

	const shellMat = glow(scene, 'Strike: shell', STRIKE_LOOK.shellColour);
	const missileMat = glow(scene, 'Strike: missile', STRIKE_LOOK.missileColour);
	const markMat = glow(scene, 'Strike: mark', STRIKE_LOOK.markColour);
	const lampMat = glow(scene, 'Strike: lamp', STRIKE_LOOK.markColour);
	const shells = pooled((i) => {
		const m = CreateSphere(
			`Strike: shell ${i}`,
			{ diameter: STRIKE_LOOK.shell, segments: 6 },
			scene
		);
		m.material = shellMat;
		// A glowing round in flight: a tracer (#1650).
		noShadow([m], 'vfx');
		return m;
	});
	const missiles = pooled((i) => {
		const m = CreateSphere(`Strike: missile ${i}`, { diameter: 1, segments: 6 }, scene);
		m.scaling.set(STRIKE_LOOK.missile, STRIKE_LOOK.missile, STRIKE_LOOK.missileLong);
		m.rotationQuaternion = new Quaternion();
		m.material = missileMat;
		noShadow([m], 'vfx');
		return m;
	});
	const marks = pooled((i) => {
		const m = CreatePolyhedron(`Strike: mark ${i}`, { type: 1, size: STRIKE_LOOK.mark / 2 }, scene);
		m.scaling.y = 1.6;
		m.material = markMat;
		// A mark over a target: the HUD in the world (#1650).
		noShadow([m], 'ui');
		return m;
	});
	const lamp = CreateSphere('Strike: lamp', { diameter: STRIKE_LOOK.lamp, segments: 6 }, scene);
	lamp.material = lampMat;
	// The beacon's blinking lamp: light, not a solid (#1650).
	noShadow([lamp], 'vfx');
	lamp.renderingGroupId = WORLD_GROUP;
	lamp.isPickable = false;
	lamp.setEnabled(false);

	// The cutscene's hatch (#1030): made on first need, then moved.
	const portal = hasStencil(scene);
	let hatch: {
		all: Mesh[];
		/** The opening: the portal's two passes (#1747), or the dark plate without a stencil. */
		holes: Mesh[];
		rims: Mesh[];
		doors: Mesh[];
		edges: Mesh[];
		deck: Mesh;
	} | null = null;
	const box = (name: string, w: number, h: number, d: number, c: StandardMaterial) => {
		const m = CreateBox(`Strike: hatch ${name}`, { width: w, height: h, depth: d }, scene);
		m.material = c;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		m.setEnabled(false);
		return m;
	};
	/** The shaft, deck and hatch's cel material (render/city/supplyView), shaded so the Destroid casts on them (#2157). */
	let cel: ShaderMaterial | null = null;
	const celMesh = (name: string, g: Geometry) => {
		cel ??= celMaterial(scene, look, 'Strike: hatch shaft', undefined, true);
		const m = new BabylonMesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = cel;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		m.setEnabled(false);
		return m;
	};
	const celBox = (
		name: string,
		w: number,
		h: number,
		d: number,
		c: readonly [number, number, number]
	) => {
		const g = celGeometry();
		g.box([0, 0, 0], [w / 2, h / 2, d / 2], c);
		return celMesh(`Strike: hatch ${name}`, g);
	};
	// The shaft's walls, in the world: built for the strike's shaft, again only if it moves.
	let shaft: { mesh: Mesh; key: string } | null = null;
	const shaftFor = (s: LiftShaft): Mesh => {
		const key = `${s.corners.flat().join()},${s.top},${s.foot}`;
		if (shaft?.key === key) return shaft.mesh;
		shaft?.mesh.dispose();
		const mesh = celMesh('Strike: hatch shaft walls', shaftModel(s));
		// Seen through the opening: after the world, with the deck and the Destroid (render/portal).
		rankDraw(mesh, 3);
		// Concrete standing under the street: it casts on the deck and the Destroid in it (#1650).
		castShadow(scene, [mesh]);
		shaft = { mesh, key };
		return mesh;
	};
	const makeHatch = () => {
		const L = STRIKE_LOOK;
		const w = L.hatchWide,
			l = L.hatchLong,
			r = L.hatchRim;
		let holes: Mesh[];
		let deck: Mesh;
		if (portal) {
			// 1 and 2 (render/portal): the opening clears the street's depth where it shows.
			const hole = CreatePlane('Strike: hatch opening', { width: w, height: l }, scene);
			hole.rotation.x = Math.PI / 2;
			hole.bakeCurrentTransformIntoVertices();
			hole.material = plainMaterial(scene, 'Strike: hatch opening', false, HATCH_BIT, HATCH_BIT);
			const reset = hole.clone('Strike: hatch depth reset');
			reset.material = plainMaterial(
				scene,
				'Strike: hatch depth reset',
				true,
				HATCH_BIT,
				HATCH_BIT
			);
			holes = [hole, reset];
			for (const m of holes) {
				m.renderingGroupId = WORLD_GROUP;
				m.isPickable = false;
				m.setEnabled(false);
				mats.push(m.material!);
			}
			rankDraw(hole, 1);
			rankDraw(reset, 2);
			// The hangar lift's deck (render/city/liftShaftView), a metre inside the opening.
			deck = celMesh('Strike: hatch deck', deckModel((w - 1) / 2, (l - 1) / 2));
			rankDraw(deck, 3);
		} else {
			holes = [box('shaft', w, 0.1, l, glow(scene, 'Strike: hatch shaft', L.shaftColour))];
			deck = celBox('deck', w - 1, 1.2, l - 1, L.deckColour);
			mats.push(holes[0]!.material!);
		}
		const rims = [
			celBox('rim a', r, 0.3, l + 2 * r, L.rimColour),
			celBox('rim b', r, 0.3, l + 2 * r, L.rimColour),
			celBox('rim c', w, 0.3, r, L.rimColour),
			celBox('rim d', w, 0.3, r, L.rimColour)
		];
		const doors = [
			celBox('door a', w, 0.4, l / 2, L.doorColour),
			celBox('door b', w, 0.4, l / 2, L.doorColour)
		];
		const edges = [
			celBox('edge a', w, 0.45, 0.8, L.rimColour),
			celBox('edge b', w, 0.45, 0.8, L.rimColour)
		];
		hatch = { all: [...holes, ...rims, ...doors, ...edges, deck], holes, rims, doors, edges, deck };
		// The opening is the hole in the street, no solid; the rims, doors and deck stand and cast (#1650).
		noShadow(holes, 'ground');
		castShadow(scene, [...rims, ...doors, ...edges, deck]);
		return hatch;
	};
	const mats: Material[] = [];
	/** The Destroid's meshes drawn through the opening (render/portal): once, as its model loads. */
	let destroidRanked = false;
	const placeHatch = (h: NonNullable<StrikeFrame['hatch']>) => {
		const parts = hatch ?? makeHatch();
		const ux = Math.sin(h.yaw),
			uz = Math.cos(h.yaw);
		const put = (m: Mesh, across: number, y: number, along: number) => {
			m.position.set(h.at.x + uz * across + ux * along, y, h.at.z - ux * across + uz * along);
			m.rotation.y = h.yaw;
			m.setEnabled(true);
		};
		const L = STRIKE_LOOK;
		const g = h.at.y;
		for (const m of parts.holes) put(m, 0, g + 0.22, 0);
		const half = (L.hatchWide + L.hatchRim) / 2,
			end = (L.hatchLong + L.hatchRim) / 2;
		put(parts.rims[0]!, -half, g + 0.3, 0);
		put(parts.rims[1]!, half, g + 0.3, 0);
		put(parts.rims[2]!, 0, g + 0.3, -end);
		put(parts.rims[3]!, 0, g + 0.3, end);
		// The doors part along the street, each sliding its own length out over the road.
		const slide = (L.hatchLong / 2) * Math.min(1, Math.max(0, h.open));
		for (const k of [0, 1]) {
			const sgn = k ? 1 : -1;
			const along = sgn * (L.hatchLong / 4 + slide);
			put(parts.doors[k]!, 0, g + 0.5, along);
			put(parts.edges[k]!, 0, g + 0.52, along - sgn * (L.hatchLong / 4 - 0.4));
		}
		if (portal) {
			// The deck rides the shaft, its top under the Monster's soles, never over the street.
			put(parts.deck, 0, Math.min(g, h.deck), 0);
			shaftFor(h.shaft).setEnabled(true);
			if (destroidSet && !destroidRanked) {
				destroidRanked = true;
				for (const m of destroidSet.meshes()) rankDraw(m, 3);
			}
		} else {
			parts.deck.setEnabled(h.deck > g - 2);
			if (h.deck > g - 2) put(parts.deck, 0, Math.min(g, h.deck) - 0.6, 0);
		}
	};

	const show = <T>(
		pool: { list: Mesh[]; get(i: number): Mesh },
		items: readonly T[],
		place: (m: Mesh, t: T) => void
	) => {
		items.forEach((t, i) => {
			const m = pool.get(i);
			place(m, t);
			m.setEnabled(true);
		});
		for (let i = items.length; i < pool.list.length; i++) pool.list[i]!.setEnabled(false);
	};

	return {
		frame(f) {
			at.set(f.eye.x, f.eye.y, f.eye.z);
			if (beaconSet) {
				shownBeacons = f.beacons;
				beaconSet.replace(
					f.beacons.map((b, i) => ({
						...seed(BEACON_ITEM),
						x: b.x,
						y: b.y,
						z: b.z,
						yaw: b.yaw,
						prop: i
					}))
				);
				beaconSet.setEye(at);
				beaconSet.updateFixed(at);
			}
			if (destroidSet) {
				const d = f.destroid;
				if (d) {
					const { pose: p, gait: g } = d;
					const world = Matrix.RotationY(p.yaw).multiply(
						Matrix.Translation(p.at.x, p.at.y, p.at.z)
					);
					const fwd = DESTROID_FORWARD;
					const legs: [ItemRef, Vector3, number][] = [
						[LEG_A, pivots.legA, 0],
						[LEG_B, pivots.legB, 1]
					];
					for (const [item, pivot, k] of legs) {
						const leg = g.legs[k]!;
						const m = matrices.get(item) ?? new Matrix();
						pose(gaitPose, pivot, -leg.swing * fwd, 0, new Vector3(0, leg.lift, 0), world);
						// Its stance first: the sole flat on level ground (#1648), then the stride.
						stances.get(item)!.multiplyToRef(gaitPose, m);
						matrices.set(item, m);
					}
					const body = matrices.get(BODY) ?? new Matrix();
					pose(
						gaitPose,
						pivots.body,
						-g.recoil * fwd,
						g.sway,
						new Vector3(0, g.rise, -g.kick * fwd),
						world
					);
					stances.get(BODY)!.multiplyToRef(gaitPose, body);
					matrices.set(BODY, body);
					const place = { ...seed(BODY), x: p.at.x, y: p.at.y, z: p.at.z };
					destroidSet.replace([place, { ...place, item: LEG_A }, { ...place, item: LEG_B }]);
				} else destroidSet.replace([]);
				destroidSet.setEye(at);
				destroidSet.updateFixed(at);
			}
			show(
				shells,
				f.rounds.filter((r) => r.kind === 'shell'),
				(m, r) => {
					m.position.set(r.at.x, r.at.y, r.at.z);
					m.scaling.setAll(r.size ?? 1);
				}
			);
			show(
				missiles,
				f.rounds.filter((r) => r.kind === 'missile'),
				(m, r) => {
					m.position.set(r.at.x, r.at.y, r.at.z);
					const z = r.size ?? 1;
					m.scaling.set(
						STRIKE_LOOK.missile * z,
						STRIKE_LOOK.missile * z,
						STRIKE_LOOK.missileLong * z
					);
					const h = r.heading;
					const yaw = Math.atan2(h.x, h.z);
					const pitch = -Math.atan2(h.y, Math.hypot(h.x, h.z));
					Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, m.rotationQuaternion!);
				}
			);
			const spin = (f.ms / 1000) * STRIKE_LOOK.markSpin;
			show(marks, f.marks, (m, p) => {
				m.position.set(p.x, p.y + STRIKE_LOOK.markUp + Math.sin(spin * 1.3) * 0.4, p.z);
				m.rotation.y = spin;
			});
			if (f.hatch) placeHatch(f.hatch);
			else if (hatch) {
				for (const m of hatch.all) m.setEnabled(false);
				shaft?.mesh.setEnabled(false);
			}
			if (cel) cel.setVector3('eye', at);
			const lit = !!f.lamp && Math.sin((f.ms / 1000) * STRIKE_LOOK.lampHz * Math.PI * 2) > -0.2;
			lamp.setEnabled(lit);
			if (f.lamp && lit) lamp.position.set(f.lamp.x, f.lamp.y + STRIKE_LOOK.lampUp, f.lamp.z);
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const s of [beaconSet, destroidSet]) {
				if (!s) continue;
				const n = s.stats();
				drawCalls += n.drawCalls;
				triangles += n.triangles;
			}
			for (const m of [
				...shells.list,
				...missiles.list,
				...marks.list,
				lamp,
				...(hatch?.all ?? []),
				...(shaft ? [shaft.mesh] : [])
			])
				if (m.isEnabled()) {
					drawCalls++;
					triangles += m.getTotalIndices() / 3;
				}
			return { drawCalls, triangles };
		},
		dispose() {
			disposed = true;
			beaconSet?.dispose();
			destroidSet?.dispose();
			for (const m of [...shells.list, ...missiles.list, ...marks.list, lamp]) m.dispose();
			for (const m of [shellMat, missileMat, markMat, lampMat, ...mats]) m.dispose();
			for (const m of hatch?.all ?? []) m.dispose();
			shaft?.mesh.dispose();
			cel?.dispose();
		}
	};
}
