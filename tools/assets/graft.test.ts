import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CASING, MUZZLE_REACH } from '../../src/core/gun/casings';
import { FIGHTER_BARRELS } from '../../src/core/gun/gun';
import { PILOT_NODES, GLASS_NODE } from '../../src/render/cockpit';
import { readBattloid, vertices, type V } from './parkedPose.checks';

interface Doc {
	nodes: { name: string; translation?: number[]; children?: number[]; mesh?: number }[];
	animations: { name: string; channels: { target: { node: number; path: string } }[] }[];
	meshes: { primitives: unknown[] }[];
	images: { uri: string }[];
}
const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const at = (path: string) => join(ROOT, 'public/assets', path);
const read = (path: string) => JSON.parse(readFileSync(at(`${path}/scene.gltf`), 'utf8')) as Doc;

/** The New Veritech is today's with other bodies on it (#4282): whatever moves one moves the other. */
describe.each(['battloid', 'battloid-lite'])('the committed new-veritech %s', (variant) => {
	const doc = read(`new-veritech/${variant}`);
	const today = read('vermillion/battloid');

	it('has every pivot of today’s, in the same place, but the bigger gun’s (#4479)', () => {
		const pivots = (d: Doc) => {
			const root = d.nodes.find((n) => n.name === 'AssetRoot')!;
			return Object.fromEntries(
				root
					.children!.map((i) => d.nodes[i]!)
					.filter((n) => /^(Transform:|Gear)/.test(n.name) && !/GUN_Bone/.test(n.name))
					.map((n) => [n.name, (n.translation ?? [0, 0, 0]).map((x) => Number(x.toFixed(4)))])
			);
		};
		expect(pivots(doc)).toEqual(pivots(today));
	});

	it('has today’s clip, moving the same parts', () => {
		const moved = (d: Doc) =>
			d.animations[0]!.channels.map(
				(c) => `${d.nodes[c.target.node]!.name} ${c.target.path}`
			).sort();
		expect(doc.animations[0]!.name).toBe(today.animations[0]!.name);
		expect(moved(doc)).toEqual(moved(today));
	});

	it('brings today’s pilot, canopy glass and missiles, but none of its hull', () => {
		const names = new Set(doc.nodes.map((n) => n.name));
		for (const n of [...PILOT_NODES, GLASS_NODE]) expect(names).toContain(n);
		const under = (re: RegExp) => doc.nodes.find((n) => re.test(n.name))!.children ?? [];
		expect(under(/Wing\.R\./).length).toBeGreaterThan(1);
		expect(under(/BrakeFlaps\.R/)).toHaveLength(0);
	});

	it('carries the new GU-11 on the gun’s pivot, and nothing of the old gun (#4386)', () => {
		const gun = doc.nodes.find((n) => /GUN_Bone/.test(n.name))!.children!;
		expect(gun.map((i) => doc.nodes[i]!.name)).toEqual(['New:A:gun.Gu11Paint']);
		// The old gun's own paint, used by nothing else, went with it.
		expect(doc.images.map((i) => i.uri).join()).not.toContain('housing2.004_0_');
		const credit = readFileSync(at(`new-veritech/${variant}/license-gun.txt`), 'utf8');
		expect(credit).toContain('SianavaIV');
	});

	it('draws fewer parts than today’s lite one', () => {
		const draws = (d: Doc) =>
			d.nodes.reduce((n, x) => n + (x.mesh === undefined ? 0 : d.meshes[x.mesh]!.primitives.length), 0); // prettier-ignore
		expect(draws(doc)).toBeLessThan(draws(read('vermillion/battloid-lite')));
	});

	it('credits the makers of its parts', () => {
		const credit = readFileSync(at(`new-veritech/${variant}/license-parts.txt`), 'utf8');
		for (const maker of ['CANDYBARS', 'Southern Mountain', 'Crusty Bread'])
			expect(credit).toContain(maker);
	});
});

/** What is drawn as leaving the gun leaves the gun (#4386), today's and the old one alike. */
describe.each(['new-veritech', 'vermillion'] as const)('the gun of %s', (model) => {
	const ofGun = async () => {
		const doc = await readBattloid(model);
		const bone = doc
			.getRoot()
			.listNodes()
			.find((n) => /GUN_Bone/.test(n.getName()))!;
		const [x, y, z] = bone.getWorldTranslation();
		// As the game reads it, off the bone (#4479).
		const size = bone.getScale()[0];
		// As `vertices` has them: z toward the nose, which is where the barrels point at rest.
		return {
			size,
			bone: [x, y, -z] as V,
			at: vertices(doc, 0, (n) => n.getParentNode() === bone)
		};
	};
	const middle = (at: V[], i: 0 | 1) =>
		(Math.min(...at.map((p) => p[i])) + Math.max(...at.map((p) => p[i]))) / 2;

	it('has its barrels end where the flash and the tracers start', async () => {
		const { size, bone, at } = await ofGun();
		const end = Math.max(...at.map((p) => p[2]));
		expect(end - bone[2]).toBeCloseTo(MUZZLE_REACH * size, 1);
		expect(end).toBeCloseTo(FIGHTER_BARRELS.ahead, 1);
		const rim = at.filter((p) => p[2] > end - 0.02);
		expect(Math.hypot(middle(rim, 0) - bone[0], middle(rim, 1) - bone[1])).toBeLessThan(0.1);
		expect(middle(rim, 0)).toBeCloseTo(FIGHTER_BARRELS.right, 0);
		expect(middle(rim, 1)).toBeCloseTo(FIGHTER_BARRELS.up, 1);
	});

	it('is a fifth bigger on the New Veritech, and the old one as it was (#4479)', async () => {
		const { size, at } = await ofGun();
		expect(size).toBeCloseTo(model === 'new-veritech' ? 1.2 : 1, 5);
		const long = Math.max(...at.map((p) => p[2])) - Math.min(...at.map((p) => p[2]));
		expect(long).toBeCloseTo(3.91 * size, 1);
	});

	it('has the brass leave its side', async () => {
		const { size, bone, at } = await ofGun();
		const port = bone[2] + (MUZZLE_REACH - CASING.portBack) * size;
		expect(port).toBeGreaterThan(Math.min(...at.map((p) => p[2])));
		const wide = Math.max(...at.map((p) => p[0])) - Math.min(...at.map((p) => p[0]));
		expect(CASING.portOut * size).toBeGreaterThan(wide / 2 - 0.06);
		expect(CASING.portOut * size).toBeLessThan(wide / 2 + 0.06);
	});
});
