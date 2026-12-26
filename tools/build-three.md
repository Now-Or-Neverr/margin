`lib/three.min.js` is three.js 0.188.0 (MIT), cut down to the parts this site uses and wrapped so it works without a build step.

To rebuild it, install `three@0.188.0` and `esbuild` in an empty folder, save the lines below as `entry.js`, then run
`npx esbuild entry.js --bundle --minify --format=iife --global-name=THREE --legal-comments=inline --target=es2020 --outfile=three.min.js`

```js
export { WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, Vector3, Vector2, Matrix4, Object3D, Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, BoxGeometry, PlaneGeometry, CylinderGeometry, TorusGeometry, SphereGeometry, MeshStandardMaterial, MeshBasicMaterial, MeshLambertMaterial, ShadowMaterial, DirectionalLight, HemisphereLight, PMREMGenerator, Raycaster, Plane, DynamicDrawUsage, PCFShadowMap, NoToneMapping, BackSide, DoubleSide } from "three";
export { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
```
