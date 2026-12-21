/**
 * Name tags over other players (#1556, spec section 7.3): the HUD layer, not
 * the scene, set only as text. `placeTag` is where a tag goes; the element
 * follows it.
 *
 * The name is paper white with a small dot of the player's colour beside it
 * (#1592, the radar's rule from card #1552): red on the HUD stays an enemy.
 */
import { tagLook } from '../../core/net/radarMark';
import type { Projected } from '../../ui/hud/targetMarker';

/** Where a tag sits on the screen (CSS percentages), or null when its point is behind or off screen. */
export function placeTag(at: Projected): { left: string; top: string } | null {
	if (at.behind || Math.abs(at.x) > 1 || Math.abs(at.y) > 1) return null;
	return { left: `${((at.x + 1) / 2) * 100}%`, top: `${((1 - at.y) / 2) * 100}%` };
}

/**
 * The bubble's look (#2239): the HUD's ink panel, as the store's and the
 * notices' (Decision 0011: the panel fill, the frame line), centred over the name, wrapping past 16 em so an
 * 80-character line stays a short block. A guess (ui), cheap to change.
 */
const BUBBLE_STYLE = {
	position: 'absolute',
	left: '50%',
	bottom: '100%',
	transform: 'translate(-50%, -6px)',
	width: 'max-content',
	maxWidth: '16em',
	padding: '4px 8px',
	borderRadius: '6px',
	background: 'var(--ui-fill, #04150b)',
	border: '1px solid var(--ui-frame, #2fbf5a)',
	font: '500 13px/1.3 system-ui, sans-serif',
	letterSpacing: '0',
	textAlign: 'center',
	whiteSpace: 'normal',
	overflowWrap: 'anywhere',
	textShadow: 'none'
} as const;

/** One tag per other player, in `parent`, set only as text. */
export function createNameTags(parent: HTMLElement) {
	const tags = new Map<
		number,
		{ el: HTMLDivElement; dot: HTMLSpanElement; name: HTMLSpanElement; bubble: HTMLDivElement }
	>();
	return {
		update(
			list: readonly {
				id: number;
				name: string;
				colour: string;
				at: Projected;
				/** The chat line over this head (#2239), or none. */
				bubble?: string | null;
				/** Whether they are typing (#2240): stub. */
				typing?: boolean;
			}[]
		) {
			const seen = new Set<number>();
			for (const { id, name, colour, at, bubble } of list) {
				seen.add(id);
				let held = tags.get(id);
				if (!held) {
					const tag = document.createElement('div');
					tag.className = 'mp-name';
					tag.setAttribute('aria-hidden', 'true');
					Object.assign(tag.style, {
						position: 'fixed',
						transform: 'translate(-50%, -100%)',
						font: '600 13px/1 system-ui, sans-serif',
						letterSpacing: '0.04em',
						textShadow: '0 0 2px #000, 0 0 2px #000, 0 1px 3px #000',
						pointerEvents: 'none',
						whiteSpace: 'nowrap',
						zIndex: '5'
					});
					const dot = document.createElement('span');
					dot.className = 'mp-name-dot';
					Object.assign(dot.style, {
						display: 'inline-block',
						width: '8px',
						height: '8px',
						marginRight: '5px',
						borderRadius: '50%',
						border: '1.5px solid #000',
						verticalAlign: '1px'
					});
					const label = document.createElement('span');
					// The chat bubble (#2239): above the name, on the HUD layer with it, only ever text.
					const line = document.createElement('div');
					line.className = 'mp-bubble';
					line.hidden = true;
					Object.assign(line.style, BUBBLE_STYLE);
					tag.append(line, dot, label);
					parent.append(tag);
					held = { el: tag, dot, name: label, bubble: line };
					tags.set(id, held);
				}
				const tag = held.el;
				if (held.name.textContent !== name) held.name.textContent = name;
				const look = tagLook(colour);
				tag.style.color = look.text;
				held.dot.style.background = look.dot;
				const said = bubble ?? null;
				held.bubble.hidden = said === null;
				if (said !== null && held.bubble.textContent !== said) held.bubble.textContent = said;
				const place = placeTag(at);
				tag.hidden = !place;
				if (place) {
					tag.style.left = place.left;
					tag.style.top = place.top;
				}
			}
			for (const [id, tag] of tags)
				if (!seen.has(id)) {
					tag.el.remove();
					tags.delete(id);
				}
		},
		dispose() {
			for (const tag of tags.values()) tag.el.remove();
			tags.clear();
		}
	};
}
