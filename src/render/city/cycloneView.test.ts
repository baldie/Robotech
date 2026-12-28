// The Cyclone in the town (#2894, #2910): the baked model as the view draws it,
// and the stand-in it falls back to.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { createArmour, CYCLONE_SIZE, type Drive } from '../../core/drive';
import { carCaster } from '../casters';
import { auditShadows } from '../shadowPolicy';
import { createArmourLook } from './cycloneArmour';
import { JET } from './cycloneJet';
import { coarse } from './cycloneShadow';
import { FILL, fillAt } from './cycloneFittings';
import { loadCyclone, CYCLONE_URLS, WHEEL_RADIUS, type CycloneModels } from './cycloneModel';
import { cycloneWheel, STAND_IN } from './cycloneStandIn';
import { createCycloneView, WRECK, type CyclonePose } from './cycloneView';
import { CITY_LOOK } from './looks';

const EYE = { x: 0, y: 2, z: -6 };
const LEVEL = { pitch: 0, roll: 0, lift: 0 };

describe('the Cyclone’s stand-in (#2894)', () => {
	const scene = new Scene(new NullEngine());
	const view = createCycloneView(scene, CITY_LOOK);
	const stand = (z: number, steer = 0) =>
		view.frame({ at: { x: 0, y: 0, z }, heading: 0, steer, stance: LEVEL }, EYE, 0);

	it('is the size core rides, wheels on the road', () => {
		stand(0);
		const lo = new Vector3(Infinity, Infinity, Infinity);
		const hi = new Vector3(-Infinity, -Infinity, -Infinity);
		for (const m of view.meshes()) {
			m.computeWorldMatrix(true);
			const { minimumWorld, maximumWorld } = m.getBoundingInfo().boundingBox;
			lo.minimizeInPlace(minimumWorld);
			hi.maximizeInPlace(maximumWorld);
		}
		expect(lo.y).toBeCloseTo(0, 1);
		expect(hi.y - lo.y).toBeCloseTo(CYCLONE_SIZE.h, 1);
		expect(hi.x - lo.x).toBeCloseTo(CYCLONE_SIZE.hw * 2, 1);
		expect(hi.z - lo.z).toBeCloseTo(CYCLONE_SIZE.hd * 2, 1);
	});

	it('is one flat colour, and casts', () => {
		const colours = new Set<string>();
		for (const m of view.meshes()) {
			const c = m.getVerticesData('color')!;
			for (let i = 0; i < c.length; i += 4) colours.add([c[i], c[i + 1], c[i + 2]].join());
		}
		expect(colours.size).toBe(1);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('has wheels whose every face looks outward, so the sun lights them as it does the body', () => {
		const { positions: p, normals: n } = cycloneWheel();
		for (let i = 0; i < p.length; i += 9) {
			const mid = [0, 1, 2].map((k) => (p[i + k]! + p[i + 3 + k]! + p[i + 6 + k]!) / 3);
			const out = mid[0]! * n[i]! + mid[1]! * n[i + 1]! + mid[2]! * n[i + 2]!;
			expect(out, `face ${i / 9}`).toBeGreaterThan(0);
		}
	});

	it('turns its wheels as far as it goes, and not for a jump back to its start', () => {
		const [, front, rear] = view.meshes();
		stand(0);
		const from = rear!.rotation.x;
		stand(0.5, 1);
		expect(rear!.rotation.x - from).toBeCloseTo(0.5 / STAND_IN.wheel, 5);
		expect(front!.rotation.x).toBe(rear!.rotation.x);
		expect(front!.rotation.y).toBeGreaterThan(0.1);
		const was = rear!.rotation.x;
		stand(300);
		expect(rear!.rotation.x).toBe(was);
	});
});

describe('the Cyclone, drawn in the town (#2910)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const data = (url: string) => `data:;base64,${readFileSync(`public${url}`).toString('base64')}`;
	let files: CycloneModels;
	let view: ReturnType<typeof createCycloneView>;
	const pose = (more: Partial<CyclonePose> = {}, clock = 0) =>
		view.frame(
			{ at: { x: 0, y: 0, z: 0 }, heading: 0, steer: 0, stance: LEVEL, ...more },
			EYE,
			clock
		);
	const mesh = (name: string): AbstractMesh => {
		const found = view.meshes().find((m) => m.name === name);
		expect(found, name).toBeDefined();
		return found!;
	};
	const rider = () => view.meshes().find((m) => m.name.startsWith('Rider'))!;
	const node = (name: string) => {
		const root = scene.transformNodes.find((n) => n.name === 'Cyclone' && n.isEnabled())!;
		return root.getChildTransformNodes(false, (n) => n.name === name)[0]!;
	};
	/** The skinned corners' box in the scene (m). */
	const box = (m: AbstractMesh) => {
		m.computeWorldMatrix(true);
		m.skeleton!.prepare(true);
		const at = m.getPositionData(true)!;
		const lo = new Vector3(Infinity, Infinity, Infinity);
		const hi = lo.scale(-1);
		for (let i = 0; i < at.length; i += 3) {
			const p = Vector3.TransformCoordinates(Vector3.FromArray(at, i), m.getWorldMatrix());
			lo.minimizeInPlace(p);
			hi.maximizeInPlace(p);
		}
		return { lo, hi };
	};

	beforeAll(async () => {
		// The pipeline's loader sets the decoders to the local ones: no network.
		await loadInBabylon(`public${CYCLONE_URLS.rider}`);
		files = await loadCyclone(scene, {
			cyclone: data(CYCLONE_URLS.cyclone),
			rider: data(CYCLONE_URLS.rider)
		});
		const load = Promise.resolve(files);
		view = createCycloneView(scene, CITY_LOOK, load);
		expect(view.meshes()).toHaveLength(0);
		await load;
	});
	afterAll(() => engine.dispose());

	it('is about the size core rides, wheels on the road, and casts', () => {
		pose();
		const { lo, hi } = box(view.meshes()[0]!);
		expect(Math.abs(lo.y)).toBeLessThan(0.04);
		expect(Math.abs(hi.z - lo.z - CYCLONE_SIZE.hd * 2)).toBeLessThan(0.2);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('has its rider only while ridden, and its stand down only while not', () => {
		pose();
		expect(view.rides).toBe(true);
		expect(rider().isEnabled()).toBe(false);
		expect(mesh('Cyclone stand').isEnabled()).toBe(true);
		pose({ ridden: true });
		expect(rider().isEnabled()).toBe(true);
		expect(mesh('Cyclone stand').isEnabled()).toBe(false);
	});

	it('says where its rider’s hips are, for the belt, and how the bike leans (#3436)', () => {
		pose();
		expect(view.hips()).toBeNull();
		pose({ ridden: true, at: { x: 5, y: 0, z: 7 } });
		const { at } = view.hips()!;
		expect(Math.hypot(at.x - 5, at.z - 7)).toBeLessThan(0.6);
		expect(at.y).toBeGreaterThan(0.5);
		expect(at.y).toBeLessThan(1.1);
	});

	it('lights its lamps while the engine runs, and goes dark when it stops', () => {
		const brightest = () =>
			Math.max(
				...Array.from(mesh('Cyclone lamps').getVerticesData('color')!).filter((_, i) => i % 4 < 3)
			);
		pose({ running: true });
		expect(mesh('Cyclone lamplight').isEnabled()).toBe(true);
		expect(brightest()).toBe(1);
		// A dry tank: still ridden, engine out.
		pose({ ridden: true });
		expect(mesh('Cyclone lamplight').isEnabled()).toBe(false);
		expect(brightest()).toBeLessThan(0.2);
	});

	it('rolls its wheels as far as it goes, and not for a jump', () => {
		const spun = () => {
			const q = node('Wheel.Rear').rotationQuaternion!;
			return [q.x, q.y, q.z, q.w];
		};
		pose();
		const still = spun();
		pose({ at: { x: 0, y: 0, z: 300 } });
		expect(spun()).toEqual(still);
		pose();
		expect(spun()).toEqual(still);
		// A quarter turn: half of it is what a quaternion's dot says.
		pose({ at: { x: 0, y: 0, z: (WHEEL_RADIUS * Math.PI) / 2 } });
		const dot = spun().reduce((sum, v, i) => sum + v * still[i]!, 0);
		expect(Math.abs(dot)).toBeCloseTo(Math.SQRT1_2, 4);
	});

	it('leans into the corner as core says, about its tyres', () => {
		pose({ stance: { pitch: 0, roll: -0.4, lift: 0 }, ridden: true });
		const { lo, hi } = box(rider());
		expect(Math.abs(lo.x + hi.x) / 2).toBeGreaterThan(0.2);
		pose({ ridden: true });
	});

	it.each([
		[0.5, 'Wheel.Rear', 'Wheel.Front'],
		[-0.12, 'Wheel.Front', 'Wheel.Rear']
	])(
		'with a wheel up by %s stands on the other, %s, leant over or not (#3235)',
		(wheelie, on, up) => {
			const at = (name: string) => {
				node(name).computeWorldMatrix(true);
				return node(name).getAbsolutePosition().clone();
			};
			for (const stance of [LEVEL, { pitch: -0.1, roll: -0.4, lift: 0.05 }]) {
				pose({ stance, heading: 0.6, ridden: true });
				const [stays, lifts] = [at(on), at(up)];
				pose({ stance: { ...stance, wheelie }, heading: 0.6, ridden: true });
				expect(Vector3.Distance(at(on), stays)).toBeLessThan(0.005);
				expect(at(up).y - lifts.y).toBeGreaterThan(0.1);
				// The rider goes with it.
				expect(rider().isEnabled()).toBe(true);
			}
			pose({ ridden: true });
		}
	);

	it.each([-1, -0.5, 0, 0.5, 1])('keeps both fists on the grips with the bars at %s', (steer) => {
		pose({ ridden: true, steer: 0 });
		const inBars = (side: string) => {
			for (const n of scene.transformNodes) n.computeWorldMatrix(true);
			const bars = node('Steer').getWorldMatrix().clone().invert();
			return Vector3.TransformCoordinates(node(`hand_${side}`).getAbsolutePosition(), bars);
		};
		const rest = { L: inBars('L'), R: inBars('R') };
		// Held alike on either side of the bars.
		expect(rest.L.x).toBeCloseTo(-rest.R.x, 1);
		expect(rest.L.y).toBeCloseTo(rest.R.y, 2);
		pose({ ridden: true, steer });
		for (const side of ['L', 'R'] as const)
			expect(Vector3.Distance(inBars(side), rest[side]), side).toBeLessThan(0.01);
	});

	it('has no part or limb jump as it changes and changes back, however it was moving (#3298)', () => {
		const names = [
			...['head', 'hand_L', 'hand_R', 'foot_L', 'foot_R', 'spine'],
			...['Part.Arma002', 'Part.COSTIZ004', 'Wheel.Front', 'Steer']
		];
		const places = () => {
			for (const n of scene.transformNodes) n.computeWorldMatrix(true);
			return names.map((n) => node(n).getAbsolutePosition().clone());
		};
		const look = createArmourLook();
		const FRAME = 1000 / 60;
		let clock = 0;
		let last: Vector3[] | null = null;
		/** One frame, and the furthest any of them went in it (m). */
		const frame = (k: number, up: boolean, more: { fires?: boolean; steer?: number }) => {
			const armour = { ...createArmour(), k, up };
			const gun = { ...armour.gun, gunIdleMs: more.fires ? 0 : null };
			const drive = {
				heading: 0,
				vx: 0,
				vy: 0,
				vz: 0,
				armour: { ...armour, gun }
			} as unknown as Drive;
			clock += FRAME;
			const steer = more.steer ?? 0;
			pose({
				ridden: true,
				steer,
				armour: look(drive, { pitch: 0.4, stride: 0.3, gait: 0 }, clock)
			});
			const now = places();
			const most = last ? Math.max(...now.map((p, i) => Vector3.Distance(p, last![i]!))) : 0;
			last = now;
			return most;
		};
		const ticks = 45;
		const went = { up: [] as number[], down: [] as number[] };
		frame(0, false, { steer: 1 });
		for (let i = 1; i <= ticks; i++) went.up.push(frame(i / ticks, true, { steer: 1 }));
		for (let i = 0; i < 60; i++) went.up.push(frame(1, true, { fires: true }));
		for (let i = 1; i <= ticks; i++) went.down.push(frame(1 - i / ticks, false, { steer: 1 }));
		for (let i = 0; i < 3; i++) went.down.push(frame(0, false, { steer: 1 }));
		// The clip's own quickest frame, bars straight and stood still, is the measure.
		const clip = Math.max(
			...Array.from({ length: ticks + 1 }, (_, i) => {
				pose({ ridden: true, armour: { k: i / ticks, stance: null } });
				const now = places();
				const by = i ? Math.max(...now.map((p, n) => Vector3.Distance(p, last![n]!))) : 0;
				last = now;
				return by;
			})
		);
		expect(Math.max(...went.up), 'standing up').toBeLessThan(clip * 1.25);
		expect(Math.max(...went.down), 'folding').toBeLessThan(clip * 1.25);
		// At the ends it is slower than that: the frame it leaves its feet (half a metre, before), and the one it is a bike.
		expect(went.down[0]).toBeLessThan(clip / 3);
		expect(went.down[ticks - 1]).toBeLessThan(0.05);
		expect(went.down[ticks]).toBeLessThan(0.01);
		pose({ ridden: true });
	});

	it('stopped dead by a wall, comes up out of its lean over a moment, not at once (#3303)', () => {
		const look = createArmourLook();
		const armour = { ...createArmour(), k: 1, up: true };
		let clock = 0;
		const lean = (vz: number) => {
			clock += 1000 / 60;
			const drive = { heading: 0, vx: 0, vy: 0, vz, armour } as unknown as Drive;
			return look(drive, { pitch: 0, stride: 0, gait: 1 }, clock)!.stance!.lean.ahead;
		};
		let last = 0;
		let most = 0;
		const run = (vz: number, frames: number) => {
			for (let i = 0; i < frames; i++) {
				const now = lean(vz);
				most = Math.max(most, Math.abs(now - last));
				last = now;
			}
			return last;
		};
		expect(run(16, 90)).toBeCloseTo(0.385, 2);
		expect(run(0, 90)).toBeCloseTo(0, 2);
		expect(most).toBeLessThan(0.385 / 5);
		expect(most).toBeGreaterThan(0);
	});

	it('eases up onto its jets and down off them, and they go with its back (#3393)', () => {
		const look = createArmourLook();
		const jet = mesh('Cyclone afterburners');
		let clock = 0;
		const frame = (hover: boolean, vz: number, burnMs = 0) => {
			clock += 1000 / 60;
			const armour = {
				...{ ...createArmour(), k: 1, up: true },
				...(hover ? { hover } : {}),
				...(burnMs ? { burnMs } : {})
			};
			const drive = { heading: 0, vx: 0, vy: 0, vz, armour } as unknown as Drive;
			const now = look(drive, { pitch: 0, stride: 0, gait: 1 }, clock)!;
			pose({ ridden: true, armour: now });
			return now;
		};
		for (let i = 0; i < 60; i++) frame(false, 0);
		expect(jet.isEnabled()).toBe(false);
		/** Where the first nozzle is in the world. */
		const nozzle = () => {
			for (const n of scene.transformNodes) n.computeWorldMatrix(true);
			const at = Vector3.FromArray(jet.getVerticesData('position')!, 0);
			return Vector3.TransformCoordinates(at, jet.computeWorldMatrix(true));
		};
		const stood = nozzle();
		expect(stood.y).toBeCloseTo(JET.up, 1);
		expect(stood.z).toBeCloseTo(-JET.behind, 1);
		let last = 0;
		for (let i = 0; i < 60; i++) {
			const { glide, burn } = frame(true, 16);
			expect(burn).toBe(0);
			expect(glide! - last).toBeLessThan(0.2);
			last = glide!;
		}
		expect(last).toBeCloseTo(1, 1);
		expect(jet.isEnabled()).toBe(true);
		// Leant into it, its back is further ahead, and so are they.
		expect(nozzle().z).toBeGreaterThan(stood.z + 0.1);
		for (let i = 0; i < 60; i++) {
			const { glide } = frame(false, 0);
			expect(last - glide!).toBeLessThan(0.2);
			last = glide!;
		}
		frame(false, 0);
		for (let i = 0; i < 30; i++) frame(false, 0);
		expect(jet.isEnabled()).toBe(false);
		// A jump's still light them.
		for (let i = 0; i < 5; i++) frame(false, 0, 500);
		expect(jet.isEnabled()).toBe(true);
		pose({ ridden: true });
	});

	it('off at a sprint from a stand, or down into one from a jump, never lifts a knee (#3393)', () => {
		const look = createArmourLook();
		let clock = 0;
		const frame = (vz: number, more: { hover?: true; air?: true }) => {
			clock += 1000 / 60;
			const { hover, air } = more;
			const armour = { ...createArmour(), k: 1, up: true, ...(hover ? { hover } : {}) };
			const drive = { heading: 0, vx: 0, vy: 0, vz, armour, ...(air ? { air } : {}) };
			return look(drive as unknown as Drive, { pitch: 0, stride: 0.3, gait: 1 }, clock)!.stance!;
		};
		for (let i = 0; i < 30; i++) frame(0, {});
		for (let i = 0; i < 30; i++) expect(frame(1.7 + i, { hover: true }).steps).toBeLessThan(0.05);
		for (let i = 0; i < 30; i++) frame(16, { air: true });
		for (let i = 0; i < 30; i++) expect(frame(16, { hover: true }).steps).toBeLessThan(0.05);
		// Out of a jog its legs leave their run over a moment, and take it up again over one.
		for (let i = 0; i < 90; i++) frame(10, {});
		let last = 1;
		for (const hover of [true, false]) {
			for (let i = 0; i < 90; i++) {
				const { steps } = frame(10, hover ? { hover } : {});
				expect(Math.abs(steps! - last)).toBeLessThan(0.2);
				last = steps!;
			}
			expect(last).toBeCloseTo(hover ? 0 : 1, 1);
		}
	});

	it('burnt out, lies on its side with nobody on it, dark, and is put right for the next run', () => {
		pose({ ridden: true, running: true });
		const whole = box(view.meshes()[0]!);
		pose({ ridden: true, running: true, wreck: true });
		expect(rider().isEnabled()).toBe(false);
		expect(mesh('Cyclone lamplight').isEnabled()).toBe(false);
		const down = box(view.meshes()[0]!);
		expect(down.hi.y).toBeLessThan(whole.hi.y * 0.75);
		// On the road: neither sunk in it nor hung over it.
		expect(down.lo.y).toBeGreaterThan(-0.15);
		expect(down.lo.y).toBeLessThan(0.05);
		for (const name of WRECK.gone) expect(node(name).scaling.length()).toBe(0);
		pose();
		const again = box(view.meshes()[0]!);
		expect(Vector3.Distance(again.hi, whole.hi)).toBeLessThan(1e-3);
		expect(Vector3.Distance(again.lo, whole.lo)).toBeLessThan(1e-3);
	});

	it('burns one bike and not another', () => {
		const other = createCycloneView(scene, CITY_LOOK, Promise.resolve(files));
		return Promise.resolve().then(() => {
			expect(other.meshes()[0]!.material).not.toBe(view.meshes()[0]!.material);
			other.dispose();
		});
	});

	it('takes a cell under its lid, then shuts it', () => {
		const lid = () => node('Part.tapa008').position.clone();
		pose({}, 1000);
		const shut = lid();
		view.fill(1000);
		pose({}, 1000 + FILL.down * 1000);
		expect(mesh('Cyclone cell').isEnabled()).toBe(true);
		expect(Vector3.Distance(lid(), shut)).toBeGreaterThan(0.03);
		pose({}, 1001 + FILL.shut * 1000);
		expect(mesh('Cyclone cell').isEnabled()).toBe(false);
		expect(Vector3.Distance(lid(), shut)).toBeLessThan(1e-6);
	});

	it('casts in the fine map while ridden, its coarse copy a phone’s cascades can afford', () => {
		pose({ ridden: true });
		const its = carCaster(scene)!;
		expect(its.meshes).toContain(view.meshes()[0]);
		const copy = its.bike!.coarse[0]!;
		// A fifth of what a phone's cascades may spend on everything (16,000).
		expect(copy.getTotalIndices() / 3).toBeLessThan(3200);
		expect(copy.getTotalIndices() / 3).toBeGreaterThan(300);
		pose();
		expect(carCaster(scene)).toBeNull();
	});

	it('draws the stand-in where the model cannot load', async () => {
		const said = vi.spyOn(console, 'error').mockImplementation(() => {});
		const load = Promise.reject(new Error('404'));
		const other = createCycloneView(scene, CITY_LOOK, load);
		await load.catch(() => {});
		expect(other.meshes().map((m) => m.name)).toContain('Cyclone body');
		expect(other.rides).toBe(false);
		expect(said).toHaveBeenCalledOnce();
		said.mockRestore();
		other.dispose();
	});
});

describe('its parts (#2910)', () => {
	it('draws corners together and leaves out what that flattens', () => {
		const flat = coarse(
			[0, 0, 0, 0.001, 0, 0, 1, 0, 0, 0, 1, 0],
			[0, 1, 2, 0, 2, 3, 1, 2, 3],
			0.06
		);
		expect(flat.positions).toHaveLength(9);
		expect(flat.indices).toHaveLength(3);
	});

	it('opens the lid before the cell goes in and shuts it after', () => {
		expect(fillAt(Number.NaN)).toBeNull();
		expect(fillAt(FILL.shut)).toBeNull();
		expect(fillAt(FILL.lid)).toEqual({ lid: 1, down: 0 });
		expect(fillAt(FILL.hold)).toEqual({ lid: 1, down: 1 });
	});
});
