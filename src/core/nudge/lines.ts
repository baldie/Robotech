/**
 * Mission text (#3829, David: "Little nudges like that"): one short line of what
 * to do, up for a beat and gone by itself. Which line is up is state on the run
 * (`Run.nudge`), stepped on the tick; the HUD (ui/hud/missionLine) only shows it.
 *
 * A line is a row in `LINES`. What brings each up is its opening's own module:
 * `space.ts` for the chase, `yard.ts` for Earth's yard (#3830).
 */

/**
 * What each line says. "Chase the intruder" is David's; the breach's is Scout's
 * wording of his. In the yard "Find protoculture canister" and "Refuel cyclone
 * with protoculture" were his, the words here Scout's; the last is Scout's own.
 */
export const LINES = {
	chase: 'Chase the intruder',
	breach: 'Star Defense Fortress breached. Fly in!',
	fuel: 'Find fuel: a protoculture canister',
	refuel: 'Refuel the Cyclone',
	board: 'Get on the Cyclone'
} as const;
export type LineId = keyof typeof LINES;

/** The lines that call for something: up when the player is lost, blinking twice as they come. */
export const FLASHES: ReadonlySet<LineId> = new Set<LineId>(['breach']);

export const isLineId = (x: unknown): x is LineId =>
	typeof x === 'string' && Object.hasOwn(LINES, x);

/** The line on screen, and for how long it has been. */
export interface LineUp {
	readonly id: LineId;
	readonly ms: number;
}

/** Who a line greets: only a device that has not done what it asks yet, or everybody. */
export type MissionText = 'first' | 'every';

/**
 * Options > Experimental > Mission text: null (off) unless `?missiontext=first`
 * or `every`. `sim`: core decides when each line is due.
 */
export function pickMissionText(search: string): MissionText | null {
	const said = new URLSearchParams(search).get('missiontext')?.trim().toLowerCase();
	return said === 'first' || said === 'every' ? said : null;
}
