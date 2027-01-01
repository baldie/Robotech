/**
 * The room's messages (multiplayer phase 1a, #1556; spec
 * docs/superpowers/specs/2026-12-15-multiplayer-design.md section 4.4).
 *
 * A room seats several clients and relays what each one's craft is doing to
 * the others. Everything here is plain data, as #835's messages are: safe
 * through `structuredClone` (a SharedWorker's port, a BroadcastChannel) and
 * JSON (a WebSocket, phase 1b). In phase 1a the room is a relay and steps
 * nothing: each page flies its own craft through its own local server and
 * sends the room its input records (so the seat's queue, latch and checks run
 * for real) and its craft's pose.
 */
import type { ShieldState } from '../../collision/shield';
import type { CameraZoom } from '../../camera/zoom';
import type { Form } from '../../guardian/mode';
import type { ItemKind } from '../../hand/hand';
import type { Job } from '../../onfoot/handJobs';
import type { Reacts } from '../../onfoot/reactions';
import type { Press } from '../messages';
import type { Snapshot } from '../snapshots';

/**
 * The room protocol's version: bumped when one of these changes shape. 7
 * (#1758): a pilot's pose carries `parked` only when it changes, so a pose
 * without it no longer means nothing is parked; a version 6 page would read
 * it so and blink the craft out. 8 (#2348): a pilot's pose may carry
 * `stance`, which a version 7 room refuses at the door.
 * 9 (#2244): a pose and a parked craft carry `park`, the Guardian's planted
 * stance, and a snapshot packs it. 10 (#2489): a pilot's pose may carry the
 * car they sit in, and inputs and snapshots the cars nobody drives. 11 (#2490):
 * two seats a car. The shape is 10's, but a version 10 page would put its
 * driver out for a passenger. 12 (#2430): a record's buttons are down or let
 * go (`transformDown`, `exitDown`, `transformUp`, `exitUp`), no more a tap or a hold.
 * 13 (#2434): a room may step one world: `enter`, `input.world` and `world`.
 * 14 (#2992): a car nobody drives may carry `mid`, the height a thrown one
 * rolls about, which a version 13 room or page refuses at the door.
 * 15 (#3006): a Battloid's pose may carry its arms, which a version 14 one does.
 * 16 (#3037): a pilot's pose may carry `held`, which a version 15 one refuses.
 * 17 (#3038): a Veritech, flown or parked, may say it `smokes`, which a version 16 one refuses.
 * 18 (#3049): a roster may say who has `stalled`, which a version 17 page refuses.
 * 19 (#3033): a kit mends a teammate's Veritech, and a building says who brought it
 * down: a version 18 page would predict neither as the room does.
 * 20 (#3294): a record says whether the Accelerate button is held (`gas`), and it
 * is what drives: a version 19 page would push its car along with the stick.
 * 21 (#3596): a record says whether jump is held (`up`), so Cyclone
 * armour's thrusters burn while held: a version 20 room refuses it at the door.
 * 22 (#3646): a pose may carry craft `crouch`, `air`, `boost`, `arms.reach`
 * (for building reach and foe grapple) and pilot `radar`, which a version 21
 * room refuses at the door.
 * 23 (#3396): a record may say how the wheel has zoomed the camera (`zoom`), which
 * the guns fire along: a version 22 room refuses it at the door.
 * 24 (#4042): a pilot's `stance` may be `slide`, which a version 23 room refuses.
 * 25 (#4073): ...and `back` or `front`, lying where a throw left them, which a version 24 one refuses.
 * 26 (#4077): a pose's `arms` may say where the gun points (`aim`), which a version 25 room refuses.
 * 27 (#4080): a pilot's `stance` may be `brake`, and a pilot may say where they
 * `look`: a version 26 room refuses both.
 * 28 (#4093): a pilot's `stance` may be `thrown` or `roll`, off a Cyclone, which a version 27 room refuses.
 * 29 (#4082): a pilot may say what their body `reacts` to, and which way a claw's `shove` went: a version 28 room refuses both.
 * 30 (#4083): a pilot may say what `job` their hands are at: a version 29 room refuses it.
 * 31 (#4494): a world begins in a lobby: `hello.create`, `me`, `loaded`, `here`, `start` and
 * `lobby`. A version 30 page would wait for ever for a world nobody starts.
 */
