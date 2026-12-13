import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Movie, Vibe } from '../types/movie';
import { VIBE_META } from '../data/starterMovies';

export type MachinePhase = 'idle' | 'spinning' | 'revealed';

export interface NoteScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface DispenseFrame {
  active: boolean;
  chuteLeft: number;
  chuteTop: number;
  chuteWidth: number;
  progress: number;
}

export interface GlobeCapsuleItem {
  id: string;
  color: string;
  isUserAdded: boolean;
}

interface GachaCanvas3DProps {
  phase: MachinePhase;
  capsuleColor: string;
  winningMovie: Movie | null;
  previewMovie?: Movie | null;
  globeCapsules: GlobeCapsuleItem[];
  reducedMotion: boolean;
  onDialTap: () => void;
  onDispenseProgress?: (frame: DispenseFrame) => void;
  onRevealComplete: (rect: NoteScreenRect) => void;
  onWebGLUnavailable: () => void;
}

const SLOTS_PER_REEL = 7;
const SLOT_STEP_RAD = (Math.PI * 2) / SLOTS_PER_REEL;
const REEL_RADIUS = 0.305;
const REEL_WIDTH = 0.345;
// Physical face aspect on cylinder: width / arcHeight
const REEL_FACE_ASPECT = REEL_WIDTH / (REEL_RADIUS * SLOT_STEP_RAD);

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function elasticSettle(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3.2);
}

function detectSoftwareWebGL(): { unavailable: boolean; isSoftwareGl: boolean } {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return { unavailable: true, isSoftwareGl: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      unavailable: false,
      isSoftwareGl: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
    };
  } catch {
    return { unavailable: true, isSoftwareGl: true };
  }
}

function createInkOutlineMaterial(thickness: number, colorHex = 0x261a1d): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uThickness: { value: thickness },
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 displaced = position + normal * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
  });
}

function attachInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.015,
  weldNormals = false,
  colorHex = 0x261a1d,
): THREE.Mesh {
  let outlineGeo = mesh.geometry.clone();
  if (weldNormals) {
    outlineGeo.deleteAttribute('uv');
    outlineGeo = mergeVertices(outlineGeo, 1e-4);
    outlineGeo.computeVertexNormals();
  }
  const outlineMat = createInkOutlineMaterial(thickness, colorHex);
  const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.renderOrder = -1;
  mesh.add(outlineMesh);
  return outlineMesh;
}

function attachSmoothScaleOutline(
  mesh: THREE.Mesh,
  sx: number,
  sy: number,
  sz: number,
  colorHex = 0x24191c,
): THREE.Mesh {
  const outlineGeo = mesh.geometry.clone();
  outlineGeo.computeBoundingBox();
  const center = new THREE.Vector3();
  if (outlineGeo.boundingBox) {
    outlineGeo.boundingBox.getCenter(center);
    outlineGeo.translate(-center.x, -center.y, -center.z);
  }
  const outlineMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.BackSide,
  });
  const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
  outlineMesh.position.copy(center);
  outlineMesh.scale.set(sx, sy, sz);
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.renderOrder = -1;
  mesh.add(outlineMesh);
  return outlineMesh;
}

function createRearNameplateTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#E3B86D');
  grad.addColorStop(0.5, '#D4A459');
  grad.addColorStop(1, '#B38137');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#24191C';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.strokeStyle = 'rgba(250, 243, 230, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  ctx.fillStyle = '#24191C';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 34px "Fraunces", Georgia, serif';
  ctx.fillText('★ CINEMA CLUB ★', w / 2, 68);
  ctx.font = 'bold 20px "Space Mono", monospace';
  ctx.fillText('GACHA 35MM • SÉRIE 042', w / 2, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 112);
  grad.addColorStop(0, 'rgba(38, 26, 29, 0.28)');
  grad.addColorStop(0.42, 'rgba(38, 26, 29, 0.13)');
  grad.addColorStop(0.75, 'rgba(38, 26, 29, 0.03)');
  grad.addColorStop(1, 'rgba(38, 26, 29, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeartHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 209, 102, 0.95)');
  grad.addColorStop(0.42, 'rgba(255, 107, 139, 0.65)');
  grad.addColorStop(0.75, 'rgba(255, 107, 139, 0.18)');
  grad.addColorStop(1, 'rgba(255, 107, 139, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedBrassTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#D4A459';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle vertical brushed metallic streaks
  for (let x = 0; x < size; x++) {
    const wave = Math.sin(x * 0.47) * 0.5 + Math.cos(x * 1.13) * 0.5;
    const toneShift = Math.round(wave * 11);
    cCtx.fillStyle = toneShift >= 0
      ? `rgba(245, 214, 152, ${(0.04 + wave * 0.05).toFixed(3)})`
      : `rgba(138, 92, 34, ${(0.04 + Math.abs(wave) * 0.05).toFixed(3)})`;
    cCtx.fillRect(x, 0, 1, size);

    const bumpVal = Math.max(96, Math.min(168, 128 + Math.round(wave * 26)));
    bCtx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
    bCtx.fillRect(x, 0, 1, size);
  }

  // Fine broken anisotropic micro-scratches
  for (let i = 0; i < 420; i++) {
    const sx = (i * 53) % size;
    const sy = (i * 97) % size;
    const sh = 18 + ((i * 29) % 52);
    const bright = i % 2 === 0;
    cCtx.fillStyle = bright ? 'rgba(255, 232, 182, 0.08)' : 'rgba(120, 78, 28, 0.08)';
    cCtx.fillRect(sx, sy, 1, sh);
    bCtx.fillStyle = bright ? 'rgba(175, 175, 175, 0.35)' : 'rgba(85, 85, 85, 0.35)';
    bCtx.fillRect(sx, sy, 1, sh);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

function createEnamelGrainTexture(): THREE.CanvasTexture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = 118 + ((seed >>> 24) & 0x1f); // tight micro-grain around mid-gray
    data[i] = n;
    data[i + 1] = n;
    data[i + 2] = n;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createButtonContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 24, 64, 64, 62);
  grad.addColorStop(0, 'rgba(26, 9, 14, 0.56)');
  grad.addColorStop(0.58, 'rgba(26, 9, 14, 0.34)');
  grad.addColorStop(0.84, 'rgba(26, 9, 14, 0.1)');
  grad.addColorStop(1, 'rgba(26, 9, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createReelCylinderGeometry(radius: number, width: number, radialSegments = 70): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius, width, radialSegments, 1, true);
  geo.rotateZ(Math.PI / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const oldU = uv.getX(i);
    const oldV = uv.getY(i);
    uv.setXY(i, 1 - oldV, oldU);
  }
  uv.needsUpdate = true;
  return geo;
}

function getStreamingSlotIndex(providers: string[]): number {
  const joined = providers.join(' ').toLowerCase();
  if (joined.includes('netflix')) return 0;
  if (joined.includes('prime')) return 1;
  if (joined.includes('max') || joined.includes('hbo')) return 2;
  if (joined.includes('disney')) return 3;
  if (joined.includes('mubi')) return 4;
  if (joined.includes('apple')) return 5;
  return 6;
}

function getGenreSlotIndex(vibe: Vibe): number {
  switch (vibe) {
    case 'cozy':
      return 0;
    case 'thriller':
      return 1;
    case 'mind-bending':
      return 2;
    case 'tearjerker':
      return 3;
    case 'adrenaline':
      return 4;
    default:
      return 5;
  }
}

function paintCreamDrumSlot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.fillStyle = '#F2E8D5';
  ctx.fillRect(x, y, w, h);

  // Baked cylindrical top/bottom curvature shadow so the drum feels curved and 3D under unlit MeshBasicMaterial
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, 'rgba(38, 26, 29, 0.22)');
  grad.addColorStop(0.18, 'rgba(38, 26, 29, 0.08)');
  grad.addColorStop(0.36, 'rgba(38, 26, 29, 0)');
  grad.addColorStop(0.64, 'rgba(38, 26, 29, 0)');
  grad.addColorStop(0.82, 'rgba(38, 26, 29, 0.08)');
  grad.addColorStop(1, 'rgba(38, 26, 29, 0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Crisp mechanical segment hairline dividers between drum facets
  ctx.fillStyle = '#B8A68E';
  ctx.fillRect(x, y, w, 3);
  ctx.fillRect(x, y + h - 3, w, 3);
}

function drawSlotBaseFrame(
  ctx: CanvasRenderingContext2D,
  slotIndex: number,
  totalSlots: number,
  w: number,
  h: number,
) {
  const slotH = h / totalSlots;
  const topY = (totalSlots - 1 - slotIndex) * slotH;

  paintCreamDrumSlot(ctx, 0, topY, w, slotH);

  return {
    cx: w / 2,
    cy: topY + slotH / 2,
    slotH,
    topY,
  };
}

/**
 * Engraved antique cream-and-brass pill plaque texture ("STREAMING", "FILME", "VIBE")
 */
