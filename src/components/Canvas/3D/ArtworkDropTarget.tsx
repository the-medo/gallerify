import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Vector2 } from 'three';
import { useStore } from '../../../store/store.ts';
import { placementAtPoint, solidFace } from '../../../utils/artworkGeometry.ts';

export default function ArtworkDropTarget() {
  const { gl, scene, raycaster, camera } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    const dragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('application/x-gallerify-artwork')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
    };
    const drop = (event: DragEvent) => {
      const id = event.dataTransfer?.getData('application/x-gallerify-artwork');
      if (!id) return;
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      raycaster.setFromCamera(
        new Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          (-(event.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      const hit = raycaster
        .intersectObjects(scene.children, true)
        .find((item) => item.object.userData.wallId || item.object.userData.curve);
      const state = useStore.getState();
      if (!hit?.face || hit.object.userData.curve) {
        state.setArtworkMessage('Drop the artwork on a straight, solid wall face.');
        return;
      }
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      if (
        hit.object.userData.glazing ||
        !solidFace(state.walls[hit.object.userData.wallId], normal)
      ) {
        state.setArtworkMessage('Choose a solid wall face.');
        return;
      }
      state.placeArtwork(
        id,
        placementAtPoint(
          state.walls[hit.object.userData.wallId],
          hit.point,
          normal,
          state.width,
          state.height,
        ),
      );
    };
    canvas.addEventListener('dragover', dragOver);
    canvas.addEventListener('drop', drop);
    return () => {
      canvas.removeEventListener('dragover', dragOver);
      canvas.removeEventListener('drop', drop);
    };
  }, [gl, scene, camera, raycaster]);
  return null;
}
