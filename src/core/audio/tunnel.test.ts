import { describe, expect, it } from 'vitest';
import { TUNNEL, TUNNEL_ROAD, type Tunnel } from '../city/tunnel';
import { TUNNEL_AUDIO, TUNNEL_AUDIO_TAU, inTunnel, pickTunnelAudio, tunnelMix } from './tunnel';

const sampleTunnel: Tunnel = {
	z: 0,
	z0: -TUNNEL.width / 2,
	z1: TUNNEL.width / 2,
	mouths: [
		{ x0: -500, x1: -392, high: 'x0', portal: -392 },
		{ x0: 392, x1: 500, high: 'x1', portal: 392 }
	],
	road: TUNNEL_ROAD
};

describe('tunnel acoustics (#2225)', () => {
	it('is an experiment, off unless ?tunnelacoustics=on', () => {
		expect(pickTunnelAudio('')).toBe(false);
		expect(pickTunnelAudio('?tunnelacoustics=off')).toBe(false);
		expect(pickTunnelAudio('?tunnelacoustics=on')).toBe(true);
		expect(pickTunnelAudio('?tunnelacoustics=1')).toBe(true);
		expect(pickTunnelAudio('?tunnelacoustics= TRUE ')).toBe(true);
	});

	it('detects positions inside the covered boulevard tunnel and rejects street or open ramps', () => {
		// Inside the covered tunnel: Fighter, Guardian, Battloid, car, or pilot on foot.
		expect(inTunnel(sampleTunnel, { x: 0, y: TUNNEL_ROAD + 1.7, z: 0 })).toBe(true);
		expect(inTunnel(sampleTunnel, { x: -392, y: TUNNEL_ROAD + 8, z: 10 })).toBe(true);
		expect(inTunnel(sampleTunnel, { x: 392, y: -2, z: -10 })).toBe(true);
		// On the street directly above the tunnel roof: outside.
		expect(inTunnel(sampleTunnel, { x: 0, y: 0, z: 0 })).toBe(false);
		expect(inTunnel(sampleTunnel, { x: 0, y: 12, z: 0 })).toBe(false);
		// On the open mouth ramps outside the portals: outside.
		expect(inTunnel(sampleTunnel, { x: -420, y: TUNNEL_ROAD + 4, z: 0 })).toBe(false);
		expect(inTunnel(sampleTunnel, { x: 420, y: TUNNEL_ROAD + 4, z: 0 })).toBe(false);
		// Outside the side walls or with no tunnel: outside.
		expect(inTunnel(sampleTunnel, { x: 0, y: TUNNEL_ROAD + 4, z: TUNNEL.width })).toBe(false);
		expect(inTunnel(null, { x: 0, y: TUNNEL_ROAD + 4, z: 0 })).toBe(false);
	});

	it('bypasses wet echo outside and enables ~35 ms slapback + low-mid boost inside', () => {
		expect(tunnelMix(false)).toEqual({ dry: 1, wet: 0, shelfDb: 0 });
		const inside = tunnelMix(true);
		expect(inside.wet).toBeGreaterThan(0);
		expect(inside.shelfDb).toBeGreaterThan(0);
		expect(TUNNEL_AUDIO.delayS).toBeCloseTo(0.035);
		expect(TUNNEL_AUDIO.glideS).toBeCloseTo(0.18);
		expect(1 - Math.exp(-TUNNEL_AUDIO.glideS / TUNNEL_AUDIO_TAU)).toBeGreaterThan(0.94);
	});
});
