/** The view: what a client is sent (#2431). A stub: the server's own run, as before. */
import type { Vec3 } from '../math';
import type { Form } from '../guardian/mode';
import type { FlightState } from '../flight/model';
import type { ShieldState } from '../collision/shield';
import { seatOf, type MachineId, type PlayerId, type World } from '../players/world';
import type { Run, RunRules } from '../run';

export type Kept = 'foeSerial' | 'carStrikes';

export interface PlayerView {
	readonly foot: {
		readonly position: Vec3;
		readonly facing: number;
		readonly stance: 'stand' | 'crouch' | 'air';
	} | null;
	readonly car: { readonly id: number; readonly seat: 'driver' | 'passenger' } | null;
	readonly boost: boolean;
	readonly mia: boolean;
}
export interface PlayerBelow {
	readonly hangar: number;
}
export interface MachineView {
	readonly owner: PlayerId | null;
	readonly reservedFor: PlayerId | null;
	readonly craft: FlightState;
	readonly form: Form;
	readonly progress: number;
	readonly stand: number;
	readonly park: number;
	readonly gear: number;
	readonly shield: ShieldState;
}
export type View = Omit<Run, Kept> & { readonly [K in Kept]?: never } & {
	readonly players?: Readonly<Record<PlayerId, PlayerView | PlayerBelow>>;
	readonly machines?: Readonly<Record<MachineId, MachineView>>;
};

export function viewOf(
	world: World,
	id: PlayerId,
	rules: Pick<RunRules, 'places'> = {},
	options: { readonly minds?: boolean } = {}
): View {
	void [rules, options];
	return seatOf(world, id) as View;
}
