// What the ridden Cyclone's armour looks to be doing (#2915), read off the run:
// how far through its change, and once it stands, its stance (cycloneStance.ts).
// Render only reads: the kick is the gun's own wait, the jolt the blow's own grace.
import { ARMOUR, inArmour, standsArmoured } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { approach, smoothstep } from '../../core/math';
import { strideLengthAt, type Pilot } from '../../core/onfoot/pilot';
import type { StancePose } from './cycloneStance';

/** Seconds: how fast the arms come up and go down, and how fast it settles onto its feet. */
const EASE = { up: 0.05, down: 0.25, settle: 0.12 } as const;
/** Ms after a round or a salvo with the arms still up. */
const HOLD = { gun: 900, missiles: 700 } as const;

/** The last of the change, over which its stance goes into the fold and comes out of it (#3298). */
const HANDOVER = 0.3;
/** How much of its stance is in the change at `k`: none till near the end, all of it stood up. */
export const stanceIn = (k: number): number => smoothstep(1 - HANDOVER, 1, k);

export interface ArmourLook {
	/** 0 the motorcycle .. 1 the armour. */
	readonly k: number;
	/** How it stands, once it does, and as it leaves its stance for the fold (`stanceIn`); null for the change alone. */
	readonly stance: StancePose | null;
}

export type Walker = Pick<Pilot, 'pitch' | 'stride' | 'gait'>;

/** The armour of one Cyclone, eased frame to frame; null for a motorcycle. */
export function createArmourLook() {
	let aim = 0;
	let launch = 0;
	let settle = 0;
	let last = Number.NaN;
	return (drive: Drive | null, pilot: Walker | null, clock: number): ArmourLook | null => {
		const dt = Math.min(100, Math.max(0, clock - last)) || 0;
		last = clock;
		const a = drive?.armour;
		if (!drive || !a || !inArmour(drive)) {
			aim = launch = settle = 0;
			return null;
		}
		const stands = standsArmoured(drive);
		// Folding, it goes out of its stance as it goes into the change: never at once.
		if (!stands) settle = Math.min(settle, stanceIn(a.k));
		if (!pilot || (!stands && settle < 1e-3)) {
			aim = launch = settle = 0;
			return { k: a.k, stance: null };
		}
		const { gun, missiles: m } = a;
		const fires = gun.gunIdleMs !== null && gun.gunIdleMs < HOLD.gun;
		const launches = m.queued > 0 || m.reloadMs > ARMOUR.missiles.reloadMs - HOLD.missiles;
		const toward = (from: number, to: number) =>
			approach(from, to, dt, to > from ? EASE.up : EASE.down);
		aim = toward(aim, fires ? 1 : 0);
		launch = toward(launch, launches ? 1 : 0);
		if (stands) settle = approach(settle, 1, dt, EASE.settle);
		const [sin, cos] = [Math.sin(drive.heading), Math.cos(drive.heading)];
		return {
			k: a.k,
			// All of it by how far it has settled: it moves, looks and aims only as it comes out of the change.
			stance: {
				stride: pilot.stride,
				pace: strideLengthAt(0, ARMOUR.legs, pilot.gait),
				ahead: settle * (drive.vx * sin + drive.vz * cos),
				right: settle * (drive.vx * cos - drive.vz * sin),
				jog: ARMOUR.legs.jog,
				pitch: settle * pilot.pitch,
				aim: settle * aim,
				kick: gun.fired ? settle * Math.min(1, gun.waitMs / ARMOUR.gun.gapMs) : 0,
				launch: settle * launch,
				hurt: (settle * a.graceMs) / ARMOUR.grace,
				time: clock / 1000,
				settle
			}
		};
	};
}
