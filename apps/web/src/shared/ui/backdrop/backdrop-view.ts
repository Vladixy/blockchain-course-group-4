// degrees, vertical
export const FIELD_OF_VIEW = 26;
// y from -1 to 1
export const FIGURE_HEIGHT = 2;
// model units, resting turn
export const FIGURE_WIDTH = 1.25;
// on wide enough windows
export const FIGURE_HEIGHT_SHARE = 0.86;
// limits it on phones
export const FIGURE_WIDTH_SHARE = 0.9;
// from the top
export const FIGURE_CENTRE_Y = 0.5;

// radians, right flank toward key light
export const REST_YAW = -0.02;
// radians, top facets face camera
export const REST_PITCH = 0.08;
// radians, slight lean
export const REST_ROLL = 0.06;

// radians, landing page
export const FORWARD_YAW = -0.3;
// share of viewport width
export const FORWARD_SHIFT = 0.19;

// working pages, eased with the pose
// factor of landing size
export const REST_SCALE = 1.12;
// fog share on the figure, landing is 0.2
export const REST_HAZE = 0.6;
// factor of figure opacity
export const REST_OPACITY = 0.65;

// pixels, drawn by the same scene
export const STILL_WIDTH = 1920;
export const STILL_HEIGHT = 1080;

// drives camera distance and still fit
export function figureHeightShare(aspect: number): number {
  const widthLimited = (FIGURE_WIDTH_SHARE * aspect * FIGURE_HEIGHT) / FIGURE_WIDTH;
  return Math.min(FIGURE_HEIGHT_SHARE, widthLimited);
}

// model units, origin at figure centre
export type FigurePoint = readonly [x: number, y: number, z: number];

export interface BackdropWave {
  origin: FigurePoint;
  // model units
  radius: number;
  // 0 to 1
  strength: number;
}

// dust push, click frame only
export interface BackdropPush {
  // -1 to 1, y up
  x: number;
  y: number;
  // 0 to 1
  strength: number;
}

// offsets from resting pose
export interface BackdropFrame {
  // seconds, drives fog and dust drift
  time: number;
  // seconds, 0 for a still frame
  step: number;
  // radians, positive turns front right
  yaw: number;
  // radians, positive tilts front down
  pitch: number;
  // radians, about view axis
  roll: number;
  // model units
  lift: number;
  // model units, away from viewer
  recoil: number;
  // model units
  split: number;
  // eased, -1 to 1, y up, 0 when away
  pointerX: number;
  pointerY: number;
  // upward, share of viewport height
  shift: number;
  // 0 to 1
  flare: number;
  // 0 rest, 1 forward, eased
  forward: number;
  wave: BackdropWave;
  // click frame only
  push: BackdropPush | null;
}

// still image and reduced motion
export function restFrame(): BackdropFrame {
  return {
    time: 0,
    step: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    lift: 0,
    recoil: 0,
    split: 0,
    pointerX: 0,
    pointerY: 0,
    shift: 0,
    flare: 0,
    forward: 0,
    wave: { origin: [0, 0, 0], radius: 0, strength: 0 },
    push: null,
  };
}