export const MP_VERSION = 31;

/** A seat's id in its room: 1, 2, ... in join order, never reused while the room lives. */
export type SeatId = number;

/**
 * Which body a seat is in (#1607): its craft, flying or parked, or the pilot
 * out of it on foot. The pose is that body's.
 */
export type SeatBody = 'craft' | 'pilot';

/**
 * The craft a pilot on foot left parked (#1737): where it stands and its form,
 * so the others draw it where it was left rather than nothing.
 */
export interface ParkedCraft {
	readonly form: Form;
	readonly progress: number;
	readonly stand: number;
	/** Its legs' planted stance (#2244): see `Pose.park`. */
	readonly park: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly qx: number;
	readonly qy: number;
	readonly qz: number;
	readonly qw: number;
	/** Its hull is damaged enough to smoke (#3038). Absent: it is not. */
	readonly smokes?: true;
}

/**
 * The car a pilot sits in (#2489): the pose's own place and turn are the
 * car's, so this is only what they cannot say. `key` names the car by where
 * the city parked it (core/net/mp/cars `carKey`), the same on every page.
 */
export interface CarRide {
	readonly key: number;
	/** The seat they sit in (#1333), one player each (#2490): the driver has the car, or a passenger left alone in it. */
	readonly seat: 'driver' | 'passenger';
	/** Its body's lean and the ground's tilt together (rad), and its lift (m). */
	readonly pitch: number;
	readonly roll: number;
	readonly lift: number;
	readonly health: number;
	readonly dead: boolean;
	/** It blew up (#1853). */
	readonly blown: boolean;
}

/** A car somebody moved, as the room keeps it (#2489): where it stands and what state it is in. */
export interface SharedCar extends Omit<CarRide, 'seat'> {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	/** The height over its floor (m) its roll turns about (`CarTilt.mid`, #2992): a thrown car's middle. Absent: its floor. */
	readonly mid?: number;
}

/** A car this page changed, up: `rev` is the room's count for it that the page last heard (0: never). */
export interface CarUp extends SharedCar {
	readonly rev: number;
}

/** A car nobody drives, down: the room's count of its changes, and the seat that made the last one. */
export interface CarDown extends CarUp {
	readonly by: SeatId;
}

