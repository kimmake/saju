import { buildFontEmbedCSS } from './fontEmbed';

/**
 * 결과 내보내기 (모두 브라우저 안에서 처리)
 * 1) 글꼴·그림이 모두 준비될 때까지 기다린다.
 * 2) 노드를 고해상도 캔버스로 그린다. 기기의 캔버스 한도를 넘으면 섹션 경계에서 나눠 여러 장으로 그린다.
 * 3) PNG 파일(1장 또는 여러 장) 또는 A4 PDF로 내보낸다.
 */
const PAPER = '#F5EFE2';
// 자를 수 있는 곳: 요소 경계(우선). 제목 바로 뒤(요약·본문 첫머리)는 제목이 쪽 끝에 홀로 남으므로 넣지 않는다.
const BREAK_SEL = '[data-brk], .daily > *, .twin > section, .frow, .lrow, .zwhy li, .medals, .report > *, .part, .supplement dl > div, .chapter, .chapter__body p + p, .tips, .tips li + li, .details > div, .rank + .rank, .yrank + .yrank, .criteria, .colophon, .export-head, .export-foot, .export-qr, .part-divider, .total__more > div, .read-more';
// 줄 단위로 자를 수 있는 글 덩어리 (요소 경계로 쪽을 채우기 어려울 때만 쓴다)
const LINE_SEL = 'p, li, dd, blockquote, .rank__reason, .yrank__cell span';

const isWebKitOnly = () => /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** 그리기 한도: html-to-image는 한 변이 16,384px를 넘으면 몰래 축소하므로 조각은 그 안쪽으로 그린다. */
const RENDER_SIDE = 16_000;
/** 저장 파일 한도: iOS Safari는 캔버스 약 1,670만 화소, 그 밖은 한 변 32,000px · 1.2억 화소 안쪽 */
function outputLimit() {
  const forced = (window as unknown as { __ungyeolMaxPixels?: number }).__ungyeolMaxPixels;
  return { area: forced ?? (isIOS() ? 16_000_000 : 120_000_000), side: isIOS() ? 16_000 : 32_700 };
}
const debug = (...a: unknown[]) => { if ((window as unknown as { __ungyeolDebug?: boolean }).__ungyeolDebug) console.log('[export]', ...a); };

async function waitAssets(node: HTMLElement) {
  if (document.fonts?.ready) await document.fonts.ready;
  const imgs = Array.from(node.querySelectorAll('img'));
  const one = (img: HTMLImageElement) => (img.complete && img.naturalWidth ? (img.decode?.() ?? Promise.resolve()).catch(() => {}) : new Promise<void>(res => { img.addEventListener('load', () => res(), { once: true }); img.addEventListener('error', () => res(), { once: true }); }));
  await Promise.race([Promise.all(imgs.map(one)), new Promise(r => setTimeout(r, 6000))]);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/** 노드 안에서 자를 수 있는 위치(CSS px): strong = 요소 경계, lines = 글줄 사이 */
function breakPoints(node: HTMLElement): { strong: number[]; lines: number[] } {
  const top = node.getBoundingClientRect().top;
  const strong = new Set<number>(), lines = new Set<number>();
  node.querySelectorAll<HTMLElement>(BREAK_SEL).forEach(el => { const y = Math.round(el.getBoundingClientRect().top - top) - 2; if (y > 0) strong.add(y); });
  const range = document.createRange();
  node.querySelectorAll<HTMLElement>(LINE_SEL).forEach(el => {
    range.selectNodeContents(el);
    if (el.closest('.export-foot, .colophon, .export-head')) return;   // 맺음말·머리는 한 쪽에 함께 둔다
    const raw = [...range.getClientRects()].map(r => Math.round(r.top - top)).sort((a, b) => a - b);
    const tops: number[] = [];
    raw.forEach(y => { if (!tops.length || y - tops[tops.length - 1] > 6) tops.push(y); });
    // 문단을 나눌 때는 앞뒤로 두 줄 이상 남긴다 (한 줄만 넘어가거나 남는 일을 막는다)
    for (let i = 2; i <= tops.length - 2; i++) lines.add(tops[i] - 3);
  });
  return { strong: [...strong].sort((a, b) => a - b), lines: [...lines].sort((a, b) => a - b) };
}
/** 전체 높이를 maxH 이하의 고른 구간들로 나눈다 (그리기 조각·파일 단위). 각 끝은 목표 지점에 가장 가까운 섹션 경계. */
function plan(total: number, maxH: number, pts: number[], from = 0): [number, number][] {
  const out: [number, number][] = []; let y = from; const end = from + total;
  while (end - y > maxH) {
    const left = Math.ceil((end - y) / maxH);
    const target = y + (end - y) / left, limit = y + maxH;
    const cand = pts.filter(p => p > y + maxH * 0.3 && p <= limit);
    const cut = cand.length ? cand.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a)) : Math.min(limit, Math.round(target));
    out.push([y, cut]); y = cut;
  }
  out.push([y, end]);
  return out;
}

