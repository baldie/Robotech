// The sandstorm as it is drawn (#2899): nothing of it from town (#3445), and thick enough to hide the turn.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { INVID_WAVES } from '../../core/earth/invidWaves';
import { RINGS } from '../../core/earth/land';
import { YARD_MIDDLE } from '../../core/earth/passage';
import { STORM, stormOut } from '../../core/earth/storm';
import { cityHaze, type HazeAir } from '../city/hazePlugin';
import { cityLookOf, HAZE_UNIFORMS, setCityAir, setHaze } from '../city/haze';
import { TOWN_LIGHT } from '../city/townLight';
import { pickCityAir } from '../city/cityAir';
import { BACKDROP_GROUP } from '../groups';
import { shadowOptOut } from '../shadowPolicy';
import { createStormView } from './storm';
import { stormAir } from './stormAir';
import { stormShows } from './stormEdge';

const CLEAR = TOWN_LIGHT.hazeRange;
/** The eye rides this far off the player at the most (drive/camera, onfoot/camera). */
const BOOM = 8;
const along = (out: number) => stormAir(0, out, CLEAR);

function town() {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	setCityAir(scene, pickCityAir('', false), null, TOWN_LIGHT);
	const look = cityLookOf(scene);
	/** A material of the town's own, as setHaze leaves it. */
	const hazed = (name: string) => {
		const m = new ShaderMaterial(
			name,
			scene,
			{ vertexSource: 'void main() {}', fragmentSource: 'void main() {}' },
			{ attributes: ['position'], uniforms: [...HAZE_UNIFORMS, 'stormRise'] }
		);
		setHaze(m);
		return m;
	};
	const range = (m: ShaderMaterial) =>
		(m as unknown as { _vectors3: Record<string, Vector3> })._vectors3['hazeRange']!;
	const rise = (m: ShaderMaterial) =>
		(m as unknown as { _vectors4: Record<string, Vector4 | undefined> })._vectors4['stormRise'];
	const door = cityHaze(new StandardMaterial('a door', scene));
	const plugin = () =>
		(door.pluginManager!.getPlugin('CityHaze') as unknown as { look: HazeAir }).look;
	return { engine, scene, look, hazed, range, rise, plugin };
}

