import * as THREE from 'three';

// Global shader upgrades applied to Three's built-in chunks. They have to be installed
// before the first material compiles; Three caches programs by their final source, so
// patching later would only affect materials that have not been seen yet.
//
//   heightFog     FogExp2 thins out with altitude instead of being a uniform soup.
//   specularAA    normal-map driven roughness widening (Toksvig + screen-space variance).
//
// Both are pure string rewrites of ShaderChunk, so every built-in material, every
// onBeforeCompile patch that keeps the #include, and custom ShaderMaterials that pull in
// the fog chunks (blood-splash) pick them up without further changes.

const pristine = {};
const keys = ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment',
  'normal_fragment_begin', 'normal_fragment_maps', 'lights_physical_fragment'];

// Density falls off as exp(-falloff * (y - base)). base sits near eye height so a level
// sight line keeps the fog the scene was tuned with; the floor keeps distant tall shapes
// inside the haze instead of pasting them sharp against a fogged sky.
export const heightFogDefaults = { falloff: .075, base: 1.6, floor: .22 };

function patch(chunk, from, to) {
  if (!chunk.includes(from)) throw new Error('shader chunk changed: ' + from.slice(0, 48));
  return chunk.replace(from, to);
}

function float(value) {
  const text = String(Number(value));
  return text.includes('.') || text.includes('e') ? text : text + '.0';
}

export function installShaderUpgrades({ heightFog = true, specularAA = true, fog = heightFogDefaults } = {}, chunks = THREE.ShaderChunk) {
  for (const key of keys) {
    pristine[key] ??= chunks[key];
    chunks[key] = pristine[key];
  }
  if (heightFog) {
    const { falloff, base, floor } = { ...heightFogDefaults, ...fog };
    chunks.fog_pars_vertex = pristine.fog_pars_vertex.replace('varying float vFogDepth;',
      'varying float vFogDepth;\n\tvarying vec3 vFogRay;');
    // The view matrix is a rigid transform, so its rotation's transpose is its inverse:
    // this is the camera-to-fragment vector in world space without needing modelMatrix,
    // which keeps instanced meshes, sprites and hand-written vertex shaders correct.
    chunks.fog_vertex = pristine.fog_vertex.replace('vFogDepth = - mvPosition.z;',
      'vFogDepth = - mvPosition.z;\n\tvFogRay = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;');
    chunks.fog_pars_fragment = pristine.fog_pars_fragment.replace('varying float vFogDepth;',
      'varying float vFogDepth;\n\tvarying vec3 vFogRay;');
    chunks.fog_fragment = patch(pristine.fog_fragment,
      'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );', `
		// Optical depth of an exponential height profile integrated along the view ray:
		// exp(-k*y0) * (1 - exp(-k*dy)) / (k*dy). It multiplies the original squared
		// FogExp2 term so a level ray near the deck looks exactly as before.
		float hfX = clamp( ${float(falloff)} * vFogRay.y, -12.0, 30.0 );
		float hfSpan = abs( hfX ) < 1e-3 ? 1.0 - 0.5 * hfX : ( 1.0 - exp( - hfX ) ) / hfX;
		float hfTerm = exp( - ${float(falloff)} * clamp( cameraPosition.y - ${float(base)}, -12.0, 60.0 ) ) * hfSpan;
		float fogOptical = fogDensity * fogDensity * vFogDepth * vFogDepth * mix( ${float(floor)}, 1.0, min( hfTerm, 4.0 ) );
		float fogFactor = 1.0 - exp( - fogOptical );`);
  }
  if (specularAA) {
    chunks.normal_fragment_begin = pristine.normal_fragment_begin + '\nfloat saaToksvig = 0.0;';
    chunks.normal_fragment_maps = patch(pristine.normal_fragment_maps,
      'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	// Toksvig: a mip-filtered normal shortens where the texels disagree. 8-bit storage
	// alone leaves about 1% of slack, which is ignored so the base mip stays sharp.
	float saaLen = length( mapN );
	saaToksvig = max( 0.0, ( 1.0 - saaLen ) / max( saaLen, 0.05 ) - 0.01 )
		* min( 1.0, max( abs( normalScale.x ), abs( normalScale.y ) ) );`);
    // Three already widens roughness by the geometric normal's derivatives. With a
    // normal or bump map the shading normal varies much faster than that, so its screen
    // space variance (Kaplanyan & Hoffman 2016) is added to alpha^2 as well.
    chunks.lights_physical_fragment = patch(pristine.lights_physical_fragment,
      'material.roughness = min( material.roughness, 1.0 );', `material.roughness = min( material.roughness, 1.0 );
#if defined( USE_NORMALMAP ) || defined( USE_BUMPMAP )
{
	vec3 saaDx = dFdx( normal ), saaDy = dFdy( normal );
	float saaVariance = 0.25 * ( dot( saaDx, saaDx ) + dot( saaDy, saaDy ) );
	float saaAlpha2 = pow2( pow2( material.roughness ) ) + min( 2.0 * saaVariance + saaToksvig, 0.18 );
	material.roughness = min( sqrt( sqrt( saaAlpha2 ) ), 1.0 );
}
#endif`);
  }
  return { heightFog, specularAA };
}
