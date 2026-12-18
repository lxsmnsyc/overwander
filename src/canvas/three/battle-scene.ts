import { Camera, Scene, Vector2, WebGLRenderer } from 'three';
import { type FieldView, fieldClipDepth, fieldClipMatrix, fieldLens } from '../battle/projection';
import { getBattleGrid } from '../pixel-grid';
import EffectBatch from './effect-batch';
import SceneMarks from './scene-marks';

/**
 * The battlefield as a three.js scene.
 *
 * The camera is the field's own projection rather than one placed to
 * look like it, so a mesh set down in field units lands where the flat
 * pictures of the fight put the same spot. The floor, the pokemon and
 * what is written around them go in as marks, each given the depth of
 * the ground it stands on.
 */
export interface BattleScene {
  /** The flat pictures, written in the drawing's own coordinates */
  readonly marks: SceneMarks;
  /** Move effects, written in field units, drawn over everything */
  readonly effects: EffectBatch;
  /**
   * What stands round a pokemon rather than happening to it (auras, the
   * shiny sparkle, the weather in the field), written in field units.
   * Drawn after the bodies and before the interface on the glass, so
   * the bars, plaques and markers always read over it
   */
  readonly decor: EffectBatch;
  /** Size the scene to its element, point the camera and open the marks for a frame */
  look: (
    view: FieldView,
    stage: { scale: number; offsetX: number; offsetY: number },
    screen: { width: number; height: number },
    ratio: number,
  ) => void;
  /**
   * Cut the effects of this frame to the pixel grid. `frontPixel` is
   * drawing units per sheet pixel of a size-1 species at the front slot,
   * which is known once the slots are placed, after `look`
   */
  snap: (frontPixel: number) => void;
  /** How near the viewer a thing is at a perspective scale, for a mark standing there */
  depthOf: (scale: number) => number;
  draw: () => void;
  dispose: () => void;
}

/** The scene, or null where the browser will not give a WebGL context */
export default function createBattleScene(canvas: HTMLCanvasElement): BattleScene | null {
  let renderer: WebGLRenderer;

  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false });
  } catch {
    return null;
  }
  // Clear to nothing, so the field colour behind the element shows
  // wherever the floor does not reach
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new Camera();
  const marks = new SceneMarks();
  const effects = new EffectBatch();
  const decor = new EffectBatch();
  const drawing = new Vector2();
  const sized = { width: 0, height: 0, ratio: 0 };
  let staged = { scale: 1, offsetX: 0, offsetY: 0 };

  camera.matrixAutoUpdate = false;
  for (const sheet of marks.meshes) {
    scene.add(sheet);
  }
  // After the bodies (order 1) and before the glass the interface is
  // written on (order 3), so nothing it holds can cover a plaque
  decor.mesh.renderOrder = 2;
  scene.add(decor.mesh);
  // After the weather on the glass, as the painted effects always were
  effects.mesh.renderOrder = 4;
  scene.add(effects.mesh);

  return {
    marks,
    effects,
    decor,
    look: (view, stage, screen, ratio): void => {
      if (sized.width !== screen.width || sized.height !== screen.height || sized.ratio !== ratio) {
        renderer.setPixelRatio(ratio);
        renderer.setSize(screen.width, screen.height, false);
        sized.width = screen.width;
        sized.height = screen.height;
        sized.ratio = ratio;
      }
      staged = stage;
      const matrix = fieldClipMatrix(view, stage, screen);

      // Written row by row, and three.js reads a flat array a column at a time
      camera.projectionMatrix.fromArray(matrix).transpose();
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      marks.begin(screen.width, screen.height);
      effects.begin(matrix, fieldLens(view, stage), screen, view.yaw);
      decor.begin(matrix, fieldLens(view, stage), screen, view.yaw);
    },
    snap: (frontPixel): void => {
      const grid = getBattleGrid(frontPixel, staged, sized.ratio);
      // The drawing buffer three sized, which gl_FragCoord counts in
      const height = renderer.getDrawingBufferSize(drawing).y;

      effects.snap(grid, height);
      decor.snap(grid, height);
    },
    depthOf: fieldClipDepth,
    draw: (): void => {
      marks.end();
      effects.end();
      decor.end();
      renderer.render(scene, camera);
    },
    dispose: (): void => {
      marks.dispose();
      effects.dispose();
      decor.dispose();
      renderer.dispose();
      // Browsers cap live contexts, and dispose alone leaves this one held until collected
      renderer.forceContextLoss();
    },
  };
}
