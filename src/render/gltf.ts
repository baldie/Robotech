// The glTF loader with only the extensions our models use (#3108). Babylon's
// `glTF/2.0` index registers every extension there is, and brings its WebGPU
// engine and Gaussian splatting along: about 150 kB gzipped before the first
// flight. Everything that loads a model imports this file instead (gltf.test.ts).
//
// The loader skips an extension it does not know without a word unless the
// model requires it, so gltf.test.ts opens every shipped model, the sealed ones
// too, and fails when one uses an extension missing here: add its import.
//
// `thinInstanceMesh` is not the loader's: the index used to bring it (with
// EXT_mesh_gpu_instancing), and the scorches, casings, smoke and kits call it.
import '@babylonjs/core/Meshes/thinInstanceMesh.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import '@babylonjs/loaders/glTF/2.0/glTFLoaderAnimation.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_draco_mesh_compression.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_clearcoat.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_emissive_strength.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_pbrSpecularGlossiness.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_specular.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_transmission.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_unlit.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization.js';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_transform.js';
