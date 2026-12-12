declare module 'gltf-validator' {
  export function validateBytes(
    data: Uint8Array,
    options: { maxIssues: number; format: 'glb' | 'gltf' },
  ): Promise<{
    issues: { numErrors: number; truncated: boolean };
    info?: {
      totalTriangleCount?: number;
      totalVertexCount?: number;
      resources?: { image?: { width: number; height: number } }[];
    };
  }>;
}
