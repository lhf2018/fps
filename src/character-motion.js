import { AnimationClip, NumberKeyframeTrack, InterpolateSmooth } from 'three';

function createMotion(name, times, channels) {
  const clip = new AnimationClip(name, -1, Object.entries(channels).map(([part, values]) =>
    new NumberKeyframeTrack('.' + part, times, values, InterpolateSmooth)
  ));
  return {
    duration: clip.duration,
    sampler() {
      const tracks = clip.tracks.map(track => track.createInterpolant());
      return (time, output) => {
        tracks.forEach((track, i) => { output[i] = track.evaluate(time)[0]; });
        return output;
      };
    },
  };
}

// Impact, loss of support, shoulder contact and a short settling motion.
export const firstPersonFall = createMotion('first-person fall', [0,.075,.19,.39,.61,.78], {
  drop: [0,.01,.13,.66,1,.97],
  pitch: [0,.20,.14,-.34,-.47,-.38],
  roll: [0,.09,.25,.68,1.08,1.02],
  gunDrop: [0,-.026,.08,.27,.64,.72],
});

export const soldierFall = createMotion('soldier fall', [0,.12,.32,.57,.84,1], {
  pitch: [0,.07,-.20,-.87,-1.5,-1.43],
  roll: [0,.13,.24,.45,.40,.36],
  turn: [0,.17,.25,.17,.08,.08],
  kneeFold: [0,.31,1,.88,.58,.60],
  height: [0,-.055,-.19,-.17,.11,.09],
});

// The planted half of the cycle is solved by IK. These clips shape the swing.
export const walkSwing = createMotion('walk foot swing', [0,.16,.43,.68,.88,1], {
  reach: [0,.04,.36,.76,.98,1],
  lift: [0,.18,.83,.70,.17,0],
  ankle: [-.24,-.30,.07,.23,.27,.19],
});

export const runSwing = createMotion('run foot swing', [0,.14,.38,.64,.88,1], {
  reach: [0,.025,.24,.69,.97,1],
  lift: [0,.29,.98,.81,.25,0],
  ankle: [-.36,-.43,-.06,.24,.35,.25],
});
