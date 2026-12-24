/**
 * A landed Veritech's feet on the other player's screen (#2244). The pilot's
 * own page plants a stopped Guardian's feet flat (#398: `run.mode.park` eases
 * the legs into the standing pose, render/transform `stanceAmount`). The other
 * page draws that Veritech from the room's poses (core/net/mp), so the legs'
 * stance has to ride in the pose, or the copy keeps the clip's flight pose:
 * feet angled on the street. End to end: core's mode, through the sender's
 * `seatPose`, the room and the wire, to the copy the other page poses.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { createMode, type ModeState } from '../../core/guardian/mode';
import type { Pilot } from '../../core/onfoot/pilot';
import { createHarness } from '../../core/net/mp/harness';
import { line, record } from '../../core/net/mp/script.checks';
import { seatPose } from '../../core/net/mp/seat';
import { createRemoteSeats, type CraftCopy } from './remoteCraft';

/** A Guardian come down on a flat street and stopped: legs fully into the stance. */
const LANDED: ModeState = {
	...createMode(),
	form: 'guardian',
	progress: 1,
	grounded: true,
	park: 1
};
const AT = { position: { x: 30, y: 4.2, z: -12 }, orientation: { x: 0, y: 0, z: 0, w: 1 } };

/** The pilot out beside it (#1737): the craft stays parked, feet down. */
const OUT = { position: { x: 33, y: 0, z: -12 }, facing: 0.5 } as unknown as Pilot;

/** Player 0 lands (and, with `out`, climbs out); player 1 flies by and watches. */
function watch(out: boolean) {
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 3,
		pipes: { delay: 30, jitter: 10 },
		script: (player, tick) => {
			if (tick >= 60) return null;
			const pose =
				player === 0
					? seatPose({ craft: { ...AT, speed: 0 }, foot: out ? OUT : null, mode: LANDED }, tick)
					: line(player, tick);
			return { record: record(tick), pose };
		}
	});
	h.run(2000);
	return h.clients[1]!.remotes(1900);
}

/** The other page's Veritech copies, recording each form they are scrubbed to. */
function copies() {
	const s = new Scene(new NullEngine());
	const forms: unknown[][] = [];
	const craft = (): CraftCopy => {
		const root = new TransformNode('remote craft', s);
		return {
			root,
			meshes: [],
			form: (...args: unknown[]) => void forms.push(args),
			dispose: () => root.dispose()
		};
	};
	const pilot = (): CraftCopy => {
		const root = new TransformNode('remote pilot', s);
		return { root, meshes: [], dispose: () => root.dispose() };
	};
	return { forms, view: createRemoteSeats({ craft, pilot }) };
}

describe("a landed Veritech's feet are planted on the other player's screen too (#2244)", () => {
	it('stopped in Guardian, seated: the remote copy stands in the planted stance', () => {
		const remotes = watch(false);
		expect(remotes).toHaveLength(1);
		const { forms, view } = copies();
		view.update(remotes);
		// [progress, stand, park]: Guardian, legs down, feet flat as on the pilot's own page.
		expect(forms.at(-1)).toEqual([1, 0, 1]);
	});

	it('the pilot out: the Veritech left parked stands in the planted stance', () => {
		const remotes = watch(true);
		expect(remotes[0]!.pose.body).toBe('pilot');
		const { forms, view } = copies();
		view.update(remotes);
		expect(forms.at(-1)).toEqual([1, 0, 1]);
	});
});
