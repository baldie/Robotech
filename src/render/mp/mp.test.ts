import { readFileSync, statSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { importClosure } from '../../../tools/ci/scope.ts';
import type { RemotePlayer } from '../../core/net/mp/client';
import { placeTag } from './nameTags';
import { pickPipe } from './pipe';
import { TINT_ALPHA, createRemoteCraft, type CraftCopy } from './remoteCraft';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (path: string): string | null => {
	try {
		const full = posix.join(ROOT, path);
		return statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
	} catch {
		return null;
	}
};
/** Relative static value imports only (no `import type`, no `import()`). */
function staticClosure(entry: string): Set<string> {
	const seen = new Set<string>();
	const stack = [entry];
	while (stack.length) {
		const file = stack.pop()!;
		if (seen.has(file)) continue;
		const source = read(file);
		if (source === null) continue;
		seen.add(file);
		const specs = [
			...source.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s+)?'(\.[^']+)'/gm)
		].map((m) => m[1]!);
		for (const spec of specs) {
			const base = posix.normalize(posix.join(posix.dirname(file), spec));
			const hit = [base, `${base}.ts`, `${base}/index.ts`].find((p) => read(p) !== null);
			if (hit) stack.push(hit);
		}
	}
	return seen;
}

describe('with the toggle off nothing of the tracer loads (#1556)', () => {
	const main = read('src/main.ts')!;

	it('main.ts reaches the room and the remote craft only by a dynamic import behind mptabs', () => {
		expect(main).toContain("import('./render/mp/tabs')");
		expect(main).toMatch(
			/if \(pickMpTabs\(search\)\)[\s\S]{0,200}import\('\.\/render\/mp\/tabs'\)/
		);
		const boot = [...staticClosure('src/main.ts')];
		expect(boot.length).toBeGreaterThan(50);
		expect(boot.filter((f) => /^src\/(core\/net\/mp|render\/mp)\//.test(f))).toEqual([]);
	});

	it('the room worker loads only core, and no package', () => {
		const closure = [...importClosure(['src/render/mp/room.worker.ts'], read, true)];
		expect(closure).toContain('src/core/net/mp/room.ts');
		expect(
			closure.filter((f) => f !== 'src/render/mp/room.worker.ts' && !f.startsWith('src/core/'))
		).toEqual([]);
		const packages = closure.flatMap((f) =>
			[...(read(f) ?? '').matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([@a-z][^']*)'/gm)].map(
				(m) => `${f}: ${m[1]}`
			)
		);
		expect(packages).toEqual([]);
	});
});

describe("other players' craft (#1556)", () => {
	const scene = () => new Scene(new NullEngine());
	const copies = (s: Scene) => {
		const made: CraftCopy[] = [];
		const make = (): CraftCopy => {
			const root = new TransformNode('remote', s);
			const mesh = MeshBuilder.CreateBox('hull', {}, s);
			mesh.parent = root;
			const copy = { root, meshes: [mesh], dispose: () => root.dispose() };
			made.push(copy);
			return copy;
		};
		return { made, make };
	};
	const player = (id: number, colour: string, x: number): RemotePlayer => ({
		id,
		name: `P${id}`,
		colour,
		pose: { tick: 1, x, y: 50, z: -20, qx: 0, qy: Math.SQRT1_2, qz: 0, qw: Math.SQRT1_2 }
	});

	it('makes one copy a player, posed from the snapshot and tinted by its colour', () => {
		const s = scene();
		const { made, make } = copies(s);
		const view = createRemoteCraft(make);
		view.update([player(1, '#d8322c', 10), player(2, '#2f6fe0', -10)]);
		expect(view.count).toBe(2);
		expect(made).toHaveLength(2);
		const [red, blue] = made as [CraftCopy, CraftCopy];
		expect(red.root.position.asArray()).toEqual([10, 50, -20]);
		expect(red.root.rotationQuaternion?.asArray()).toEqual([0, Math.SQRT1_2, 0, Math.SQRT1_2]);
		const mesh = blue.meshes[0]!;
		expect(mesh.renderOverlay).toBe(true);
		expect(mesh.overlayAlpha).toBe(TINT_ALPHA);
		expect(mesh.overlayColor.equals(Color3.FromHexString('#2f6fe0'))).toBe(true);
	});

	it('moves a copy rather than making another, and removes a player who left', () => {
		const s = scene();
		const { made, make } = copies(s);
		const view = createRemoteCraft(make);
		view.update([player(1, '#d8322c', 10), player(2, '#2f6fe0', -10)]);
		view.update([player(2, '#2f6fe0', 99)]);
		expect(made).toHaveLength(2);
		expect(view.count).toBe(1);
		expect(made[0]!.root.isDisposed()).toBe(true);
		expect(made[1]!.root.position.x).toBe(99);
	});
});

describe('name tags (#1556)', () => {
	it('sit at the projected point on screen, and nowhere when it is behind or off screen', () => {
		expect(placeTag({ x: 0, y: 0, behind: false })).toEqual({ left: '50%', top: '50%' });
		expect(placeTag({ x: 0.5, y: 0.5, behind: false })).toEqual({ left: '75%', top: '25%' });
		expect(placeTag({ x: 0, y: 0, behind: true })).toBeNull();
		expect(placeTag({ x: 1.2, y: 0, behind: false })).toBeNull();
	});
});

describe('the tab pipe a page picks (#1556)', () => {
	it('a SharedWorker where there is one, else a BroadcastChannel with a lock, else none', () => {
		const f = () => {};
		expect(pickPipe({ SharedWorker: f, BroadcastChannel: f, locks: {} })).toBe('shared');
		expect(pickPipe({ BroadcastChannel: f, locks: {} })).toBe('broadcast');
		expect(pickPipe({ BroadcastChannel: f })).toBeNull();
		expect(pickPipe({})).toBeNull();
	});
});
