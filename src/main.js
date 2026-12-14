import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js';
import DxfParser from 'dxf-parser';

const $ = (id) => document.getElementById(id);
const fileInput = $('fileInput');
const viewport = $('dropZone');
const canvasHost = $('threeCanvas');
const drawingCanvas = $('drawingCanvas');
const ctx = drawingCanvas.getContext('2d');

let scene, camera, renderer, controls, grid, axes, currentModel = null;
let currentFile = null;
let currentView = '3d';
let isWireframe = false;
let resizeObserver;
let boxHelper = null, bboxOn = false, dxfView = null, dxfBounds = null, zUp = false;

initViewer();
bindUI();

function initViewer() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d141d);
  camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
  camera.position.set(4, 3, 5);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  canvasHost.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdcecff, 0x293443, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(5, 8, 6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x69b9b2, 0.8);
  fill.position.set(-5, 2, -4);
  scene.add(fill);

  grid = new THREE.GridHelper(10, 20, 0x38505f, 0x243542);
  scene.add(grid);
  axes = new THREE.AxesHelper(2);
  scene.add(axes);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.addEventListener('change', () => {});
  resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(viewport);
  resizeRenderer();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}

function resizeRenderer() {
  const w = Math.max(1, viewport.clientWidth);
  const h = Math.max(1, viewport.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  resizeDrawingCanvas();
}

// Sized from the parent viewport so it stays correct while the canvas is hidden.
function resizeDrawingCanvas() {
  const dpr = window.devicePixelRatio || 1;
  drawingCanvas.width = Math.max(1, Math.floor(viewport.clientWidth * dpr));
  drawingCanvas.height = Math.max(1, Math.floor(viewport.clientHeight * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (currentView === '2d') drawDxf();
}

function bindUI() {
  $('openButton').addEventListener('click', () => fileInput.click());
  $('browseButton').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => e.target.files[0] && loadFile(e.target.files[0]));

  viewport.addEventListener('dragover', (e) => { e.preventDefault(); viewport.classList.add('dragging'); });
  viewport.addEventListener('dragleave', () => viewport.classList.remove('dragging'));
  viewport.addEventListener('drop', (e) => {
    e.preventDefault(); viewport.classList.remove('dragging');
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  });

  document.querySelectorAll('.view-tab').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $('solidButton').addEventListener('click', () => setWireframe(false));
  $('wireButton').addEventListener('click', () => setWireframe(true));
  document.querySelectorAll('[data-camera]').forEach(btn => btn.addEventListener('click', () => setCameraView(btn.dataset.camera)));
  $('fitButton').addEventListener('click', fitModel);
  $('resetButton').addEventListener('click', resetCamera);
  $('gridToggle').addEventListener('change', e => { grid.visible = e.target.checked; });
  $('axesToggle').addEventListener('change', e => { axes.visible = e.target.checked; });
  $('autoFitToggle').checked = true;
  $('bboxButton').addEventListener('click', toggleBBox);
  $('zUpToggle').addEventListener('change', e => setZUp(e.target.checked));
  bindDrawingControls();
  $('screenshotButton').addEventListener('click', saveScreenshot);
}

async function loadFile(file) {
  let ext = file.name.split('.').pop().toLowerCase();
  $('loadingOverlay').classList.remove('hidden');
  $('emptyState').classList.add('hidden');
  setStatus(`Reading ${file.name}…`);
  $('messageBox').textContent = 'Processing file locally in your browser. Your CAD file is not uploaded.';
  try {
    const buffer = await file.arrayBuffer();
    ext = detectFormat(ext, buffer);
    let loaded;
    if (ext === 'stl') loaded = loadSTL(buffer);
    else if (ext === 'obj') loaded = loadOBJ(new TextDecoder().decode(buffer));
    else if (ext === 'glb' || ext === 'gltf') loaded = await loadGLTF(buffer, ext);
    else if (ext === 'ply') loaded = loadPLY(buffer);
    else if (ext === 'fbx') loaded = loadFBX(buffer);
    else if (ext === '3mf') loaded = load3MF(buffer);
    else if (ext === '3ds') loaded = load3DS(buffer);
    else if (ext === 'dxf') loaded = loadDXF(new TextDecoder().decode(buffer));
    else if (['step','stp','iges','igs','dwg'].includes(ext)) {
      throw new Error(`${ext.toUpperCase()} is detected, but its CAD kernel/conversion adapter is not included in this starter build. See README for the integration plan.`);
    } else {
      throw new Error(`The .${ext} format is not supported yet.`);
    }

    if (loaded.kind === '2d') {
      clearCurrentModel();
      currentFile = { ...loaded, file };
      dxfBounds = computeDxfBounds(loaded.entities);
      if (!dxfBounds) throw new Error('This DXF has no entities the viewer can draw yet (supported: LINE, CIRCLE, ARC, polylines).');
      switchView('2d');
      fitDrawing();
      updateFileInfo(file, 'DXF');
      updateTree(['2D drawing entities']);
      $('objectCount').textContent = `${loaded.entities.length} entities`;
      $('viewStatus').textContent = '2D drawing loaded';
      $('dimX').textContent = formatNumber(dxfBounds.maxX - dxfBounds.minX);
      $('dimY').textContent = formatNumber(dxfBounds.maxY - dxfBounds.minY);
      $('dimZ').textContent = '—';
      $('propTris').textContent = '—';
      $('propVerts').textContent = '—';
      $('messageBox').textContent = 'DXF drawing loaded. Use the 2D view to inspect the drawing.';
    } else {
      clearCurrentModel();
      currentModel = loaded.object;
      currentFile = { file, kind: '3d' };
      zUp = false; $('zUpToggle').checked = false;
      scene.add(currentModel);
      currentModel.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(currentModel);
      if (box.isEmpty()) throw new Error('No visible geometry was found in this file.');
      const size = box.getSize(new THREE.Vector3());
      updateDimensions(size);
      updateFileInfo(file, ext.toUpperCase());
      const stats = countGeometry(currentModel);
      $('propTris').textContent = stats.tris.toLocaleString();
      $('propVerts').textContent = stats.verts.toLocaleString();
      setWireframe(isWireframe);
      refreshBBox();
      const meshCount = countMeshes(currentModel);
      $('objectCount').textContent = `${meshCount} mesh${meshCount === 1 ? '' : 'es'}`;
      updateTree(getObjectNames(currentModel));
      if ($('autoFitToggle').checked) fitModel();
      switchView('3d');
      $('viewStatus').textContent = '3D model loaded';
      $('messageBox').textContent = 'Model loaded successfully. Drag to orbit, scroll to zoom and right-drag to pan.';
    }
    setStatus(`${file.name} loaded`);
  } catch (error) {
    console.error(error);
    $('emptyState').classList.remove('hidden');
    setStatus('Could not load file');
    $('messageBox').textContent = error.message || 'An unexpected error occurred while reading this file.';
  } finally {
    $('loadingOverlay').classList.add('hidden');
    fileInput.value = '';
  }
}

function loadSTL(buffer) {
  const geometry = new STLLoader().parse(buffer);
  geometry.computeVertexNormals();
  return { kind: '3d', object: meshFromGeometry(geometry, 0x91b8c5) };
}
function loadOBJ(text) {
  const object = new OBJLoader().parse(text);
  prepareObject(object);
  return { kind: '3d', object };
}
function loadGLTF(buffer, ext) {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    const data = ext === 'gltf' ? new TextDecoder().decode(buffer) : buffer;
    loader.parse(data, '', gltf => {
      prepareObject(gltf.scene);
      resolve({ kind: '3d', object: gltf.scene });
    }, reject);
  });
}
function loadPLY(buffer) {
  const geometry = new PLYLoader().parse(buffer);
  geometry.computeVertexNormals();
  return { kind: '3d', object: meshFromGeometry(geometry, 0x9eb8a8) };
}
function loadFBX(buffer) {
  const object = new FBXLoader().parse(buffer, '');
  prepareObject(object);
  return { kind: '3d', object };
}
function load3MF(buffer) {
  const object = new ThreeMFLoader().parse(buffer);
  prepareObject(object);
  return { kind: '3d', object };
}
function load3DS(buffer) {
  const object = new TDSLoader().parse(buffer);
  prepareObject(object);
  return { kind: '3d', object };
}
function meshFromGeometry(geometry, color) {
  const material = new THREE.MeshStandardMaterial({ color, metalness: 0.28, roughness: 0.55, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
function prepareObject(object) {
  object.traverse(child => {
    if (child.isMesh) {
      if (!child.material) child.material = new THREE.MeshStandardMaterial({ color: 0x91b8c5, metalness: 0.2, roughness: 0.6 });
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach(mat => { mat.side = THREE.DoubleSide; });
      if (child.geometry && !child.geometry.attributes.normal) child.geometry.computeVertexNormals();
    }
  });
}
function loadDXF(text) {
  const parser = new DxfParser();
  const dxf = parser.parseSync(text);
  const entities = dxf.entities || [];
  if (!entities.length) throw new Error('No supported drawing entities were found in this DXF file.');
  return { kind: '2d', entities };
}

function computeDxfBounds(entities) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  entities.forEach(e => {
    if (e.type === 'LINE' || e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') (e.vertices || []).forEach(v => add(v.x, v.y));
    else if ((e.type === 'CIRCLE' || e.type === 'ARC') && e.center) {
      add(e.center.x - e.radius, e.center.y - e.radius);
      add(e.center.x + e.radius, e.center.y + e.radius);
    }
  });
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

function fitDrawing() {
  if (!dxfBounds) return;
  const w = viewport.clientWidth, h = viewport.clientHeight;
  const spanX = Math.max(dxfBounds.maxX - dxfBounds.minX, 1e-6);
  const spanY = Math.max(dxfBounds.maxY - dxfBounds.minY, 1e-6);
  const k = Math.max(Math.min((w - 70) / spanX, (h - 70) / spanY), 1e-9);
  dxfView = {
    k,
    ox: w / 2 - ((dxfBounds.minX + dxfBounds.maxX) / 2) * k,
    oy: h / 2 + ((dxfBounds.minY + dxfBounds.maxY) / 2) * k
  };
  drawDxf();
}

function drawDxf() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  ctx.clearRect(0, 0, w, h);
  if (currentFile?.kind !== '2d' || !dxfView) {
    ctx.fillStyle = '#a7b7c8'; ctx.font = '12px sans-serif';
    ctx.fillText('No DXF drawing loaded', 24, 35);
    return;
  }
  const { k, ox, oy } = dxfView;
  const tx = x => ox + x * k, ty = y => oy - y * k;
  ctx.save();
  ctx.strokeStyle = '#74d8c5'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  currentFile.entities.forEach(e => {
    ctx.beginPath();
    if (e.type === 'LINE' && e.vertices?.length >= 2) {
      ctx.moveTo(tx(e.vertices[0].x), ty(e.vertices[0].y));
      ctx.lineTo(tx(e.vertices[1].x), ty(e.vertices[1].y));
    } else if (e.type === 'CIRCLE' && e.center) {
      ctx.arc(tx(e.center.x), ty(e.center.y), e.radius * k, 0, Math.PI * 2);
    } else if (e.type === 'ARC' && e.center) {
      let start = e.startAngle || 0, end = e.endAngle || 0;
      if (end < start) end += Math.PI * 2;
      ctx.arc(tx(e.center.x), ty(e.center.y), e.radius * k, -start, -end, true);
    } else if ((e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && e.vertices?.length) {
      e.vertices.forEach((v, i) => i ? ctx.lineTo(tx(v.x), ty(v.y)) : ctx.moveTo(tx(v.x), ty(v.y)));
      if (e.shape) ctx.closePath();
    } else return;
    ctx.stroke();
  });
  if (bboxOn && dxfBounds) {
    ctx.strokeStyle = '#ffb454'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1;
    ctx.strokeRect(tx(dxfBounds.minX), ty(dxfBounds.maxY), (dxfBounds.maxX - dxfBounds.minX) * k, (dxfBounds.maxY - dxfBounds.minY) * k);
  }
  ctx.restore();
}

function bindDrawingControls() {
  let drag = null;
  drawingCanvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; drawingCanvas.setPointerCapture(e.pointerId); });
  drawingCanvas.addEventListener('pointermove', e => {
    if (!drag || !dxfView) return;
    dxfView.ox += e.clientX - drag.x; dxfView.oy += e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY };
    drawDxf();
  });
  const end = () => { drag = null; };
  drawingCanvas.addEventListener('pointerup', end);
  drawingCanvas.addEventListener('pointercancel', end);
  drawingCanvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (!dxfView) return;
    const r = drawingCanvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    dxfView.ox = mx - (mx - dxfView.ox) * f;
    dxfView.oy = my - (my - dxfView.oy) * f;
    dxfView.k *= f;
    drawDxf();
  }, { passive: false });
}

