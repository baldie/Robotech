/**
 * Other players on the radar and on their name tags (#1592, David on card
 * #1552): every player is a white ring, the HUD's paper white, with their seat
 * colour (./mp/colour, #1550 A) as a dot in the middle. Red on the HUD stays an
 * enemy (#1138): a player's colour shows only inside the white ring, or as the
 * dot beside the name, never on its own.
 *
 * Plain records only: the radar HUD (ui/hud/radar) and the tags
 * (render/mp/nameTags) read these and draw.
 */
import type { SeatId } from './mp/messages';

/** The HUD's paper white (ui/theme.css `--ui-paper`): the ring, and a tag's name. */
export const PAPER_WHITE = '#f2f6f8';

/** Another player, where their body is (the craft, or the pilot on foot). */
export interface PlayerAt {
	readonly id: SeatId;
	/** As the player typed it (cleaned, ./mp/names): only ever drawn as text. */
	readonly name: string;
	readonly colour: string;
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/** A player on the scope: heading-up, in scope radii, as a radar Contact is. */
export interface PlayerContact {
	readonly id: SeatId;
	/** Shown over their mark on the enlarged map (#3004). */
	readonly name: string;
	/** To the right and ahead, in scope radii; a rim mark has length 1. */
	readonly right: number;
	readonly ahead: number;
	/** Beyond the scope's range: held on its edge in their direction, at any distance. */
	readonly rim: boolean;
	readonly colour: string;
}

/** How a player's mark is drawn: a ring in `ring`, a filled dot of `dot` at its centre. */
export interface PlayerLook {
	readonly shape: 'ringDot';
	readonly ring: string;
	readonly dot: string;
}

/** A player's radar mark: the white ring with their colour as the dot. */
export function playerLook(colour: string): PlayerLook {
	return { shape: 'ringDot', ring: PAPER_WHITE, dot: colour };
}

/** A name tag's look: the name in `text`, a small dot of `dot` beside it. */
export function tagLook(colour: string): { readonly text: string; readonly dot: string } {
	return { text: PAPER_WHITE, dot: colour };
}

/**
 * The other players on the scope for a pilot at `at` looking along `yaw`
 * (forward is sin, cos) with the scope `range` metres across its radius.
 * Teammates are always shown: past the range, on the edge in their direction.
 */
export function playersOnRadar(
	at: { readonly x: number; readonly z: number },
	yaw: number,
	players: readonly PlayerAt[],
	range: number
): PlayerContact[] {
	const fwdX = Math.sin(yaw),
		fwdZ = Math.cos(yaw);
	return players.map((p) => {
		const dx = p.x - at.x,
			dz = p.z - at.z;
		const d = Math.hypot(dx, dz);
		// Heading-up, as the radar's contacts are (core/onfoot/radar).
		let right = (dx * fwdZ - dz * fwdX) / range;
		let ahead = (dx * fwdX + dz * fwdZ) / range;
		const rim = d > range;
		if (rim) {
			right /= d / range;
			ahead /= d / range;
		}
		return { id: p.id, name: p.name, right, ahead, rim, colour: p.colour };
	});
}
