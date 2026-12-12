import { useEffect, useState } from 'react';
import { SRGBColorSpace, Texture, TextureLoader } from 'three';
import { artworkMediaUrl, type DisplayArtwork } from '../../../lib/artwork.ts';
export function useWorkTexture(
  artwork: DisplayArtwork | undefined,
  slug: string | undefined,
  id: string,
  onLoad?: (id: string, ready: boolean, failed?: boolean) => void,
) {
  const [texture, setTexture] = useState<Texture | null>(null);
  const url = artwork ? artworkMediaUrl(artwork, 'scene', slug) : '';
  useEffect(() => {
    setTexture(null);
    onLoad?.(id, false);
    if (!url) return;
    let cancelled = false;
    let loaded: Texture | undefined;
    new TextureLoader().load(
      url,
      (value) => {
        if (cancelled) {
          value.dispose();
          return;
        }
        loaded = value;
        value.colorSpace = SRGBColorSpace;
        setTexture(value);
        onLoad?.(id, true);
      },
      undefined,
      () => {
        if (!cancelled) {
          setTexture(null);
          onLoad?.(id, false, true);
        }
      },
    );
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [url, onLoad, id]);
  return texture;
}