/** Where a seat's body is and which way it faces, at the sender's own tick. */
export interface Pose {
	/** The sender's client tick (its own fixed-step count). */
	readonly tick: number;
	/** The body this pose is of: the craft, or the pilot on foot (#1607). */
	readonly body: SeatBody;
	/**
	 * The craft's form (#1644), read from core's `run.mode` on the fixed tick:
	 * the form it is headed for, and how far the two unfoldings have run
	 * (`progress` 0 Fighter .. 1 Guardian, `stand` 0 Guardian .. 1 Battloid), so
	 * a remote transform plays rather than snaps. A pilot on foot, or a craft
	 * with no modes, sends the Fighter at rest. A pose without them is refused
	 * at the door (core/net/mp/wire), as the version bump refuses an old page.
	 */
	readonly form: Form;
	readonly progress: number;
	readonly stand: number;
	/**
	 * 0..1 (#2244): how far a stopped Guardian's legs have come down into the
	 * standing pose, feet flat (core's `run.mode.park`, #398). Without it the
	 * other page drew a landed Veritech with its flight pose's angled feet.
	 */
	readonly park: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** The orientation, a unit quaternion. */
	readonly qx: number;
	readonly qy: number;
	readonly qz: number;
	readonly qw: number;
	/**
	 * On foot only: the craft they got out of, parked (#1737). Absent in the
	 * seat. On the wire (#1758) it rides only when it changes and now and then
	 * again (core/net/mp/parked), so a pilot's pose there without it means the
	 * last one still stands; the room and client fill it back in.
	 */
	readonly parked?: ParkedCraft;
	/** In the seat only (#3038): its hull is damaged enough to smoke. Out of it, the parked craft says so. */
	readonly smokes?: true;
	/**
	 * On foot only (#2348): what the motion cannot say. `crouch`, down more than
	 * halfway; `air`, off the ground; `slide`, sliding off a Cyclone (#4042); `back` and
	 * `front`, lying on it where a throw left them (#4073); `brake`, braking from a sprint
	 * (#4080); `thrown` and `roll`, off a Cyclone and tucked, in the air and then over the ground (#4093). Absent, on its feet. The legs' walk, run
	 * and lean come from the drawn motion on the other page
	 * (render/mp/remoteGait), never from animation frames on the wire.
	 */
	readonly stance?: PilotStance;
	/** On foot only (#3037): the item in their right hand. Absent, an empty one. */
	readonly held?: ItemKind;
	/** On foot only (#1158): pressing the suit radar button on the left cuff. Absent: not. */
	readonly radar?: true;
	/**
	 * On foot only (#4080): how far the look is turned from the body (radians,
	 * right positive, core/onfoot/footPoses `lookSeen`), for the head. Absent: straight ahead.
	 */
	readonly look?: number;
	/** On foot only (#4082): what the body does for a claw, a window, a big drop or a blast (core/onfoot/reactions). Absent: nothing. */
	readonly reacts?: Reacts;
	/** With `reacts` a claw: the heading (radians) it shoved them along. */
	readonly shove?: number;
	/** On foot only (#4083): what the hands are at (core/onfoot/handJobs). Absent: nothing. */
	readonly job?: Job;
	/** In a car only (#2489): which, and how it sits. The car is where the pose is. */
	readonly car?: CarRide;
	/** In the seat only (#2978, #3646): thrusters boosting (Fighter wing sweep; Guardian/Battloid dash skate). Absent: not. */
	readonly boost?: true;
	/** In the seat only (#3646): Guardian/Battloid off the ground (hopping or hovering). Absent: grounded or Fighter. */
	readonly air?: true;
	/** In the seat only (#689, #3646): Battloid kneeling on one knee (0..1). Absent: 0. */
	readonly crouch?: number;
	/**
	 * In the seat only (#4079): the last blow on its shield, by the world's clock (ms),
	 * for the body to rock from. Read off a shared world's view (./sharedPoses): the
	 * relay's poses never carry it, and its door refuses it.
	 */
	readonly struck?: PoseBlow;
	/**
	 * A Veritech its pilot was lost out of (#4084): it stands where they left it, and nobody
	 * has got in. As `struck`, read off a shared world's view alone.
	 */
	readonly lost?: true;
	/** Not a Fighter (#3006): what a stood Battloid's arms are doing; short of that, only the rounds fired (#3007). */
	readonly arms?: PoseArms;
}

/** The last blow on a Veritech's shield (#4079), as core/collision/shield has it. */
export type PoseBlow = Pick<ShieldState, 'strength' | 'direction' | 'down'> & {
	readonly atMs: number;
};

/**
 * A Battloid's arms (#3006), what the pose alone cannot say: the other page
 * poses them by the same clocks its own player's page does (core/guardian/arms).
 */
export interface PoseArms {
	/** Stood idle: at ease, the gun up and the free hand by the hip (#2885). */
	readonly idle: boolean;
	/** Rounds fired so far: one more brings the gun out level, and drops its casing (#3007). */
	readonly fired: number;
	/** The car in its left hand (#2843), by its name (`CarRide.key`). */
	readonly carry?: {
		readonly key: number;
		/** Ms since it was lifted, no more than the lift takes. */
		readonly ms: number;
		/** Where it stood, while it is on its way up. */
		readonly from?: {
			readonly x: number;
			readonly y: number;
			readonly z: number;
			readonly heading: number;
		};
		/** Ms into the pitch. */
		readonly throwMs?: number;
	};
	/** Ms since it let a car go, till the arm is home. */
	readonly threw?: number;
	/** Left hand reaching into a building (#701) or gripping a foe (#2313, #3646). */
	readonly reach?: {
		readonly amount: number;
		readonly target: { readonly x: number; readonly y: number; readonly z: number };
		readonly lean: number;
	};
	/** Where its last round was going (#4077), to a centimetre: the gun is drawn pointing there while it fires. */
	readonly aim?: { readonly x: number; readonly y: number; readonly z: number };
}

