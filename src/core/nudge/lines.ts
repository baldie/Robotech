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

/** How a line's errand is done (#4330), by the Use's `key`; on touch there is none, and the prompt is the button. */
export const HOW: Partial<Record<LineId, (key: string | null) => string>> = {
	fuel: () => 'Walk up to one to pick it up',
	refuel: (key) =>
		key
			? `Stand beside it and hold ${key} to pour in a canister`
			: 'Stand beside it and hold the Fill tank button to pour in a canister'
};

/** The lines that call for something: up when the player is lost, blinking twice as they come. */
export const FLASHES: ReadonlySet<LineId> = new Set<LineId>(['breach']);

/** The line on screen, and for how long it has been. */
export interface LineUp {
	readonly id: LineId;
	readonly ms: number;
}

/**
 * On every run, for everyone (#4103, David: "mission text every run"), unless
 * `?missiontext=off`, for captures and tests. `sim`: core decides when each line is due.
 */
export const pickMissionText = (search: string): boolean =>
	new URLSearchParams(search).get('missiontext')?.trim().toLowerCase() !== 'off';
