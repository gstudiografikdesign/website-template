import { DataTexture, HalfFloatType, LinearFilter, NoColorSpace, RedFormat, RepeatWrapping, ClampToEdgeWrapping, DataUtils, type CompressedTexture, type Group, type Texture, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VEHICLE_URL } from '../vehicle/vehicle.config';

export interface Assets { vehicle: Group; carbon: Texture; brushed: Texture; terrainNormal: Texture; terrainHeight: DataTexture }

const base = import.meta.env.BASE_URL;
const FILES = {
  // sizes are only used when a server sends no Content-Length
  vehicle: { url: VEHICLE_URL, bytes: 4_400_000 },
  carbon: { url: `${base}textures/carbon_normal.ktx2`, bytes: 7_000 },
  brushed: { url: `${base}textures/brushed.ktx2`, bytes: 240_000 },
  terrainNormal: { url: `${base}textures/terrain_normal.ktx2`, bytes: 1_100_000 },
  terrainHeight: { url: `${base}textures/terrain_height.png`, bytes: 456_000 },
};
type Name = keyof typeof FILES;

/** Streams every file and reports the real share of received bytes. */
export async function loadAssets(gl: WebGLRenderer, onProgress: (p: number) => void): Promise<Assets> {
  const got = {} as Record<Name, number>, total = {} as Record<Name, number>;
  const names = Object.keys(FILES) as Name[];
  for (const n of names) { got[n] = 0; total[n] = FILES[n].bytes; }
  const report = () => {
    let a = 0, b = 0;
    for (const n of names) { a += Math.min(got[n], total[n]); b += total[n]; }
    onProgress(a / b);
  };
  const fetchBytes = async (n: Name) => {
    const res = await fetch(FILES[n].url);
    if (!res.ok || !res.body) throw new Error(`${FILES[n].url} responded ${res.status}`);
    const len = Number(res.headers.get('content-length'));
    if (len && !res.headers.get('content-encoding')) total[n] = len;
    const chunks: Uint8Array[] = [];
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got[n] += value.length; report();
    }
    const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    got[n] = total[n]; report();
    return out.buffer as ArrayBuffer;
  };

  const ktx = new KTX2Loader().setTranscoderPath(`${base}basis/`).detectSupport(gl);
  const parseKtx = async (n: Name) => {
    const buf = await fetchBytes(n);
    const tex = await new Promise<CompressedTexture>((ok, no) => ktx.parse(buf, ok as (t: unknown) => void, no));
    tex.colorSpace = NoColorSpace;
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    return tex as Texture;
  };
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  try {
    const [vehicle, carbon, brushed, terrainNormal, terrainHeight] = await Promise.all([
      fetchBytes('vehicle').then((b) => gltf.parseAsync(b, '')).then((g) => g.scene),
      parseKtx('carbon'), parseKtx('brushed'),
      parseKtx('terrainNormal').then((t) => { t.wrapT = ClampToEdgeWrapping; return t; }),
      fetchBytes('terrainHeight').then(decodeHeight),
    ]);
    return { vehicle, carbon, brushed, terrainNormal, terrainHeight };
  } finally {
    ktx.dispose();
  }
}

/** 16 bit heights are packed into the red and green channels of a PNG. */
async function decodeHeight(buf: ArrayBuffer) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const out = new Uint16Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = DataUtils.toHalfFloat((px[i * 4] * 256 + px[i * 4 + 1]) / 65535);
  const t = new DataTexture(out, c.width, c.height, RedFormat, HalfFloatType);
  t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
