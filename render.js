'use strict';

const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ORN_DIR = path.join(DATA_DIR, 'ornaments');

const CX = 450;
const W = 900;
const H = 1350;

/* ---------- Р“РµРѕРјРµС‚СЂРёСЏ С‘Р»РєРё (РѕР±С‰Р°СЏ СЃ РєР»РёРµРЅС‚РѕРј) ---------- */

/** РўРѕС‡РєРё РЅР° РІРµС‚РєР°С… СЂРµР°Р»СЊРЅРѕР№ С‘Р»РєРё 900Г—1350. */
const SLOTS = [
  [450, 250], [380, 300], [520, 300],
  [330, 395], [450, 380], [575, 395],
  [300, 490], [400, 475], [510, 478], [615, 492],
  [275, 570], [380, 565], [470, 590], [560, 568], [645, 575],
  [255, 650], [355, 645], [455, 668], [555, 648], [680, 655],
  [235, 730], [340, 725], [450, 748], [560, 728], [655, 732],
  [215, 810], [325, 805], [440, 828], [550, 808], [685, 812],
  [195, 890], [305, 885], [425, 908], [540, 888], [665, 892]
];

function slotFor(index) {
  return SLOTS[index % SLOTS.length];
}

function slotScale(y) {
  const t = Math.max(0, Math.min(1, (y - 250) / 660));
  return 0.66 + t * 0.30;
}

/** РљСЌС€ data-URI СЂРµР°Р»РёСЃС‚РёС‡РЅРѕР№ С‘Р»РєРё. */
let treeDataUri = null;
function getTreeDataUri() {
  if (treeDataUri) return treeDataUri;

  // В Bothost файлы из корня репозитория копируются прямо в /app.
  // Сначала проверяем старый путь, затем реальное расположение PNG и WebP.
  const candidates = [
    path.join(__dirname, 'public', 'tree-render.png'),
    path.join(__dirname, 'tree-render.png'),
    path.join(__dirname, 'tree-web.webp')
  ];
  const imagePath = candidates.find((candidate) => fs.existsSync(candidate));
  if (!imagePath) {
    console.error('[render] файл фоновой ёлки не найден:', candidates);
    return null;
  }

  const mime = path.extname(imagePath).toLowerCase() === '.webp' ? 'image/webp' : 'image/png';
  treeDataUri = `data:${mime};base64,${fs.readFileSync(imagePath).toString('base64')}`;
  return treeDataUri;
}

/** Р“РёСЂР»СЏРЅРґР°: С‚РѕС‡РєРё РїРѕ РїСЂРѕС„РёР»СЋ СЃРёР»СѓСЌС‚Р° (С‚Рµ Р¶Рµ, С‡С‚Рѕ РЅР° РєР»РёРµРЅС‚Рµ). */
const GARLAND_ROWS = [
  [250, 340, 565], [330, 300, 600], [410, 250, 640],
  [490, 215, 700], [570, 180, 745], [650, 150, 775],
  [730, 120, 800], [810, 100, 830], [890, 75, 845]
];

function garlandSvg() {
  const colors = ['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#5AC8FA', '#AF52DE', '#FF2D55'];
  let out = '';
  let i = 0;
  for (const [y, l, r] of GARLAND_ROWS) {
    for (let k = 0; k < 6; k++) {
      const f = (k + 0.5) / 6;
      const x = l + (r - l) * f;
      const yy = y + Math.sin(f * Math.PI * 2) * 12;
      const c = colors[i % colors.length];
      out += `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="9" fill="${c}" opacity="0.22"/>`;
      out += `<circle cx="${x.toFixed(1)}" cy="${yy.toFixed(1)}" r="4.4" fill="${c}"/>`;
      i++;
    }
  }
  return out;
}

/* ---------- SVG-СЂРµРЅРґРµСЂ ---------- */

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function displayName(row) {
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim();
  return name || (row.username ? `@${row.username}` : 'Гость');
}

