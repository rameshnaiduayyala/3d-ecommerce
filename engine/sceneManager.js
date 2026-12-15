import * as T from "three";
import { disposeObject3D } from "./disposal.js";

export function createSceneManager({ background = "#a2c3da" } = {}) {
  const scene = new T.Scene();
  scene.background = new T.Color(background);
  scene.fog = null;

  const root = new T.Group();
  root.name = "StoreSceneRoot";
  scene.add(root);

  function addEmptyFloor() {
    const floor = new T.Mesh(
      new T.PlaneGeometry(40, 40),
      new T.MeshStandardMaterial({ color: "#dfe3e8", roughness: 0.78, metalness: 0.04 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    root.add(floor);

    const grid = new T.GridHelper(24, 24, 0x9aa4b0, 0xc7ced6);
    grid.position.y = 0.002;
    root.add(grid);
  }

  function dispose() {
    disposeObject3D(scene);
    if (scene.environment && typeof scene.environment.dispose === "function") {
      scene.environment.dispose();
    }
    scene.clear();
  }

  return { scene, root, addEmptyFloor, dispose };
}
