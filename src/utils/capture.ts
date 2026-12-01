import { Euler, PerspectiveCamera, Vector2, type Scene, type WebGLRenderer } from 'three';
import type { Viewpoint } from '../lib/studio.ts';
export type CaptureSource = { gl: WebGLRenderer; scene: Scene; camera: PerspectiveCamera };
export function cameraView(camera: PerspectiveCamera): Viewpoint {
  const rotation = new Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  return {
    x: camera.position.x,
    y: camera.position.y,
    z: camera.position.z,
    yaw: rotation.y,
    pitch: rotation.x,
  };
}
export function beginCapture(
  { gl, scene, camera: live }: CaptureSource,
  output: HTMLCanvasElement,
  text: string,
) {
  const ctx = output.getContext('2d');
  if (!ctx || gl.getContext().isContextLost()) throw new Error('Image capture is unavailable.');
  const camera = live.clone(),
    size = gl.getSize(new Vector2()),
    ratio = gl.getPixelRatio();
  camera.aspect = output.width / output.height;
  camera.updateProjectionMatrix();
  gl.setDrawingBufferSize(output.width, output.height, 1);
  return {
    draw(view: Viewpoint) {
      camera.position.set(view.x, view.y, view.z);
      camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
      gl.render(scene, camera);
      ctx.drawImage(gl.domElement, 0, 0, output.width, output.height);
      if (text) {
        const height = Math.round(output.height * 0.12);
        ctx.fillStyle = 'rgba(0,0,0,.65)';
        ctx.fillRect(0, output.height - height, output.width, height);
        ctx.fillStyle = '#fff';
        ctx.font = Math.round(height * 0.43) + 'px Georgia';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 24, output.height - height / 2, output.width - 48);
      }
    },
    restore() {
      gl.setDrawingBufferSize(size.x, size.y, ratio);
    },
  };
}
export function imageBlob(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
      type,
      0.9,
    ),
  );
}
export function recordingType() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return '';
  return (
    ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4', 'video/webm'].find((t) =>
      MediaRecorder.isTypeSupported(t),
    ) ?? ''
  );
}
export async function recordTour(
  canvas: HTMLCanvasElement,
  duration: number,
  render: (t: number) => void,
  type: string,
  signal: AbortSignal,
) {
  render(0);
  const stream = canvas.captureStream(24);
  try {
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3500000 });
    return await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = [];
      let frame = 0,
        err: unknown;
      const stop = () => {
        cancelAnimationFrame(frame);
        if (recorder.state !== 'inactive') recorder.stop();
      };
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => {
        err = new Error('Video recording failed.');
        stop();
      };
      recorder.onstop = () => {
        signal.removeEventListener('abort', stop);
        if (signal.aborted || err || !chunks.length)
          reject(
            err ??
              new Error(signal.aborted ? 'Recording cancelled.' : 'No video frames were recorded.'),
          );
        else resolve(new Blob(chunks, { type: recorder.mimeType }));
      };
      const start = performance.now();
      function tick(now: number) {
        try {
          render(Math.min(duration, (now - start) / 1000));
          if (now - start >= duration * 1000) stop();
          else frame = requestAnimationFrame(tick);
        } catch (error) {
          err = error;
          stop();
        }
      }
      recorder.start();
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      else tick(start);
    });
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
