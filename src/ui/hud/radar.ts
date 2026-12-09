// The protoculture radar on screen (#415): a small heading-up scope, top left
// under the frame rate, clear of the thumb buttons at the bottom of a phone.
// On foot only; in the Veritech there is no scope, only the blip.
//
// Drawn on a small canvas in the Cel cockpit's language (theme.css): a
// phosphor frame, amber marks with a black ink outline, and motion on twos:
// the ping steps at 12 a second, never eased. Redrawn only when what it shows
// changes.
//
// Three looks for the #415 card (taste:ui), in Options > Experimental > Radar
// look; `?radar=sweep|panel` is their debug word:
//   pulse (A, shipped): a round scope, a ring going out from the pilot;
//   sweep (B): a round scope, a line going round;
//   panel (C): a cut-corner square, the menus' panel, with the pulse ring.
import { RADAR, type Radar, type RadarFrame, type Sweep } from '../../core/onfoot/radar';
import type { Protoculture } from '../../core/onfoot/protoculture';

export type RadarLook = 'pulse' | 'sweep' | 'panel';

/** The look the link or Options ask for: `?radar=sweep|panel`, else the pulse. */
export function pickRadarLook(search: string): RadarLook {
	const raw = new URLSearchParams(search).get('radar')?.trim().toLowerCase();
	return raw === 'sweep' || raw === 'panel' ? raw : 'pulse';
}

/** Steps a second: motion on twos. */
const STEPS = 12;

interface Palette {
	phos: string;
	phosDim: string;
	amber: string;
	frame: string;
	frameDim: string;
	fill: string;
	ink: string;
}

function palette(doc: Document): Palette {
	const css = doc.defaultView?.getComputedStyle(doc.documentElement);
	const get = (name: string, fallback: string) => css?.getPropertyValue(name).trim() || fallback;
	return {
		phos: get('--ui-phos', '#8dffa8'),
		phosDim: get('--ui-phos-dim', '#6fe08c'),
		amber: get('--ui-amber', '#ffb43c'),
		frame: get('--ui-frame', '#2fbf5a'),
		frameDim: get('--ui-frame-dim', '#1d6b36'),
		fill: get('--ui-fill', '#04150b'),
		ink: get('--ui-ink', '#000')
	};
}

/** The scope's shape: a circle, or the panel's square with two cut corners. */
function outline(g: CanvasRenderingContext2D, look: RadarLook, c: number, r: number) {
	g.beginPath();
	if (look !== 'panel') {
		g.arc(c, c, r, 0, Math.PI * 2);
		return;
	}
	const cut = r * 0.22;
	g.moveTo(c - r + cut, c - r);
	g.lineTo(c + r, c - r);
	g.lineTo(c + r, c + r - cut);
	g.lineTo(c + r - cut, c + r);
	g.lineTo(c - r, c + r);
	g.lineTo(c - r, c - r + cut);
	g.closePath();
}

/** A mark over the scene: its ink outline, then its colour. */
function inked(g: CanvasRenderingContext2D, p: Palette, width: number, colour: string) {
	g.lineWidth = width + 3;
	g.strokeStyle = p.ink;
	g.stroke();
	g.lineWidth = width;
	g.strokeStyle = colour;
	g.stroke();
}