/** A pilot on foot's stance on the wire (#2348): crouched, in the air, sliding (#4042), lying on their back or front (#4073), braking from a sprint (#4080), or thrown off a Cyclone, in the air and rolling (#4093). */
export type PilotStance =
	'crouch' | 'air' | 'slide' | 'back' | 'front' | 'brake' | 'thrown' | 'roll';

/**
 * The flight stick on the wire: what the hands did, nothing derived
 * (`speedBonus` stays off, core/net/mp/wire `INTENT_SORT`).
 */
export interface WireIntent {
	readonly pitch: number;
	readonly yaw: number;
	readonly roll: number;
	readonly throttle: number;
	readonly boost: boolean;
	readonly ground: { readonly turn: number; readonly strafe: number } | null;
	readonly hop: boolean;
	readonly crouch: boolean;
}

/** The pilot's stick on the wire. */
export interface WireFoot {
	readonly forward: number;
	readonly right: number;
	readonly turn: number;
	readonly tilt: number;
	readonly sprint: boolean;
	readonly jump: boolean;
	/** Jump held this step (#3596): Cyclone armour's thrusters burn while held. Absent: not held. */
	readonly up?: true;
	readonly crouch: boolean;
	readonly use: boolean;
	readonly radar: boolean;
	readonly gas: boolean;
}

/**
 * One tick of the hands, as the room takes it: #835's `InputRecord` with the
 * derived parts left behind and the aim as a point only (spec section 4.4).
 */
export interface WireRecord {
	readonly tick: number;
	readonly presses: readonly Press[];
	readonly stick: { readonly intent: WireIntent; readonly foot: WireFoot | null } | null;
	readonly held: {
		readonly fire: boolean;
		readonly transformDown: boolean;
		readonly exitDown: boolean;
		readonly look: number;
		readonly aim: { readonly x: number; readonly y: number } | null;
		/** The camera's zoom (#3396): the room fires down the line of the player's own eye. Absent: the default. */
		readonly zoom?: CameraZoom;
	};
}

/**
 * A seat's screen (#2434): how far its reticle can go, which the room holds its
 * aim to and turns and tilts the machine by (core/net/mp/roomSight). The lens'
 * field of view (rad) and width over height, and the play area's edges
 * (-1..1 across the screen, y down).
 */
export interface Screen {
	readonly fov: number;
	readonly aspect: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
	readonly bottom: number;
}

/** What a world can be asked for on (#4494): the city, until co-op on Earth is built (#3434). */
export type WorldBiome = 'city';

/**
 * A world's lobby, as the room tells everybody in it (#4494, ./lobby): who is in
 * it and what they are called is the roster's. Null once the game has begun.
 */
export interface LobbyInfo {
	/** Whoever asked for the world, or whoever has waited longest since they left. */
	readonly host: SeatId | null;
	/** Those whose page has the level loaded. */
	readonly loaded: readonly SeatId[];
	/** Those whose Start the room would take now. */
	readonly start: readonly SeatId[];
	/** Start was pressed: whom the first wave still waits for. Absent before. */
	readonly waits?: readonly SeatId[];
}