export interface Rendered { canvases: HTMLCanvasElement[]; ratio: number; width: number; ranges: [number, number][]; points: number[]; lines: number[] }

/** 노드를 캔버스(들)로 그린다. */
export async function renderNode(node: HTMLElement, ratio = 2): Promise<Rendered> {
  await waitAssets(node);
  const lib = await import('html-to-image');
  let fontEmbedCSS: string | undefined;
  const tf = performance.now();
  try { fontEmbedCSS = await buildFontEmbedCSS(node); } catch { fontEmbedCSS = undefined; }
  debug('fonts', Math.round(performance.now() - tf) + 'ms', fontEmbedCSS?.length);
  const width = Math.ceil(node.offsetWidth), total = Math.ceil(node.scrollHeight);
  if (!width || !total) throw new Error('empty');
  debug('ready', width, total);
  const lim = outputLimit();
  const outMaxH = Math.floor(Math.min(lim.side, lim.area / (width * ratio)) / ratio);   // 파일 한 장의 최대 높이(CSS px)
  const { strong: points, lines } = breakPoints(node);
  const ranges = plan(total, outMaxH, points);
  const canvases: HTMLCanvasElement[] = [];
  const draw = async (y0: number, y1: number) => {
    const opts = {
      pixelRatio: ratio, backgroundColor: PAPER, fontEmbedCSS, cacheBust: false,
      width, height: y1 - y0, canvasWidth: width, canvasHeight: y1 - y0,
      style: { transform: `translateY(${-y0}px)`, transformOrigin: 'top left', margin: '0' },
    };
    if (isWebKitOnly() && !canvases.length) { try { await lib.toCanvas(node, opts); } catch { /* Safari 첫 렌더 예열 */ } }
    const t = performance.now(); const c = await lib.toCanvas(node, opts); debug('chunk', y0, y1, Math.round(performance.now() - t) + 'ms');
    return c;
  };
  for (const [a, b] of ranges) {
    const parts = plan(b - a, Math.floor(RENDER_SIDE / ratio), points.filter(p => p > a && p < b), a);
    const cs: HTMLCanvasElement[] = [];
    for (const [y0, y1] of parts) cs.push(await draw(y0, y1));
    if (cs.length === 1) { canvases.push(cs[0]); continue; }
    const out = document.createElement('canvas'); out.width = cs[0].width; out.height = cs.reduce((h, c) => h + c.height, 0);
    const ctx = out.getContext('2d')!; let y = 0;
    for (const c of cs) { ctx.drawImage(c, 0, y); y += c.height; }
    canvases.push(out);
  }
  if (!canvases.length || canvases.some(c => !c.width || !c.height)) throw new Error('empty');
  return { canvases, ratio, width, ranges, points, lines };
}

const toBlob = (c: HTMLCanvasElement, type = 'image/png', q?: number) => new Promise<Blob>((res, rej) => c.toBlob(b => (b && b.size > 2000 ? res(b) : rej(new Error('empty'))), type, q));

/** 파일들을 모바일은 공유 시트(사진첩 저장), 데스크톱은 내려받기로 넘긴다. */
export async function deliver(files: File[], title: string): Promise<string> {
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files })) {
    await navigator.share({ files, title });
    return files.length > 1 ? `${files.length}장의 이미지를 공유 메뉴로 보냈어요. ‘이미지 저장’을 고르면 사진첩에 저장돼요.` : '공유 메뉴에서 ‘이미지 저장’을 선택하면 사진첩에 저장돼요.';
  }
  for (const f of files) {
    const url = URL.createObjectURL(f);
    const a = document.createElement('a'); a.href = url; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    if (files.length > 1) await new Promise(r => setTimeout(r, 350));
  }
  return files.length > 1 ? `결과가 길어 ${files.length}장의 이미지로 나눠 저장했어요. (${files[0].name} 외)` : `‘${files[0].name}’ 파일로 저장했어요.`;
}

/** PNG로 저장: 한 장에 담기면 한 장, 기기 한도를 넘으면 섹션 경계에서 나눈 여러 장 */
export async function exportPng(node: HTMLElement, base: string, title: string): Promise<string> {
  const outs = (await renderNode(node)).canvases;
  const n = outs.length;
  const files = await Promise.all(outs.map(async (c, i) => new File([await toBlob(c)], n > 1 ? `${base}_${i + 1}of${n}.png` : `${base}.png`, { type: 'image/png' })));
  return deliver(files, title);
}

