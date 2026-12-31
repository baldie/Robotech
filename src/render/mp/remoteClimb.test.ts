// Another player's pilot climbs out of their Veritech and back in (#4084), told by
// the body their pose is in, wherever they are drawn already.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { ParkedCraft, Pose } from '../../core/net/mp/messages';
import type { Climbing } from '../climb';
import { createRemoteSeats, type CraftCopy } from './remoteCraft';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

/** A parked Guardian, its soles on the street. */
const parked: ParkedCraft = {
	form: 'guardian',
	progress: 1,
	stand: 0,
	park: 1,
	x: 20,
	y: 7.9,
	z: 0,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1
};
const inIt = (tick: number, over: Partial<Pose> = {}): Pose => ({
	tick,
	body: 'craft',
	...parked,
	...over
});
const beside = (tick: number, over: Partial<Pose> = {}): Pose => ({
	...inIt(tick),
	form: 'fighter',
	progress: 0,
	park: 0,
	body: 'pilot',
	x: 15.6,
	y: 0,
	z: 0.5,
	parked,
	...over
});

/** The seats drawn, each pilot's copy with what it was last shown, and the seated figure's last word. */
function drawn(climbs = true) {
	const pilots: { climb: Climbing | null; gone: boolean; ready: boolean }[] = [];
	let seated: boolean | null = null;
	let loads = true;
	const seats = createRemoteSeats(
		{
			craft: () => ({
				root: new TransformNode('mp-craft', scene),
				meshes: [MeshBuilder.CreateBox('hull', {}, scene)],
				form: () => undefined,
				cockpit: (_, on) => void (seated = on),
				dispose: () => undefined
			}),
			pilot: (): CraftCopy => {
				const made = { climb: null as Climbing | null, gone: false, ready: loads };
				pilots.push(made);
				return {
					root: new TransformNode('mp-pilot', scene),
					meshes: [],
					ready: () => made.ready,
					place: (_, climb) => void (made.climb = climb ?? null),
					dispose: () => void (made.gone = true)
				};
			}
		},
		true,
		true,
		true,
		climbs
	);
	const show = (pose: Pose, over: Partial<RemotePlayer> = {}) =>
		seats.update([{ id: 2, name: 'Ada', colour: '#22ccaa', pose, ...over }]);
	return {
		pilots,
		show,
		seats,
		seated: () => seated,
		loading: () => void (loads = false)
	};
}

describe("another player's climb (#4084)", () => {
	it('out: from the seat to their feet, over in half a second, and none for a page that has it off', () => {
		const d = drawn();
		d.show(inIt(100));
		d.show(beside(102));
		expect(d.pilots[0]!.climb).not.toBeNull();
		expect(d.pilots[0]!.climb!.y).toBeGreaterThan(6);
		const heights: number[] = [];
		for (let t = 104; t < 130; t += 2) {
			d.show(beside(t));
			heights.push(d.pilots[0]!.climb?.y ?? 0);
		}
		expect(heights.at(-1)).toBe(0);
		expect(heights.filter((y) => y > 1).length).toBeGreaterThan(3);
		d.show(beside(131));
		expect(d.pilots[0]!.climb).toBeNull();
		const off = drawn(false);
		off.show(inIt(100));
		off.show(beside(102));
		expect(off.pilots[0]!.climb).toBeNull();
	});

	it('in: their pilot goes up to the seat, which is empty until they are there', () => {
		const d = drawn();
		d.show(beside(100));
		d.show(inIt(102));
		expect(d.pilots[0]).toMatchObject({ gone: false });
		expect(d.pilots[0]!.climb).not.toBeNull();
		expect(d.seated()).toBe(false);
		for (let t = 104; t < 124; t += 2) d.show(inIt(t));
		expect(d.pilots[0]!.climb!.y).toBeGreaterThan(4);
		for (let t = 124; t < 134; t += 2) d.show(inIt(t));
		expect(d.pilots[0]!.gone).toBe(true);
		expect(d.seated()).toBe(true);
		expect(d.pilots.length).toBe(1);
	});

	it('in and out again before they are up: the same pilot turns back, and nobody is left', () => {
		const d = drawn();
		d.show(beside(100));
		d.show(inIt(102));
		for (let t = 104; t < 118; t += 2) d.show(inIt(t));
		expect(d.pilots[0]!.climb).not.toBeNull();
		const high = d.pilots[0]!.climb!.y;
		d.show(beside(118));
		expect(d.pilots.length).toBe(1);
		expect(d.pilots[0]!.gone).toBe(false);
		expect(Math.abs(d.pilots[0]!.climb!.y - high)).toBeLessThan(2.5);
		for (let t = 120; t < 150; t += 2) d.show(beside(t));
		expect(d.pilots[0]!.climb).toBeNull();
		d.show(inIt(152));
		expect(d.pilots[0]!.climb).not.toBeNull();
		// Gone from the room on the way up.
		d.seats.update([]);
		expect(d.pilots[0]!.gone).toBe(true);
	});

	it('lost on foot by the machine, they do not climb into it, as one who got in does', () => {
		const lost = drawn();
		lost.show(beside(100));
		lost.show(inIt(102, { lost: true }));
		expect(lost.pilots[0]!.gone).toBe(true);
		const got = drawn();
		got.show(beside(100));
		got.show(inIt(102));
		expect(got.pilots[0]!.gone).toBe(false);
		// Lost on the way up, or their page stalled: nobody hangs in the air.
		got.show(inIt(104, { lost: true }));
		expect(got.pilots[0]!.gone).toBe(true);
		const stalled = drawn();
		stalled.show(inIt(100));
		stalled.show(beside(102));
		expect(stalled.pilots[0]!.climb).not.toBeNull();
		stalled.show(beside(104), { stalled: true });
		expect(stalled.pilots[0]!.climb).toBeNull();
	});

	it('in, on a page whose Veritech has not loaded, leaves nobody standing in the street', () => {
		let gone = false;
		const seats = createRemoteSeats(
			{
				craft: null,
				pilot: () => ({
					root: new TransformNode('mp-pilot', scene),
					meshes: [],
					dispose: () => void (gone = true)
				})
			},
			true,
			true,
			true,
			true
		);
		const show = (pose: Pose) => seats.update([{ id: 2, name: 'Ada', colour: '#22ccaa', pose }]);
		show(beside(100));
		expect(gone).toBe(false);
		show(inIt(102));
		expect(gone).toBe(true);
		show(beside(104));
		expect(seats.count).toBe(1);
	});

	it('out waits a moment for a pilot still loading, and no longer', () => {
		const d = drawn();
		d.loading();
		d.show(inIt(100));
		for (let t = 102; t < 114; t += 2) d.show(beside(t));
		expect(d.pilots[0]!.climb).not.toBeNull();
		const { y } = d.pilots[0]!.climb!;
		expect(y).toBeGreaterThan(6.5);
		for (let t = 114; t < 160; t += 2) d.show(beside(t));
		expect(d.pilots[0]!.climb).toBeNull();
	});
});
