# Replacing the vehicle

The film only knows the car through `public/models/aether01.glb` and `src/vehicle/vehicle.config.ts`.

## 1. Orientation and scale

Metres, origin on the ground at the centre of the car, front along **+X**, up **+Y**, left side at **−Z**. The current body is 4.65 m long. For other sizes change `carWidth` in `src/film/camera.ts`, the car box in `MotionBlur` (`src/gl/PostFX.tsx`) and `TYRE_CONTACTS`.

## 2. Node names

`<group>__<part>__<material>` with optional `_L` or `_R`.

- **group** decides when and from where a part arrives. All groups are listed in `ASSEMBLY`.
- **material** must be a `MaterialId` from the config, for example `paint`, `glass`, `carbon`, `rim`, `copper`, `lightHead`. Materials inside the GLB are ignored.
- Wheels are empties named `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` at the hub centre, with rim and tyre below them.

## 3. Geometry

- Ambient occlusion in vertex colour `COLOR_0`, red channel. White works, contact depth is lost.
- UVs only on parts that use them: `carbon`, `lightHead`, `lightTail`, `energy`, `screen`. On lights and cables `u` runs along the part, 0 to 1. The light sequence follows it.
- The vortex targets are sampled on `body__*__paint`, `canopy__*__glass` and the tyres.

## 4. Config

Update `VEHICLE_URL`, `ASSEMBLY`, `CELLS` (instanced battery cells), `ANCHORS` (3D points of the annotations), `TYRE_CONTACTS`, `PAINTS` and `WHEELS`. If finish names change, change the lists in `server/invitation.mjs` too.

## 5. Compress

```bash
node tools/compress-vehicle.mjs path/to/your.glb public/models/your.glb
```

Meshopt is built in. For Draco files add `DRACOLoader` in `src/gl/assets.ts`.

## 6. Check

The macro shots of chapter four and the interior camera (`B.set(-0.33, 0.865, -0.13)` in `Conductor.tsx`) are framed on this car. Adjust the keys between 0.43 and 0.56 in `src/film/camera.ts`, then run `npm run shots` and `npm run stills`.