/** Draws one frame of the scope on `g`, `size` CSS pixels square. Exported for a test. */
export function drawRadar(
	g: CanvasRenderingContext2D,
	size: number,
	look: RadarLook,
	frame: RadarFrame,
	p: Palette
) {
	/** The part of the period the pulse ring takes to reach the edge. */
	const travel = RADAR.travel / RADAR.period;
	const u = size / 120; // the scope is drawn for 120 px and scaled
	const c = size / 2;
	const r = c - 4 * u;
	g.clearRect(0, 0, size, size);
	g.lineCap = 'round';
	g.lineJoin = 'round';

	// The face, its range ring and cross, clipped to the shape.
	g.save();
	outline(g, look, c, r);
	g.globalAlpha = 0.72;
	g.fillStyle = p.fill;
	g.fill();
	g.globalAlpha = 1;
	g.clip();
	g.strokeStyle = p.frameDim;
	g.lineWidth = 1 * u;
	g.beginPath();
	g.arc(c, c, r / 2, 0, Math.PI * 2);
	g.moveTo(c, c - r);
	g.lineTo(c, c + r);
	g.moveTo(c - r, c);
	g.lineTo(c + r, c);
	g.stroke();

	if (look === 'sweep') {
		// The line going round, clockwise from ahead, a short stepped wake behind it.
		const a = frame.phase * Math.PI * 2 - Math.PI / 2;
		for (let i = 3; i >= 1; i--) {
			g.globalAlpha = 0.12 * (4 - i);
			g.fillStyle = p.phos;
			g.beginPath();
			g.moveTo(c, c);
			g.arc(c, c, r, a - 0.22 * i, a);
			g.closePath();
			g.fill();
		}
		g.globalAlpha = 0.9;
		g.strokeStyle = p.phos;
		g.lineWidth = 1.5 * u;
		g.beginPath();
		g.moveTo(c, c);
		g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
		g.stroke();
	} else if (frame.phase < travel) {
		// The ring going out, fading as it goes.
		const f = frame.phase / travel;
		g.globalAlpha = 0.9 * (1 - f) + 0.1;
		g.strokeStyle = p.phos;
		g.lineWidth = 1.5 * u;
		g.beginPath();
		g.arc(c, c, Math.max(1, f * (look === 'panel' ? r * Math.SQRT2 : r)), 0, Math.PI * 2);
		g.stroke();
	}
	g.restore();

	// The frame.
	outline(g, look, c, r);
	inked(g, p, 2 * u, p.frame);
	// Ahead: a notch at the top of the frame.
	g.beginPath();
	g.moveTo(c - 4 * u, c - r - 1 * u);
	g.lineTo(c, c - r + 5 * u);
	g.lineTo(c + 4 * u, c - r - 1 * u);
	g.fillStyle = p.phos;
	g.fill();

	// The pilot: a small arrow at the middle, pointing ahead.
	g.beginPath();
	g.moveTo(c, c - 5 * u);
	g.lineTo(c + 3.5 * u, c + 4 * u);
	g.lineTo(c, c + 2 * u);
	g.lineTo(c - 3.5 * u, c + 4 * u);
	g.closePath();
	g.lineWidth = 3 * u;
	g.strokeStyle = p.ink;
	g.stroke();
	g.fillStyle = p.phos;
	g.fill();

	// The contacts: amber, a dot on the pilot's storey, a chevron over or under.
	const reach = look === 'panel' ? r : r - 6 * u;
	for (const k of frame.contacts) {
		if (k.rim) {
			// A pip on the edge, pointing out.
			const a = Math.atan2(-k.ahead, k.right);
			const x = c + Math.cos(a) * (r - 6 * u),
				y = c + Math.sin(a) * (r - 6 * u);
			g.globalAlpha = 0.7;
			g.beginPath();
			g.moveTo(x + Math.cos(a) * 5 * u, y + Math.sin(a) * 5 * u);
			g.lineTo(x + Math.cos(a + 2.2) * 4 * u, y + Math.sin(a + 2.2) * 4 * u);
			g.lineTo(x + Math.cos(a - 2.2) * 4 * u, y + Math.sin(a - 2.2) * 4 * u);
			g.closePath();
			g.lineWidth = 2.5 * u;
			g.strokeStyle = p.ink;
			g.stroke();
			g.fillStyle = p.amber;
			g.fill();
			g.globalAlpha = 1;
			continue;
		}
		const x = c + Math.max(-1, Math.min(1, k.right)) * reach;
		const y = c - Math.max(-1, Math.min(1, k.ahead)) * reach;
		// Lit in thirds, on twos: bright as the ping finds it, then settling.
		const lit = Math.ceil(k.lit * 3) / 3;
		g.globalAlpha = 0.5 + 0.5 * lit;
		const s = (1 + 0.35 * lit) * u;
		g.beginPath();
		if (k.level === 0) {
			g.arc(x, y, 3.5 * s, 0, Math.PI * 2);
			g.lineWidth = 3 * u;
			g.strokeStyle = p.ink;
			g.stroke();
			g.fillStyle = p.amber;
			g.fill();
		} else {
			const d = k.level; // 1 up, -1 down
			g.moveTo(x - 5 * s, y + 2.5 * s * d);
			g.lineTo(x, y - 2.5 * s * d);
			g.lineTo(x + 5 * s, y + 2.5 * s * d);
			inked(g, p, 2.5 * s, p.amber);
		}
		g.globalAlpha = 1;
	}
}