/** Client to room. */
export type RoomUp =
	/**
	 * The first message: the protocol's version and the name asked for, and the
	 * city seed this page would build alone (#1753): the room keeps the first one
	 * it hears as its world seed, unless it was made with one.
	 */
	| {
			readonly kind: 'hello';
			readonly v: number;
			readonly name: string;
			readonly seed?: number;
			readonly colour?: string;
			readonly world?: string;
			/** Reconnect token from a prior `welcome` (#2216): reclaims a held seat. */
			readonly token?: string;
			/** Asks for a new world there, in place of naming one (#4494): this page is its host. */
			readonly create?: WorldBiome;
	  }
	/** Latency probe: server echoes `t` back in a `pong` without taking a seat (#2214). */
	| { readonly kind: 'ping'; readonly t: number }
	/**
	 * Up to six numbered records (three a message in play), and the craft's
	 * latest pose. Empty records is a keep-alive, with the latest pose if it has one (#1607).
	 */
	| {
			readonly kind: 'input';
			readonly records: readonly WireRecord[];
			readonly pose: Pose | null;
			/** Cars this page changed and nobody drives (#2489), until the room says them back. */
			readonly cars?: readonly CarUp[];
			/**
			 * In a shared world (#2434): the `enter` these records follow, the last
			 * snapshot taken, and the screen when it changed.
			 */
			readonly world?: {
				readonly entry: number;
				readonly snap: number | null;
				readonly screen?: Screen;
			};
	  }
	/**
	 * Into the room's shared world (#2434), once this page has built its city: a
	 * new craft, or a new one after MIA, or the craft this seat had. The page
	 * counts its own (`entry`); the world comes back whole. Its records are
	 * numbered afresh from here.
	 */
	| { readonly kind: 'enter'; readonly entry: number; readonly screen: Screen }
	/**
	 * Page went hidden or menu opened: the stick lets go. With no record after it
	 * (a hidden page; one in its menu steps on, #3029) a drop holds 120 s (#2216).
	 */
	| { readonly kind: 'suspend' }
	/**
	 * A chat line (#2239, spec section 7.3): the room cleans it, rate-limits it
	 * and passes it on as `chat`. Not sim state: it never reaches the step.
	 */
	| { readonly kind: 'say'; readonly text: string }
	/**
	 * A quick phrase by its id (#2240, core/net/mp/phrases): passed on as its
	 * words in a `chat`, under the same rate as `say`. An unknown id is refused.
	 */
	| { readonly kind: 'phrase'; readonly id: number }
	/**
	 * The typing marker (#2240): sent on its edges only (started, stopped),
	 * capped at two a second by the room. Never reaches the step.
	 */
	| { readonly kind: 'typing'; readonly on: boolean }
	/** In the lobby (#4494): a new name, a new colour (one of the five, if it is free), or both. */
	| { readonly kind: 'me'; readonly name?: string; readonly colour?: string }
	/** In the lobby (#4494): this page has the level loaded. */
	| { readonly kind: 'loaded' }
	/** In the lobby (#4494): somebody is at this page, whatever they pressed. */
	| { readonly kind: 'here' }
	/** In the lobby (#4494): Start was pressed. The room says whether it may be. */
	| { readonly kind: 'start' }
	/** Leaving: the page is going away. */
	| { readonly kind: 'bye' };

/** Who sits in the room. */
export interface RosterEntry {
	readonly id: SeatId;
	readonly name: string;
	/** The seat's flat tint, `#rrggbb` (core/net/mp/colour). */
	readonly colour: string;
	/** True while the seat is held after a dropped connection (#2216): drawn faded and stopped. */
	readonly held?: boolean;
	/**
	 * True while nothing has come from the seat's page for about a second in a
	 * shared world (#3049): drawn faded as a held one is, but still in the
	 * world, and still to be hit.
	 */
	readonly stalled?: boolean;
	/** Whom they are in the room's shared world (#2434, core/players/world `playerIdOf`). */
	readonly player?: string;
}

/** Whether a seat's body is drawn faded: its connection dropped (#2216), or its page stalled (#3049). */
export function drawnFaded({ held, stalled }: Pick<RosterEntry, 'held' | 'stalled'>): boolean {
	return !!held || !!stalled;
}

/** A snapshot: the latest pose of every seat that has sent one, at the room's tick. */
export interface Snap {
	readonly tick: number;
	readonly players: readonly { readonly id: SeatId; readonly pose: Pose }[];
}

