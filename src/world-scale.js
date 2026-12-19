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

// Camera-local grip position (metres), rotation (radians) and screen scale.
// The hands move with the receiver. Keep the optic's original scale at full aim.
function pose(x, y, z, pitch, yaw, roll, size, relief=.235, aimedSize=.72) {
  return {x, y, z, pitch, yaw, roll, size, relief, aimedSize};
}
const neutral = pose(.108,-.128,-.222,.020,.060,.015,.72);
const carry = {
  carbine:      pose(.119,-.137,-.230, .023,.094,-.026,.91),
  m4a1:         pose(.120,-.135,-.225, .027,.096,-.032,.90),
  l96:          pose(.119,-.145,-.233, .025,.094,-.019,.88),
  pistol:       pose(.089,-.106,-.185, .064,.145,-.045,.97),
  smg:          pose(.118,-.136,-.266, .024,.113,-.042,.99,.300),
  shotgun:      pose(.142,-.139,-.305, .016,.134,-.031,.94),
  doublebarrel: pose(.156,-.153,-.416, .012,.166,-.028,.98),
  dmr:          pose(.128,-.153,-.280, .021,.105,-.026,.86,.255),
  lmg:          pose(.186,-.207,-.264, .006,.232,-.033,.89,.330,.72*1.14),
  gatling:      pose(.258,-.267,-.207,-.008,.365,-.059,.94,.405,.72*1.22),
  rpg:          pose(.222,-.233,-.212, .008,.287,-.045,.91,.360,.72*1.10),
};
export const firstPerson = id => carry[id] ?? neutral;

// Layer for the first-person weapon light rig. The player, killer replay and mirror
// cameras all enable it, so they see the same light count and share one set of shader
// programs instead of each compiling its own variant per material.
export const weaponLightLayer = 5;

// Hitscan and occlusion share a limit covering the entire playable dock.
export const shotRange = 450;
