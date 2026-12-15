/**
 * Name tags over other players (#1556, spec section 7.3): the HUD layer, not
 * the scene, set only as text. `placeTag` is where a tag goes; the element
 * follows it.
 */
import type { Projected } from '../../ui/hud/targetMarker';

/** Where a tag sits on the screen (CSS percentages), or null when its point is behind or off screen. */
export function placeTag(at: Projected): { left: string; top: string } | null {
	if (at.behind || Math.abs(at.x) > 1 || Math.abs(at.y) > 1) return null;
	return { left: `${((at.x + 1) / 2) * 100}%`, top: `${((1 - at.y) / 2) * 100}%` };
}

/** One tag per other player, in `parent`, set only as text. */
export function createNameTags(parent: HTMLElement) {
	const tags = new Map<number, HTMLDivElement>();
	return {
		update(list: readonly { id: number; name: string; colour: string; at: Projected }[]) {
			const seen = new Set<number>();
			for (const { id, name, colour, at } of list) {
				seen.add(id);
				let tag = tags.get(id);
				if (!tag) {
					tag = document.createElement('div');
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
					parent.append(tag);
					tags.set(id, tag);
				}
				if (tag.textContent !== name) tag.textContent = name;
				tag.style.color = colour;
				const place = placeTag(at);
				tag.hidden = !place;
				if (place) {
					tag.style.left = place.left;
					tag.style.top = place.top;
				}
			}
			for (const [id, tag] of tags)
				if (!seen.has(id)) {
					tag.remove();
					tags.delete(id);
				}
		},
		dispose() {
			for (const tag of tags.values()) tag.remove();
			tags.clear();
		}
	};
}