/** Positioned alarm event emitted once per arriving craft (#2215). */
export interface ArrivalAlarm {
	readonly seat: SeatId;
	readonly at: { readonly x: number; readonly y: number; readonly z: number };
}

/** Why the server turns a page away. `cap` (#4494): it has as many worlds as it can carry. */
export type Refusal = 'full' | 'version' | 'gone' | 'busy' | 'cap';

/** Room to client. */
export type RoomDown =
	| {
			readonly kind: 'welcome';
			readonly v: number;
			readonly you: SeatId;
			readonly tick: number;
			readonly roster: readonly RosterEntry[];
			/**
			 * The room's world seed (#1753): the city every seat builds, before it
			 * builds anything else. Null only while no one has given the room one.
			 */
			readonly seed: number | null;
			/** Milliseconds before this joiner's arrival slot begins on the rails (#2215). */
			readonly arriveDelayMs?: number;
			/** Per-tab reconnect token (#2216): kept in `sessionStorage`, reclaims a held seat. */
			readonly token?: string;
			/** The room steps one world (#2434): the page plays in it by `enter`. */
			readonly shared?: true;
			/** The Intruders come in that world (#3030): the page builds its rules and its city to match. */
			readonly waves?: true;
			/** Which world it is, as the title's list names it (#4494): a page that asked for a new one has no other word of it. */
			readonly world?: string;
			/** The world is still in its lobby (#4494). Absent: the game is on. */
			readonly lobby?: LobbyInfo;
	  }
	/** The lobby changed (#4494); null: the game begins, and every page goes into the world. */
	| { readonly kind: 'lobby'; readonly lobby: LobbyInfo | null }
	| { readonly kind: 'refused'; readonly why: Refusal }
	/** Latency reply: echoes the client's `ping.t` (#2214). */
	| { readonly kind: 'pong'; readonly t: number }
	/** Idle warning sent at 2:30 of no input (#2216). */
	| { readonly kind: 'idleWarning'; readonly secondsLeft: number }
	/** Seat freed by the server (e.g. idle kick at 3:00, #2216). */
	| { readonly kind: 'bye'; readonly why: 'idle' | 'closed' }
	/** A chat line, cleaned by the room (#2239): to every seat in the world, the sender too. */
	| { readonly kind: 'chat'; readonly from: SeatId; readonly text: string }
	/** The sender alone: its line was over the rate and dropped (#2239). */
	| { readonly kind: 'slow' }
	/** Another seat started or stopped typing (#2240): to every other seat in the world. */
	| { readonly kind: 'typing'; readonly from: SeatId; readonly on: boolean }
	/** Someone joined or left: the whole roster. */
	| { readonly kind: 'roster'; readonly roster: readonly RosterEntry[] }
	/**
	 * A snapshot, packed (core/net/mp/snap `encodeSnap`), and `ack`: the
	 * newest record tick this seat has sent that the room holds with every
	 * record before it since the seat began (null before its first record).
	 * The client repeats only records past it (spec section 4.3).
	 */
	| {
			readonly kind: 'snap';
			readonly data: readonly number[];
			readonly ack: number | null;
			/** Shared wall doors openness (0 shut .. 1 open), stepped on the room's 60 Hz tick (#2215). */
			readonly doors?: number;
			/** Arrival alarm events fired since the previous snapshot (#2215). */
			readonly alarms?: readonly ArrivalAlarm[];
			/** Moved cars nobody drives that this seat has not been told of (#2489); a driven one rides its driver's pose. */
			readonly cars?: readonly CarDown[];
	  }
	/**
	 * A shared world's snapshot (#2434, core/net/snapshots): this seat's view.
	 * `entry` is the `enter` it answers, `ack` as a relay's, and `read` the last
	 * record this seat's player was stepped on (null before the first).
	 */
	| {
			readonly kind: 'world';
			readonly entry: number;
			readonly ack: number | null;
			readonly read: number | null;
			readonly snap: Snapshot;
			/** The exact hash of the player's own record (core/net/own), from a room asked for them: a test's. */
			readonly hash?: string;
	  };
