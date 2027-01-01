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

/**
 * Whether the cut on screen leaves the player driving (#4408): the Regis's first
 * line does, so her shot gets no bars and keeps the thumb buttons. The cuts that
 * hold the player in core hide them, as David picked on #849.
 */
export function keepsControl(cutEye: unknown, keepingEye: unknown): boolean {
	return cutEye !== null && cutEye === keepingEye;
}