/** 쪽 나누기: 요소 경계에서 쪽을 82% 이상 채울 수 있으면 거기서, 아니면 글줄 사이에서(60% 이상), 그래도 없으면 요소 경계(45% 이상)에서 자른다. */
function planPages(total: number, maxH: number, strong: number[], lines: number[]): [number, number][] {
  const out: [number, number][] = []; let y = 0;
  const last = (pts: number[], lo: number) => { const c = pts.filter(p => p > y + maxH * lo && p <= y + maxH); return c.length ? c[c.length - 1] : null; };
  while (total - y > maxH) {
    const cut = last(strong, 0.82) ?? last(lines, 0.6) ?? last(strong, 0.45) ?? last(lines, 0.3) ?? y + maxH;
    out.push([y, cut]); y = cut;
  }
  out.push([y, total]);
  return out;
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/**
 * A4 쪽 만들기: 결과를 쪽 높이에 맞춰 자르고, 쪽마다 한지 바탕·금색 이중 테두리·모서리 회문·쪽 번호를 그린다.
 * 결과물 하나하나가 완성된 한 쪽이 되도록 한다 (PDF와 쪽별 이미지가 같은 쪽을 쓴다).
 */
async function buildPages(node: HTMLElement, label: string): Promise<HTMLCanvasElement[]> {
  const r = await renderNode(node);
  const R = r.ratio, CW = r.width * R;                       // 본문 너비(px)
  const MS = 90, MT = 110, MB = 140;                         // 쪽 여백(px)
  const PW = CW + MS * 2, PH = Math.round(PW * 297 / 210);
  const pageCss = Math.floor((PH - MT - MB) / R);
  const [tile, corner] = await Promise.all([loadImg('/art/hanji.webp'), loadImg('/art/corner.svg')]);
  try { await document.fonts.load('600 26px "Noto Serif KR"', '運結 0123456789'); } catch { /* 기본 글꼴로 */ }
  const slices: { c: HTMLCanvasElement; a: number; b: number }[] = [];
  r.canvases.forEach((canvas, ci) => {
    const [y0, y1] = r.ranges[ci];
    const rel = (pts: number[]) => pts.filter(p => p > y0 && p < y1).map(p => p - y0);
    for (const [a, b] of planPages(y1 - y0, pageCss, rel(r.points), rel(r.lines))) slices.push({ c: canvas, a, b });
  });
  const n = slices.length;
  return slices.map(({ c, a, b }, i) => {
    const page = document.createElement('canvas'); page.width = PW; page.height = PH;
    const ctx = page.getContext('2d')!;
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, PW, PH);
    const pat = ctx.createPattern(tile, 'repeat'); if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, PW, PH); }
    const h = Math.round((b - a) * R);
    ctx.drawImage(c, 0, Math.round(a * R), c.width, h, MS, MT, CW, h);
    // 금색 이중 테두리와 모서리 회문
    ctx.strokeStyle = 'rgba(180,151,93,.85)'; ctx.lineWidth = 2; ctx.strokeRect(34, 34, PW - 68, PH - 68);
    ctx.strokeStyle = 'rgba(180,151,93,.4)'; ctx.lineWidth = 1.5; ctx.strokeRect(44, 44, PW - 88, PH - 88);
    const k = 76;
    ([[33, 33, 1, 1], [PW - 33, 33, -1, 1], [33, PH - 33, 1, -1], [PW - 33, PH - 33, -1, -1]] as const).forEach(([x, y, sx, sy]) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); ctx.drawImage(corner, 0, 0, k, k); ctx.restore();
    });
    // 쪽 번호
    ctx.fillStyle = '#7A6232'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 26px "Noto Serif KR", serif';
    ctx.fillText(`運結 · ${label} · ${i + 1} / ${n}`, PW / 2, PH - 78);
    return page;
  });
}

/** 전체 결과를 A4 PDF로 */
export async function exportPdf(node: HTMLElement, base: string, title: string): Promise<string> {
  const pages = await buildPages(node, '사주 해석서');
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  pages.forEach((p, i) => { if (i) pdf.addPage('a4'); pdf.addImage(p.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, 297, undefined, 'FAST'); });
  pdf.setProperties({ title, creator: '운결 運結' });
  const file = new File([pdf.output('blob')], `${base}.pdf`, { type: 'application/pdf' });
  const msg = await deliver([file], title);
  return `${msg.replace(/\.$/, '')} (A4 ${pages.length}쪽)`;
}

/** 전체 결과를 쪽별 이미지로 (PDF와 같은 쪽, 사진첩 보관용) */
export async function exportPages(node: HTMLElement, base: string, title: string): Promise<string> {
  const pages = await buildPages(node, '사주 해석서');
  const files = await Promise.all(pages.map(async (p, i) => new File([await toBlob(p)], `${base}_${String(i + 1).padStart(2, '0')}.png`, { type: 'image/png' })));
  const msg = await deliver(files, title);
  return files.length > 1 ? `A4 ${files.length}쪽을 이미지로 저장했어요. ${msg.includes('공유') ? msg : ''}`.trim() : msg;
}
