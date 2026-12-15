/**
 * The multiplayer tracer on the page (#1556, Options > Experimental >
 * Multiplayer tracer: two tabs). Loaded by main.ts only while `?mptabs=on`.
 *
 * The page flies its own craft through its own local server, as single player
 * does, and is the truth about it. After each fixed step it hands the room
 * (core/net/mp) the record that step took and the craft's pose; each frame it
 * draws every other seat's craft from the room's snapshots, 100 ms back, with
 * a flat tint and a name tag. Render only reads: nothing here touches the run.
 */
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { CRAFTS, PLAYER_CRAFT } from '../../core/craft';
import type { FlightState } from '../../core/flight/model';
import type { Vec3 } from '../../core/math';
import type { InputRecord } from '../../core/net/messages';
import { createMpClient, type MpClient } from '../../core/net/mp/client';
import { createRoomHost } from '../../core/net/mp/host';
import type { RoomDown, RoomUp } from '../../core/net/mp/messages';
import { createRoom } from '../../core/net/mp/room';
import type { Link } from '../../core/net/mp/sim';
import { broadcastLink, portLink, serveBroadcast } from '../../core/net/mp/tabPipe';
import { isRoomDown } from '../../core/net/mp/wire';
import type { Port } from '../../core/net/port';
import type { Projected } from '../../ui/hud/targetMarker';
import { transformVariant, variantRoot } from '../gameAssets';
import { createNameTags } from './nameTags';
import { pickPipe } from './pipe';
import { createRemoteCraft, type CraftCopy } from './remoteCraft';

/** Where the player's name is kept between visits. */
const NAME_KEY = 'robotech.mp.name';
const CHANNEL = 'robotech-mptabs';
/** How high over the craft its tag floats, metres. */
const TAG_LIFT = 9;

export interface MpTabs {
	/** After each fixed step: the record it took and the craft after it. */
	step(record: InputRecord | null, craft: FlightState, tick: number): void;
	/** Each frame: the other players drawn at render time `nowMs`. */
	draw(nowMs: number, project: (p: Vec3) => Projected): void;
	readonly client: MpClient | null;
}

function storedName(): string {
	try {
		return localStorage.getItem(NAME_KEY) ?? '';
	} catch {
		return '';
	}
}

/** The room's link for this page: the SharedWorker's port, or the channel a page with the lock answers. */
function openLink(): Link<RoomUp, RoomDown> | null {
	const env = {
		SharedWorker: globalThis.SharedWorker,
		BroadcastChannel: globalThis.BroadcastChannel,
		locks: globalThis.navigator?.locks
	};
	const pipe = pickPipe(env);
	if (pipe === 'shared') {
		const worker = new SharedWorker(new URL('./room.worker.ts', import.meta.url), {
			type: 'module',
			name: CHANNEL
		});
		return portLink<RoomUp, RoomDown>(worker.port as unknown as Port, isRoomDown);
	}
	if (pipe === 'broadcast') {
		// The first page to take the lock holds the room until it closes; the next takes over.
		void navigator.locks.request(CHANNEL, () => {
			const host = createRoomHost(createRoom());
			serveBroadcast(new BroadcastChannel(CHANNEL), host);
			let last = performance.now();
			let carry = 0;
			setInterval(() => {
				const now = performance.now();
				carry = Math.min(carry + now - last, 250);
				last = now;
				for (; carry >= 1000 / 60; carry -= 1000 / 60) host.tick();
			}, 1000 / 60);
			return new Promise<never>(() => {});
		});
		const id = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
		return broadcastLink<RoomUp, RoomDown>(new BroadcastChannel(CHANNEL), id, isRoomDown);
	}
	return null;
}

/** The name field under the toggle: a plain line over play, kept for the next visit. */
function mountNameField(parent: HTMLElement): void {
	const box = document.createElement('label');
	Object.assign(box.style, {
		position: 'fixed',
		top: '8px',
		left: '50%',
		transform: 'translateX(-50%)',
		font: '12px system-ui, sans-serif',
		color: '#fff',
		background: 'rgba(0,0,0,0.45)',
		padding: '4px 8px',
		borderRadius: '4px',
		zIndex: '20'
	});
	box.textContent = 'Multiplayer tracer · name ';
	const field = document.createElement('input');
	field.maxLength = 16;
	field.placeholder = 'Pilot';
	field.value = storedName();
	field.style.width = '9em';
	// Typing a name never flies the craft.
	for (const type of ['keydown', 'keyup', 'keypress'] as const)
		field.addEventListener(type, (e) => e.stopPropagation());
	field.addEventListener('change', () => {
		try {
			localStorage.setItem(NAME_KEY, field.value);
		} catch {
			// No storage (a private window): the name lasts this visit's next reload only if typed again.
		}
		hint.textContent = ' (reload to use it)';
	});
	const hint = document.createElement('span');
	box.append(field, hint);
	parent.append(box);
}

export function startMpTabs(scene: Scene, hud: HTMLElement): MpTabs {
	mountNameField(hud);
	const link = openLink();
	const client = link ? createMpClient(link, { name: storedName() }) : null;
	if (!client) console.warn('mptabs: this browser has neither a SharedWorker nor Web Locks');
	addEventListener('pagehide', () => client?.close());
	// A page still loading, or a hidden tab, steps nothing and sends no records: tell the room it is still here.
	setInterval(() => client?.keepAlive(), 1000);
	const craft = CRAFTS[PLAYER_CRAFT];
	const a = craft.alignment;
	// The relay starts at once; the other players are drawn once the model is in.
	let view: ReturnType<typeof createRemoteCraft> | null = null;
	void LoadAssetContainerAsync(
		variantRoot(craft.model, transformVariant(true)) + 'scene.gltf',
		scene
	)
		.then((container) => {
			view = createRemoteCraft((): CraftCopy => {
				const entries = container.instantiateModelsToScene((n) => `mp-${n}`, false, {
					doNotInstantiate: true
				});
				// Held at the clip's first frame: the Fighter.
				for (const g of entries.animationGroups) {
					g.start(false, 0, g.from, g.from);
					g.goToFrame(g.from);
				}
				const root = new TransformNode('mp-craft', scene);
				const align = new TransformNode('mp-align', scene);
				align.parent = root;
				align.rotationQuaternion = new Quaternion(a.x, a.y, a.z, a.w);
				for (const node of entries.rootNodes) node.parent = align;
				return {
					root,
					meshes: root.getChildMeshes(),
					dispose() {
						entries.dispose();
						root.dispose();
					}
				};
			});
		})
		.catch((error: unknown) =>
			console.warn('mptabs: the Veritech for the others could not load', error)
		);
	const tags = createNameTags(hud);
	const lifted = { x: 0, y: 0, z: 0 };
	return {
		client,
		step(record, ship, tick) {
			if (!client || !record) return;
			const { position: p, orientation: q } = ship;
			client.send(record, {
				tick,
				body: 'craft',
				x: p.x,
				y: p.y,
				z: p.z,
				qx: q.x,
				qy: q.y,
				qz: q.z,
				qw: q.w
			});
		},
		draw(nowMs, project) {
			if (!client) return;
			const remotes = client.remotes(nowMs);
			view?.update(remotes);
			tags.update(
				remotes.map((r) => {
					lifted.x = r.pose.x;
					lifted.y = r.pose.y + TAG_LIFT;
					lifted.z = r.pose.z;
					return { id: r.id, name: r.name, colour: r.colour, at: project(lifted) };
				})
			);
		}
	};
}
