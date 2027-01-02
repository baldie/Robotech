// The protoculture radar on screen (#415): a small heading-up scope, top left
// under the frame rate, clear of the thumb buttons at the bottom of a phone.
// On foot only; in the Veritech there is no scope, only the blip.
//
// Drawn on a small canvas in the Cel cockpit's language (theme.css): a
// phosphor frame, amber marks with a black ink outline, and motion on twos:
// the ping steps at 12 a second, never eased. Redrawn only when what it shows
// changes.
//
// The look is the pulse: a round scope, a ring going out from the pilot.
// David chose it over a sweeping line and a square panel (#434, A).
//
// Every pickup is on it (#556), each kind in its own colour and, on the
// pilot's storey, its own shape (core/onfoot/loot LOOT_LOOK): protoculture
// still the amber dot. Over or under, every kind is a chevron in its colour.
//
// The enemy is on it too (#654): each standing foe a red-pink wedge, never a
// chevron, on the scope or a pip on its edge, in its colour even with the
// pickups' colours off.
//
// So is the spare Veritech (#676), until the pilot is in it: the fighter's
// plan of its mark on screen, in a deep amber, nose up the scope. Beyond range
// it rides the edge in its direction, its pip solid where the others' are dim,
// so the way back to the air reads at a glance.
//
// And so are Minmei's disc and the stereo (#690), steady: the disc the tape's
// pink star, the stereo a pink boombox. Held on the edge like the spare, the
// mark just inside a solid pip, at any distance; on the scope within range,
// always lit, never blinking with the ping.
//
// Every kind always shown (core/onfoot/loot ALWAYS_SHOWN, #998) is drawn that
// way, the targeting beacon's mint X too: the held mark is one property.
//
// Enlarged while the suit's radar button is held (#1158, #1236): the panel
// grows as before, but its marks keep their size and it reaches further, at
// the same metres to a pixel, so it reads as a bigger default radar rather
// than a zoomed one. The streets and the buildings' footprints show faintly
// under the marks (core/onfoot/radarPlan; `?radarmap=off` takes them away).
//
// In multiplayer, enlarged and on foot, each other player's name is over their
// dot (#3004), drawn on the canvas as text, so a typed name is never markup.
import {
	ALWAYS_SHOWN_KINDS,
	radarLook,
	type LootShape,
	type RadarKind
} from '../../core/onfoot/loot';
import {
	RADAR,
	type Contact,
	type FoeAt,
	type Radar,
	type RadarFrame
} from '../../core/onfoot/radar';
import type { Protoculture } from '../../core/onfoot/protoculture';
import type { PlanPoly, RadarPlan } from '../../core/onfoot/radarPlan';
import { approach } from '../../core/math';
import {
	playerLook,
	playersOnRadar,
	tagLook,
	type PlayerAt,
	type PlayerContact
} from '../../core/net/radarMark';
import {
	easeRadarZoom,
	radarFit,
	radarScale,
	type Rect,
	type SuitRadar
} from '../../core/onfoot/suitRadar';

/**
 * What the enlarged radar (#1158) stops short of: the thumb buttons, the
 * instruments' panel, the menu's buttons, the pickup's word and the Use
 * prompt in the centre. Read off the page while
 * it is enlarged, so it fits whatever shows, a phone either way up.
 */
const KEEP_CLEAR =
	'nav > *, #instruments, #transform, #battloid, #fire, #missile, #hop, #crouch, #exit, #drop, #gas, #pickup-word, #repair-radial';

/**
 * Each kind always shown (#998) and the body's data key a headless check reads
 * it by: the spare (#676), the disc and the stereo (#690), the beacon.
 */
export const ALWAYS_SHOWN_SAID: readonly (readonly [RadarKind, string])[] = ALWAYS_SHOWN_KINDS.map(
	(kind) =>
		[
			kind,
			kind === 'cassette' ? 'radarDisc' : `radar${kind[0]!.toUpperCase()}${kind.slice(1)}`
		] as const
);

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