function createReelLabelTexture(label: string): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#E8BE74');
  grad.addColorStop(0.5, '#D4A459');
  grad.addColorStop(1, '#BA883E');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 28);
  ctx.fill();

  ctx.strokeStyle = '#261A1D';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(250, 243, 230, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(9, 9, w - 18, h - 18, 23);
  ctx.stroke();

  ctx.fillStyle = '#261A1D';
  ctx.font = '800 25px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Reel 1 (STREAMING): Crisp platform emblems printed directly onto the curved cream-ivory drum.
 */
function createStreamingReelTexture(): THREE.CanvasTexture {
  const w = 640;
  const slotH = 512;
  const h = SLOTS_PER_REEL * slotH;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const specs = [
    { id: 'netflix', badge: '#D81F26', label: 'NETFLIX' },
    { id: 'prime', badge: '#17344A', label: 'PRIME VIDEO' },
    { id: 'max', badge: '#48327D', label: 'MAX' },
    { id: 'disney', badge: '#234B9E', label: 'DISNEY+' },
    { id: 'mubi', badge: '#221F1E', label: 'MUBI' },
    { id: 'apple', badge: '#2B2624', label: 'APPLE TV+' },
    { id: 'rent', badge: '#F2D388', label: 'ON DEMAND' },
  ];

  specs.forEach((spec, idx) => {
    const { cx, cy } = drawSlotBaseFrame(ctx, idx, SLOTS_PER_REEL, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (spec.id === 'netflix') {
      // Iconic bold crimson ribbon "N" with crisp dark charcoal outline
      const nw = 166;
      const nh = 236;
      const barW = 50;
      const ny = -34;

      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.roundRect(-nw / 2, ny - nh / 2, barW, nh, 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(nw / 2 - barW, ny - nh / 2, barW, nh, 7);
      ctx.stroke();

      ctx.fillStyle = '#B8131A';
      ctx.beginPath();
      ctx.roundRect(-nw / 2, ny - nh / 2, barW, nh, 7);
      ctx.fill();

      ctx.beginPath();
      ctx.roundRect(nw / 2 - barW, ny - nh / 2, barW, nh, 7);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-nw / 2, ny - nh / 2);
      ctx.lineTo(-nw / 2 + barW, ny - nh / 2);
      ctx.lineTo(nw / 2, ny + nh / 2);
      ctx.lineTo(nw / 2 - barW, ny + nh / 2);
      ctx.closePath();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.fillStyle = '#E5232A';
      ctx.fill();
    } else if (spec.id === 'prime') {
      ctx.fillStyle = '#17344A';
      ctx.beginPath();
      ctx.roundRect(-216, -156, 432, 238, 30);
      ctx.fill();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '800 88px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('prime', 0, -56);

      ctx.strokeStyle = '#40A8CE';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(-98, -2);
      ctx.quadraticCurveTo(0, 38, 98, -4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(82, -16);
      ctx.lineTo(106, -8);
      ctx.lineTo(90, 14);
      ctx.stroke();
    } else if (spec.id === 'max') {
      ctx.fillStyle = '#48327D';
      ctx.beginPath();
      ctx.roundRect(-216, -156, 432, 238, 30);
      ctx.fill();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '900 100px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('max', 0, -34);
      ctx.fillStyle = '#C9BDF0';
      ctx.beginPath();
      ctx.arc(36, -32, 10, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.id === 'disney') {
      ctx.fillStyle = '#234B9E';
      ctx.beginPath();
      ctx.roundRect(-216, -156, 432, 238, 30);
      ctx.fill();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.strokeStyle = '#89D7EB';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, -24, 132, 1.18 * Math.PI, 1.82 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'italic 900 78px "Fraunces", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Disney+', 0, -30);
    } else if (spec.id === 'mubi') {
      ctx.fillStyle = '#221F1E';
      ctx.beginPath();
      ctx.roundRect(-216, -156, 432, 238, 30);
      ctx.fill();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.fillStyle = '#F2D388';
      const dots: Array<[number, number]> = [
        [-122, -66],
        [-90, -66],
        [-138, -36],
        [-106, -36],
        [-74, -36],
        [-122, -6],
        [-90, -6],
      ];
      for (const [dx, dy] of dots) {
        ctx.beginPath();
        ctx.arc(dx, dy, 10.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FFFDF9';
      ctx.font = '900 72px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MUBI', 62, -34);
    } else if (spec.id === 'apple') {
      ctx.fillStyle = '#2B2624';
      ctx.beginPath();
      ctx.roundRect(-216, -156, 432, 238, 30);
      ctx.fill();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '800 88px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('tv+', 22, -34);
      ctx.fillStyle = '#F2D388';
      ctx.beginPath();
      ctx.arc(-78, -36, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#24191C';
      ctx.beginPath();
      ctx.moveTo(-86, -50);
      ctx.lineTo(-63, -36);
      ctx.lineTo(-86, -22);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#F2D388';
      ctx.beginPath();
      ctx.roundRect(-216, -156, 432, 238, 30);
      ctx.fill();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.fillStyle = '#24191C';
      ctx.font = '900 68px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ALUGUEL', 0, -34);
    }

    // Clear dark charcoal label directly below every Reel 1 icon
    ctx.fillStyle = '#24191C';
    ctx.font = '800 40px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.label, 0, 148);

    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function drawVintageMiniPoster(
  ctx: CanvasRenderingContext2D,
  opts: {
    title: string;
    subtitle: string;
    artColor: string;
    accentColor: string;
    kind: 'cozy' | 'thriller' | 'mind-bending' | 'tearjerker' | 'adrenaline' | 'classic';
  },
) {
  ctx.fillStyle = opts.artColor;
  ctx.strokeStyle = '#261A1D';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(-162, -196, 324, 248, 18);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -72);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#261A1D';
  ctx.lineWidth = 6.5;

  if (opts.kind === 'cozy') {
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.arc(0, -10, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.roundRect(-42, 6, 84, 44, 14);
    ctx.fill();
    ctx.stroke();
  } else if (opts.kind === 'thriller') {
    ctx.fillStyle = '#FFFDF9';
    ctx.beginPath();
    ctx.moveTo(-78, 0);
    ctx.quadraticCurveTo(0, -56, 78, 0);
    ctx.quadraticCurveTo(0, 56, -78, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (opts.kind === 'mind-bending') {
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, 96, 26, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  } else if (opts.kind === 'tearjerker') {
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, 48);
    ctx.bezierCurveTo(22, 34, 76, -8, 68, -50);
    ctx.bezierCurveTo(60, -86, 14, -86, 0, -52);
    ctx.bezierCurveTo(-14, -86, -60, -86, -68, -50);
    ctx.bezierCurveTo(-76, -8, -22, 34, 0, 48);
    ctx.fill();
    ctx.stroke();
  } else if (opts.kind === 'adrenaline') {
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.moveTo(18, -74);
    ctx.lineTo(-42, 4);
    ctx.lineTo(2, 4);
    ctx.lineTo(-18, 72);
    ctx.lineTo(44, -8);
    ctx.lineTo(0, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = opts.accentColor;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFDF9';
    for (const [rx, ry] of [
      [0, -28],
      [0, 28],
      [-28, 0],
      [28, 0],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  const clean = opts.title.split('(')[0].trim();
  const words = clean.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const word of words) {
    if ((line1 + ' ' + word).trim().length <= 14) line1 = (line1 + ' ' + word).trim();
    else line2 = (line2 + ' ' + word).trim();
  }

  ctx.fillStyle = '#261A1D';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (line2) {
    ctx.font = 'italic 900 34px "Fraunces", Georgia, serif';
    ctx.fillText(line1, 0, 96, 310);
    ctx.fillText(line2.slice(0, 15), 0, 134, 310);
  } else {
    ctx.font = 'italic 900 38px "Fraunces", Georgia, serif';
    ctx.fillText(line1, 0, 110, 310);
  }

  ctx.fillStyle = '#8D3652';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(opts.subtitle, 0, 174, 310);
}

function createPosterReelTexture(): THREE.CanvasTexture {
  const w = 640;
  const slotH = 512;
  const h = SLOTS_PER_REEL * slotH;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const posters = [
    { title: 'Parasita', subtitle: '2019 · Suspense', artColor: '#44636E', accentColor: '#F2D388', kind: 'thriller' as const },
    { title: 'Kiki Entregas', subtitle: '1989 · Conforto', artColor: '#D96B8C', accentColor: '#F2D388', kind: 'cozy' as const },
    { title: 'A Chegada', subtitle: '2016 · Sci-Fi', artColor: '#7C568D', accentColor: '#F3CBD7', kind: 'mind-bending' as const },
    { title: 'Vidas Passadas', subtitle: '2023 · Emoção', artColor: '#8D3652', accentColor: '#F3CBD7', kind: 'tearjerker' as const },
    { title: 'Mad Max', subtitle: '2015 · Ação', artColor: '#CF6E42', accentColor: '#F2D388', kind: 'adrenaline' as const },
    { title: 'Central Brasil', subtitle: '1998 · Clássico', artColor: '#467B5A', accentColor: '#F2D388', kind: 'classic' as const },
    { title: 'Sessão Gacha', subtitle: 'Clube do Cinema', artColor: '#D96B8C', accentColor: '#F2D388', kind: 'classic' as const },
  ];

  posters.forEach((p, idx) => {
    const { cx, cy } = drawSlotBaseFrame(ctx, idx, SLOTS_PER_REEL, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    drawVintageMiniPoster(ctx, p);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Reel 3 (VIBE): Illustrated genre token & bold label printed directly onto the curved cream drum.
 */
function createGenreReelTexture(): THREE.CanvasTexture {
  const w = 640;
  const slotH = 512;
  const h = SLOTS_PER_REEL * slotH;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const genres = [
    { label: 'COZY', badgeFill: '#F2D388', kind: 'cozy' },
    { label: 'SUSPENSE', badgeFill: '#44636E', kind: 'thriller' },
    { label: 'SCI-FI', badgeFill: '#7C568D', kind: 'mind-bending' },
    { label: 'EMOÇÃO', badgeFill: '#D96B8C', kind: 'tearjerker' },
    { label: 'AÇÃO', badgeFill: '#CF6E42', kind: 'adrenaline' },
    { label: 'SURPRESA', badgeFill: '#F2D388', kind: 'surprise' },
    { label: 'CLÁSSICO', badgeFill: '#467B5A', kind: 'classic' },
  ];

  genres.forEach((g, idx) => {
    const { cx, cy } = drawSlotBaseFrame(ctx, idx, SLOTS_PER_REEL, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // High-contrast circular token medallion printed directly on the warm #F2E8D5 cream drum
    ctx.fillStyle = g.kind === 'cozy' ? '#F2D388' : g.badgeFill;
    ctx.strokeStyle = '#24191C';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, -34, 132, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#24191C';
    ctx.lineWidth = 8;

    if (g.kind === 'cozy') {
      // Saucer in rich warm terracotta + crisp dark ink outline
      ctx.fillStyle = '#C96146';
      ctx.beginPath();
      ctx.ellipse(0, 34, 70, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cup handle
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(46, -6, 22, -Math.PI * 0.45, Math.PI * 0.48, false);
      ctx.stroke();
      ctx.strokeStyle = '#E0834A';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(46, -6, 22, -Math.PI * 0.42, Math.PI * 0.44, false);
      ctx.stroke();

      // Warm amber/terracotta teacup body w/ dark ink outline
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 8;
      ctx.fillStyle = '#E0834A';
      ctx.beginPath();
      ctx.moveTo(-48, -34);
      ctx.lineTo(48, -34);
      ctx.bezierCurveTo(48, 18, 26, 32, 0, 32);
      ctx.bezierCurveTo(-26, 32, -48, 18, -48, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Warm cream collar band & berry heart emblem
      ctx.fillStyle = '#FAF3E6';
      ctx.beginPath();
      ctx.ellipse(0, -34, 46, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#B82546';
      ctx.beginPath();
      ctx.arc(-6, -3, 6.5, 0, Math.PI * 2);
      ctx.arc(6, -3, 6.5, 0, Math.PI * 2);
      ctx.moveTo(-12, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(12, 0);
      ctx.fill();

      // Bold dark ink + cream steam wisps above cup
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 6.5;
      for (const sx of [-18, 0, 18]) {
        ctx.beginPath();
        ctx.moveTo(sx, -52);
        ctx.quadraticCurveTo(sx - 8, -70, sx + 2, -86);
        ctx.stroke();
      }
      ctx.strokeStyle = '#24191C';
    } else if (g.kind === 'thriller') {
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(26, -10);
      ctx.lineTo(68, 34);
      ctx.stroke();

      ctx.lineWidth = 8;
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.arc(-14, -46, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F2D388';
      ctx.beginPath();
      ctx.arc(-14, -46, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#24191C';
      ctx.beginPath();
      ctx.arc(-14, -46, 9, 0, Math.PI * 2);
      ctx.fill();
    } else if (g.kind === 'mind-bending') {
      ctx.fillStyle = '#F6C5D3';
      ctx.beginPath();
      ctx.arc(0, -38, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFFDF9';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, -38, 90, 24, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#24191C';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, -38, 18, 0, Math.PI * 1.6);
      ctx.stroke();
    } else if (g.kind === 'tearjerker') {
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.moveTo(-54, -86);
      ctx.lineTo(54, -86);
      ctx.lineTo(48, -22);
      ctx.quadraticCurveTo(0, 28, -48, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-20, -52, 9, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(20, -52, 9, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -14, 16, Math.PI * 1.15, Math.PI * 1.85, false);
      ctx.stroke();

      ctx.fillStyle = '#7BD3EA';
      ctx.beginPath();
      ctx.moveTo(26, -36);
      ctx.quadraticCurveTo(42, -16, 26, -6);
      ctx.quadraticCurveTo(10, -16, 26, -36);
      ctx.fill();
      ctx.stroke();
    } else if (g.kind === 'adrenaline') {
      ctx.fillStyle = '#F2D388';
      ctx.beginPath();
      ctx.moveTo(20, -102);
      ctx.lineTo(-42, -24);
      ctx.lineTo(6, -24);
      ctx.lineTo(-18, 38);
      ctx.lineTo(48, -44);
      ctx.lineTo(2, -44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      for (let p = 0; p < 10; p++) {
        const ang = (p * Math.PI) / 5 - Math.PI / 2;
        const rad = p % 2 === 0 ? 66 : 28;
        const px = Math.cos(ang) * rad;
        const py = -38 + Math.sin(ang) * rad;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#24191C';
    ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(g.label, 0, 148);

    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Dynamic 1024x1024 Poster Canvas on Slot 6 of Reel 2 printed directly onto the curved cream drum.
 */
function paintDynamicPosterCanvas(
  canvas: HTMLCanvasElement,
  movie: Movie | null,
  loadedImage?: HTMLImageElement | null,
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const vibe = movie?.vibe ?? 'cozy';
  const meta = VIBE_META[vibe];

  paintCreamDrumSlot(ctx, 0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1 / REEL_FACE_ASPECT, 1);

  if (loadedImage && loadedImage.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-306, -400, 612, 800, 26);
    ctx.clip();

    const imgRatio = loadedImage.naturalWidth / loadedImage.naturalHeight;
    const boxW = 612;
    const boxH = 800;
    const boxRatio = boxW / boxH;
    let drawW = boxW;
    let drawH = boxH;
    let drawX = -306;
    let drawY = -400;
    if (imgRatio > boxRatio) {
      drawW = boxH * imgRatio;
      drawX = -306 - (drawW - boxW) / 2;
    } else {
      drawH = boxW / imgRatio;
      drawY = -400 - (drawH - boxH) / 2;
    }
    ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);
    ctx.restore();

    ctx.strokeStyle = '#261A1D';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.roundRect(-306, -400, 612, 800, 26);
    ctx.stroke();
  } else if (!movie || movie.id === 'coco' || /coco|viva/i.test(movie.title)) {
    // Vivid 'Coco'-inspired mini movie poster printed directly on the cream drum
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-306, -400, 612, 800, 26);
    ctx.clip();

    const grad = ctx.createLinearGradient(0, -400, 0, 400);
    grad.addColorStop(0, '#271E54');
    grad.addColorStop(0.55, '#8B356E');
    grad.addColorStop(1, '#EC8D34');
    ctx.fillStyle = grad;
    ctx.fillRect(-306, -400, 612, 800);

    ctx.fillStyle = 'rgba(235, 179, 62, 0.35)';
    ctx.beginPath();
    ctx.arc(0, -40, 210, 0, Math.PI * 2);
    ctx.fill();

    const bannerColors = ['#E6375A', '#F2D388', '#4FC0D0', '#FAF3E6'];
    for (let b = 0; b < 6; b++) {
      ctx.fillStyle = bannerColors[b % bannerColors.length];
      const bx = -280 + b * 96;
      ctx.beginPath();
      ctx.moveTo(bx, -400);
      ctx.lineTo(bx + 88, -400);
      ctx.lineTo(bx + 44, -328);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#FAF3E6';
    ctx.strokeStyle = '#24191C';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 72, 102, 0, Math.PI * 2);
    ctx.arc(0, -42, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-16, -246, 32, 150);
    ctx.strokeRect(-16, -246, 32, 150);
    ctx.fillStyle = '#F2D388';
    ctx.beginPath();
    ctx.arc(0, 42, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F2D388';
    for (const [px, py] of [
      [-180, 120],
      [190, 80],
      [-140, -140],
      [160, -160],
      [-210, -20],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#24191C';
    ctx.beginPath();
    ctx.roundRect(-210, 214, 420, 134, 24);
    ctx.fill();
    ctx.fillStyle = '#F2D388';
    ctx.font = '900 108px "Fraunces", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('COCO', 0, 282);
    ctx.restore();

    ctx.strokeStyle = '#24191C';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.roundRect(-306, -400, 612, 800, 26);
    ctx.stroke();
  } else {
    ctx.scale(1.96, 1.96);
    drawVintageMiniPoster(ctx, {
      title: movie.title,
      subtitle: `${movie.year} · ${meta.shortLabel}`,
      artColor:
        vibe === 'cozy'
          ? '#E07593'
          : vibe === 'thriller'
            ? '#44636E'
            : vibe === 'mind-bending'
              ? '#7C568D'
              : vibe === 'tearjerker'
                ? '#8D3652'
                : '#CF6E42',
      accentColor: '#F2D388',
      kind: vibe,
    });
  }

  ctx.restore();
}

/**
 * 100% Opaque Physical Mini Replica of PaperNoteOverlay Ticket with live TMDB poster + typography.
 */
function paintTicketCanvas(
  canvas: HTMLCanvasElement,
  movie: Movie | null,
  loadedImage?: HTMLImageElement | null,
) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  const x = 14;
  const y = 14;
  const tw = w - 28;
  const th = h - 28;
  const r = 24;
  const notchTopY = 142;
  const notchBotY = h * 0.74;
  const notchR = 20;

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Crisp #FCF9F2 cream card body with upper & lower punched side notches (alpha 1.0 inside, 0 outside)
  ctx.fillStyle = '#FCF9F2';
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 9;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + tw - r, y);
  ctx.quadraticCurveTo(x + tw, y, x + tw, y + r);
  ctx.lineTo(x + tw, notchTopY - notchR * 0.7);
  ctx.arc(x + tw, notchTopY, notchR * 0.7, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + tw, notchBotY - notchR);
  ctx.arc(x + tw, notchBotY, notchR, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + tw, y + th - r);
  ctx.quadraticCurveTo(x + tw, y + th, x + tw - r, y + th);
  ctx.lineTo(x + r, y + th);
  ctx.quadraticCurveTo(x, y + th, x, y + th - r);
  ctx.lineTo(x, notchBotY + notchR);
  ctx.arc(x, notchBotY, notchR, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(x, notchTopY + notchR * 0.7);
  ctx.arc(x, notchTopY, notchR * 0.7, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();

  // Clip interior bands cleanly to ticket shape
  ctx.save();
  ctx.clip();

  // Top burgundy admission band (#8D3652)
  ctx.fillStyle = '#8D3652';
  ctx.fillRect(x, y, tw, 86);
  ctx.fillStyle = '#F5DC9C';
  ctx.font = 'bold 20px "Space Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ ADMIT ONE ★ NO. 042', x + 24, y + 32);
  ctx.fillStyle = '#FCF9F2';
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('SESSÃO SELECIONADA', x + 24, y + 63);

  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x, y + 86);
  ctx.lineTo(x + tw, y + 86);
  ctx.stroke();

  // Rose strip (#E26D90) with ★ CINEMA CLUB ★
  ctx.fillStyle = '#E26D90';
  ctx.fillRect(x, y + 86, tw, 42);
  ctx.fillStyle = '#FCF9F2';
  ctx.font = 'bold 16px "Space Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('★ CINEMA CLUB ★ 35MM ★', w / 2, y + 107);

  ctx.beginPath();
  ctx.moveTo(x, y + 128);
  ctx.lineTo(x + tw, y + 128);
  ctx.stroke();

  // Left Info Column
  const vibe = movie?.vibe ?? 'cozy';
  const meta = VIBE_META[vibe];
  const cleanTitle = (movie?.title ?? 'Sessão Gacha').split('(')[0].trim();

  // Vibe Pill
  ctx.fillStyle = meta.bgTint;
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x + 24, y + 154, 152, 38, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#262220';
  ctx.font = '800 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(meta.shortLabel.toUpperCase(), x + 100, y + 173, 136);

  // Movie Title (multi-line Fraunces serif)
  const words = cleanTitle.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    if ((cur + ' ' + word).trim().length <= 13) {
      cur = (cur + ' ' + word).trim();
    } else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);

  ctx.fillStyle = '#262220';
  ctx.textAlign = 'left';
  ctx.font = 'italic 900 32px "Fraunces", Georgia, serif';
  lines.slice(0, 3).forEach((ln, idx) => {
    ctx.fillText(ln, x + 24, y + 228 + idx * 36, 224);
  });

  // Year · Runtime line
  ctx.fillStyle = '#5E534E';
  ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${movie?.year ?? 2024} · ${movie?.runtime ?? 110} min`,
    x + 24,
    y + 354,
    220,
  );

  // Primary Streaming Pill
  const mainProvider = movie?.providers?.[0] === 'Rent' ? 'Aluguel' : (movie?.providers?.[0] ?? 'Streaming');
  ctx.fillStyle = '#467B5A';
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x + 24, y + 382, 168, 42, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FCF9F2';
  ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(mainProvider, x + 108, y + 403, 150);

  // Right Side Postage-Stamp Poster Frame (Live TMDB image or rich illustrated mini-poster!)
  const px = w - 216;
  const py = y + 150;
  const pw = 178;
  const ph = 266;

  ctx.fillStyle = '#FCF9F2';
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 14);
  ctx.fill();
  ctx.stroke();

  if (loadedImage && loadedImage.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px + 9, py + 9, pw - 18, ph - 18, 9);
    ctx.clip();
    const imgRatio = loadedImage.naturalWidth / loadedImage.naturalHeight;
    const boxW = pw - 18;
    const boxH = ph - 18;
    const boxRatio = boxW / boxH;
    let drawW = boxW;
    let drawH = boxH;
    let drawX = px + 9;
    let drawY = py + 9;
    if (imgRatio > boxRatio) {
      drawW = boxH * imgRatio;
      drawX = px + 9 - (drawW - boxW) / 2;
    } else {
      drawH = boxW / imgRatio;
      drawY = py + 9 - (drawH - boxH) / 2;
    }
    ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);
    ctx.restore();

    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(px + 9, py + 9, pw - 18, ph - 18, 9);
    ctx.stroke();
  } else {
    ctx.save();
    ctx.translate(px + pw / 2, py + ph / 2);
    ctx.scale(0.47, 0.6);
    drawVintageMiniPoster(ctx, {
      title: cleanTitle,
      subtitle: `${movie?.year ?? 2024}`,
      artColor:
        vibe === 'cozy'
          ? '#D96B8C'
          : vibe === 'thriller'
            ? '#44636E'
            : vibe === 'mind-bending'
              ? '#7C568D'
              : vibe === 'tearjerker'
                ? '#8D3652'
                : '#CF6E42',
      accentColor: '#F2D388',
      kind: vibe,
    });
    ctx.restore();
  }

  // Tear-off dashed perforation line
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(x + notchR + 10, notchBotY);
  ctx.lineTo(x + tw - notchR - 10, notchBotY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bottom ticket stub pill row
  ctx.fillStyle = '#EFE7D8';
  ctx.fillRect(x, notchBotY + 12, tw, y + th - (notchBotY + 12));
  ctx.fillStyle = '#467B5A';
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(w / 2 - 148, notchBotY + 42, 296, 56, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FCF9F2';
  ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ASSISTIR HOJE ★', w / 2, notchBotY + 70);

  ctx.restore();

  // Outer #262220 crisp ink outline around punched silhouette
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + tw - r, y);
  ctx.quadraticCurveTo(x + tw, y, x + tw, y + r);
  ctx.lineTo(x + tw, notchTopY - notchR * 0.7);
  ctx.arc(x + tw, notchTopY, notchR * 0.7, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + tw, notchBotY - notchR);
  ctx.arc(x + tw, notchBotY, notchR, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + tw, y + th - r);
  ctx.quadraticCurveTo(x + tw, y + th, x + tw - r, y + th);
  ctx.lineTo(x + r, y + th);
  ctx.quadraticCurveTo(x, y + th, x, y + th - r);
  ctx.lineTo(x, notchBotY + notchR);
  ctx.arc(x, notchBotY, notchR, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(x, notchTopY + notchR * 0.7);
  ctx.arc(x, notchTopY, notchR * 0.7, Math.PI / 2, -Math.PI / 2, true);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.stroke();
}

function createHeartShape(scale = 0.05): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.8 * scale);
  s.bezierCurveTo(0.15 * scale, -0.95 * scale, 1.15 * scale, -0.35 * scale, 1.05 * scale, 0.45 * scale);
  s.bezierCurveTo(0.95 * scale, 1.05 * scale, 0.22 * scale, 1.05 * scale, 0, 0.55 * scale);
  s.bezierCurveTo(-0.22 * scale, 1.05 * scale, -0.95 * scale, 1.05 * scale, -1.05 * scale, 0.45 * scale);
  s.bezierCurveTo(-1.15 * scale, -0.35 * scale, -0.15 * scale, -0.95 * scale, 0, -0.8 * scale);
  return s;
}

function createPillShape(width: number, height: number): THREE.Shape {
  const r = height / 2;
  const hw = width / 2 - r;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -r);
  shape.lineTo(hw, -r);
  shape.absarc(hw, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-hw, r);
  shape.absarc(-hw, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function createArchedCabinetShape(width: number, rectHeight: number, archRadius: number): THREE.Shape {
  const hw = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, rectHeight);
  shape.absarc(0, rectHeight, archRadius, 0, Math.PI, false);
  shape.lineTo(-hw, 0);
  shape.closePath();
  return shape;
}

function createRoundedRectPath(w: number, h: number, r: number, ccw = false): THREE.Path {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const p = new THREE.Path();
  if (!ccw) {
    p.moveTo(-hw + cr, -hh);
    p.lineTo(hw - cr, -hh);
    p.quadraticCurveTo(hw, -hh, hw, -hh + cr);
    p.lineTo(hw, hh - cr);
    p.quadraticCurveTo(hw, hh, hw - cr, hh);
    p.lineTo(-hw + cr, hh);
    p.quadraticCurveTo(-hw, hh, -hw, hh - cr);
    p.lineTo(-hw, -hh + cr);
    p.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  } else {
    p.moveTo(-hw + cr, -hh);
    p.quadraticCurveTo(-hw, -hh, -hw, -hh + cr);
    p.lineTo(-hw, hh - cr);
    p.quadraticCurveTo(-hw, hh, -hw + cr, hh);
    p.lineTo(hw - cr, hh);
    p.quadraticCurveTo(hw, hh, hw, hh - cr);
    p.lineTo(hw, -hh + cr);
    p.quadraticCurveTo(hw, -hh, hw - cr, -hh);
    p.lineTo(-hw + cr, -hh);
  }
  p.closePath();
  return p;
}

function createRoundedRectPathOffset(
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  ccw = false,
): THREE.Path {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw, hh);
  const p = new THREE.Path();
  if (!ccw) {
    p.moveTo(cx - hw + cr, cy - hh);
    p.lineTo(cx + hw - cr, cy - hh);
    p.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + cr);
    p.lineTo(cx + hw, cy + hh - cr);
    p.quadraticCurveTo(cx + hw, cy + hh, cx + hw - cr, cy + hh);
    p.lineTo(cx - hw + cr, cy + hh);
    p.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - cr);
    p.lineTo(cx - hw, cy - hh + cr);
    p.quadraticCurveTo(cx - hw, cy - hh, cx - hw + cr, cy - hh);
  } else {
    p.moveTo(cx - hw + cr, cy - hh);
    p.quadraticCurveTo(cx - hw, cy - hh, cx - hw, cy - hh + cr);
    p.lineTo(cx - hw, cy + hh - cr);
    p.quadraticCurveTo(cx - hw, cy + hh, cx - hw + cr, cy + hh);
    p.lineTo(cx + hw - cr, cy + hh);
    p.quadraticCurveTo(cx + hw, cy + hh, cx + hw, cy + hh - cr);
    p.lineTo(cx + hw, cy - hh + cr);
    p.quadraticCurveTo(cx + hw, cy - hh, cx + hw - cr, cy - hh);
    p.lineTo(cx - hw + cr, cy - hh);
  }
  p.closePath();
  return p;
}

function createThreeWindowPlateShape(
  plateW: number,
  plateH: number,
  plateR: number,
  windowXs: number[],
  winCenterY: number,
  winW: number,
  winH: number,
  winR: number,
): THREE.Shape {
  const outer = createRoundedRectPath(plateW, plateH, plateR, false);
  const shape = new THREE.Shape(outer.getPoints(32));
  for (const wx of windowXs) {
    shape.holes.push(createRoundedRectPathOffset(wx, winCenterY, winW, winH, winR, true));
  }
  return shape;
}

function createHollowBezelShape(
  outerW: number,
  outerH: number,
  outerR: number,
  innerW: number,
  innerH: number,
  innerR: number,
): THREE.Shape {
  const outer = createRoundedRectPath(outerW, outerH, outerR, false);
  const shape = new THREE.Shape(outer.getPoints(32));
  shape.holes.push(createRoundedRectPath(innerW, innerH, innerR, true));
  return shape;
}

export default function GachaCanvas3D({
  phase,
  capsuleColor,
  winningMovie,
  previewMovie,
  reducedMotion,
  onDialTap,
  onDispenseProgress,
  onRevealComplete,
  onWebGLUnavailable,
}: GachaCanvas3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [showResetView, setShowResetView] = useState(false);
  const resetCameraFnRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<MachinePhase>(phase);
  const capsuleColorRef = useRef<string>(capsuleColor);
  const winningMovieRef = useRef<Movie | null>(winningMovie);
  const previewMovieRef = useRef<Movie | null>(previewMovie ?? null);
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  const onDialTapRef = useRef(onDialTap);
  const onDispenseProgressRef = useRef(onDispenseProgress);
  const onRevealCompleteRef = useRef(onRevealComplete);
  const onWebGLUnavailableRef = useRef(onWebGLUnavailable);
  const updateDynamicPosterFnRef = useRef<((movie: Movie | null) => void) | null>(null);

  phaseRef.current = phase;
  capsuleColorRef.current = capsuleColor;
  winningMovieRef.current = winningMovie;
  previewMovieRef.current = previewMovie ?? null;
  reducedMotionRef.current = reducedMotion;
  onDialTapRef.current = onDialTap;
  onDispenseProgressRef.current = onDispenseProgress;
  onRevealCompleteRef.current = onRevealComplete;
  onWebGLUnavailableRef.current = onWebGLUnavailable;

  const activePosterMovie = winningMovie ?? previewMovie ?? null;
  useEffect(() => {
    updateDynamicPosterFnRef.current?.(activePosterMovie);
  }, [activePosterMovie, activePosterMovie?.poster]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const probe = detectSoftwareWebGL();
    if (probe.unavailable) {
      onWebGLUnavailableRef.current();
      return;
    }

    const isSoftwareGl = probe.isSoftwareGl;
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebGLUnavailableRef.current();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, true);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const isMobile = width < 640;
    const aspect = width / height;
    const mobileZ = Math.max(6.25, Math.min(6.8, 4.35 / Math.max(0.6, aspect)));
    const camera = new THREE.PerspectiveCamera(35, aspect, 0.1, 40);
    const baseCamPos = new THREE.Vector3(
      isMobile ? 0.14 : 0,
      isMobile ? 1.4 : 1.48,
      isMobile ? mobileZ : 5.82,
    );
    const baseLookAt = new THREE.Vector3(isMobile ? 0.14 : 0, isMobile ? 1.37 : 1.445, 0);
    camera.position.copy(baseCamPos);
    camera.lookAt(baseLookAt);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(baseLookAt);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.rotateSpeed = 0.72;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.64;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.update();

    let isOrbitDragging = false;
    let hasUserRotated = false;
    let isResettingCamera = false;
    let shouldCenterForSpin = false;
    controls.addEventListener('start', () => {
      isOrbitDragging = true;
      hasUserRotated = true;
      isResettingCamera = false;
      setShowResetView(true);
    });
    controls.addEventListener('end', () => {
      isOrbitDragging = false;
    });
    resetCameraFnRef.current = () => {
      hasUserRotated = false;
      isResettingCamera = true;
      setShowResetView(false);
    };

    const hemiLight = new THREE.HemisphereLight(0xfff5ec, 0x8e5d6b, 0.84);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3e6, 1.48);
    keyLight.position.set(2.8, 5.8, 4.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -3.0;
    keyLight.shadow.camera.right = 3.0;
    keyLight.shadow.camera.top = 3.6;
    keyLight.shadow.camera.bottom = -1.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffdae6, 0.56);
    rimLight.position.set(-3.8, 3.4, -3.2);
    scene.add(rimLight);

    // Pure soft radial-faded contact shadow directly under the feet (zero clipped edges!)
    const shadowTex = createRadialShadowTexture();
    const contactShadowGeo = new THREE.PlaneGeometry(2.75, 1.65);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.004, 0.04);
    scene.add(contactShadow);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const reel1Tex = createStreamingReelTexture();
    reel1Tex.anisotropy = maxAniso;

    const reel2Tex = createPosterReelTexture();
    reel2Tex.anisotropy = maxAniso;

    const reel3Tex = createGenreReelTexture();
    reel3Tex.anisotropy = maxAniso;

    const dynamicPosterCanvas = document.createElement('canvas');
    dynamicPosterCanvas.width = 1024;
    dynamicPosterCanvas.height = 1024;
    paintDynamicPosterCanvas(dynamicPosterCanvas, winningMovieRef.current ?? previewMovieRef.current);
    const dynamicPosterTex = new THREE.CanvasTexture(dynamicPosterCanvas);
    dynamicPosterTex.colorSpace = THREE.SRGBColorSpace;
    dynamicPosterTex.anisotropy = maxAniso;
    dynamicPosterTex.minFilter = THREE.LinearMipmapLinearFilter;
    dynamicPosterTex.magFilter = THREE.LinearFilter;

    const ticketCanvas = document.createElement('canvas');
    ticketCanvas.width = 512;
    ticketCanvas.height = 700;
    paintTicketCanvas(ticketCanvas, winningMovieRef.current);
    const ticketTex = new THREE.CanvasTexture(ticketCanvas);
    ticketTex.colorSpace = THREE.SRGBColorSpace;
    ticketTex.anisotropy = maxAniso;
    ticketTex.minFilter = THREE.LinearMipmapLinearFilter;
    ticketTex.magFilter = THREE.LinearFilter;

    // Deep Dimensional Vintage Toy Palette:
    // Outer Frame & Arch (#B23554), Deep Cherry Burgundy Dome & Recesses (#7A1D36),
    // Antique Cream-Ivory Marquee Plate (#EFE7D8), Rich Dusty Rose Belly (#C95475),
    // Deep Maroon-Espresso Deck (#4A1523), Dark Theater Window (#1C1619), Antique Brass (#D4A459)
    const cabinetBurgundyMat = new THREE.MeshPhysicalMaterial({
      color: 0xb23554,
      roughness: 0.44,
      metalness: 0.03,
      clearcoat: 0.12,
      clearcoatRoughness: 0.44,
      envMapIntensity: 0.2,
    });

    const burgundyRecessMat = new THREE.MeshStandardMaterial({
      color: 0x7a1d36,
      roughness: 0.56,
      metalness: 0.03,
      envMapIntensity: 0.14,
    });

    const marqueeParchmentMat = new THREE.MeshStandardMaterial({
      color: 0xefe7d8,
      roughness: 0.66,
      metalness: 0,
      envMapIntensity: 0.08,
    });

    const marqueeBevelShadowMat = new THREE.MeshStandardMaterial({
      color: 0x4b1825,
      roughness: 0.72,
      metalness: 0,
      envMapIntensity: 0.06,
    });

    const dustyRoseBellyMat = new THREE.MeshPhysicalMaterial({
      color: 0xc95475,
      roughness: 0.46,
      metalness: 0.02,
      clearcoat: 0.12,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.18,
    });

    const espressoDeckMat = new THREE.MeshStandardMaterial({
      color: 0x4a1523,
      roughness: 0.52,
      metalness: 0.04,
      envMapIntensity: 0.16,
    });

    const brushedBrassTex = createBrushedBrassTexture();
    brushedBrassTex.map.anisotropy = maxAniso;
    brushedBrassTex.bumpMap.anisotropy = maxAniso;
    const enamelGrainTex = createEnamelGrainTexture();
    const buttonContactShadowTex = createButtonContactShadowTexture();

    const antiqueBrassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a459,
      roughness: 0.42,
      metalness: 0.48,
      envMapIntensity: 0.34,
    });

    const brushedBrassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: brushedBrassTex.map,
      bumpMap: brushedBrassTex.bumpMap,
      bumpScale: 0.008,
      roughness: 0.36,
      metalness: 0.56,
      envMapIntensity: 0.42,
    });

    const theaterCharcoalMat = new THREE.MeshStandardMaterial({
      color: 0x1e191c,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.02,
    });

    const bezelCharcoalMat = new THREE.MeshStandardMaterial({
      color: 0x24191c,
      roughness: 0.62,
      metalness: 0.04,
      envMapIntensity: 0.1,
    });

    const dropShadowCharcoalMat = new THREE.MeshBasicMaterial({
      color: 0x261a1d,
      transparent: true,
      opacity: 0.46,
    });

    const aoShadowMat = new THREE.MeshBasicMaterial({
      color: 0x261a1d,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    const deepCreviceMat = new THREE.MeshBasicMaterial({
      color: 0x1a090e,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });

    const buttonContactShadowMat = new THREE.MeshBasicMaterial({
      map: buttonContactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Unlit MeshBasicMaterial so scene lights never wash out or overexpose the cream drum & artwork
    const makeReelMaterial = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({
        map,
        toneMapped: true,
      });

    const reel1Mat = makeReelMaterial(reel1Tex);
    const reel2Mat = makeReelMaterial(reel2Tex);
    const reel3Mat = makeReelMaterial(reel3Tex);
    const dynamicPosterMat = makeReelMaterial(dynamicPosterTex);

    const machineGroup = new THREE.Group();
    machineGroup.scale.set(1, 1, 1);
    scene.add(machineGroup);

    // 1. Stepped Plinth Base (#B23554 Vintage Raspberry-Rose) + Clean Recessed Collar Step (zero coplanar shimmer!)
    const plinthGeo = new RoundedBoxGeometry(1.9, 0.14, 1.32, 4, 0.042);
    const plinthMesh = new THREE.Mesh(plinthGeo, cabinetBurgundyMat);
    plinthMesh.position.set(0, 0.07, 0.02);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    attachInkOutline(plinthMesh, 0.019);
    machineGroup.add(plinthMesh);

    const plinthCollarGeo = new RoundedBoxGeometry(1.74, 0.032, 1.18, 3, 0.014);
    const plinthCollar = new THREE.Mesh(plinthCollarGeo, burgundyRecessMat);
    plinthCollar.position.set(0, 0.156, 0.02);
    plinthCollar.receiveShadow = true;
    machineGroup.add(plinthCollar);

    // 2. Slimmer, Taller Classic Upright Cabinet Arch (#B23554)
    const cabinetShape = createArchedCabinetShape(1.66, 1.92, 0.83);
    const cabinetGeo = new THREE.ExtrudeGeometry(cabinetShape, {
      depth: 1.0,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 6,
      curveSegments: 42,
    });
    cabinetGeo.translate(0, 0.12, -0.5);
    const cabinetMesh = new THREE.Mesh(cabinetGeo, cabinetBurgundyMat);
    cabinetMesh.castShadow = true;
    cabinetMesh.receiveShadow = true;
    attachInkOutline(cabinetMesh, 0.019, true);
    machineGroup.add(cabinetMesh);

    // Full 3D Rear & Side Casing Details (visible when orbiting around the machine)
    const rearNameplateTex = createRearNameplateTexture();
    rearNameplateTex.anisotropy = maxAniso;

    const rearArchPanelShape = createArchedCabinetShape(1.44, 1.66, 0.72);
    const rearArchPanelGeo = new THREE.ExtrudeGeometry(rearArchPanelShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 32,
    });
    rearArchPanelGeo.translate(0, 0.22, -0.586);
    const rearArchPanel = new THREE.Mesh(rearArchPanelGeo, burgundyRecessMat);
    rearArchPanel.receiveShadow = true;
    attachSmoothScaleOutline(rearArchPanel, 1.022, 1.014, 1.08, 0x24191c);
    machineGroup.add(rearArchPanel);

    const rearArchTrimGeo = new THREE.TorusGeometry(0.755, 0.036, 14, 42, Math.PI);
    const rearArchTrim = new THREE.Mesh(rearArchTrimGeo, antiqueBrassMat);
    rearArchTrim.position.set(0, 2.02, -0.568);
    attachInkOutline(rearArchTrim, 0.013, false, 0x24191c);
    machineGroup.add(rearArchTrim);

    const rearSideRailGeo = new RoundedBoxGeometry(0.074, 1.84, 0.072, 3, 0.02);
    for (const rx of [-0.76, 0.76]) {
      const rearRail = new THREE.Mesh(rearSideRailGeo, antiqueBrassMat);
      rearRail.position.set(rx, 1.1, -0.566);
      attachInkOutline(rearRail, 0.013, false, 0x24191c);
      machineGroup.add(rearRail);
    }

    const rearCrossBarGeo = new RoundedBoxGeometry(1.56, 0.06, 0.07, 3, 0.018);
    const rearCrossBar = new THREE.Mesh(rearCrossBarGeo, antiqueBrassMat);
    rearCrossBar.position.set(0, 2.02, -0.574);
    attachInkOutline(rearCrossBar, 0.012, false, 0x24191c);
    machineGroup.add(rearCrossBar);

    const rearPlateBezelGeo = new RoundedBoxGeometry(0.92, 0.36, 0.034, 3, 0.016);
    const rearPlateBezel = new THREE.Mesh(rearPlateBezelGeo, antiqueBrassMat);
    rearPlateBezel.position.set(0, 1.48, -0.594);
    attachInkOutline(rearPlateBezel, 0.011, false, 0x24191c);
    machineGroup.add(rearPlateBezel);

    const rearPlateFaceMat = new THREE.MeshBasicMaterial({ map: rearNameplateTex });
    const rearPlateFaceGeo = new THREE.PlaneGeometry(0.82, 0.28);
    const rearPlateFace = new THREE.Mesh(rearPlateFaceGeo, rearPlateFaceMat);
    rearPlateFace.position.set(0, 1.48, -0.614);
    rearPlateFace.rotation.y = Math.PI;
    machineGroup.add(rearPlateFace);

    const rearVentFrameGeo = new RoundedBoxGeometry(0.98, 0.44, 0.03, 3, 0.016);
    const rearVentFrame = new THREE.Mesh(rearVentFrameGeo, antiqueBrassMat);
    rearVentFrame.position.set(0, 0.68, -0.594);
    attachInkOutline(rearVentFrame, 0.011, false, 0x24191c);
    machineGroup.add(rearVentFrame);

    const rearVentSlatGeo = new RoundedBoxGeometry(0.82, 0.044, 0.022, 2, 0.008);
    for (let v = 0; v < 4; v++) {
      const slat = new THREE.Mesh(rearVentSlatGeo, theaterCharcoalMat);
      slat.position.set(0, 0.56 + v * 0.08, -0.606);
      machineGroup.add(slat);
    }

    // Left & Right Side Recessed Panels + Brass Medallions
    const sideFrameGeo = new RoundedBoxGeometry(0.032, 1.44, 0.78, 3, 0.018);
    const sideInsetGeo = new RoundedBoxGeometry(0.034, 1.32, 0.66, 3, 0.014);
    const sideStudGeo = new THREE.SphereGeometry(0.014, 10, 8);
    for (const sx of [-1, 1]) {
      const sideFrame = new THREE.Mesh(sideFrameGeo, antiqueBrassMat);
      sideFrame.position.set(sx * 0.884, 1.08, 0);
      attachInkOutline(sideFrame, 0.011, false, 0x24191c);
      machineGroup.add(sideFrame);

      const sideInset = new THREE.Mesh(sideInsetGeo, dustyRoseBellyMat);
      sideInset.position.set(sx * 0.896, 1.08, 0);
      sideInset.receiveShadow = true;
      machineGroup.add(sideInset);

      for (const [sy, sz] of [
        [1.68, -0.26],
        [1.68, 0.26],
        [0.48, -0.26],
        [0.48, 0.26],
      ]) {
        const stud = new THREE.Mesh(sideStudGeo, antiqueBrassMat);
        stud.position.set(sx * 0.916, sy, sz);
        machineGroup.add(stud);
      }
    }
    const leftMedallionGeo = new THREE.CylinderGeometry(0.145, 0.165, 0.042, 24);
    const leftMedallion = new THREE.Mesh(leftMedallionGeo, antiqueBrassMat);
    leftMedallion.rotation.z = Math.PI / 2;
    leftMedallion.position.set(-0.916, 1.12, 0.04);
    attachInkOutline(leftMedallion, 0.012, false, 0x24191c);
    machineGroup.add(leftMedallion);

    // Sculpted Deep Cherry Burgundy Recessed Upper Arch Dome (#7A1D36) — solidly colored, NEVER pale!
    const upperDomeShape = createArchedCabinetShape(1.5, 0.02, 0.75);
    const upperDomeGeo = new THREE.ExtrudeGeometry(upperDomeShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 36,
    });
    upperDomeGeo.translate(0, 2.04, 0.542);
    const upperDomeMesh = new THREE.Mesh(upperDomeGeo, burgundyRecessMat);
    upperDomeMesh.receiveShadow = true;
    attachSmoothScaleOutline(upperDomeMesh, 1.022, 1.028, 1.08, 0x24191c);
    machineGroup.add(upperDomeMesh);

    // Deep ambient occlusion shadow tucked directly under the upper brass arch overhang
    const archAoGeo = new THREE.TorusGeometry(0.742, 0.028, 12, 48, Math.PI);
    const archAo = new THREE.Mesh(archAoGeo, deepCreviceMat);
    archAo.position.set(0, 2.04, 0.586);
    machineGroup.add(archAo);

    // Dark Burgundy-Plum Recessed Surround (#7A1D36) framing the reel window on the #B23554 mid-panel
    const midRecessGeo = new RoundedBoxGeometry(1.44, 0.86, 0.048, 4, 0.024);
    const midRecess = new THREE.Mesh(midRecessGeo, burgundyRecessMat);
    midRecess.position.set(0, 1.62, 0.546);
    midRecess.receiveShadow = true;
    attachInkOutline(midRecess, 0.013);
    machineGroup.add(midRecess);

    // Lower Front Panel: Rich Dusty Rose (#C95475) framed by Antique Brass (#D4A459)
    // Explicitly spaced >= 0.014 units apart on Z and tucked strictly inside sideRails (±0.748) for ZERO flicker
    const bellyFrameGeo = new RoundedBoxGeometry(1.46, 0.84, 0.044, 4, 0.022);
    const bellyFrame = new THREE.Mesh(bellyFrameGeo, antiqueBrassMat);
    bellyFrame.position.set(0, 0.58, 0.578);
    bellyFrame.castShadow = true;
    attachInkOutline(bellyFrame, 0.014);
    machineGroup.add(bellyFrame);

    const bellyPanelGeo = new RoundedBoxGeometry(1.36, 0.74, 0.044, 4, 0.018);
    const bellyPanel = new THREE.Mesh(bellyPanelGeo, dustyRoseBellyMat);
    bellyPanel.position.set(0, 0.58, 0.596);
    bellyPanel.receiveShadow = true;
    attachInkOutline(bellyPanel, 0.012);
    machineGroup.add(bellyPanel);

    // Subtle antique gold inner border trim on the dusty rose belly panel (non-overlapping Z steps)
    const bellyInnerTrimGeo = new RoundedBoxGeometry(1.22, 0.6, 0.016, 3, 0.014);
    const bellyInnerTrim = new THREE.Mesh(bellyInnerTrimGeo, antiqueBrassMat);
    bellyInnerTrim.position.set(0, 0.58, 0.624);
    machineGroup.add(bellyInnerTrim);

    const bellyInnerFillGeo = new RoundedBoxGeometry(1.16, 0.54, 0.018, 3, 0.012);
    const bellyInnerFill = new THREE.Mesh(bellyInnerFillGeo, dustyRoseBellyMat);
    bellyInnerFill.position.set(0, 0.58, 0.636);
    bellyInnerFill.receiveShadow = true;
    machineGroup.add(bellyInnerFill);

    // Heavy stepped cast shadow beneath the overhanging button deck shelf onto the lower belly panel
    const deckCreviceGeo = new THREE.PlaneGeometry(1.44, 0.068);
    const deckCreviceMat = deepCreviceMat.clone();
    deckCreviceMat.polygonOffset = true;
    deckCreviceMat.polygonOffsetFactor = -1;
    deckCreviceMat.polygonOffsetUnits = -1;
    const deckCrevice = new THREE.Mesh(deckCreviceGeo, deckCreviceMat);
    deckCrevice.position.set(0, 0.856, 0.649);
    machineGroup.add(deckCrevice);

    const deckCastShadowGeo = new THREE.PlaneGeometry(1.4, 0.12);
    const deckCastShadowMat = aoShadowMat.clone();
    deckCastShadowMat.polygonOffset = true;
    deckCastShadowMat.polygonOffsetFactor = -1;
    deckCastShadowMat.polygonOffsetUnits = -1;
    const deckCastShadow = new THREE.Mesh(deckCastShadowGeo, deckCastShadowMat);
    deckCastShadow.position.set(0, 0.804, 0.648);
    machineGroup.add(deckCastShadow);

    // Antique Brass Arch Trim, Vertical Side Rails & Chord Bar + Shadow Strip beneath Chord Bar
    const archTrimGeo = new THREE.TorusGeometry(0.79, 0.044, 16, 48, Math.PI);
    const archTrim = new THREE.Mesh(archTrimGeo, antiqueBrassMat);
    archTrim.position.set(0, 2.04, 0.585);
    archTrim.castShadow = true;
    attachInkOutline(archTrim, 0.015);
    machineGroup.add(archTrim);

    const sideRailGeo = new RoundedBoxGeometry(0.084, 1.88, 0.092, 4, 0.022);
    for (const rx of [-0.79, 0.79]) {
      const rail = new THREE.Mesh(sideRailGeo, antiqueBrassMat);
      rail.position.set(rx, 1.11, 0.585);
      rail.castShadow = true;
      attachInkOutline(rail, 0.015);
      machineGroup.add(rail);
    }

    const chordBarGeo = new RoundedBoxGeometry(1.62, 0.066, 0.086, 4, 0.02);
    const chordBar = new THREE.Mesh(chordBarGeo, antiqueBrassMat);
    chordBar.position.set(0, 2.08, 0.592);
    chordBar.castShadow = true;
    attachInkOutline(chordBar, 0.014);
    machineGroup.add(chordBar);

    const chordCastShadowGeo = new THREE.PlaneGeometry(1.56, 0.068);
    const chordCastShadow = new THREE.Mesh(chordCastShadowGeo, deckCreviceMat);
    chordCastShadow.position.set(0, 2.012, 0.584);
    machineGroup.add(chordCastShadow);

    // 3. Recessed Antique Cream-Ivory Marquee Plate (#EFE7D8) w/ Deep Inner Bevel Shadow + 5 Volumetric Cherry-Ruby Hearts
    const marqueeOuterShape = createPillShape(1.18, 0.255);
    const marqueeOuterGeo = new THREE.ExtrudeGeometry(marqueeOuterShape, {
      depth: 0.052,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 4,
      curveSegments: 24,
    });
    const marqueeOuter = new THREE.Mesh(marqueeOuterGeo, antiqueBrassMat);
    marqueeOuter.position.set(0, 2.38, 0.584);
    marqueeOuter.castShadow = true;
    attachSmoothScaleOutline(marqueeOuter, 1.028, 1.11, 1.14, 0x24191c);
    machineGroup.add(marqueeOuter);

    // Deep inner bevel shadow rim inside marquee frame
    const marqueeBevelShape = createPillShape(1.12, 0.2);
    const marqueeBevelGeo = new THREE.ExtrudeGeometry(marqueeBevelShape, {
      depth: 0.026,
      bevelEnabled: false,
      curveSegments: 24,
    });
    const marqueeBevel = new THREE.Mesh(marqueeBevelGeo, marqueeBevelShadowMat);
    marqueeBevel.position.set(0, 2.38, 0.614);
    machineGroup.add(marqueeBevel);

    const marqueeInnerShape = createPillShape(1.07, 0.168);
    const marqueeInnerGeo = new THREE.ExtrudeGeometry(marqueeInnerShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 3,
      curveSegments: 24,
    });
    const marqueeInner = new THREE.Mesh(marqueeInnerGeo, marqueeParchmentMat);
    marqueeInner.position.set(0, 2.38, 0.62);
    marqueeInner.receiveShadow = true;
    attachSmoothScaleOutline(marqueeInner, 1.024, 1.11, 1.12, 0x261a1d);
    machineGroup.add(marqueeInner);

    // 5 Deep Berry-Crimson Hearts (#9E2A47) with crisp centered smooth scale outlines (zero bevel speckles!)
    const heartHaloTex = createHeartHaloTexture();
    const heartShape = createHeartShape(0.053);
    const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 4,
    });
    heartGeo.center();
    const heartShadowGeo = new THREE.ShapeGeometry(createHeartShape(0.055));
    const heartShadowMat = new THREE.MeshBasicMaterial({
      color: 0x24191c,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const heartHaloGeo = new THREE.PlaneGeometry(0.22, 0.22);
    const heartShineGeo = new THREE.SphereGeometry(0.007, 10, 8);
    const heartShineMat = new THREE.MeshBasicMaterial({ color: 0xffeef2 });

    const heartMats: THREE.MeshStandardMaterial[] = [];
    const heartHaloMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 5; i++) {
      const xOff = (i - 2) * 0.192;

      const heartShadow = new THREE.Mesh(heartShadowGeo, heartShadowMat);
      heartShadow.position.set(xOff + 0.012, 2.38 - 0.013, 0.656);
      machineGroup.add(heartShadow);

      const haloMat = new THREE.MeshBasicMaterial({
        map: heartHaloTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Mesh(heartHaloGeo, haloMat);
      halo.position.set(xOff, 2.38, 0.668);
      heartHaloMats.push(haloMat);
      machineGroup.add(halo);

      const mat = new THREE.MeshStandardMaterial({
        color: 0x9e2a47,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.62,
        metalness: 0.0,
        envMapIntensity: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const heart = new THREE.Mesh(heartGeo, mat);
      heart.position.set(xOff, 2.38, 0.692);
      heart.castShadow = true;
      attachSmoothScaleOutline(heart, 1.15, 1.15, 1.16, 0x24191c);

      const shine = new THREE.Mesh(heartShineGeo, heartShineMat);
      shine.scale.set(1.2, 0.72, 0.4);
      shine.position.set(-0.022, 0.019, 0.022);
      shine.rotation.z = 0.42;
      heart.add(shine);

      heartMats.push(mat);
      machineGroup.add(heart);
    }

    // 4. Sculpted Layered Cream & Brushed-Gold 3-Window Housing + Curved Cream Mechanical Drums
    const reelXs = [-0.405, 0, 0.405];
    const drumCenterY = 1.545;
    const winPlateY = 1.615;
    const winHoleLocalY = drumCenterY - winPlateY;

    // Outer sculpted brushed antique brass frame around the cream window plate
    const winBrassShape = createHollowBezelShape(1.38, 0.8, 0.038, 1.26, 0.68, 0.024);
    const winBrassGeo = new THREE.ExtrudeGeometry(winBrassShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 16,
    });
    const winBrass = new THREE.Mesh(winBrassGeo, brushedBrassMat);
    winBrass.position.set(0, winPlateY, 0.584);
    winBrass.castShadow = true;
    attachSmoothScaleOutline(winBrass, 1.024, 1.042, 1.08, 0x24191c);
    machineGroup.add(winBrass);

    // Dark recessed interior bay behind the 3 cylindrical drums
    const winCavityGeo = new THREE.BoxGeometry(1.22, 0.5, 0.34);
    const winCavity = new THREE.Mesh(winCavityGeo, theaterCharcoalMat);
    winCavity.position.set(0, drumCenterY, 0.38);
    machineGroup.add(winCavity);

    // Pierced warm antique cream faceplate with 3 individual rounded window apertures
    const winCreamPlateShape = createThreeWindowPlateShape(
      1.3,
      0.72,
      0.026,
      reelXs,
      winHoleLocalY,
      0.322,
      0.436,
      0.018,
    );
    const winCreamPlateGeo = new THREE.ExtrudeGeometry(winCreamPlateShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 3,
      curveSegments: 16,
    });
    const winCreamPlate = new THREE.Mesh(winCreamPlateGeo, marqueeParchmentMat);
    winCreamPlate.position.set(0, winPlateY, 0.588);
    winCreamPlate.receiveShadow = true;
    attachSmoothScaleOutline(winCreamPlate, 1.016, 1.03, 1.06, 0x261a1d);
    machineGroup.add(winCreamPlate);

    // 3 Curved Cylindrical Cream-Ivory Drums sitting physically inside each window aperture
    const reelGeo = createReelCylinderGeometry(REEL_RADIUS, REEL_WIDTH, 70);
    const reelMaterials = [reel1Mat, reel2Mat, reel3Mat];
    const reels: THREE.Mesh[] = [];

    const startAngles = [
      0.5 * SLOT_STEP_RAD,
      6.5 * SLOT_STEP_RAD,
      0.5 * SLOT_STEP_RAD,
    ];
    const spinStartAngles = [...startAngles];
    const spinTargetAngles = [
      Math.PI * 8 + 0.5 * SLOT_STEP_RAD,
      Math.PI * 10 + 6.5 * SLOT_STEP_RAD,
      Math.PI * 12 + 0.5 * SLOT_STEP_RAD,
    ];

    for (let i = 0; i < 3; i++) {
      const reel = new THREE.Mesh(reelGeo, reelMaterials[i]);
      reel.position.set(reelXs[i], drumCenterY, 0.336);
      reel.rotation.x = startAngles[i];
      reel.castShadow = false;
      reel.receiveShadow = false;
      reels.push(reel);
      machineGroup.add(reel);
    }

    const slot6ThetaStart = 6 * SLOT_STEP_RAD;
    const posterPatchGeo = new THREE.CylinderGeometry(
      REEL_RADIUS + 0.0008,
      REEL_RADIUS + 0.0008,
      REEL_WIDTH - 0.002,
      20,
      1,
      true,
      slot6ThetaStart,
      SLOT_STEP_RAD,
    );
    posterPatchGeo.rotateZ(Math.PI / 2);
    const pUv = posterPatchGeo.attributes.uv;
    for (let i = 0; i < pUv.count; i++) {
      const uCyl = pUv.getX(i);
      const vCyl = pUv.getY(i);
      pUv.setXY(i, 1 - vCyl, uCyl);
    }
    pUv.needsUpdate = true;
    const posterPatchMesh = new THREE.Mesh(posterPatchGeo, dynamicPosterMat);
    reels[1].add(posterPatchMesh);

    let activePosterRequestId = 0;
    const updateDynamicPoster = (movie: Movie | null) => {
      activePosterRequestId += 1;
      const reqId = activePosterRequestId;
      paintDynamicPosterCanvas(dynamicPosterCanvas, movie, null);
      dynamicPosterTex.needsUpdate = true;
      paintTicketCanvas(ticketCanvas, movie, null);
      ticketTex.needsUpdate = true;

      if (!movie?.poster) return;
      const src = movie.poster.startsWith('https://image.tmdb.org/')
        ? `/api/poster-image?url=${encodeURIComponent(movie.poster)}`
        : movie.poster;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (reqId !== activePosterRequestId || disposed) return;
        paintDynamicPosterCanvas(dynamicPosterCanvas, movie, img);
        dynamicPosterTex.needsUpdate = true;
        paintTicketCanvas(ticketCanvas, movie, img);
        ticketTex.needsUpdate = true;
      };
      img.src = src;
    };
    updateDynamicPosterFnRef.current = updateDynamicPoster;

    // Individual sculpted inner shadow rim, brushed-gold window bezel & curved drum shadow vignette for each of the 3 drums
    const singleInnerShadowShape = createHollowBezelShape(0.342, 0.456, 0.022, 0.318, 0.432, 0.017);
    const singleInnerShadowGeo = new THREE.ExtrudeGeometry(singleInnerShadowShape, {
      depth: 0.014,
      bevelEnabled: false,
      curveSegments: 14,
    });
    const singleBezelShape = createHollowBezelShape(0.382, 0.496, 0.03, 0.322, 0.436, 0.018);
    const singleBezelGeo = new THREE.ExtrudeGeometry(singleBezelShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 3,
      curveSegments: 16,
    });
    for (const rx of reelXs) {
      const innerShadow = new THREE.Mesh(singleInnerShadowGeo, bezelCharcoalMat);
      innerShadow.position.set(rx, drumCenterY, 0.618);
      machineGroup.add(innerShadow);

      const singleBezel = new THREE.Mesh(singleBezelGeo, antiqueBrassMat);
      singleBezel.position.set(rx, drumCenterY, 0.624);
      singleBezel.castShadow = true;
      attachSmoothScaleOutline(singleBezel, 1.036, 1.032, 1.1, 0x24191c);
      machineGroup.add(singleBezel);
    }

    // Top Engraved Pill Badges neatly framed directly above each drum window: "STREAMING", "FILME", "VIBE"
    const labelSpecs = ['STREAMING', 'FILME', 'VIBE'];
    const labelTexs = labelSpecs.map((txt) => {
      const tex = createReelLabelTexture(txt);
      tex.anisotropy = maxAniso;
      return tex;
    });
    const labelPlaqueGeo = new THREE.PlaneGeometry(0.33, 0.082);
    for (let i = 0; i < 3; i++) {
      const labelMat = new THREE.MeshBasicMaterial({ map: labelTexs[i], transparent: true });
      const plaque = new THREE.Mesh(labelPlaqueGeo, labelMat);
      plaque.position.set(reelXs[i], 1.882, 0.629);
      machineGroup.add(plaque);
    }

    // 5. Dark Espresso/Burgundy Control Deck (#4D1927) + High-Contrast Marigold/Pink/Sage Buttons Forward & Lowered (Zero Overlap)
    const deckGroup = new THREE.Group();
    deckGroup.position.set(0, 0.945, 0.77);
    machineGroup.add(deckGroup);

    const deckSlabGeo = new RoundedBoxGeometry(1.56, 0.21, 0.46, 4, 0.032);
    const deckSlab = new THREE.Mesh(deckSlabGeo, espressoDeckMat);
    deckSlab.position.set(0, 0, -0.03);
    deckSlab.rotation.x = 0.28;
    deckSlab.castShadow = true;
    deckSlab.receiveShadow = true;
    attachInkOutline(deckSlab, 0.015);
    deckGroup.add(deckSlab);

    const deckTrimGeo = new RoundedBoxGeometry(1.58, 0.052, 0.48, 3, 0.018);
    const deckTrim = new THREE.Mesh(deckTrimGeo, antiqueBrassMat);
    deckTrim.position.set(0, -0.09, -0.01);
    deckTrim.rotation.x = 0.28;
    attachInkOutline(deckTrim, 0.012);
    deckGroup.add(deckTrim);

    // Unified tilted tray group so buttons, bezel rings, rivets & contact shadows sit 100% flush with zero floating gap
    const deckTopGroup = new THREE.Group();
    deckTopGroup.position.set(0, 0.116, 0.018);
    deckTopGroup.rotation.x = 0.28;
    deckGroup.add(deckTopGroup);

    const plateRimGeo = new RoundedBoxGeometry(1.24, 0.032, 0.28, 3, 0.014);
    const plateRim = new THREE.Mesh(plateRimGeo, brushedBrassMat);
    plateRim.position.set(0, -0.01, 0.002);
    attachInkOutline(plateRim, 0.01);
    deckTopGroup.add(plateRim);

    const plateTrayGeo = new RoundedBoxGeometry(1.18, 0.028, 0.23, 3, 0.012);
    const plateTray = new THREE.Mesh(plateTrayGeo, espressoDeckMat);
    plateTray.receiveShadow = true;
    deckTopGroup.add(plateTray);

    const rivetGeo = new THREE.SphereGeometry(0.013, 12, 10);
    for (const [rx, rz] of [
      [-0.53, -0.088],
      [0.53, -0.088],
      [-0.53, 0.088],
      [0.53, 0.088],
    ]) {
      const rivet = new THREE.Mesh(rivetGeo, brushedBrassMat);
      rivet.position.set(rx, 0.016, rz);
      deckTopGroup.add(rivet);
    }

    const btnContactGeo = new THREE.PlaneGeometry(0.36, 0.36);
    const btnBezelGeo = new THREE.CylinderGeometry(0.148, 0.154, 0.012, 28);
    const btnCollarGeo = new THREE.CylinderGeometry(0.128, 0.138, 0.036, 28);
    const btnStepGeo = new THREE.CylinderGeometry(0.11, 0.118, 0.034, 28);
    const btnCapGeo = new THREE.CylinderGeometry(0.098, 0.11, 0.044, 28);
    const btnConfigs: Array<{ x: number; color: number; isHero: boolean }> = [
      { x: -0.34, color: 0xf2d388, isHero: false }, // Pastel Butter-Gold (#F2D388)
      { x: 0, color: 0xe04672, isHero: true }, // Vibrant Candy-Berry Pink (#E04672)
      { x: 0.34, color: 0x3b7853, isHero: false }, // Deep Emerald-Sage (#3B7853)
    ];

    let centerButtonCap: THREE.Group | null = null;
    for (const cfg of btnConfigs) {
      const btnHolder = new THREE.Group();
      btnHolder.position.set(cfg.x, 0.014, 0); // Flush with top of plateTray (height 0.028 => +0.014)
      deckTopGroup.add(btnHolder);

      // Soft radial contact shadow directly onto the tray surface
      const contactDisc = new THREE.Mesh(btnContactGeo, buttonContactShadowMat);
      contactDisc.rotation.x = -Math.PI / 2;
      contactDisc.position.y = 0.001;
      btnHolder.add(contactDisc);

      // Clean dark charcoal bezel ring seated directly at the button base
      const baseBezel = new THREE.Mesh(btnBezelGeo, bezelCharcoalMat);
      baseBezel.position.y = 0.006;
      btnHolder.add(baseBezel);

      const collar = new THREE.Mesh(btnCollarGeo, brushedBrassMat);
      collar.position.y = 0.024;
      collar.castShadow = true;
      attachInkOutline(collar, 0.01, false, 0x24191c);
      btnHolder.add(collar);

      const capMat = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: 0.46,
        metalness: 0.02,
        clearcoat: 0.12,
        clearcoatRoughness: 0.42,
        envMapIntensity: 0.12,
      });

      const capAssembly = new THREE.Group();
      capAssembly.position.y = 0.044;
      const stepMesh = new THREE.Mesh(btnStepGeo, capMat);
      stepMesh.castShadow = true;
      const topMesh = new THREE.Mesh(btnCapGeo, capMat);
      topMesh.position.y = 0.029;
      topMesh.castShadow = true;
      attachInkOutline(topMesh, 0.012, false, 0x24191c);
      capAssembly.add(stepMesh, topMesh);
      btnHolder.add(capAssembly);

      if (cfg.isHero) centerButtonCap = capAssembly;
    }

    const btnPulseGeo = new THREE.RingGeometry(0.15, 0.18, 36);
    const btnPulseMat = new THREE.MeshBasicMaterial({
      color: 0xf2d388,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const btnPulseRing = new THREE.Mesh(btnPulseGeo, btnPulseMat);
    btnPulseRing.rotation.x = -Math.PI / 2;
    btnPulseRing.position.set(0, 0.016, 0);
    deckTopGroup.add(btnPulseRing);

    const btnHitGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.3, 16);
    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const btnHitProxy = new THREE.Mesh(btnHitGeo, hitProxyMat);
    btnHitProxy.position.set(0, 0.05, 0);
    btnHitProxy.layers.set(1);
    deckTopGroup.add(btnHitProxy);

    // 6. Centered Lower Antique Brass Hollow Dispenser Slot w/ Non-Coplanar Recessed Mouth (zero z-fighting!)
    const lowerY = 0.46;
    const slotRecessGeo = new RoundedBoxGeometry(0.9, 0.3, 0.028, 4, 0.02);
    const slotRecess = new THREE.Mesh(slotRecessGeo, burgundyRecessMat);
    slotRecess.position.set(0, lowerY, 0.656); // Front face at 0.670 (+0.025 ahead of bellyInnerFill 0.645)
    attachSmoothScaleOutline(slotRecess, 1.032, 1.085, 1.06, 0x24191c);
    machineGroup.add(slotRecess);

    const slotDropShadowGeo = new THREE.PlaneGeometry(0.82, 0.044);
    const slotDropShadow = new THREE.Mesh(slotDropShadowGeo, deckCreviceMat);
    slotDropShadow.position.set(0, lowerY - 0.132, 0.672);
    machineGroup.add(slotDropShadow);

    const slotMouthMat = new THREE.MeshStandardMaterial({
      color: 0x1e191c,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const slotMouthGeo = new THREE.BoxGeometry(0.68, 0.12, 0.024);
    const slotMouth = new THREE.Mesh(slotMouthGeo, slotMouthMat);
    slotMouth.position.set(0, lowerY, 0.682); // Front at 0.694, cleanly behind hollow brass bezel lip
    machineGroup.add(slotMouth);

    const slotMouthOverhangGeo = new THREE.PlaneGeometry(0.65, 0.034);
    const slotMouthOverhang = new THREE.Mesh(slotMouthOverhangGeo, deckCreviceMat);
    slotMouthOverhang.position.set(0, lowerY + 0.038, 0.696);
    machineGroup.add(slotMouthOverhang);

    const slotFrameShape = createHollowBezelShape(0.82, 0.22, 0.032, 0.66, 0.11, 0.016);
    const slotFrameGeo = new THREE.ExtrudeGeometry(slotFrameShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 3,
      curveSegments: 16,
    });
    const slotFrame = new THREE.Mesh(slotFrameGeo, antiqueBrassMat);
    slotFrame.position.set(0, lowerY, 0.674);
    slotFrame.castShadow = true;
    attachSmoothScaleOutline(slotFrame, 1.036, 1.11, 1.08, 0x24191c);
    machineGroup.add(slotFrame);

    // 7. Brushed Antique Brass Pull Lever w/ Smooth TubeGeometry L-Bend + Crimson Enamel Ball (#B82546)
    const leverHubGroup = new THREE.Group();
    leverHubGroup.position.set(0.91, 1.12, 0.08);
    machineGroup.add(leverHubGroup);

    const hubCapGeo = new THREE.CylinderGeometry(0.155, 0.185, 0.14, 24);
    const hubCap = new THREE.Mesh(hubCapGeo, brushedBrassMat);
    hubCap.rotation.z = Math.PI / 2;
    hubCap.castShadow = true;
    attachInkOutline(hubCap, 0.014, false, 0x24191c);
    leverHubGroup.add(hubCap);

    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.08, 0, 0);
    leverHubGroup.add(leverPivot);

    const elbowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.01, 0, 0),
      new THREE.Vector3(0.09, 0, 0),
      new THREE.Vector3(0.145, 0.025, 0),
      new THREE.Vector3(0.17, 0.08, 0),
      new THREE.Vector3(0.17, 0.18, 0),
    ]);
    const elbowTubeGeo = new THREE.TubeGeometry(elbowCurve, 22, 0.042, 16, false);
    const elbowTube = new THREE.Mesh(elbowTubeGeo, brushedBrassMat);
    elbowTube.castShadow = true;
    attachSmoothScaleOutline(elbowTube, 1.14, 1.12, 1.24, 0x24191c);
    leverPivot.add(elbowTube);

    // Machined collar ring seated cleanly on the vertical shaft just above the smooth bend
    const jointCollarGeo = new THREE.CylinderGeometry(0.056, 0.06, 0.052, 24);
    const jointCollar = new THREE.Mesh(jointCollarGeo, brushedBrassMat);
    jointCollar.position.set(0.17, 0.185, 0);
    jointCollar.castShadow = true;
    attachInkOutline(jointCollar, 0.01, false, 0x24191c);
    leverPivot.add(jointCollar);

    const armShaftGeo = new THREE.CylinderGeometry(0.035, 0.044, 0.74, 20);
    const armShaft = new THREE.Mesh(armShaftGeo, brushedBrassMat);
    armShaft.position.set(0.17, 0.55, 0);
    armShaft.castShadow = true;
    attachInkOutline(armShaft, 0.012, false, 0x24191c);
    leverPivot.add(armShaft);

    const leverBallGeo = new THREE.SphereGeometry(0.185, 32, 24);
    const leverBallMat = new THREE.MeshPhysicalMaterial({
      color: 0xb82546,
      roughness: 0.5,
      metalness: 0.04,
      clearcoat: 0.22,
      clearcoatRoughness: 0.36,
      bumpMap: enamelGrainTex,
      bumpScale: 0.004,
      envMapIntensity: 0.24,
    });
    const leverBall = new THREE.Mesh(leverBallGeo, leverBallMat);
    leverBall.position.set(0.17, 0.92, 0);
    leverBall.castShadow = true;
    attachInkOutline(leverBall, 0.016, false, 0x24191c);
    leverPivot.add(leverBall);

    const leverHitGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.24, 14);
    const leverHitProxy = new THREE.Mesh(leverHitGeo, hitProxyMat);
    leverHitProxy.position.set(0.17, 0.56, 0);
    leverHitProxy.layers.set(1);
    leverPivot.add(leverHitProxy);

    // 8. 100% Opaque Dispensed Mini Admission Ticket clipped cleanly behind slot mouth (z = 0.585)
    const slotClipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.585);
    const ticketWidth = 0.88;
    const ticketHeight = 1.2;
    const ticketGeo = new THREE.PlaneGeometry(ticketWidth, ticketHeight);
    const ticketMat = new THREE.MeshStandardMaterial({
      map: ticketTex,
      roughness: 0.78,
      metalness: 0.01,
      envMapIntensity: 0.08,
      transparent: false,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      opacity: 1,
      clippingPlanes: [slotClipPlane],
    });
    const ticketMesh = new THREE.Mesh(ticketGeo, ticketMat);
    ticketMesh.visible = false;
    scene.add(ticketMesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    const interactiveProxies = [leverHitProxy, btnHitProxy];

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (phaseRef.current !== 'idle') {
        renderer.domElement.style.cursor = 'default';
        return;
      }
      if (isOrbitDragging) {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveProxies, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const handleClick = (e: MouseEvent) => {
      if (phaseRef.current !== 'idle') return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveProxies, false);
      if (hits.length > 0) {
        onDialTapRef.current();
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('click', handleClick);

    const clock = new THREE.Clock();
    let frameId = 0;
    let spinElapsed = 0;
    let prevPhase: MachinePhase = phaseRef.current;
    let revealSent = false;
    let hideTicketTimer = 0;

    // Exact viewport-pixel projection of the brass dispenser chute mouth so the unclipped DOM ticket
    // emerges cleanly below the slot and hands off its exact bounding rect to PaperNoteOverlay
    const projectChute = () => {
      machineGroup.updateMatrixWorld(true);
      const canvasRect = renderer.domElement.getBoundingClientRect();
      _vec3A.set(-0.34, lowerY, 0.695).applyMatrix4(machineGroup.matrixWorld).project(camera);
      _vec3B.set(0.34, lowerY, 0.695).applyMatrix4(machineGroup.matrixWorld).project(camera);
      const leftPx = canvasRect.left + ((_vec3A.x + 1) / 2) * canvasRect.width;
      const rightPx = canvasRect.left + ((_vec3B.x + 1) / 2) * canvasRect.width;
      const topL = canvasRect.top + (-(_vec3A.y - 1) / 2) * canvasRect.height;
      const topR = canvasRect.top + (-(_vec3B.y - 1) / 2) * canvasRect.height;
      return {
        chuteLeft: Math.min(leftPx, rightPx),
        chuteTop: (topL + topR) / 2,
        chuteWidth: Math.max(84, Math.abs(rightPx - leftPx)),
      };
    };

    const projectNoteRect = (): NoteScreenRect => {
      const chute = projectChute();
      const ticketW = Math.round(chute.chuteWidth * 1.04);
      const ticketH = Math.round(ticketW * 1.32);
      return {
        left: chute.chuteLeft + (chute.chuteWidth - ticketW) / 2,
        top: chute.chuteTop + 12,
        width: ticketW,
        height: ticketH,
      };
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    let disposed = false;

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const currentPhase = phaseRef.current;

      if (currentPhase !== prevPhase) {
        if (currentPhase === 'spinning') {
          window.clearTimeout(hideTicketTimer);
          spinElapsed = 0;
          revealSent = false;
          ticketMesh.visible = false;
          isResettingCamera = false;
          shouldCenterForSpin =
            camera.position.z < baseCamPos.z * 0.65 ||
            Math.hypot(camera.position.x - baseCamPos.x, camera.position.y - baseCamPos.y) > 2.2;
          if (shouldCenterForSpin) {
            hasUserRotated = false;
            setShowResetView(false);
          }
          onDispenseProgressRef.current?.({
            active: false,
            chuteLeft: 0,
            chuteTop: 0,
            chuteWidth: 0,
            progress: 0,
          });

          const m = winningMovieRef.current;
          const r1Slot = m ? getStreamingSlotIndex(m.providers) : 0;
          const r2Slot = 6;
          const r3Slot = m ? getGenreSlotIndex(m.vibe) : 5;

          const baseOffsets = [r1Slot, r2Slot, r3Slot];
          const turns = [4, 5, 6];
          for (let i = 0; i < 3; i++) {
            const curMod = ((reels[i].rotation.x % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            spinStartAngles[i] = curMod;
            spinTargetAngles[i] = turns[i] * Math.PI * 2 + (baseOffsets[i] + 0.5) * SLOT_STEP_RAD;
          }

          updateDynamicPoster(m);
        } else if (currentPhase === 'revealed') {
          window.clearTimeout(hideTicketTimer);
          hideTicketTimer = window.setTimeout(() => {
            if (!disposed && phaseRef.current === 'revealed') {
              onDispenseProgressRef.current?.({
                active: false,
                chuteLeft: 0,
                chuteTop: 0,
                chuteWidth: 0,
                progress: 0,
              });
            }
          }, 56);
        } else if (currentPhase === 'idle') {
          window.clearTimeout(hideTicketTimer);
          ticketMesh.visible = false;
          onDispenseProgressRef.current?.({
            active: false,
            chuteLeft: 0,
            chuteTop: 0,
            chuteWidth: 0,
            progress: 0,
          });
          leverPivot.rotation.x = 0;
          if (centerButtonCap) centerButtonCap.position.y = 0.044;
        }
        prevPhase = currentPhase;
      }

      if (currentPhase === 'idle') {
        controls.enabled = true;
        const swayAmp = reducedMotionRef.current || hasUserRotated || isOrbitDragging ? 0 : 0.018;
        if (swayAmp > 0) {
          machineGroup.rotation.y = Math.sin(elapsed * 0.72) * swayAmp;
        } else {
          machineGroup.rotation.y = THREE.MathUtils.damp(machineGroup.rotation.y, 0, 6, dt);
        }

        for (let i = 0; i < 5; i++) {
          heartMats[i].color.setHex(0x9e2a47);
          heartMats[i].emissive.setHex(0x000000);
          heartMats[i].emissiveIntensity = 0;
          heartHaloMats[i].opacity = 0;
        }

        const pulse = reducedMotionRef.current ? 1 : 1 + Math.sin(elapsed * 2.8) * 0.08;
        btnPulseRing.scale.setScalar(pulse);
        btnPulseMat.opacity = reducedMotionRef.current ? 0.36 : 0.24 + (Math.sin(elapsed * 2.8) + 1) * 0.14;

        // Only ease back to front view when user explicitly clicked Reset View — never auto-snap after dragging!
        if (isResettingCamera) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, baseCamPos.x, 6, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, baseCamPos.y, 6, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, baseCamPos.z, 6, dt);
          controls.target.lerp(baseLookAt, 1 - Math.exp(-6 * dt));
          if (camera.position.distanceTo(baseCamPos) < 0.02) {
            camera.position.copy(baseCamPos);
            controls.target.copy(baseLookAt);
            isResettingCamera = false;
          }
        }
        controls.update();
      } else if (currentPhase === 'spinning' || currentPhase === 'revealed') {
        controls.enabled = false;
        isOrbitDragging = false;
        const dispenseEnd = reducedMotionRef.current ? 0.14 : 3.05;
        spinElapsed = Math.min(spinElapsed + dt, dispenseEnd + 0.8);

        machineGroup.rotation.y = THREE.MathUtils.damp(machineGroup.rotation.y, 0, 10, dt);

        // Only gently center camera if user pulled the lever while facing backward/sideways; otherwise leave camera untouched!
        if (shouldCenterForSpin) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, baseCamPos.x, 4.2, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, baseCamPos.y, 4.2, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, baseCamPos.z, 4.2, dt);
          controls.target.lerp(baseLookAt, 1 - Math.exp(-4.2 * dt));
          _lookTarget.copy(controls.target);
          camera.lookAt(_lookTarget);
          camera.updateMatrixWorld();
          if (camera.position.distanceTo(baseCamPos) < 0.02) {
            camera.position.copy(baseCamPos);
            controls.target.copy(baseLookAt);
            shouldCenterForSpin = false;
          }
        } else {
          controls.update();
        }

        // 1. Lever pull & center button press
        const leverDur = reducedMotionRef.current ? 0.04 : 0.72;
        const leverT = THREE.MathUtils.clamp(spinElapsed / leverDur, 0, 1);
        const pullWave =
          leverT < 0.42
            ? Math.sin((leverT / 0.42) * (Math.PI / 2))
            : Math.cos(((leverT - 0.42) / 0.58) * (Math.PI / 2)) * Math.exp(-(leverT - 0.42) * 1.4);
        leverPivot.rotation.x = Math.max(0, pullWave) * 1.05;
        if (centerButtonCap) {
          const pressDepth = leverT < 0.35 ? Math.sin((leverT / 0.35) * Math.PI) : 0;
          centerButtonCap.position.y = 0.044 - pressDepth * 0.022;
        }
        btnPulseMat.opacity = Math.max(0, 0.36 * (1 - leverT * 2));

        // 2. 5 Marquee Hearts: sequential left-to-right chase (1->2->3->4->5) while spinning, then unison warm flash on lock
        if (!reducedMotionRef.current && spinElapsed < 2.15) {
          const activeIdx = Math.floor(spinElapsed * 7.5) % 5;
          for (let i = 0; i < 5; i++) {
            if (i === activeIdx) {
              heartMats[i].color.setHex(0xff6b8b);
              heartMats[i].emissive.setHex(0xffd166);
              heartMats[i].emissiveIntensity = 1.28;
              heartHaloMats[i].opacity = 0.88;
            } else {
              heartMats[i].color.setHex(0x9e2a47);
              heartMats[i].emissive.setHex(0x000000);
              heartMats[i].emissiveIntensity = 0;
              heartHaloMats[i].opacity = 0;
            }
          }
        } else {
          const flashWave = (Math.sin((spinElapsed - 2.15) * 14) + 1) * 0.5;
          const emissivePower = 0.62 + flashWave * 0.65;
          for (let i = 0; i < 5; i++) {
            heartMats[i].color.setHex(0xff6b8b);
            heartMats[i].emissive.setHex(0xffd166);
            heartMats[i].emissiveIntensity = emissivePower;
            heartHaloMats[i].opacity = 0.44 + flashWave * 0.42;
          }
        }

        // 3. Staggered 3 Reels spin & lock sequentially BEFORE ticket dispenses
        const lockTimes = reducedMotionRef.current ? [0.04, 0.06, 0.08] : [1.15, 1.66, 2.15];
        const reelStart = reducedMotionRef.current ? 0.01 : 0.1;
        for (let i = 0; i < 3; i++) {
          const tLock = lockTimes[i];
          if (spinElapsed < reelStart) {
            reels[i].rotation.x = spinStartAngles[i];
          } else if (spinElapsed <= tLock) {
            const p = THREE.MathUtils.clamp((spinElapsed - reelStart) / (tLock - reelStart), 0, 1);
            const ease = elasticSettle(p);
            const detentBounce = p > 0.86 ? Math.sin(((p - 0.86) / 0.14) * Math.PI) * 0.09 : 0;
            reels[i].rotation.x =
              THREE.MathUtils.lerp(spinStartAngles[i], spinTargetAngles[i], ease) + detentBounce;
          } else {
            reels[i].rotation.x = spinTargetAngles[i];
          }
        }

        // 4. ONLY AFTER all 3 reels have stopped: slide unclipped DOM ticket smoothly from chute mouth without moving machine
        const ticketStart = reducedMotionRef.current ? 0.085 : 2.22;

        if (spinElapsed >= ticketStart) {
          const tT = THREE.MathUtils.clamp(
            (spinElapsed - ticketStart) / (dispenseEnd - ticketStart),
            0,
            1,
          );
          const tEase = elasticSettle(tT);

          const chute = projectChute();
          onDispenseProgressRef.current?.({
            active: true,
            chuteLeft: chute.chuteLeft,
            chuteTop: chute.chuteTop,
            chuteWidth: chute.chuteWidth,
            progress: tEase,
          });
        }

        if (spinElapsed >= dispenseEnd && !revealSent) {
          revealSent = true;
          onRevealCompleteRef.current(projectNoteRect());
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(1, container.clientWidth || window.innerWidth);
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      const mobileNow = w < 640;
      const asp = w / h;
      const mobZ = Math.max(6.25, Math.min(6.8, 4.35 / Math.max(0.6, asp)));
      camera.aspect = asp;
      camera.updateProjectionMatrix();
      baseCamPos.set(mobileNow ? 0.14 : 0, mobileNow ? 1.4 : 1.48, mobileNow ? mobZ : 5.82);
      baseLookAt.set(mobileNow ? 0.14 : 0, mobileNow ? 1.37 : 1.445, 0);
      controls.target.copy(baseLookAt);
      controls.update();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, true);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onWebGLUnavailableRef.current();
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    return () => {
      disposed = true;
      resetCameraFnRef.current = null;
      updateDynamicPosterFnRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(hideTicketTimer);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });

      reel1Tex.dispose();
      reel2Tex.dispose();
      reel3Tex.dispose();
      labelTexs.forEach((t) => t.dispose());
      rearNameplateTex.dispose();
      dynamicPosterTex.dispose();
      ticketTex.dispose();
      shadowTex.dispose();
      heartHaloTex.dispose();
      brushedBrassTex.map.dispose();
      brushedBrassTex.bumpMap.dispose();
      enamelGrainTex.dispose();
      buttonContactShadowTex.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="relative w-full h-full select-none"
      aria-label="Máquina caça-níquel retrô de cinema 3D"
    >
      {showResetView && phase === 'idle' && (
        <button
          type="button"
          onClick={() => resetCameraFnRef.current?.()}
          className="ink-btn absolute top-2 right-2 z-20 min-h-[34px] px-3 py-1 rounded-full bg-[#FCF9F2] text-[11px] font-bold text-[#262220] inline-flex items-center gap-1.5"
          title="Voltar para a frente da máquina"
        >
          <RotateCcw className="w-3 h-3 text-[#B23554]" />
          <span>Centralizar</span>
        </button>
      )}
    </div>
  );
}
