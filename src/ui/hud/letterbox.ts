/**
 * The wave cutscene's letterbox (#834; David picked C on #849: "Letterbox
 * bars, HUD hidden"). While a raid's cutscene holds the player, the body
 * carries `data-scene="raid"`: film bars slide in top and bottom and the HUD
 * goes (style.css). Both lift when control returns. The bars are two CSS
 * transforms on one fixed div, so a phone does no layout for them.
 */
interface Body {
	readonly dataset: Record<string, string | undefined>;
}

export function createLetterbox(body: Body) {
	let on = false;
	return {
		/** Once per rendered frame: whether a cutscene holds the player now. */
		frame(scene: boolean) {
			if (scene === on) return;
			on = scene;
			if (scene) body.dataset['scene'] = 'raid';
			else delete body.dataset['scene'];
		}
	};
}
