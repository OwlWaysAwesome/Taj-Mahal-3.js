import * as THREE from 'three';

export interface PbrTextureSet {
  diff: THREE.Texture;
  nor: THREE.Texture;
  arm: THREE.Texture;
}

export interface TajPbrAssetPack {
  makranaMarble: PbrTextureSet;
  agraSandstone: PbrTextureSet;
  pietraDura: PbrTextureSet;
  thuluthCalligraphy: PbrTextureSet;
  marbleDadoRelief: PbrTextureSet;
  foliageCanopy: PbrTextureSet;
  hedgeCard: THREE.Texture;
  hedgeAlphaTest: number;
  dispose(): void;
}

interface StageblockManifest {
  id: string;
  type: 'texture' | 'card';
  files: Record<string, string>;
  card?: {
    alphaTest?: number;
  };
}

function resolveDir(manifestUrl: string): string {
  const idx = manifestUrl.lastIndexOf('/');
  return idx >= 0 ? manifestUrl.slice(0, idx + 1) : '/';
}

async function fetchManifest(url: string): Promise<StageblockManifest> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch Stageblock manifest ${url}: ${res.status}`);
  }
  return (await res.json()) as StageblockManifest;
}

function loadTextureAsync(
  loader: THREE.TextureLoader,
  url: string,
  opts: {
    srgb: boolean;
    wrapS: THREE.Wrapping;
    wrapT: THREE.Wrapping;
    anisotropy: number;
  },
): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = opts.wrapS;
        tex.wrapT = opts.wrapT;
        tex.anisotropy = opts.anisotropy;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err instanceof Error ? err : new Error(`Failed to load texture ${url}`)),
    );
  });
}

async function loadPbrSet(
  loader: THREE.TextureLoader,
  manifestUrl: string,
  opts: {
    wrapS: THREE.Wrapping;
    wrapT: THREE.Wrapping;
    anisotropy: number;
  },
): Promise<PbrTextureSet> {
  const manifest = await fetchManifest(manifestUrl);
  const dir = resolveDir(manifestUrl);
  const [diff, nor, arm] = await Promise.all([
    loadTextureAsync(loader, dir + manifest.files.diffuse, { ...opts, srgb: true }),
    loadTextureAsync(loader, dir + manifest.files.normal, { ...opts, srgb: false }),
    loadTextureAsync(loader, dir + manifest.files.arm, { ...opts, srgb: false }),
  ]);
  return { diff, nor, arm };
}

async function loadCardAsset(
  loader: THREE.TextureLoader,
  manifestUrl: string,
  opts: {
    wrapS: THREE.Wrapping;
    wrapT: THREE.Wrapping;
    anisotropy: number;
  },
): Promise<{ texture: THREE.Texture; alphaTest: number }> {
  const manifest = await fetchManifest(manifestUrl);
  const dir = resolveDir(manifestUrl);
  const texture = await loadTextureAsync(loader, dir + manifest.files.card, {
    ...opts,
    srgb: true,
  });
  return {
    texture,
    alphaTest: manifest.card?.alphaTest ?? 0.44,
  };
}

/**
 * Loads all 7 Stageblock-compiled Nano Banana photographic PBR & foliage card manifests
 * in parallel from /assets/ (total WebP payload: 3.89 MB / 4.0 MB Stageblock budget).
 */
export async function loadTajPbrAssets(maxAnisotropy = 8): Promise<TajPbrAssetPack> {
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(maxAnisotropy, 8);

  const [
    makranaMarble,
    agraSandstone,
    pietraDura,
    thuluthCalligraphy,
    marbleDadoRelief,
    foliageCanopy,
    hedge,
  ] = await Promise.all([
    loadPbrSet(loader, '/assets/makrana_marble/makrana_marble.manifest.json', {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: aniso,
    }),
    loadPbrSet(loader, '/assets/agra_sandstone/agra_sandstone.manifest.json', {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: aniso,
    }),
    loadPbrSet(loader, '/assets/pietra_dura_spandrel/pietra_dura_spandrel.manifest.json', {
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      anisotropy: aniso,
    }),
    loadPbrSet(loader, '/assets/thuluth_calligraphy/thuluth_calligraphy.manifest.json', {
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: aniso,
    }),
    loadPbrSet(loader, '/assets/marble_dado_relief/marble_dado_relief.manifest.json', {
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      anisotropy: aniso,
    }),
    loadPbrSet(loader, '/assets/foliage_canopy/foliage_canopy.manifest.json', {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: aniso,
    }),
    loadCardAsset(loader, '/assets/mughal_boxwood_hedge.manifest.json', {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      anisotropy: aniso,
    }),
  ]);

  return {
    makranaMarble,
    agraSandstone,
    pietraDura,
    thuluthCalligraphy,
    marbleDadoRelief,
    foliageCanopy,
    hedgeCard: hedge.texture,
    hedgeAlphaTest: hedge.alphaTest,
    dispose() {
      for (const set of [
        makranaMarble,
        agraSandstone,
        pietraDura,
        thuluthCalligraphy,
        marbleDadoRelief,
        foliageCanopy,
      ]) {
        set.diff.dispose();
        set.nor.dispose();
        set.arm.dispose();
      }
      hedge.texture.dispose();
    },
  };
}
