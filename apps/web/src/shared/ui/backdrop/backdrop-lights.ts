import { DirectionalLight, HemisphereLight, PointLight } from "three";
import type { Color, Object3D } from "three";
import type { BackdropFrame } from "./backdrop-view";

export interface LightColours {
  key: Color;
  rim: Color;
  // picked up by the shadow side
  fog: Color;
}

export interface BackdropLights {
  readonly objects: readonly Object3D[];
  update(frame: BackdropFrame): void;
  dispose(): void;
}

// model units, upper right front
const KEY_POSITION = { x: 0.76, y: 1.02, z: 0.64 } as const;
// candela, stone reflects only a few percent
const KEY_INTENSITY = 40;
// model units, at window edge
const KEY_FOLLOW_X = 0.3;
const KEY_FOLLOW_Y = 0.22;
// brightening at full flare
const KEY_FLARE = 0.25;
// behind and to the left
const RIM_DIRECTION = { x: -2.4, y: 0.9, z: -1.8 } as const;
const RIM_INTENSITY = 0.5;
const SKY_INTENSITY = 1.3;

export function createLights(colours: LightColours): BackdropLights {
  // physical fall-off, no cut-off
  const key = new PointLight(colours.key, KEY_INTENSITY, 0, 2);
  const rim = new DirectionalLight(colours.rim, RIM_INTENSITY);
  rim.position.set(RIM_DIRECTION.x, RIM_DIRECTION.y, RIM_DIRECTION.z);
  const sky = new HemisphereLight(colours.rim, colours.fog, SKY_INTENSITY);

  return {
    objects: [key, rim, rim.target, sky],
    update(frame) {
      key.position.set(
        KEY_POSITION.x + frame.pointerX * KEY_FOLLOW_X,
        KEY_POSITION.y + frame.pointerY * KEY_FOLLOW_Y,
        KEY_POSITION.z,
      );
      key.intensity = KEY_INTENSITY * (1 + frame.flare * KEY_FLARE);
    },
    dispose() {
      key.dispose();
      rim.dispose();
      sky.dispose();
    },
  };
}