function switchView(view) {
  currentView = view;
  document.querySelectorAll('.view-tab').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  const is2d = view === '2d';
  canvasHost.classList.toggle('hidden', is2d);
  drawingCanvas.classList.toggle('hidden', !is2d);
  $('viewportLabel').textContent = is2d ? 'ORTHOGRAPHIC · 2D' : 'PERSPECTIVE · 3D';
  $('propView').textContent = view.toUpperCase();
  resizeRenderer();
  if (!is2d && !currentModel && !currentFile?.entities) $('emptyState').classList.remove('hidden');
}
function setWireframe(enabled) {
  isWireframe = enabled;
  $('solidButton').classList.toggle('active', !enabled);
  $('wireButton').classList.toggle('active', enabled);
  currentModel?.traverse(child => {
    if (child.isMesh) {
      (Array.isArray(child.material) ? child.material : [child.material]).forEach(mat => { mat.wireframe = enabled; });
    }
  });
}
function setCameraView(view) {
  if (currentView === '2d') return;
  const target = controls.target.clone();
  const distance = camera.position.distanceTo(target) || 5;
  // Top/bottom use a tiny offset instead of changing camera.up, which OrbitControls does not track.
  const dirs = { front: [0, 0, 1], back: [0, 0, -1], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001], right: [1, 0, 0], left: [-1, 0, 0], iso: [1, 0.75, 1] };
  const dir = new THREE.Vector3(...(dirs[view] || dirs.front)).normalize();
  camera.up.set(0, 1, 0);
  camera.position.copy(target).addScaledVector(dir, distance);
  camera.lookAt(target);
  controls.update();
}
function fitModel() {
  if (currentView === '2d') { fitDrawing(); return; }
  if (!currentModel) return;
  const box = new THREE.Box3().setFromObject(currentModel);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 0.1);
  controls.target.copy(sphere.center);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.15;
  camera.position.copy(sphere.center).add(new THREE.Vector3(1, 0.75, 1).normalize().multiplyScalar(distance));
  camera.near = Math.max(radius / 1000, 0.001);
  camera.far = Math.max(radius * 100, 1000);
  camera.updateProjectionMatrix();
  controls.update();
}
function resetCamera() {
  if (currentView === '2d') fitDrawing();
  else if (currentModel) fitModel();
  else { controls.target.set(0, 0, 0); camera.position.set(4, 3, 5); controls.update(); }
}
function clearCurrentModel() {
  if (boxHelper) { scene.remove(boxHelper); boxHelper.geometry.dispose(); boxHelper.material.dispose(); boxHelper = null; }
  if (currentModel) {
    scene.remove(currentModel);
    currentModel.traverse(child => {
      if (child.isMesh) {
        child.geometry?.dispose();
        (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => m?.dispose?.());
      }
    });
  }
  currentModel = null;
}
function updateFileInfo(file, format) {
  $('fileName').textContent = file.name;
  $('fileMeta').textContent = `${format} · ${formatBytes(file.size)}`;
  $('propName').textContent = file.name;
  $('propFormat').textContent = format;
  $('propSize').textContent = formatBytes(file.size);
}
function updateDimensions(size) {
  $('dimX').textContent = formatNumber(size.x);
  $('dimY').textContent = formatNumber(size.y);
  $('dimZ').textContent = formatNumber(size.z);
}
function updateTree(names) {
  $('modelTree').classList.remove('empty-tree');
  $('modelTree').innerHTML = '';
  names.slice(0, 100).forEach(name => {
    const row = document.createElement('div');
    row.className = 'tree-item';
    row.textContent = name;
    $('modelTree').appendChild(row);
  });
  if (names.length > 100) {
    const extra = document.createElement('div');
    extra.className = 'tree-empty';
    extra.textContent = `…and ${names.length - 100} more objects`;
    $('modelTree').appendChild(extra);
  }
}
function getObjectNames(object) {
  const names = [];
  object.traverse(child => { if (child.isMesh || child.isGroup) names.push(child.name || (child.isMesh ? 'Mesh' : 'Group')); });
  return names.length ? names : ['Imported model'];
}
function countMeshes(object) {
  let count = 0; object.traverse(child => { if (child.isMesh) count++; }); return count;
}
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function formatNumber(n) {
  if (!Number.isFinite(n)) return '—';
  return Math.abs(n) >= 1000 ? n.toFixed(1) : n.toFixed(3);
}
function setStatus(text) { $('appStatus').textContent = text; }
function saveScreenshot() {
  if (currentView === '2d') {
    const link = document.createElement('a');
    link.download = 'cad-drawing.png';
    link.href = drawingCanvas.toDataURL('image/png');
    link.click();
    return;
  }
  renderer.render(scene, camera);
  const link = document.createElement('a');
  link.download = 'cad-view.png';
  link.href = renderer.domElement.toDataURL('image/png');
  link.click();
}

