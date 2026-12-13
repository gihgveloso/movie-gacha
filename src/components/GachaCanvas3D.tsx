import { useEffect, useRef } from 'react';
import * as THREE from 'three';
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
const REEL_RADIUS = 0.31;
const REEL_WIDTH = 0.33;
// Physical face aspect on cylinder: width / arcHeight
const REEL_FACE_ASPECT = REEL_WIDTH / (REEL_RADIUS * SLOT_STEP_RAD);

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3D = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();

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

function createInkOutlineMaterial(thickness: number, colorHex = 0x261c1f): THREE.ShaderMaterial {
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
  colorHex = 0x261c1f,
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

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 108);
  grad.addColorStop(0, 'rgba(36, 25, 28, 0.28)');
  grad.addColorStop(0.42, 'rgba(36, 25, 28, 0.14)');
  grad.addColorStop(0.75, 'rgba(36, 25, 28, 0.04)');
  grad.addColorStop(1, 'rgba(36, 25, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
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

function drawSlotBaseFrame(
  ctx: CanvasRenderingContext2D,
  slotIndex: number,
  totalSlots: number,
  w: number,
  h: number,
) {
  const slotH = h / totalSlots;
  const topY = (totalSlots - 1 - slotIndex) * slotH;

  // Deep theater charcoal surround (#221C1E) so ivory cards pop intensely
  ctx.fillStyle = '#221C1E';
  ctx.fillRect(0, topY, w, slotH);

  return {
    cx: w / 2,
    cy: topY + slotH / 2,
    slotH,
    topY,
  };
}

/**
 * Reel 1 (STREAMING): Razor-sharp, vibrant platform emblems on #FFFDF9 cards with crisp #262220 ink borders.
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
    { id: 'netflix', badge: '#CF4047', label: 'NETFLIX' },
    { id: 'prime', badge: '#17344A', label: 'prime' },
    { id: 'max', badge: '#48327D', label: 'max' },
    { id: 'disney', badge: '#234B9E', label: 'Disney+' },
    { id: 'mubi', badge: '#221F1E', label: 'MUBI' },
    { id: 'apple', badge: '#2B2624', label: 'tv+' },
    { id: 'rent', badge: '#E2B55A', label: 'ALUGUEL' },
  ];

  specs.forEach((spec, idx) => {
    const { cx, cy } = drawSlotBaseFrame(ctx, idx, SLOTS_PER_REEL, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Warm ivory card (#FFFDF9) with crisp charcoal ink border
    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(-248, -206, 496, 412, 38);
    ctx.fill();
    ctx.stroke();

    if (spec.id === 'netflix') {
      ctx.fillStyle = '#CF4047';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '900 84px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NETFLIX', 0, 2);
    } else if (spec.id === 'prime') {
      ctx.fillStyle = '#17344A';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '800 94px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('prime', 0, -24);

      ctx.strokeStyle = '#40A8CE';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(-104, 34);
      ctx.quadraticCurveTo(0, 78, 104, 32);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(86, 20);
      ctx.lineTo(112, 28);
      ctx.lineTo(96, 52);
      ctx.stroke();
    } else if (spec.id === 'max') {
      ctx.fillStyle = '#48327D';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '900 108px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('max', 0, 2);
      ctx.fillStyle = '#C9BDF0';
      ctx.beginPath();
      ctx.arc(38, 4, 11, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.id === 'disney') {
      ctx.fillStyle = '#234B9E';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.strokeStyle = '#89D7EB';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 14, 140, 1.18 * Math.PI, 1.82 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#FFFDF9';
      ctx.font = 'italic 900 84px "Fraunces", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Disney+', 0, 8);
    } else if (spec.id === 'mubi') {
      ctx.fillStyle = '#221F1E';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#E2B55A';
      const dots: Array<[number, number]> = [
        [-126, -32],
        [-94, -32],
        [-142, 0],
        [-110, 0],
        [-78, 0],
        [-126, 32],
        [-94, 32],
      ];
      for (const [dx, dy] of dots) {
        ctx.beginPath();
        ctx.arc(dx, dy, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FFFDF9';
      ctx.font = '900 76px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MUBI', 62, 2);
    } else if (spec.id === 'apple') {
      ctx.fillStyle = '#2B2624';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#FFFDF9';
      ctx.font = '800 94px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('tv+', 22, 2);
      ctx.fillStyle = '#E2B55A';
      ctx.beginPath();
      ctx.arc(-80, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#262220';
      ctx.beginPath();
      ctx.moveTo(-88, -15);
      ctx.lineTo(-64, 0);
      ctx.lineTo(-88, 15);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = '#E2B55A';
      ctx.beginPath();
      ctx.roundRect(-212, -138, 424, 276, 28);
      ctx.fill();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.fillStyle = '#262220';
      ctx.font = '900 70px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ALUGUEL', 0, 2);
    }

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
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(-176, -206, 352, 412, 26);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = opts.artColor;
  ctx.strokeStyle = '#262220';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(-150, -182, 300, 236, 16);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -64);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#262220';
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

  ctx.fillStyle = '#262220';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (line2) {
    ctx.font = 'italic 900 32px "Fraunces", Georgia, serif';
    ctx.fillText(line1, 0, 92, 280);
    ctx.fillText(line2.slice(0, 15), 0, 128, 280);
  } else {
    ctx.font = 'italic 900 36px "Fraunces", Georgia, serif';
    ctx.fillText(line1, 0, 108, 280);
  }

  ctx.fillStyle = '#8D3652';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(opts.subtitle, 0, 170, 280);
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
    { title: 'Parasita', subtitle: '2019 · Suspense', artColor: '#44636E', accentColor: '#E2B55A', kind: 'thriller' as const },
    { title: 'Kiki Entregas', subtitle: '1989 · Conforto', artColor: '#D96B8C', accentColor: '#E2B55A', kind: 'cozy' as const },
    { title: 'A Chegada', subtitle: '2016 · Sci-Fi', artColor: '#7C568D', accentColor: '#F3CBD7', kind: 'mind-bending' as const },
    { title: 'Vidas Passadas', subtitle: '2023 · Emoção', artColor: '#8D3652', accentColor: '#F3CBD7', kind: 'tearjerker' as const },
    { title: 'Mad Max', subtitle: '2015 · Ação', artColor: '#CF6E42', accentColor: '#E2B55A', kind: 'adrenaline' as const },
    { title: 'Central Brasil', subtitle: '1998 · Clássico', artColor: '#467B5A', accentColor: '#E2B55A', kind: 'classic' as const },
    { title: 'Sessão Gacha', subtitle: 'Clube do Cinema', artColor: '#D96B8C', accentColor: '#E2B55A', kind: 'classic' as const },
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
 * Reel 3 (VIBE): Warm ivory (#FFFDF9) card with crisp #262220 border and calm vintage genre token.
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
    { label: 'COZY', badgeFill: '#E2B55A', kind: 'cozy' },
    { label: 'SUSPENSE', badgeFill: '#44636E', kind: 'thriller' },
    { label: 'SCI-FI', badgeFill: '#7C568D', kind: 'mind-bending' },
    { label: 'EMOÇÃO', badgeFill: '#D96B8C', kind: 'tearjerker' },
    { label: 'AÇÃO', badgeFill: '#CF6E42', kind: 'adrenaline' },
    { label: 'SURPRESA', badgeFill: '#E2B55A', kind: 'surprise' },
    { label: 'CLÁSSICO', badgeFill: '#467B5A', kind: 'classic' },
  ];

  genres.forEach((g, idx) => {
    const { cx, cy } = drawSlotBaseFrame(ctx, idx, SLOTS_PER_REEL, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Warm ivory card (#FFFDF9) + crisp #262220 border
    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(-248, -206, 496, 412, 38);
    ctx.fill();
    ctx.stroke();

    // High-contrast circular token medallion
    ctx.fillStyle = g.badgeFill;
    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, -34, 128, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 7.5;

    if (g.kind === 'cozy') {
      // Striped popcorn bucket + teacup accent
      ctx.fillStyle = '#FFFDF9';
      for (const [px, py, pr] of [
        [-28, -58, 21],
        [0, -70, 24],
        [28, -58, 21],
        [-13, -48, 17],
        [15, -48, 17],
      ]) {
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.moveTo(-46, -42);
      ctx.lineTo(46, -42);
      ctx.lineTo(35, 36);
      ctx.lineTo(-35, 36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#E8527A';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(-22, -35);
      ctx.lineTo(-16, 30);
      ctx.moveTo(0, -35);
      ctx.lineTo(0, 30);
      ctx.moveTo(22, -35);
      ctx.lineTo(16, 30);
      ctx.stroke();

      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-46, -42);
      ctx.lineTo(46, -42);
      ctx.lineTo(35, 36);
      ctx.lineTo(-35, 36);
      ctx.closePath();
      ctx.stroke();
    } else if (g.kind === 'thriller') {
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(26, -6);
      ctx.lineTo(68, 38);
      ctx.stroke();

      ctx.lineWidth = 8;
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.arc(-14, -42, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F0B839';
      ctx.beginPath();
      ctx.arc(-14, -42, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#262220';
      ctx.beginPath();
      ctx.arc(-14, -42, 9, 0, Math.PI * 2);
      ctx.fill();
    } else if (g.kind === 'mind-bending') {
      ctx.fillStyle = '#F6C5D3';
      ctx.beginPath();
      ctx.arc(0, -34, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFFDF9';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(0, -34, 90, 24, -0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#262220';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, -34, 18, 0, Math.PI * 1.6);
      ctx.stroke();
    } else if (g.kind === 'tearjerker') {
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.moveTo(-54, -82);
      ctx.lineTo(54, -82);
      ctx.lineTo(48, -18);
      ctx.quadraticCurveTo(0, 32, -48, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-20, -48, 9, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(20, -48, 9, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -10, 16, Math.PI * 1.15, Math.PI * 1.85, false);
      ctx.stroke();

      ctx.fillStyle = '#7BD3EA';
      ctx.beginPath();
      ctx.moveTo(26, -32);
      ctx.quadraticCurveTo(42, -12, 26, -2);
      ctx.quadraticCurveTo(10, -12, 26, -32);
      ctx.fill();
      ctx.stroke();
    } else if (g.kind === 'adrenaline') {
      ctx.fillStyle = '#F0B839';
      ctx.beginPath();
      ctx.moveTo(20, -98);
      ctx.lineTo(-42, -20);
      ctx.lineTo(6, -20);
      ctx.lineTo(-18, 42);
      ctx.lineTo(48, -40);
      ctx.lineTo(2, -40);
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
        const py = -34 + Math.sin(ang) * rad;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#262220';
    ctx.font = '800 38px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(g.label, 0, 144);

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
 * Dynamic 1024x1024 Poster Canvas on Slot 6 of Reel 2 over deep charcoal (#1F1A1C) with crisp #FFFDF9 border.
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

  ctx.fillStyle = '#221C1E';
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1 / REEL_FACE_ASPECT, 1);

  if (loadedImage && loadedImage.naturalWidth > 0) {
    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.roundRect(-340, -432, 680, 864, 34);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-310, -404, 620, 808, 22);
    ctx.clip();

    const imgRatio = loadedImage.naturalWidth / loadedImage.naturalHeight;
    const boxW = 620;
    const boxH = 808;
    const boxRatio = boxW / boxH;
    let drawW = boxW;
    let drawH = boxH;
    let drawX = -310;
    let drawY = -404;
    if (imgRatio > boxRatio) {
      drawW = boxH * imgRatio;
      drawX = -310 - (drawW - boxW) / 2;
    } else {
      drawH = boxW / imgRatio;
      drawY = -404 - (drawH - boxH) / 2;
    }
    ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);
    ctx.restore();

    ctx.strokeStyle = '#262220';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(-310, -404, 620, 808, 22);
    ctx.stroke();
  } else {
    ctx.scale(1.96, 1.96);
    drawVintageMiniPoster(ctx, {
      title: movie?.title ?? 'Viva: A Vida é uma Festa',
      subtitle: `${movie?.year ?? 2017} · ${meta.shortLabel}`,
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
      accentColor: '#E2B55A',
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
  ctx.fillStyle = '#F2CA70';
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
      accentColor: '#E2B55A',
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
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebGLUnavailableRef.current();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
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
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 40);
    const baseCamPos = new THREE.Vector3(0, isMobile ? 1.54 : 1.50, isMobile ? 6.85 : 5.55);
    const baseLookAt = new THREE.Vector3(0, 1.44, 0);
    camera.position.copy(baseCamPos);
    camera.lookAt(baseLookAt);

    const hemiLight = new THREE.HemisphereLight(0xfffaf3, 0xd8c3bd, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff3e6, 1.42);
    keyLight.position.set(3.2, 5.8, 5.4);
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

    const rimLight = new THREE.DirectionalLight(0xffdae6, 0.62);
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

    // Cohesive Warm Retro Cherry-Blush & Cream Palette:
    // Outer Cabinet & Plinth Base (#C94A6E), Warm Almond Cream Faceplate (#F6EFE4),
    // Marquee Backing (#EDE3D2), Blush-Rose Belly Panel (#E67A9A),
    // Cocoa-Plum Deck (#592334), Warm Antique Brushed Gold (#D4A459)
    const cabinetBurgundyMat = new THREE.MeshPhysicalMaterial({
      color: 0xc94a6e,
      roughness: 0.44,
      metalness: 0.03,
      clearcoat: 0.12,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.22,
    });

    const faceplateCreamMat = new THREE.MeshStandardMaterial({
      color: 0xf6efe4,
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 0.12,
    });

    const marqueeParchmentMat = new THREE.MeshStandardMaterial({
      color: 0xede3d2,
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 0.1,
    });

    const dustyRoseBellyMat = new THREE.MeshPhysicalMaterial({
      color: 0xe67a9a,
      roughness: 0.44,
      metalness: 0.02,
      clearcoat: 0.12,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.2,
    });

    const espressoDeckMat = new THREE.MeshStandardMaterial({
      color: 0x592334,
      roughness: 0.5,
      metalness: 0.04,
      envMapIntensity: 0.18,
    });

    const antiqueBrassMat = new THREE.MeshStandardMaterial({
      color: 0xd4a459,
      roughness: 0.42,
      metalness: 0.48,
      envMapIntensity: 0.34,
    });

    const theaterCharcoalMat = new THREE.MeshStandardMaterial({
      color: 0x221c1e,
      roughness: 0.85,
      metalness: 0.02,
      envMapIntensity: 0.05,
    });

    const bezelCharcoalMat = new THREE.MeshStandardMaterial({
      color: 0x261c1f,
      roughness: 0.56,
      metalness: 0.04,
    });

    const dropShadowCharcoalMat = new THREE.MeshBasicMaterial({
      color: 0x261c1f,
      transparent: true,
      opacity: 0.34,
    });

    // Zero environmental wash-out on reels!
    const reel1Mat = new THREE.MeshStandardMaterial({
      map: reel1Tex,
      roughness: 0.86,
      metalness: 0,
      envMapIntensity: 0.06,
    });
    const reel2Mat = new THREE.MeshStandardMaterial({
      map: reel2Tex,
      roughness: 0.86,
      metalness: 0,
      envMapIntensity: 0.06,
    });
    const reel3Mat = new THREE.MeshStandardMaterial({
      map: reel3Tex,
      roughness: 0.86,
      metalness: 0,
      envMapIntensity: 0.06,
    });
    const dynamicPosterMat = new THREE.MeshStandardMaterial({
      map: dynamicPosterTex,
      roughness: 0.86,
      metalness: 0,
      envMapIntensity: 0.06,
    });

    const machineGroup = new THREE.Group();
    machineGroup.scale.set(1, 1, 1);
    scene.add(machineGroup);

    // 1. Stepped Plinth Base (#7A243E Vintage Burgundy)
    const plinthGeo = new RoundedBoxGeometry(1.88, 0.14, 1.22, 4, 0.042);
    const plinthMesh = new THREE.Mesh(plinthGeo, cabinetBurgundyMat);
    plinthMesh.position.set(0, 0.07, 0.04);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    attachInkOutline(plinthMesh, 0.018);
    machineGroup.add(plinthMesh);

    // 2. Slimmer, Taller Classic Upright Cabinet Arch (#7A243E)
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
    attachInkOutline(cabinetMesh, 0.018, true);
    machineGroup.add(cabinetMesh);

    // Warm Cream Ivory Upper Front Faceplate (#F7F0E4) inside arch + framing the dark reel window
    const upperFaceShape = createArchedCabinetShape(1.5, 0.98, 0.75);
    const upperFaceGeo = new THREE.ExtrudeGeometry(upperFaceShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
      curveSegments: 36,
    });
    upperFaceGeo.translate(0, 1.06, 0.545);
    const upperFaceMesh = new THREE.Mesh(upperFaceGeo, faceplateCreamMat);
    upperFaceMesh.receiveShadow = true;
    attachInkOutline(upperFaceMesh, 0.013, true);
    machineGroup.add(upperFaceMesh);

    // Lower Belly Panel: Dusty Rose (#D9587E) framed by Matte Antique Brass (#C8984C)
    const bellyFrameGeo = new RoundedBoxGeometry(1.54, 0.86, 0.055, 4, 0.024);
    const bellyFrame = new THREE.Mesh(bellyFrameGeo, antiqueBrassMat);
    bellyFrame.position.set(0, 0.56, 0.56);
    bellyFrame.castShadow = true;
    attachInkOutline(bellyFrame, 0.014);
    machineGroup.add(bellyFrame);

    const bellyPanelGeo = new RoundedBoxGeometry(1.44, 0.76, 0.062, 4, 0.018);
    const bellyPanel = new THREE.Mesh(bellyPanelGeo, dustyRoseBellyMat);
    bellyPanel.position.set(0, 0.56, 0.568);
    bellyPanel.receiveShadow = true;
    attachInkOutline(bellyPanel, 0.012);
    machineGroup.add(bellyPanel);

    // Matte Antique Brass Arch Trim, Vertical Side Rails & Chord Bar
    const archTrimGeo = new THREE.TorusGeometry(0.79, 0.042, 16, 48, Math.PI);
    const archTrim = new THREE.Mesh(archTrimGeo, antiqueBrassMat);
    archTrim.position.set(0, 2.04, 0.575);
    archTrim.castShadow = true;
    attachInkOutline(archTrim, 0.014);
    machineGroup.add(archTrim);

    const sideRailGeo = new RoundedBoxGeometry(0.084, 1.92, 0.1, 4, 0.022);
    for (const rx of [-0.79, 0.79]) {
      const rail = new THREE.Mesh(sideRailGeo, antiqueBrassMat);
      rail.position.set(rx, 1.08, 0.575);
      rail.castShadow = true;
      attachInkOutline(rail, 0.014);
      machineGroup.add(rail);
    }

    const chordBarGeo = new RoundedBoxGeometry(1.62, 0.064, 0.082, 4, 0.02);
    const chordBar = new THREE.Mesh(chordBarGeo, antiqueBrassMat);
    chordBar.position.set(0, 2.08, 0.582);
    chordBar.castShadow = true;
    attachInkOutline(chordBar, 0.013);
    machineGroup.add(chordBar);

    // 3. Recessed Pill Marquee + Top 5 Vibrant Ruby-Coral Hearts (#E63962) w/ Crisp #24191C Outlines
    const marqueeOuterShape = createPillShape(1.18, 0.25);
    const marqueeOuterGeo = new THREE.ExtrudeGeometry(marqueeOuterShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 4,
      curveSegments: 24,
    });
    const marqueeOuter = new THREE.Mesh(marqueeOuterGeo, antiqueBrassMat);
    marqueeOuter.position.set(0, 2.38, 0.585);
    marqueeOuter.castShadow = true;
    attachInkOutline(marqueeOuter, 0.013, true);
    machineGroup.add(marqueeOuter);

    const marqueeInnerShape = createPillShape(1.09, 0.175);
    const marqueeInnerGeo = new THREE.ExtrudeGeometry(marqueeInnerShape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 3,
      curveSegments: 24,
    });
    const marqueeInner = new THREE.Mesh(marqueeInnerGeo, marqueeParchmentMat);
    marqueeInner.position.set(0, 2.38, 0.614);
    marqueeInner.receiveShadow = true;
    attachInkOutline(marqueeInner, 0.011, true, 0x261c1f);
    machineGroup.add(marqueeInner);

    const heartShape = createHeartShape(0.05);
    const heartGeo = new THREE.ExtrudeGeometry(heartShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.006,
      bevelSegments: 3,
    });
    const heartShadowGeo = new THREE.ShapeGeometry(heartShape);
    const heartShineGeo = new THREE.SphereGeometry(0.013, 12, 10);
    const heartShineMat = new THREE.MeshBasicMaterial({ color: 0xfff9f2 });

    const heartMats: THREE.MeshPhysicalMaterial[] = [];
    for (let i = 0; i < 5; i++) {
      const xOff = (i - 2) * 0.19;

      const heartShadow = new THREE.Mesh(heartShadowGeo, dropShadowCharcoalMat);
      heartShadow.position.set(xOff + 0.013, 2.38 - 0.014, 0.654);
      machineGroup.add(heartShadow);

      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xe84870,
        emissive: 0xd93560,
        emissiveIntensity: 0.04,
        roughness: 0.34,
        metalness: 0.02,
        clearcoat: 0.36,
        clearcoatRoughness: 0.24,
        envMapIntensity: 0.22,
      });
      const heart = new THREE.Mesh(heartGeo, mat);
      heart.position.set(xOff, 2.38, 0.659);
      heart.castShadow = true;
      attachInkOutline(heart, 0.017, true, 0x261c1f);

      const shine = new THREE.Mesh(heartShineGeo, heartShineMat);
      shine.scale.set(1.12, 0.7, 0.36);
      shine.position.set(-0.022, 0.023, 0.029);
      shine.rotation.z = 0.42;
      heart.add(shine);

      heartMats.push(mat);
      machineGroup.add(heart);
    }

    // 4. Deep Theater Charcoal Reel Window (#221C1E) framed by Brass (#C8984C) on Cream Faceplate (#F7F0E4)
    const winBrassGeo = new RoundedBoxGeometry(1.34, 0.74, 0.09, 4, 0.03);
    const winBrass = new THREE.Mesh(winBrassGeo, antiqueBrassMat);
    winBrass.position.set(0, 1.62, 0.575);
    winBrass.castShadow = true;
    attachInkOutline(winBrass, 0.015);
    machineGroup.add(winBrass);

    const winBezelGeo = new RoundedBoxGeometry(1.24, 0.64, 0.09, 3, 0.022);
    const winBezel = new THREE.Mesh(winBezelGeo, theaterCharcoalMat);
    winBezel.position.set(0, 1.62, 0.59);
    machineGroup.add(winBezel);

    const winCavityGeo = new THREE.BoxGeometry(1.18, 0.58, 0.36);
    const winCavity = new THREE.Mesh(winCavityGeo, theaterCharcoalMat);
    winCavity.position.set(0, 1.62, 0.42);
    machineGroup.add(winCavity);

    const reelGeo = createReelCylinderGeometry(REEL_RADIUS, REEL_WIDTH, 70);
    const reelMaterials = [reel1Mat, reel2Mat, reel3Mat];
    const reelXs = [-0.375, 0, 0.375];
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
      reel.position.set(reelXs[i], 1.62, 0.355);
      reel.rotation.x = startAngles[i];
      reel.castShadow = false;
      reel.receiveShadow = false;
      reels.push(reel);
      machineGroup.add(reel);
    }

    const slot6ThetaStart = 6 * SLOT_STEP_RAD;
    const posterPatchGeo = new THREE.CylinderGeometry(
      REEL_RADIUS + 0.003,
      REEL_RADIUS + 0.003,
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

    // Matte Antique Brass Divider Rails between the 3 reels
    const divGeo = new RoundedBoxGeometry(0.026, 0.6, 0.13, 2, 0.009);
    for (const dx of [-0.188, 0.188]) {
      const div = new THREE.Mesh(divGeo, antiqueBrassMat);
      div.position.set(dx, 1.62, 0.615);
      attachInkOutline(div, 0.009);
      machineGroup.add(div);
    }

    // 5. Dark Espresso/Burgundy Control Deck (#4A1828) + High-Contrast Marigold/Pink/Sage Buttons
    const deckGroup = new THREE.Group();
    deckGroup.position.set(0, 1.0, 0.66);
    machineGroup.add(deckGroup);

    const deckSlabGeo = new RoundedBoxGeometry(1.56, 0.21, 0.4, 4, 0.032);
    const deckSlab = new THREE.Mesh(deckSlabGeo, espressoDeckMat);
    deckSlab.rotation.x = 0.28;
    deckSlab.castShadow = true;
    deckSlab.receiveShadow = true;
    attachInkOutline(deckSlab, 0.015);
    deckGroup.add(deckSlab);

    const deckTrimGeo = new RoundedBoxGeometry(1.58, 0.052, 0.42, 3, 0.018);
    const deckTrim = new THREE.Mesh(deckTrimGeo, antiqueBrassMat);
    deckTrim.position.set(0, -0.09, 0.02);
    deckTrim.rotation.x = 0.28;
    attachInkOutline(deckTrim, 0.012);
    deckGroup.add(deckTrim);

    const plateRimGeo = new RoundedBoxGeometry(1.24, 0.032, 0.28, 3, 0.014);
    const plateRim = new THREE.Mesh(plateRimGeo, antiqueBrassMat);
    plateRim.position.set(0, 0.106, 0.018);
    plateRim.rotation.x = 0.28;
    attachInkOutline(plateRim, 0.01);
    deckGroup.add(plateRim);

    const plateTrayGeo = new RoundedBoxGeometry(1.18, 0.028, 0.23, 3, 0.012);
    const plateTray = new THREE.Mesh(plateTrayGeo, espressoDeckMat);
    plateTray.position.set(0, 0.116, 0.016);
    plateTray.rotation.x = 0.28;
    plateTray.receiveShadow = true;
    deckGroup.add(plateTray);

    const rivetGeo = new THREE.SphereGeometry(0.013, 12, 10);
    for (const [rx, rz] of [
      [-0.53, -0.088],
      [0.53, -0.088],
      [-0.53, 0.088],
      [0.53, 0.088],
    ]) {
      const rivet = new THREE.Mesh(rivetGeo, antiqueBrassMat);
      rivet.position.set(rx, 0.132 + Math.sin(-0.28) * rz, 0.016 + Math.cos(0.28) * rz);
      deckGroup.add(rivet);
    }

    const btnBaseShadowGeo = new THREE.CylinderGeometry(0.15, 0.158, 0.012, 28);
    const btnCollarGeo = new THREE.CylinderGeometry(0.134, 0.144, 0.042, 28);
    const btnStepGeo = new THREE.CylinderGeometry(0.11, 0.118, 0.036, 28);
    const btnCapGeo = new THREE.CylinderGeometry(0.098, 0.11, 0.044, 28);
    const btnConfigs: Array<{ x: number; color: number; isHero: boolean }> = [
      { x: -0.34, color: 0xebb446, isHero: false }, // Marigold Yellow (#EBB446)
      { x: 0, color: 0xf0658e, isHero: true }, // Bubblegum Pink (#F0658E)
      { x: 0.34, color: 0x528564, isHero: false }, // Sage Green (#528564)
    ];

    let centerButtonCap: THREE.Group | null = null;
    for (const cfg of btnConfigs) {
      const btnHolder = new THREE.Group();
      btnHolder.position.set(cfg.x, 0.138, 0.014);
      btnHolder.rotation.x = 0.28;
      deckGroup.add(btnHolder);

      const baseShadow = new THREE.Mesh(btnBaseShadowGeo, bezelCharcoalMat);
      baseShadow.position.y = -0.015;
      btnHolder.add(baseShadow);

      const collar = new THREE.Mesh(btnCollarGeo, bezelCharcoalMat);
      collar.castShadow = true;
      btnHolder.add(collar);

      const capMat = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: 0.34,
        metalness: 0.03,
        clearcoat: 0.42,
        clearcoatRoughness: 0.22,
        envMapIntensity: 0.28,
      });

      const capAssembly = new THREE.Group();
      capAssembly.position.y = 0.04;
      const stepMesh = new THREE.Mesh(btnStepGeo, capMat);
      stepMesh.castShadow = true;
      const topMesh = new THREE.Mesh(btnCapGeo, capMat);
      topMesh.position.y = 0.03;
      topMesh.castShadow = true;
      attachInkOutline(topMesh, 0.012, false, 0x261c1f);
      capAssembly.add(stepMesh, topMesh);
      btnHolder.add(capAssembly);

      if (cfg.isHero) centerButtonCap = capAssembly;
    }

    const btnPulseGeo = new THREE.RingGeometry(0.15, 0.18, 36);
    const btnPulseMat = new THREE.MeshBasicMaterial({
      color: 0xebb446,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const btnPulseRing = new THREE.Mesh(btnPulseGeo, btnPulseMat);
    btnPulseRing.rotation.x = -Math.PI / 2 + 0.28;
    btnPulseRing.position.set(0, 0.158, 0.018);
    deckGroup.add(btnPulseRing);

    const btnHitGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.3, 16);
    const hitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const btnHitProxy = new THREE.Mesh(btnHitGeo, hitProxyMat);
    btnHitProxy.position.set(0, 0.15, 0.025);
    btnHitProxy.rotation.x = 0.28;
    btnHitProxy.layers.set(1);
    deckGroup.add(btnHitProxy);

    // 6. Centered Lower Antique Brass Dispenser Slot on the Dusty Rose Belly Panel
    const lowerY = 0.46;
    const slotFrameGeo = new RoundedBoxGeometry(0.82, 0.22, 0.085, 4, 0.028);
    const slotFrame = new THREE.Mesh(slotFrameGeo, antiqueBrassMat);
    slotFrame.position.set(0, lowerY, 0.6);
    slotFrame.castShadow = true;
    attachInkOutline(slotFrame, 0.014);
    machineGroup.add(slotFrame);

    const slotMouthGeo = new RoundedBoxGeometry(0.68, 0.115, 0.16, 3, 0.015);
    const slotMouth = new THREE.Mesh(slotMouthGeo, theaterCharcoalMat);
    slotMouth.position.set(0, lowerY, 0.59);
    machineGroup.add(slotMouth);

    // 7. Matte Antique Brass Pull Lever + Soft Matte/Satin Cherry-Red Ball (#B8294B, zero plastic glare!)
    const leverHubGroup = new THREE.Group();
    leverHubGroup.position.set(0.91, 1.12, 0.08);
    machineGroup.add(leverHubGroup);

    const hubCapGeo = new THREE.CylinderGeometry(0.155, 0.185, 0.14, 24);
    const hubCap = new THREE.Mesh(hubCapGeo, antiqueBrassMat);
    hubCap.rotation.z = Math.PI / 2;
    hubCap.castShadow = true;
    attachInkOutline(hubCap, 0.013);
    leverHubGroup.add(hubCap);

    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.08, 0, 0);
    leverHubGroup.add(leverPivot);

    const elbowGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.2, 16);
    const elbow = new THREE.Mesh(elbowGeo, antiqueBrassMat);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.x = 0.08;
    elbow.castShadow = true;
    attachInkOutline(elbow, 0.011);
    leverPivot.add(elbow);

    const armShaftGeo = new THREE.CylinderGeometry(0.035, 0.046, 0.9, 18);
    const armShaft = new THREE.Mesh(armShaftGeo, antiqueBrassMat);
    armShaft.position.set(0.17, 0.45, 0);
    armShaft.castShadow = true;
    attachInkOutline(armShaft, 0.011);
    leverPivot.add(armShaft);

    const leverBallGeo = new THREE.SphereGeometry(0.185, 32, 24);
    const leverBallMat = new THREE.MeshStandardMaterial({
      color: 0xb8294b,
      roughness: 0.68,
      metalness: 0.05,
      envMapIntensity: 0.18,
    });
    const leverBall = new THREE.Mesh(leverBallGeo, leverBallMat);
    leverBall.position.set(0.17, 0.92, 0);
    leverBall.castShadow = true;
    attachInkOutline(leverBall, 0.015, false, 0x261c1f);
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

    const handlePointerMove = (e: PointerEvent) => {
      if (phaseRef.current !== 'idle') {
        renderer.domElement.style.cursor = 'default';
        return;
      }
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveProxies, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'default';
    };

    const handleClick = (e: MouseEvent) => {
      if (phaseRef.current !== 'idle') return;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveProxies, false);
      if (hits.length > 0) {
        onDialTapRef.current();
      }
    };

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
      _vec3A.set(-0.34, lowerY, 0.635).applyMatrix4(machineGroup.matrixWorld).project(camera);
      _vec3B.set(0.34, lowerY, 0.635).applyMatrix4(machineGroup.matrixWorld).project(camera);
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
          if (centerButtonCap) centerButtonCap.position.y = 0.042;
        }
        prevPhase = currentPhase;
      }

      if (currentPhase === 'idle') {
        const swayAmp = reducedMotionRef.current ? 0 : 0.025;
        machineGroup.rotation.y = Math.sin(elapsed * 0.72) * swayAmp;

        for (let i = 0; i < 5; i++) {
          const wave = reducedMotionRef.current ? 0.05 : 0.02 + (Math.sin(elapsed * 2.2 - i * 0.6) + 1) * 0.03;
          heartMats[i].emissiveIntensity = wave;
        }

        const pulse = reducedMotionRef.current ? 1 : 1 + Math.sin(elapsed * 2.8) * 0.08;
        btnPulseRing.scale.setScalar(pulse);
        btnPulseMat.opacity = reducedMotionRef.current ? 0.36 : 0.24 + (Math.sin(elapsed * 2.8) + 1) * 0.14;

        camera.position.x = THREE.MathUtils.damp(camera.position.x, baseCamPos.x, 4, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, baseCamPos.y, 4, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, baseCamPos.z, 4, dt);
        _lookTarget.copy(baseLookAt);
        camera.lookAt(_lookTarget);
      } else if (currentPhase === 'spinning' || currentPhase === 'revealed') {
        const dispenseEnd = reducedMotionRef.current ? 0.14 : 3.05;
        spinElapsed = Math.min(spinElapsed + dt, dispenseEnd + 0.8);

        machineGroup.rotation.y = THREE.MathUtils.damp(machineGroup.rotation.y, 0, 8, dt);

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
          centerButtonCap.position.y = 0.042 - pressDepth * 0.028;
        }
        btnPulseMat.opacity = Math.max(0, 0.36 * (1 - leverT * 2));

        // 2. 5 Marquee Hearts chase cleanly while reels spin
        if (!reducedMotionRef.current && spinElapsed < 2.2) {
          const activeIdx = Math.floor(spinElapsed * 9) % 5;
          for (let i = 0; i < 5; i++) {
            heartMats[i].emissiveIntensity = i === activeIdx ? 1.55 : 0.04;
          }
        } else {
          const flash = 0.55 + Math.sin(elapsed * 12) * 0.25;
          for (let i = 0; i < 5; i++) {
            heartMats[i].emissiveIntensity = flash;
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

        // 4. ONLY AFTER all 3 reels have stopped: glide camera & drive unclipped DOM ticket from chute mouth
        const cw = container.clientWidth || window.innerWidth;
        const mobileNow = cw < 640;
        const ticketStart = reducedMotionRef.current ? 0.085 : 2.22;

        if (spinElapsed >= ticketStart) {
          const tT = THREE.MathUtils.clamp(
            (spinElapsed - ticketStart) / (dispenseEnd - ticketStart),
            0,
            1,
          );
          const tEase = elasticSettle(tT);

          // Continuous smooth camera glide forward toward the lower chute
          _camGoal.set(0, 1.48, mobileNow ? 5.85 : 4.75);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 3.6, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 3.6, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 3.6, dt);
          _lookTarget.set(
            0,
            THREE.MathUtils.lerp(baseLookAt.y, 1.18, tEase),
            THREE.MathUtils.lerp(0, 0.72, tEase),
          );
          camera.lookAt(_lookTarget);
          camera.updateMatrixWorld();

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
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      baseCamPos.set(0, mobileNow ? 1.54 : 1.50, mobileNow ? 6.85 : 5.55);
      baseLookAt.set(0, 1.44, 0);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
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
      updateDynamicPosterFnRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(hideTicketTimer);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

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
      dynamicPosterTex.dispose();
      ticketTex.dispose();
      shadowTex.dispose();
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
      className="absolute inset-0 w-full h-full select-none"
      aria-label="Máquina caça-níquel retrô de cinema 3D"
    />
  );
}
