// One place to set up MapLibre for the whole app.
// MapLibre v6 runs map work in a separate "worker" script. Bundlers move files around,
// so we tell MapLibre where Vite put it (must happen before the first map is created).
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

maplibregl.setWorkerUrl(workerUrl);

export default maplibregl;