export interface RadarHud {
	/**
	 * This frame. `kit` is the city's on-foot kit (null out of the city, or
	 * with Protoculture off); then the pilot on foot, else the Veritech's
	 * position (null while it may not blip: the arrival, the ending).
	 */
	frame(
		kit: {
			readonly protoculture: Protoculture | null;
			radar(sweep: Sweep): Radar | null;
		} | null,
		pilot: { readonly position: { x: number; y: number; z: number }; readonly yaw: number } | null,
		craft: { x: number; y: number; z: number } | null,
		dtMs: number
	): void;
}

export function createRadarHud(doc: Document, look: RadarLook, blip: () => void): RadarHud {
	let canvas: HTMLCanvasElement | null = null;
	let g: CanvasRenderingContext2D | null = null;
	let colours: Palette | null = null;
	let radar: Radar | null = null;
	let owner: Protoculture | null = null;
	let shown = '';
	let blips = 0;

	function mount() {
		canvas = doc.createElement('canvas');
		canvas.id = 'radar';
		canvas.setAttribute('aria-hidden', 'true');
		canvas.dataset['look'] = look;
		canvas.hidden = true;
		doc.body.appendChild(canvas);
		g = canvas.getContext('2d');
		colours = palette(doc);
	}

	function hide() {
		if (canvas && !canvas.hidden) canvas.hidden = true;
		shown = '';
	}

	function draw(frame: RadarFrame) {
		if (!canvas) mount();
		if (!canvas) return;
		if (canvas.hidden) canvas.hidden = false;
		if (!g || !colours) return;
		const size = canvas.clientWidth || 120;
		const dpr = Math.min(2, doc.defaultView?.devicePixelRatio ?? 1);
		const px = Math.round(size * dpr);
		const phase = Math.floor(frame.phase * STEPS * 2) / (STEPS * 2);
		const key =
			`${px}|${phase}|` +
			frame.contacts
				.map(
					(k) =>
						`${k.right.toFixed(2)},${k.ahead.toFixed(2)},${k.level},${k.rim ? 1 : 0},${Math.ceil(k.lit * 3)}`
				)
				.join(';');
		if (key === shown) return;
		shown = key;
		if (canvas.width !== px) canvas.width = canvas.height = px;
		g.setTransform(px / size, 0, 0, px / size, 0, 0);
		drawRadar(g, size, look, { ...frame, phase }, colours);
	}

	return {
		frame(kit, pilot, craft, dtMs) {
			const protoculture = kit?.protoculture ?? null;
			if (!kit || !protoculture) {
				hide();
				return;
			}
			if (owner !== protoculture) {
				owner = protoculture;
				radar = kit.radar(look === 'sweep' ? 'sweep' : 'pulse');
			}
			const r = radar;
			if (!r) {
				hide();
				return;
			}
			let sound = false;
			if (pilot) {
				const f = r.foot(pilot.position, pilot.yaw, dtMs);
				sound = f.blip;
				draw(f);
				const said = String(f.contacts.length);
				if (doc.body.dataset['radar'] !== said) doc.body.dataset['radar'] = said;
			} else {
				hide();
				if (craft) sound = r.craft(craft, dtMs);
				else r.rest();
				if (doc.body.dataset['radar'] !== 'off') doc.body.dataset['radar'] = 'off';
			}
			if (sound) {
				blip();
				doc.body.dataset['radarBlips'] = String(++blips);
			}
		}
	};
}