/** The scope's shape: a circle. */
function outline(g: CanvasRenderingContext2D, c: number, r: number) {
	g.beginPath();
	g.arc(c, c, r, 0, Math.PI * 2);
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

/** Kinds that keep their own look with the pickups' colours off: not pickups, and the held marks (#690). */
const own = (k: Contact) => k.kind === 'foe' || k.kind === 'spare' || k.held;

/** A contact's colour: its own override, its kind's, or the scope's amber for all with `kinds` off (`?radarloot=off`). */
function colourOf(k: Contact, p: Palette, kinds: boolean): string {
	return kinds || own(k) ? (k.colour ?? radarLook(k.kind).colour) : p.amber;
}

/**
 * The spare Veritech (#676): the fighter's plan of its screen mark
 * (theme.css #machine-mark), the SVG's 48-unit path scaled about its middle.
 */
const FIGHTER: readonly (readonly [number, number])[] = [
	[24, 3],
	[29, 20],
	[44, 32],
	[44, 37],
	[29, 34],
	[27, 42],
	[21, 42],
	[19, 34],
	[4, 37],
	[4, 32],
	[19, 20]
];

function fighter(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
	const k = 0.3 * s;
	FIGHTER.forEach(([px, py], i) => {
		const fx = x + (px - 24) * k,
			fy = y + (py - 23) * k;
		if (i) g.lineTo(fx, fy);
		else g.moveTo(fx, fy);
	});
	g.closePath();
}

/** A mark on the pilot's storey at (x, y), `s` its scale: the kind's shape, inked. */
function mark(
	g: CanvasRenderingContext2D,
	p: Palette,
	kind: RadarKind | null,
	x: number,
	y: number,
	s: number,
	u: number,
	colour: string,
	shape: LootShape = kind ? radarLook(kind).shape : 'dot'
) {
	g.beginPath();
	if (shape === 'ring') {
		g.arc(x, y, 3.2 * s, 0, Math.PI * 2);
		inked(g, p, 2.2 * s, colour);
		return;
	}
	if (shape === 'plus') {
		const a = 4 * s;
		g.moveTo(x - a, y);
		g.lineTo(x + a, y);
		g.moveTo(x, y - a);
		g.lineTo(x, y + a);
		inked(g, p, 2.4 * s, colour);
		return;
	}
	if (shape === 'cross') {
		// The targeting beacon (#927): a target's X.
		const a = 3.6 * s;
		g.moveTo(x - a, y - a);
		g.lineTo(x + a, y + a);
		g.moveTo(x + a, y - a);
		g.lineTo(x - a, y + a);
		inked(g, p, 2.6 * s, colour);
		return;
	}
	if (shape === 'diamond') {
		const a = 4.4 * s;
		g.moveTo(x, y - a);
		g.lineTo(x + a, y);
		g.lineTo(x, y + a);
		g.lineTo(x - a, y);
		g.closePath();
	} else if (shape === 'wedge') {
		// A foe (#654): an arrowhead pointing up the scope, larger than a pickup.
		const a = 5.2 * s;
		g.moveTo(x, y - a);
		g.lineTo(x + a * 0.9, y + a * 0.75);
		g.lineTo(x, y + a * 0.3);
		g.lineTo(x - a * 0.9, y + a * 0.75);
		g.closePath();
	} else if (shape === 'garage') {
		// A garage from the front (#2902): its roof, and its doorway open.
		const a = 5 * s;
		g.moveTo(x - a, y + a);
		g.lineTo(x - a, y - a * 0.3);
		g.lineTo(x, y - a);
		g.lineTo(x + a, y - a * 0.3);
		g.lineTo(x + a, y + a);
		g.lineTo(x + a * 0.5, y + a);
		g.lineTo(x + a * 0.5, y + a * 0.1);
		g.lineTo(x - a * 0.5, y + a * 0.1);
		g.lineTo(x - a * 0.5, y + a);
		g.closePath();
	} else if (shape === 'cyclone') {
		// The parked Cyclone (#3730): a side-profile bike — two wheels, angled fairing and dark hubs.
		const wy = y + 1.8 * s;
		const wr = 2 * s;
		const wx = 3.4 * s;
		const body = () => {
			g.moveTo(x - wx, wy);
			g.lineTo(x - 4.4 * s, y - 0.8 * s);
			g.lineTo(x - 1.4 * s, y - 0.5 * s);
			g.lineTo(x + 1.4 * s, y - 3.4 * s);
			g.lineTo(x + 3.8 * s, y - 1.8 * s);
			g.lineTo(x + wx, wy);
			g.lineTo(x + 0.4 * s, wy);
			g.closePath();
		};
		const wheels = (r: number) => {
			for (const sx of [-1, 1]) {
				g.moveTo(x + sx * wx + r, wy);
				g.arc(x + sx * wx, wy, r, 0, Math.PI * 2);
			}
		};
		wheels(wr);
		body();
		g.lineWidth = 3 * u;
		g.strokeStyle = p.ink;
		g.stroke();
		g.beginPath();
		wheels(wr);
		body();
		g.fillStyle = colour;
		g.fill();
		g.beginPath();
		wheels(0.85 * s);
		g.fillStyle = p.ink;
		g.fill();
		return;
	} else if (shape === 'nut') {
		// A salvage point (#4098): a hex nut, its hole in ink.
		const a = 4.6 * s;
		for (let i = 0; i < 6; i++) {
			const t = -Math.PI / 2 + (i * Math.PI) / 3;
			if (i) g.lineTo(x + Math.cos(t) * a, y + Math.sin(t) * a);
			else g.moveTo(x + Math.cos(t) * a, y + Math.sin(t) * a);
		}
		g.closePath();
		g.lineWidth = 3 * u;
		g.strokeStyle = p.ink;
		g.stroke();
		g.fillStyle = colour;
		g.fill();
		g.beginPath();
		g.arc(x, y, 1.5 * s, 0, Math.PI * 2);
		g.fillStyle = p.ink;
		g.fill();
		return;
	} else if (shape === 'fighter') {
		fighter(g, x, y, s);
	} else if (shape === 'boombox') {
		// The stereo (#690): a body wider than tall, a handle over it, two speaker holes in ink.
		const w = 4.8 * s,
			h = 2.9 * s;
		g.rect(x - w, y - h + 0.8 * s, 2 * w, 2 * h);
		g.moveTo(x - 2.6 * s, y - h + 0.8 * s);
		g.lineTo(x - 2.6 * s, y - h - 1 * s);
		g.lineTo(x + 2.6 * s, y - h - 1 * s);
		g.lineTo(x + 2.6 * s, y - h + 0.8 * s);
		g.lineWidth = 3 * u;
		g.strokeStyle = p.ink;
		g.stroke();
		g.beginPath();
		g.rect(x - w, y - h + 0.8 * s, 2 * w, 2 * h);
		g.fillStyle = colour;
		g.fill();
		g.beginPath();
		for (const sx of [-1, 1]) {
			g.moveTo(x + sx * 2.5 * s + 1.4 * s, y + 0.8 * s);
			g.arc(x + sx * 2.5 * s, y + 0.8 * s, 1.4 * s, 0, Math.PI * 2);
		}
		g.fillStyle = p.ink;
		g.fill();
		return;
	} else if (shape === 'star') {
		for (let i = 0; i < 10; i++) {
			const r = (i % 2 ? 2 : 4.8) * s;
			const a = -Math.PI / 2 + (i * Math.PI) / 5;
			if (i) g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
			else g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
		}
		g.closePath();
	} else g.arc(x, y, 3.5 * s, 0, Math.PI * 2);
	g.lineWidth = 3 * u;
	g.strokeStyle = p.ink;
	g.stroke();
	g.fillStyle = colour;
	g.fill();
}

/**
 * Another player (#1592, David on card #1552): a ring in the HUD's paper
 * white, ink-outlined like every mark, with their seat colour as a filled dot
 * in the middle. Round, never the foe's wedge, and their colour never alone,
 * so a red player cannot read as the enemy (#1138).
 */
function playerMark(
	g: CanvasRenderingContext2D,
	p: Palette,
	x: number,
	y: number,
	u: number,
	colour: string
) {
	const look = playerLook(colour);
	g.beginPath();
	g.arc(x, y, 5.4 * u, 0, Math.PI * 2);
	inked(g, p, 1.8 * u, look.ring);
	g.beginPath();
	g.arc(x, y, 3 * u, 0, Math.PI * 2);
	g.lineWidth = 1 * u;
	g.strokeStyle = p.ink;
	g.stroke();
	g.fillStyle = look.dot;
	g.fill();
}

/**
 * The players' names on the enlarged map (#3004): the size in drawn units and
 * its least in CSS px (a phone's panel is small), and how far over the dot's
 * middle the text ends, clear of its ring. A `ui` guess, not yet seen by David
 * (Taste.md).
 */
export const RADAR_NAME = { size: 11, least: 11, over: 8.5 } as const;

/**
 * A player's name centred over their mark at (x, y): the name tag's paper
 * white (tagLook) with an ink outline. At the panel's edge it moves in just
 * enough to stay whole.
 */
function playerName(
	g: CanvasRenderingContext2D,
	p: Palette,
	m: PlayerContact,
	x: number,
	y: number,
	size: number,
	u: number
) {
	const tall = Math.max(RADAR_NAME.least, RADAR_NAME.size * u);
	g.font = `600 ${tall}px system-ui, sans-serif`;
	g.textAlign = 'center';
	g.textBaseline = 'bottom';
	const half = Math.min(size / 2, g.measureText(m.name).width / 2 + 2);
	const at = Math.max(half, Math.min(size - half, x));
	const foot = Math.max(tall, y - RADAR_NAME.over * u);
	g.lineWidth = 3 * u;
	g.strokeStyle = p.ink;
	g.strokeText(m.name, at, foot);
	g.fillStyle = tagLook(m.colour).text;
	g.fillText(m.name, at, foot);
}

/**
 * The other players, over every other mark: on the scope where they are, past
 * it held just inside the edge, solid. With `names` over 0 (#3004) each has its
 * name over it, that strong; every dot is drawn after every name, so none is hidden.
 */
function drawPlayers(
	g: CanvasRenderingContext2D,
	p: Palette,
	players: readonly PlayerContact[],
	c: number,
	r: number,
	reach: number,
	u: number,
	names: number
) {
	/** Where a player's mark is: past the scope, just inside the pip on its edge. */
	const spot = (m: PlayerContact) => {
		if (!m.rim)
			return {
				x: c + Math.max(-1, Math.min(1, m.right)) * reach,
				y: c - Math.max(-1, Math.min(1, m.ahead)) * reach
			};
		const a = Math.atan2(-m.ahead, m.right);
		return { x: c + Math.cos(a) * (r - 17 * u), y: c + Math.sin(a) * (r - 17 * u) };
	};
	/** Past the scope, a white pip on the edge, pointing their way. */
	const pip = (m: PlayerContact) => {
		if (!m.rim) return;
		const a = Math.atan2(-m.ahead, m.right);
		const x = c + Math.cos(a) * (r - 6 * u),
			y = c + Math.sin(a) * (r - 6 * u);
		g.beginPath();
		g.moveTo(x + Math.cos(a) * 5 * u, y + Math.sin(a) * 5 * u);
		g.lineTo(x + Math.cos(a + 2.2) * 4 * u, y + Math.sin(a + 2.2) * 4 * u);
		g.lineTo(x + Math.cos(a - 2.2) * 4 * u, y + Math.sin(a - 2.2) * 4 * u);
		g.closePath();
		g.lineWidth = 2.5 * u;
		g.strokeStyle = p.ink;
		g.stroke();
		g.fillStyle = playerLook(m.colour).ring;
		g.fill();
	};
	const dot = (m: PlayerContact) => {
		const { x, y } = spot(m);
		playerMark(g, p, x, y, u, m.colour);
	};
	g.globalAlpha = 1;
	if (names <= 0) {
		for (const m of players) {
			pip(m);
			dot(m);
		}
		return;
	}
	// The pips, then the names over them, then every dot.
	for (const m of players) pip(m);
	g.globalAlpha = names;
	for (const m of players) {
		const { x, y } = spot(m);
		playerName(g, p, m, x, y, 2 * c, u);
	}
	g.globalAlpha = 1;
	for (const m of players) dot(m);
}

/**
 * The map under the enlarged scope (#1236): the carriageways a faint
 * phosphor wash, the buildings' footprints darker blocks over them with a
 * faint frame-green outline, so the streets read as the gaps between. A `ui` guess, not yet
 * seen by David (Taste.md): faint enough that every mark stays on top.
 */
export const RADAR_MAP = { street: 0.16, building: 0.55, outline: 0.45 } as const;

function drawPlan(
	g: CanvasRenderingContext2D,
	p: Palette,
	plan: RadarPlan,
	c: number,
	reach: number,
	u: number,
	alpha: number
) {
	const path = (polys: readonly PlanPoly[]) => {
		g.beginPath();
		for (const poly of polys) {
			if (!poly.length) continue;
			poly.forEach(([right, ahead], i) => {
				const x = c + right * reach,
					y = c - ahead * reach;
				if (i) g.lineTo(x, y);
				else g.moveTo(x, y);
			});
			g.closePath();
		}
	};
	g.save();
	path(plan.streets);
	g.globalAlpha = RADAR_MAP.street * alpha;
	g.fillStyle = p.phosDim;
	g.fill();
	path(plan.buildings);
	g.globalAlpha = RADAR_MAP.building * alpha;
	g.fillStyle = p.ink;
	g.fill();
	g.globalAlpha = RADAR_MAP.outline * alpha;
	g.strokeStyle = p.frame;
	g.lineWidth = 1 * u;
	g.stroke();
	g.restore();
}

/**
 * The scope's range in metres (#1236) when its panel is `scale` times the
 * default's: the same metres to a pixel, so every mark keeps its place and
 * size and the edge reaches further. The default scope is `RADAR.range`.
 */
export function radarRangeAt(scale: number): number {
	// A contact one scope radius out is drawn `reach` from the middle: half the
	// panel less 10 of its 120 drawn units, which keep the default's size.
	const reach = (k: number) => 60 * k - 10;
	return (RADAR.range * reach(Math.max(1, scale))) / reach(1);
}

/** Draws one frame of the scope on `g`, `size` CSS pixels square. Exported for a test. */
export function drawRadar(
	g: CanvasRenderingContext2D,
	size: number,
	frame: RadarFrame,
	p: Palette,
	/** Each kind in its own colour and shape (#556); off, all the amber dot of #415. */
	kinds = true,
	/**
	 * Enlarged (#1236): `unit` the marks' scale (the default scope's, so they
	 * keep their size), `rings` the range rings out to the edge (1 on the
	 * default scope), and `plan` the streets and buildings under the marks,
	 * faded in by `mapAlpha`; `names` how strong the players' names are (#3004), 0 none.
	 */
	wide: {
		readonly unit?: number;
		readonly rings?: number;
		readonly plan?: RadarPlan | null;
		readonly mapAlpha?: number;
		readonly names?: number;
	} = {}
) {
	/** The part of the period the pulse ring takes to reach the edge. */
	const travel = RADAR.travel / RADAR.period;
	const u = wide.unit ?? size / 120; // the scope is drawn for 120 px and scaled
	const c = size / 2;
	const r = c - 4 * u;
	/** Where a contact one scope radius out is drawn: just inside the frame. */
	const reach = r - 6 * u;
	g.clearRect(0, 0, size, size);
	g.lineCap = 'round';
	g.lineJoin = 'round';

	// The face, its range ring and cross, clipped to the shape.
	g.save();
	outline(g, c, r);
	g.globalAlpha = 0.72;
	g.fillStyle = p.fill;
	g.fill();
	g.globalAlpha = 1;
	g.clip();
	// The map (#1236): the streets and the buildings, faint, under everything else.
	if (wide.plan && (wide.mapAlpha ?? 1) > 0)
		drawPlan(g, p, wide.plan, c, reach, u, wide.mapAlpha ?? 1);
	g.strokeStyle = p.frameDim;
	g.lineWidth = 1 * u;
	g.beginPath();
	// The range rings: halfway on the default scope; enlarged, one a default range (#1236).
	const rings = Math.max(1, wide.rings ?? 1);
	const apart = rings > 1 ? r / rings : r / 2;
	for (let ring = apart; ring < r - 1e-6; ring += apart) {
		g.moveTo(c + ring, c);
		g.arc(c, c, ring, 0, Math.PI * 2);
	}
	g.moveTo(c, c - r);
	g.lineTo(c, c + r);
	g.moveTo(c - r, c);
	g.lineTo(c + r, c);
	g.stroke();

	if (frame.phase < travel) {
		// The ring going out, fading as it goes.
		const f = frame.phase / travel;
		g.globalAlpha = 0.9 * (1 - f) + 0.1;
		g.strokeStyle = p.phos;
		g.lineWidth = 1.5 * u;
		g.beginPath();
		g.arc(c, c, Math.max(1, f * r), 0, Math.PI * 2);
		g.stroke();
	}
	g.restore();

	// The frame.
	outline(g, c, r);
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

	// The contacts, in their kind's colour: its shape on the pilot's storey, a chevron over or under.
	const flash = Math.floor(frame.phase * 4) % 2 === 0;
	for (const k of frame.contacts) {
		const alerting = !!k.alert;
		const colour = alerting ? (flash ? '#ff5a6e' : '#ffb43c') : colourOf(k, p, kinds);
		if (k.rim) {
			// A pip on the edge, pointing out.
			const a = Math.atan2(-k.ahead, k.right);
			const x = c + Math.cos(a) * (r - 6 * u),
				y = c + Math.sin(a) * (r - 6 * u);
			const spare = k.held;
			if (spare) {
				const mx = c + Math.cos(a) * (r - 17 * u);
				const my = c + Math.sin(a) * (r - 17 * u);
				if (alerting && flash) {
					g.beginPath();
					g.arc(mx, my, 9.5 * u, 0, Math.PI * 2);
					inked(g, p, 2 * u, '#ff5a6e');
				}
				// The spare (#676), the disc and the stereo (#690): the mark just inside its pip, both solid.
				mark(g, p, k.kind, mx, my, u, u, colour, k.shape);
			}
			g.globalAlpha = spare ? 1 : 0.7;
			g.beginPath();
			g.moveTo(x + Math.cos(a) * 5 * u, y + Math.sin(a) * 5 * u);
			g.lineTo(x + Math.cos(a + 2.2) * 4 * u, y + Math.sin(a + 2.2) * 4 * u);
			g.lineTo(x + Math.cos(a - 2.2) * 4 * u, y + Math.sin(a - 2.2) * 4 * u);
			g.closePath();
			g.lineWidth = 2.5 * u;
			g.strokeStyle = p.ink;
			g.stroke();
			g.fillStyle = colour;
			g.fill();
			g.globalAlpha = 1;
			continue;
		}
		const x = c + Math.max(-1, Math.min(1, k.right)) * reach;
		const y = c - Math.max(-1, Math.min(1, k.ahead)) * reach;
		if (alerting && flash) {
			g.beginPath();
			g.arc(x, y, 10 * u, 0, Math.PI * 2);
			inked(g, p, 2 * u, '#ff5a6e');
		}
		// Lit in thirds, on twos: bright as the ping finds it, then settling.
		const lit = Math.ceil(k.lit * 3) / 3;
		g.globalAlpha = alerting ? 1 : 0.5 + 0.5 * lit;
		const s = (alerting && flash ? 1.35 : 1 + 0.35 * lit) * u;
		if (k.level === 0) mark(g, p, kinds || own(k) ? k.kind : null, x, y, s, u, colour, k.shape);
		else {
			const d = k.level; // 1 up, -1 down
			g.beginPath();
			g.moveTo(x - 5 * s, y + 2.5 * s * d);
			g.lineTo(x, y - 2.5 * s * d);
			g.lineTo(x + 5 * s, y + 2.5 * s * d);
			inked(g, p, 2.5 * s, colour);
		}
		g.globalAlpha = 1;
	}

	// The other players (#1592), last: over everything, the local pilot's arrow untouched.
	if (frame.players?.length) drawPlayers(g, p, frame.players, c, r, reach, u, wide.names ?? 0);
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
			/** No dolls here: what there is to find is the run's cells (#2897, Earth). */
			readonly cells?: boolean;
			radar(): Radar | null;
		} | null,
		pilot: {
			readonly position: { x: number; y: number; z: number };
			readonly yaw: number;
			/** The suit's radar button (#1158): on, the scope grows (`RADAR_ZOOM`). */
			readonly radar?: SuitRadar;
		} | null,
		craft: { x: number; y: number; z: number } | null,
		dtMs: number,
		/** The enemies standing (#654); none with `?radarfoes=off`. */
		foes?: readonly FoeAt[],
		/** The spare Veritech, spare garage or parked Cyclone until the pilot is in it (#676, #2902, #3730); null with `?spareradar=off`. */
		spare?: (FoeAt & { readonly shape?: LootShape; readonly colour?: string }) | null,
		/** The other players in multiplayer (#1592): a white ring each, their colour the dot. */
		players?: readonly PlayerAt[],
		/** Their names over their dots while the scope is enlarged (#3004): the pilot on foot, not in a car. */
		names?: boolean,
		/** Salvage points still to take (#4098): Earth's scrap spots that shine. */
		salvage?: readonly FoeAt[],
		/** The Alpha Fighter's hangar on Earth, once found (#4362); `alert` while raided (#4369). */
		alpha?: (FoeAt & { readonly alert?: true }) | null
	): void;
}

