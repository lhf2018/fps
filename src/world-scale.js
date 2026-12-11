// Dock dimensions in metres, measured from the soles.
export const world = Object.freeze({
  height:1.88, eye:1.70, crouchEye:1.08, radius:.30,
  head:1.78, chest:1.40, rigCrouch:.40, shoulder:1.54,
  fov:78, near:.02, far:450, containerHeight:2.68, doorHeight:2.04, crateHeight:.86, fenceRail:1.57,
});
export const rifleAnchors = {
  grip:[-.028,-.061,-.045], support:[.016,-.046,.275],
  magazine:[0,-.081,.120], stock:[0,-.027,-.332],
  sight:[0,.05,.021], muzzle:[0,.003,.536],
};

// Camera-local framing shared by the player and the killer's replay camera.
export const firstPerson = Object.freeze({x:.108, y:-.128, z:-.222, size:.72});

// Layer for the first-person weapon light rig. The player, killer replay and mirror
// cameras all enable it, so they see the same light count and share one set of shader
// programs instead of each compiling its own variant per material.
export const weaponLightLayer = 5;

// Hitscan and occlusion share a limit covering the entire playable dock.
export const shotRange = 450;
