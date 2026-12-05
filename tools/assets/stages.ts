import { EXTTextureWebP } from '@gltf-transform/extensions';
import type { Document, Material, Texture } from '@gltf-transform/core';
import sharp from 'sharp';
import type { MapKind } from './config';

const WEBP = 'image/webp';
const WEBP_QUALITY = 80;

const SLOTS: Record<MapKind, (m: Material) => Texture | null> = {
	baseColor: (m) => m.getBaseColorTexture(),
	normal: (m) => m.getNormalTexture(),
	metallicRoughness: (m) => m.getMetallicRoughnessTexture(),
	emissive: (m) => m.getEmissiveTexture(),
	occlusion: (m) => m.getOcclusionTexture()
};

const CLEAR: Record<MapKind, (m: Material) => void> = {
	baseColor: (m) => void m.setBaseColorTexture(null),
	normal: (m) => void m.setNormalTexture(null),
	metallicRoughness: (m) => void m.setMetallicRoughnessTexture(null),
	emissive: (m) => void m.setEmissiveTexture(null),
	occlusion: (m) => void m.setOcclusionTexture(null)
};

/** Removes texture slots not in `keep`, then drops textures nothing references. */
export async function pruneMaps(doc: Document, keep: MapKind[]): Promise<void> {
	const kept = new Set(keep);
	for (const material of doc.getRoot().listMaterials()) {
		for (const kind of Object.keys(SLOTS) as MapKind[]) {
			if (!kept.has(kind) && SLOTS[kind](material)) CLEAR[kind](material);
		}
	}
	for (const texture of doc.getRoot().listTextures()) {
		const used = texture.listParents().some((p) => p.propertyType !== 'Root');
		if (!used) texture.dispose();
	}
}

function nearestPowerOfTwo(n: number): number {
	return 2 ** Math.max(0, Math.round(Math.log2(n)));
}

/**
 * Clamps the longest edge to `maxSize`, keeping aspect ratio and snapping each
 * edge to a power of two. Textures already within `maxSize` are left untouched.
 */
export async function resizeTextures(doc: Document, maxSize: number): Promise<void> {
	for (const texture of doc.getRoot().listTextures()) {
		const image = texture.getImage();
		if (!image) continue;
		const { width, height } = await sharp(image).metadata();
		if (!width || !height || Math.max(width, height) <= maxSize) continue;
		const scale = maxSize / Math.max(width, height);
		const w = Math.min(maxSize, nearestPowerOfTwo(width * scale));
		const h = Math.min(maxSize, nearestPowerOfTwo(height * scale));
		const resized = await sharp(image).resize(w, h, { fit: 'fill' }).toBuffer();
		texture.setImage(new Uint8Array(resized));
	}
}

/** Re-encodes textures. KTX2 modes need an external encoder and are not available here. */
export async function compressTextures(
	doc: Document,
	mode: 'etc1s' | 'uastc' | 'webp' | 'none'
): Promise<void> {
	if (mode === 'none') return;
	if (mode !== 'webp') {
		throw new Error(`texture compression '${mode}' is not implemented: KTX2 needs an encoder`);
	}
	const textures = doc.getRoot().listTextures();
	if (textures.length === 0) return;
	doc.createExtension(EXTTextureWebP).setRequired(true);
	for (const texture of textures) {
		const image = texture.getImage();
		if (!image || texture.getMimeType() === WEBP) continue;
		const webp = await sharp(image).webp({ quality: WEBP_QUALITY }).toBuffer();
		texture.setImage(new Uint8Array(webp)).setMimeType(WEBP);
		const uri = texture.getURI();
		if (uri) texture.setURI(uri.replace(/\.[^./]+$/, '') + '.webp');
	}
}