export function createRadarHud(
	doc: Document,
	blip: () => void,
	/** Each kind in its own colour and shape (#556); false with `?radarloot=off`. */
	kinds = true
): RadarHud {
	let canvas: HTMLCanvasElement | null = null;
	let g: CanvasRenderingContext2D | null = null;
	let colours: Palette | null = null;
	let radar: Radar | null = null;
	/** Whose scope it is: the place's dolls, or on Earth the place itself (#2897). */
	let owner: object | null = null;
	let shown = '';
	let blips = 0;
	/** 0 small .. 1 enlarged (#1158), eased; and the most it may grow on this screen. */
	let zoom = 0;
	let most = 1;
	let drawnScale = '';
	/** The scale the panel is grown to (#1236): its CSS size, not a transform, so the marks keep theirs. A planner-less radar (`?radarmap=off`, render/city/biome) draws no map. */
	let scale = 1;
	/** The default panel's size (CSS px), read while it is not grown. */
	let base = 0;

	function mount() {
		canvas = doc.createElement('canvas');
		canvas.id = 'radar';
		canvas.setAttribute('aria-hidden', 'true');
		canvas.hidden = true;
		doc.body.appendChild(canvas);
		g = canvas.getContext('2d');
		colours = palette(doc);
	}

	function hide() {
		if (canvas && !canvas.hidden) canvas.hidden = true;
		shown = '';
		zoom = 0;
		scaleTo(1);
	}

	/** The default panel's size (CSS px): measured while it is not grown, kept while it is. */
	function baseOf(c: HTMLCanvasElement): number {
		if (scale === 1 || !base) base = c.clientWidth || base || 120;
		return base;
	}

	/** The most the scope may grow here (#1158): the screen and the controls on it. */
	function fit(c: HTMLCanvasElement): number {
		const view = doc.defaultView;
		if (!view) return 1;
		const size = baseOf(c);
		const at: Rect = {
			left: c.offsetLeft,
			top: c.offsetTop,
			right: c.offsetLeft + size,
			bottom: c.offsetTop + size
		};
		const keep: Rect[] = [];
		for (const el of doc.querySelectorAll(KEEP_CLEAR)) {
			const r = el.getBoundingClientRect();
			if (r.width > 0 && r.height > 0) keep.push(r);
		}
		return radarFit(at, keep, view.innerWidth, view.innerHeight);
	}

	function scaleTo(next: number) {
		const said = next.toFixed(2);
		if (said === drawnScale) return;
		drawnScale = said;
		if (canvas) {
			if (next > 1) {
				// Grown from its top left corner (#1236): the panel's own size, so it draws its marks at theirs.
				const px = `${(baseOf(canvas) * Number(said)).toFixed(1)}px`;
				canvas.style.width = canvas.style.height = px;
			} else canvas.style.width = canvas.style.height = '';
		}
		scale = Number(said);
		doc.body.dataset['radarZoom'] = said;
	}

	/** The scope's size this frame (#1158): grown toward the fit while the suit's button is held. */
	function enlarge(on: boolean, dtMs: number) {
		if (!canvas) return;
		const was = zoom;
		zoom = easeRadarZoom(zoom, on, dtMs);
		// What it may grow to follows the controls as they come and go, eased, never a jump.
		if (zoom > 0) most = was > 0 ? approach(most, fit(canvas), dtMs, 0.06) : fit(canvas);
		if (zoom === 0 && was === 0) return;
		scaleTo(radarScale(zoom, most));
	}

	function draw(frame: RadarFrame, plan: RadarPlan | null, pose: string, named: boolean) {
		if (!canvas) mount();
		if (!canvas) return;
		if (canvas.hidden) canvas.hidden = false;
		if (!g || !colours) return;
		const unitSize = baseOf(canvas);
		// Enlarged (#1236): the panel `scale` times the default's, its marks the default's size.
		const size = unitSize * scale;
		const dpr = Math.min(2, doc.defaultView?.devicePixelRatio ?? 1);
		const px = Math.round(size * dpr);
		const phase = Math.floor(frame.phase * STEPS * 2) / (STEPS * 2);
		// The map's fade follows the panel's growth, in tenths, so it is not redrawn every frame for it.
		const grown = Math.round(Math.min(1, Math.max(0, zoom)) * 10) / 10;
		const mapAlpha = plan ? grown : 0;
		// The names' too (#3004): none on the small scope.
		const names = named ? grown : 0;
		const key =
			`${px}|${phase}|${mapAlpha ? `${mapAlpha}@${pose}` : ''}|` +
			frame.contacts
				.map(
					(k) =>
						`${k.kind},${k.shape ?? ''},${k.colour ?? ''},${k.alert ? 1 : 0},${k.right.toFixed(2)},${k.ahead.toFixed(2)},${k.level},${k.rim ? 1 : 0},${Math.ceil(k.lit * 3)}`
				)
				.join(';') +
			'|' +
			(frame.players ?? [])
				.map((m) => `${m.colour},${m.right.toFixed(2)},${m.ahead.toFixed(2)},${m.rim ? 1 : 0}`)
				.join(';') +
			(names ? `|${names}|${JSON.stringify((frame.players ?? []).map((m) => m.name))}` : '');
		if (key === shown) return;
		shown = key;
		if (canvas.width !== px) canvas.width = canvas.height = px;
		g.setTransform(px / size, 0, 0, px / size, 0, 0);
		drawRadar(g, size, { ...frame, phase }, colours, kinds, {
			unit: unitSize / 120,
			rings: radarRangeAt(scale) / RADAR.range,
			plan: mapAlpha > 0 ? plan : null,
			mapAlpha,
			names
		});
	}

	return {
		frame(
			kit,
			pilot,
			craft,
			dtMs,
			foes = [],
			spare = null,
			others = [],
			named = false,
			salvage = [],
			alpha = null
		) {
			const place = kit?.protoculture ?? (kit?.cells ? kit : null);
			if (!kit || !place) {
				hide();
				return;
			}
			if (owner !== place) {
				owner = place;
				radar = kit.radar();
			}
			const r = radar;
			if (!r) {
				hide();
				return;
			}
			let sound = false;
			if (pilot) {
				enlarge(!!pilot.radar?.on, dtMs);
				// Enlarged (#1236): the scope reaches further at the same metres to a pixel.
				const range = radarRangeAt(scale);
				const scoped = r.foot(pilot.position, pilot.yaw, dtMs, foes, spare, range, salvage, alpha);
				// The other players (#1592): always on the scope or its edge.
				const players = playersOnRadar(pilot.position, pilot.yaw, others, range);
				const f = players.length ? { ...scoped, players } : scoped;
				const many = String(players.length);
				if ((doc.body.dataset['radarPlayers'] ?? '0') !== many)
					doc.body.dataset['radarPlayers'] = many;
				sound = f.blip;
				const plan = zoom > 0 ? (r.plan?.(pilot.position, pilot.yaw, range) ?? null) : null;
				const pose = `${pilot.position.x.toFixed(1)},${pilot.position.z.toFixed(1)},${pilot.yaw.toFixed(3)},${range.toFixed(0)}`;
				draw(f, plan, pose, named);
				if (doc.body.dataset['radarRange'] !== range.toFixed(0))
					doc.body.dataset['radarRange'] = range.toFixed(0);
				const said = String(f.contacts.length);
				if (doc.body.dataset['radar'] !== said) doc.body.dataset['radar'] = said;
				const onScope = String(f.contacts.filter((k) => k.kind === 'foe').length);
				if (doc.body.dataset['radarFoes'] !== onScope) doc.body.dataset['radarFoes'] = onScope;
				// Each kind always shown (#998), for a headless check: on the scope, on its edge, or none.
				for (const [kind, key] of ALWAYS_SHOWN_SAID) {
					const m = f.contacts.find((k) => k.kind === kind);
					const said = m ? (m.rim ? 'rim' : 'scope') : '';
					if ((doc.body.dataset[key] ?? '') !== said) doc.body.dataset[key] = said;
				}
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