function toDataUri(absPath) {
  try {
    const buf = fs.readFileSync(absPath);
    const ext = path.extname(absPath).slice(1).toLowerCase() || 'png';
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function buildTreeSvg(ornaments, { title = 'Наша ёлка', subtitle = '' } = {}) {
  /* в”Ђв”Ђ С‘Р»РєР° в”Ђв”Ђ */
  const treeUri = getTreeDataUri();
  const treeImg = treeUri
    ? `<image href="${treeUri}" xlink:href="${treeUri}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet" />`
    : '';

  const garland = '';

  /* в”Ђв”Ђ СѓРєСЂР°С€РµРЅРёСЏ в”Ђв”Ђ */
  let ornSvg = '';
  ornaments.forEach((o, i) => {
    const slot = slotFor(o.slot ?? i);
    const [sx, sy] = slot;
    const scale = slotScale(sy) * (o.size ?? 1);
    const R = 40 * scale;
    const imgName = String(o.image_url).replace(/^\/media\//, '');
    const imgPath = path.join(ORN_DIR, path.basename(imgName));
    const uri = toDataUri(imgPath);
    const name = displayName(o);
    const rot = o.rotation ?? 0;
    const cid = `oc${o.id ?? i}`;

    ornSvg += `
      <g transform="translate(${sx},${sy}) rotate(${rot.toFixed(1)})">
        <clipPath id="${cid}"><circle cx="0" cy="0" r="${R.toFixed(1)}" /></clipPath>
        <ellipse cx="0" cy="${(R * 0.9).toFixed(1)}" rx="${(R * 0.7).toFixed(1)}" ry="${(R * 0.18).toFixed(1)}" fill="rgba(0,0,0,0.35)" />
        ${uri ? `<image href="${uri}" xlink:href="${uri}" x="${(-R).toFixed(1)}" y="${(-R).toFixed(1)}" width="${(R * 2).toFixed(1)}" height="${(R * 2).toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${cid})" />` : ''}
        <circle cx="0" cy="0" r="${R.toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="2" />
        <path d="M${(-R * 0.55).toFixed(1)},${(-R * 0.62).toFixed(1)} A${R.toFixed(1)},${R.toFixed(1)} 0 0 1 ${(R * 0.55).toFixed(1)},${(-R * 0.62).toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.40)" stroke-width="2.4" stroke-linecap="round" />
        <ellipse cx="${(-R * 0.34).toFixed(1)}" cy="${(-R * 0.40).toFixed(1)}" rx="${(R * 0.26).toFixed(1)}" ry="${(R * 0.16).toFixed(1)}" fill="rgba(255,255,255,0.55)" transform="rotate(-28)" />
        <text x="0" y="${(R + 19).toFixed(1)}" text-anchor="middle" font-family='Press Start 2P' font-size="15" font-weight="600" fill="rgba(255,255,255,0.94)">${esc(name)}</text>
        ${
          o.likes > 0
            ? `<g transform="translate(${(R * 0.86).toFixed(1)},${(-R * 0.72).toFixed(1)})">
                 <rect x="-15" y="-11" width="${(34 + String(o.likes).length * 8).toFixed(0)}" height="22" rx="11" fill="rgba(18,18,26,0.80)" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
                 <text x="${(2 + String(o.likes).length * 4).toFixed(0)}" y="5" text-anchor="middle" font-family='Press Start 2P' font-size="13" font-weight="700" fill="#FF6B8A">${o.likes}</text>
               </g>`
            : ''
        }
      </g>`;
  });

  /* в”Ђв”Ђ СЃРЅРµР¶РёРЅРєРё в”Ђв”Ђ */
  const flakes = Array.from({ length: 44 }, (_, i) => {
    const x = (i * 173.7 + 31) % W;
    const y = (i * 251.3 + 17) % 950;
    const r = 1.1 + ((i * 7) % 5) * 0.55;
    const o = 0.18 + ((i * 13) % 7) * 0.08;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#fff" opacity="${o.toFixed(2)}"/>`;
  }).join('');

  const totalLikes = ornaments.reduce((a, o) => a + (o.likes ?? 0), 0);

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#070a18"/>
      <stop offset="52%" stop-color="#101633"/>
      <stop offset="100%" stop-color="#1a0f2b"/>
    </linearGradient>
    <radialGradient id="auroraA" cx="18%" cy="8%" r="60%">
      <stop offset="0%" stop-color="#3f6bff" stop-opacity="0.50"/>
      <stop offset="100%" stop-color="#3f6bff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="auroraB" cx="86%" cy="20%" r="56%">
      <stop offset="0%" stop-color="#ff4fc3" stop-opacity="0.36"/>
      <stop offset="100%" stop-color="#ff4fc3" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="auroraC" cx="55%" cy="96%" r="60%">
      <stop offset="0%" stop-color="#0fd6a8" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#0fd6a8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="treeGrad0" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0%" stop-color="#2aa06a"/>
      <stop offset="100%" stop-color="#0d5138"/>
    </linearGradient>
    <linearGradient id="treeGrad1" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0%" stop-color="#228b5c"/>
      <stop offset="100%" stop-color="#0a442f"/>
    </linearGradient>
    <linearGradient id="starGrad" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0%" stop-color="#fff8d8"/>
      <stop offset="100%" stop-color="#ffb638"/>
    </linearGradient>
    <linearGradient id="panelGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="rgba(255,255,255,0.22)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0.07)"/>
    </linearGradient>
    <linearGradient id="edgeLight" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="rgba(255,255,255,0)"/>
      <stop offset="50%" stop-color="rgba(255,255,255,0.8)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
    </linearGradient>
    <filter id="starGlow" x="-90%" y="-90%" width="280%" height="280%">
      <feGaussianBlur stdDeviation="11" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="groundBlur" x="-40%" y="-80%" width="180%" height="260%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>
  <rect width="${W}" height="${H}" fill="url(#auroraA)"/>
  <rect width="${W}" height="${H}" fill="url(#auroraB)"/>
  <rect width="${W}" height="${H}" fill="url(#auroraC)"/>
  ${flakes}

  <ellipse cx="450" cy="1292" rx="400" ry="44" fill="rgba(255,255,255,0.10)" filter="url(#groundBlur)"/>

  ${treeImg}
  ${garland}



  ${ornSvg}

  <g>
    <rect x="${W * 0.05}" y="36" width="${W * 0.90}" height="82" rx="26" fill="url(#panelGrad)" stroke="rgba(255,255,255,0.18)"/>
    <rect x="${W * 0.05}" y="36" width="${W * 0.90}" height="1.4" fill="url(#edgeLight)"/>
    <text x="${CX}" y="76" text-anchor="middle" font-family='Press Start 2P' font-size="30" font-weight="700" fill="#ffffff">${esc(title)}</text>
    <text x="${CX}" y="102" text-anchor="middle" font-family='Press Start 2P' font-size="15" fill="rgba(255,255,255,0.60)">${esc(subtitle)}</text>
  </g>

  <g>
    <rect x="${W * 0.08}" y="1016" width="${W * 0.84}" height="58" rx="22" fill="url(#panelGrad)" stroke="rgba(255,255,255,0.16)"/>
    <rect x="${W * 0.08}" y="1016" width="${W * 0.84}" height="1.2" fill="url(#edgeLight)"/>
    <text x="${CX}" y="1052" text-anchor="middle" font-family='Press Start 2P' font-size="17" fill="rgba(255,255,255,0.86)">Украшений: ${ornaments.length}   ·   Лайков: ${totalLikes}</text>
  </g>
</svg>`;
}

async function renderTreePng(ornaments, opts = {}) {
  const svg = buildTreeSvg(ornaments, opts);
  return sharp(Buffer.from(svg), { density: 96 }).png({ compressionLevel: 6, palette: true, quality: 92, effort: 4 }).toBuffer();
}

/* ---------- РЎРѕС…СЂР°РЅРµРЅРёРµ СЂРёСЃСѓРЅРєР° ---------- */

async function saveOrnamentImage(buffer, userId) {
  const source = sharp(buffer, { limitInputPixels: 20_000_000 });
  const metadata = await source.metadata();
  if (!['png', 'jpeg', 'webp'].includes(metadata.format) ||
      !metadata.width || !metadata.height ||
      metadata.width * metadata.height > 20_000_000) {
    throw new Error('Неподдерживаемый или слишком большой файл изображения');
  }

  const name = `u${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
  const abs = path.join(ORN_DIR, name);

  await source
    .rotate()
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(abs);

  return `/media/${name}`;
}

module.exports = {
  renderTreePng,
  buildTreeSvg,
  saveOrnamentImage,
  slotFor,
  slotScale,
  SLOTS,
  ORN_DIR,
  DATA_DIR
};

