import { Engine } from '@babylonjs/core/Engines/engine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3, Color3, Color4 } from '@babylonjs/core/Maths/math.js'
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js'
import '@babylonjs/loaders/glTF/2.0'
const canvas=document.getElementById('c'); const engine=new Engine(canvas,true,{preserveDrawingBuffer:true,stencil:true}); const scene=new Scene(engine); scene.useRightHandedSystem=true;
scene.clearColor=new Color4(0.33,0.45,0.62,1);
const cam=new TargetCamera('cam',new Vector3(-900,4500,2000),scene); cam.minZ=1; cam.maxZ=30000; cam.fov=0.9; cam.setTarget(new Vector3(-900,700,-4500));
const hemi=new HemisphericLight('hemi',new Vector3(0.2,1,0.1),scene); hemi.intensity=0.85; hemi.groundColor=new Color3(0.24,0.21,0.16); hemi.diffuse=new Color3(0.76,0.85,1);
const sun=new DirectionalLight('sun',new Vector3(-0.45,-0.8,0.38),scene); sun.intensity=2.5; sun.diffuse=new Color3(1,0.88,0.7);
const man=await (await fetch('./proto-all/manifest.json')).json();
const ids=man.chunks.map(c=>c.id); const t0=performance.now(); const errs=[]; let loaded=0;
const heap0=performance.memory?performance.memory.usedJSHeapSize:0;
for(const id of ids){ try { const c=await LoadAssetContainerAsync('./proto-all/'+id+'.merged.gltf', scene, {pluginExtension:'.gltf'}); c.addAllToScene(); loaded++; } catch(e){ errs.push(id+': '+String(e).slice(0,200)); } }
const loadMs=Math.round(performance.now()-t0);
let tris=0, meshes=0, verts=0; for(const m of scene.meshes){ if(!m.getTotalIndices) continue; tris+=Math.round(m.getTotalIndices()/3); verts+=m.getTotalVertices?m.getTotalVertices():0; meshes++; }
const heap1=performance.memory?performance.memory.usedJSHeapSize:0;
window.__w46all=()=>({loaded, loadMs, tris, verts, meshes, materials:scene.materials.length, textures:scene.textures.length, activeMeshes:scene.getActiveMeshes().length, heap0, heap1, heapNow:performance.memory?performance.memory.usedJSHeapSize:0, fps:engine.getFps(), errs:errs.slice(0,10)});
engine.runRenderLoop(()=>scene.render()); window.addEventListener('resize',()=>engine.resize());
await new Promise(r=>setTimeout(r,1500)); window.__w46allready=true; console.log('[w46all]', JSON.stringify(window.__w46all()));