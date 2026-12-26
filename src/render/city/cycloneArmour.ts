// What the ridden Cyclone's armour looks to be doing (#2915), read off the run:
// how far through its change, and once it stands, its stance (cycloneStance.ts).
// Render only reads: the kick is the gun's own wait, the jolt the blow's own grace.
import { ARMOUR, inArmour, standsArmoured } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { approach } from '../../core/math';
import { strideLengthAt, type Pilot } from '../../core/onfoot/pilot';
import type { StancePose } from './cycloneStance';

/** Seconds: how fast the arms come up and go down, and how fast it settles onto its feet. */
const EASE = { up: 0.05, down: 0.25, settle: 0.12 } as const;
/** Ms after a round or a salvo with the arms still up. */
const HOLD = { gun: 900, missiles: 700 } as const;

export interface ArmourLook {
	/** 0 the motorcycle .. 1 the armour. */
	readonly k: number;
	/** How it stands, once it does; null while it changes. */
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
		if (!standsArmoured(drive) || !pilot) {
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
		settle = approach(settle, 1, dt, EASE.settle);
		const [sin, cos] = [Math.sin(drive.heading), Math.cos(drive.heading)];
		return {
			k: 1,
			stance: {
				stride: pilot.stride,
				pace: strideLengthAt(0, ARMOUR.legs, pilot.gait),
				ahead: drive.vx * sin + drive.vz * cos,
				right: drive.vx * cos - drive.vz * sin,
				jog: ARMOUR.legs.jog,
				pitch: pilot.pitch,
				aim,
				kick: gun.fired ? Math.min(1, gun.waitMs / ARMOUR.gun.gapMs) : 0,
				launch,
				hurt: a.graceMs / ARMOUR.grace,
				time: clock / 1000,
				settle
			}
		};
	};
}