describe('the sandstorm drawn (#2899)', () => {
	it('closes in smoothly, far things first, and leaves the open ground clear', () => {
		for (const out of [0, 200, STORM.from - 1]) {
			expect(along(out)).toEqual({ dust: 0, range: CLEAR, veil: 0 });
		}
		let last = along(STORM.from);
		for (let out = STORM.from; out <= STORM.turn; out += 1) {
			const now = along(out);
			expect(now.range[1]).toBeLessThanOrEqual(last.range[1]);
			expect(now.range[2]).toBeGreaterThanOrEqual(last.range[2]);
			// Never a step you would see.
			expect(now.veil - last.veil).toBeLessThan(0.08);
			expect(now.dust - last.dust).toBeLessThan(0.08);
			last = now;
		}
		// The town is gone long before anything near is.
		const half = along((STORM.from + STORM.blind) / 2);
		expect(half.range[1]).toBeLessThan(150);
		expect(half.veil).toBeLessThan(0.35);
	});

	it('hides everything there is, wherever the eye is, whenever it turns someone', () => {
		for (let out = STORM.turn - STORM.back - BOOM; out <= STORM.turn + BOOM; out += 0.5) {
			expect(stormOut(0, out)).toBe(out);
			expect(along(out).veil).toBe(1);
		}
		expect(STORM.turn - STORM.back - BOOM).toBeGreaterThan(STORM.blind);
	});

	it('is not to be seen from town: a clear horizon, whichever way one looks (#3445)', () => {
		const { engine, scene, hazed, rise, plugin } = town();
		const sand = hazed('the sand');
		const view = createStormView(scene, false);
		for (const [x, z] of [
			[0, 0],
			[190, 0],
			[-300, 200],
			[0, 440]
		] as const) {
			view.frame({ x, z }, 16);
			expect(view.wall!.isEnabled()).toBe(false);
			expect(view.veil!.isEnabled()).toBe(false);
			expect(rise(sand)?.asArray() ?? [0, 0, 0, 0]).toEqual([0, 0, 0, 0]);
			expect(plugin().rise).toBeUndefined();
		}
		engine.dispose();
	});

	it('rises ahead of whoever nears the edge, little by little, and goes down behind them (#3445)', () => {
		const { engine, scene, hazed, rise, plugin } = town();
		const sand = hazed('the sand');
		const view = createStormView(scene, false);
		let last = 0;
		for (let out = 440; out <= STORM.from; out += 4) {
			view.frame({ x: 0, z: out }, 16);
			const up = rise(sand)?.z ?? 0;
			expect(up).toBeGreaterThanOrEqual(last);
			expect(up - last).toBeLessThan(0.05);
			last = up;
		}
		// Well up already where the air begins to close, and the way out, not the way back.
		expect(last).toBeGreaterThan(0.7);
		expect(rise(sand)!.y).toBe(1);
		expect(plugin().rise).toEqual(rise(sand)!.asArray());
		view.frame({ x: 0, z: 0 }, 16);
		expect(rise(sand)!.z).toBe(0);
		expect(plugin().rise).toBeUndefined();
		engine.dispose();
	});

	it('stands round the yard beyond the mesa as it did (#2905), and nowhere else', () => {
		const { engine, scene, hazed, rise } = town();
		const sand = hazed('the sand');
		const { wall, frame } = createStormView(scene, true);
		expect(wall!.renderingGroupId).toBe(BACKDROP_GROUP);
		expect(wall!.alwaysSelectAsActiveMesh).toBe(true);
		expect(shadowOptOut(wall!)?.reason).toBe('sky');
		frame(YARD_MIDDLE, 16);
		expect(wall!.isEnabled()).toBe(true);
		// Nothing there is lost in the town's horizon.
		expect(rise(sand)!.w).toBe(1);
		const at = wall!.getVerticesData('position')!;
		const seen = new Set<number>();
		for (let i = 0; i < at.length; i += 3)
			if (at[i + 1]! > 1)
				seen.add(
					Math.floor(((Math.atan2(at[i]!, at[i + 2]!) + Math.PI) / (2 * Math.PI)) * 24) % 24
				);
		expect(seen.size).toBe(24);
		frame({ x: 0, z: 0 }, 16);
		expect(wall!.isEnabled()).toBe(false);
		engine.dispose();
	});

	it('never lets a wave pop into view: lost where it sets out, and seen a little at a time (#3445)', () => {
		for (let k = 0; k < 24; k++) {
			const a = (k / 24) * Math.PI * 2;
			const [ux, uz] = [Math.sin(a), Math.cos(a)];
			// As ./invidWaves sets them out: off the end of the main street, the nearer of two rows.
			const at = (out: number) => ({ x: Math.sign(ux || 1) * RINGS.spine + ux * out, z: uz * out });
			const start = at(INVID_WAVES.from - 5);
			for (const eye of [
				{ x: 0, z: 0 },
				{ x: ux * 400, z: uz * 400 }
			]) {
				expect(stormShows(start, eye)).toBeLessThan(0.02);
				let last = 0;
				// 13 m/s over the sand: a tenth of a second at a time.
				for (let out = INVID_WAVES.from - 5; out > 560; out -= 1.3) {
					const now = stormShows(at(out), eye);
					expect(now - last).toBeLessThan(0.04);
					last = now;
				}
				expect(last).toBe(1);
			}
		}
	});

	it('thickens the air of everything the town hazes, and gives it back on the way out', () => {
		const { engine, scene, look, hazed, range, plugin } = town();
		const view = createStormView(scene, false);
		const wall = hazed('a wall');
		view.frame({ x: 0, z: STORM.blind }, 16);
		expect(range(wall).y).toBeLessThan(20);
		expect(plugin().hazeRange[1]).toBeLessThan(20);
		// Made while in the thick of it: hazed the same.
		const late = hazed('a wreck');
		view.frame({ x: 0, z: STORM.blind }, 16);
		expect(range(late).y).toBeLessThan(20);
		// One layer in front of the eye, whatever the device, and nothing at all in the clear.
		expect(view.veil!.isEnabled()).toBe(true);
		view.frame({ x: 0, z: 0 }, 16);
		for (const m of [wall, late]) expect(range(m).asArray()).toEqual([...look.hazeRange]);
		expect(plugin().hazeRange).toEqual(look.hazeRange);
		expect(view.veil!.isEnabled()).toBe(false);
		engine.dispose();
	});
});