function detectFormat(ext, buffer) {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 256));
  let head = '';
  for (const b of bytes) head += String.fromCharCode(b);
  if (head.startsWith('glTF')) return 'glb';
  if (head.startsWith('Kaydara FBX Binary')) return 'fbx';
  if (/^\s*ISO-10303-21/.test(head)) return 'step';
  if (/^AC10\d\d/.test(head)) return 'dwg';
  if (/^ply\r?\n/.test(head)) return 'ply';
  return { stp: 'step', igs: 'iges' }[ext] || ext;
}

function countGeometry(object) {
  let tris = 0, verts = 0;
  object.traverse(c => {
    const pos = c.isMesh && c.geometry?.attributes.position;
    if (!pos) return;
    verts += pos.count;
    tris += c.geometry.index ? c.geometry.index.count / 3 : pos.count / 3;
  });
  return { tris: Math.round(tris), verts };
}

function toggleBBox() {
  bboxOn = !bboxOn;
  $('bboxButton').classList.toggle('active', bboxOn);
  if (currentView === '2d') drawDxf(); else refreshBBox();
}

function refreshBBox() {
  if (boxHelper) { scene.remove(boxHelper); boxHelper.geometry.dispose(); boxHelper.material.dispose(); boxHelper = null; }
  if (!bboxOn || !currentModel) return;
  currentModel.updateMatrixWorld(true);
  boxHelper = new THREE.Box3Helper(new THREE.Box3().setFromObject(currentModel), 0xffb454);
  scene.add(boxHelper);
}

function setZUp(on) {
  zUp = on;
  if (!currentModel) return;
  currentModel.rotation.x = on ? -Math.PI / 2 : 0;
  currentModel.updateMatrixWorld(true);
  updateDimensions(new THREE.Box3().setFromObject(currentModel).getSize(new THREE.Vector3()));
  refreshBBox();
  fitModel();
}
