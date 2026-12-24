// Pure-JS Canvas 2D renderer drzewa umiejętności PoE2 (bez zewnętrznych plików graficznych).
import { Renderer } from './renderer.mjs';

const R = [0, 82, 162, 335, 493, 662, 846, 251, 1080, 1322]; // promienie orbit
const CLASSES = ['Monk','Witch','Ranger','Duelist','Shadow','Warrior','Sorceress','Huntress','Mercenary','Druid'];

function nodeAccent(raw) {
  const icon = (raw.icon || '').toLowerCase();
  if (raw.isJewelSocket) return '#60a5fa';
  if (raw.isKeystone) return '#f59e0b';
  if (/fire|burn|ignite|life|health|armour|strength|melee|axe|mace|slam/.test(icon)) return '#e06c44';
  if (/cold|ice|freeze|mana|energy|shield|spell|lightning|shock|int/.test(icon)) return '#4da6e8';
  if (/poison|chaos|dex|evasion|bow|crit|speed|green|venom/.test(icon)) return '#7bc950';
  return '#d4af5a';
}

const STATE = { a: 'Allocated', c: 'CanAllocate', u: 'Unallocated' };

async function loadAtlas(name) {
  const embedded = typeof window !== 'undefined' && window.__POE2_ASSETS__?.[name];
  const json = embedded ? embedded.json : await (await fetch(`../assets/${name}.json`)).json();
  const img = new Image();
  img.src = embedded ? embedded.dataUrl : `../assets/${name}.webp`;
  await img.decode();
  return { img, frames: json.frames, scale: Number(json.meta.scale) || 1 };
}

function makeGlowSprite(active) {
  const os = document.createElement('canvas');
  os.width = os.height = 128;
  const ctx = os.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  if (active) {
    grad.addColorStop(0, 'rgba(238, 213, 146, 0.28)');
    grad.addColorStop(0.55, 'rgba(180, 140, 65, 0.10)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    grad.addColorStop(0, 'rgba(85, 80, 68, 0.14)');
    grad.addColorStop(0.6, 'rgba(40, 38, 34, 0.06)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return os;
}

export class OfficialRenderer extends Renderer {
  async load(raw = null) {
    this.raw = raw || await (await fetch('../data/data.json')).json();
    this._nodes = Object.values(this.graph.nodes);
    this.home = new Map(this._nodes.map(n => [n.key, [n.x, n.y]]));
    this._glowIdle = makeGlowSprite(false);
    this._glowActive = makeGlowSprite(true);

    try {
      const names = ['skills', 'skills-disabled', 'frame', 'group-background', 'mastery-effect-active', 'mastery-effect-disabled'];
      this.atlases = await Promise.all(names.map(loadAtlas));
    } catch (err) {
      console.warn('Nie udało się załadować atlasów, używam trybu wektorowego JS:', err.message);
      this.atlases = null;
    }

    this._masteryNodes = [];
    this._skillNodes = [];
    const atActive = this.atlases?.[0], atInactive = this.atlases?.[1], atFrame = this.atlases?.[2];
    const atMActive = this.atlases?.[4], atMDisabled = this.atlases?.[5];

    for (const n of this._nodes) {
      const rn = this.raw.nodes[n.key];
      if (!rn) continue;
      if (rn.activeEffectImage) {
        if (atMActive && atMDisabled) {
          n._mAct = atMActive.frames[`masteryEffectActive:${rn.activeEffectImage}`]?.frame || null;
          n._mInact = atMDisabled.frames[`masteryEffectInactive:${rn.activeEffectImage}`]?.frame || null;
          n._mDis = atMDisabled.frames[`masteryEffectDisabled:${rn.activeEffectImage}`]?.frame || null;
        }
        this._masteryNodes.push(n);
      }
      if (n.type !== 'classStart' && !rn.classStartIndex && !rn.isMastery) {
        const kind = rn.isKeystone ? 'keystone' : rn.isNotable ? 'notable' : rn.isJewelSocket ? 'jewel' : 'normal';
        n._kind = kind;
        n._baseR = kind === 'keystone' ? 62 : kind === 'notable' ? 42 : kind === 'jewel' ? 40 : rn.isAscendancyStart ? 36 : 26;
        n._accent = nodeAccent(rn);
        n._isAscStart = !!rn.isAscendancyStart;

        if (this.atlases) {
          if (rn.isAscendancyStart) {
            n._fAscStart = atFrame.frames['frame:AscendancyStartNode']?.frame || null;
          } else {
            if (!rn.isJewelSocket && rn.icon) {
              n._iconA = atActive.frames[`${kind}Active:${rn.icon}`]?.frame || null;
              n._iconU = atInactive.frames[`${kind}Inactive:${rn.icon}`]?.frame || null;
            }
            const asc = rn.ascendancyId ? 'AscendancyFrame' : '';
            const mkFrame = (st) => {
              let fk;
              if (rn.isJewelSocket) fk = 'JewelFrame' + STATE[st];
              else if (kind === 'keystone') fk = 'KeystoneFrame' + STATE[st];
              else if (asc) fk = asc + (kind === 'notable' ? 'Notable' : 'Normal') + STATE[st];
              else if (kind === 'notable') fk = 'NotableFrame' + STATE[st];
              else fk = { a: 'PSSkillFrameActive', c: 'PSSkillFrameHighlighted', u: 'PSSkillFrame' }[st];
              return atFrame.frames['frame:' + fk]?.frame || null;
            };
            n._frameA = mkFrame('a');
            n._frameC = mkFrame('c');
            n._frameU = mkFrame('u');
          }
        }
        this._skillNodes.push(n);
      }
    }
    await this.setClass('Monk');
    this.fitToBounds();
  }

  _buildEdgeCache() {
    const G = this.raw.groups;
    const list = [];
    const seen = new Set();

    const addEdge = (from, to, orbit, orbitX, orbitY) => {
      const a = this.graph.nodes[from], b = this.graph.nodes[to];
      if (!a || !b || a.hidden || b.hidden) return;
      const ra = this.raw.nodes[from], rb = this.raw.nodes[to];
      if (!ra || !rb || ra.hideConnection || rb.hideConnection) return;
      if (ra.ascendancyId !== rb.ascendancyId || a.type === 'mastery' || b.type === 'mastery') return;
      const pk = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (seen.has(pk)) return;
      seen.add(pk);
      this.graph.adjacency.get(from)?.add(to);
      this.graph.adjacency.get(to)?.add(from);

      const ox = ra.ascendancyId ? (this._ascOffset?.x || 0) : 0;
      const oy = ra.ascendancyId ? (this._ascOffset?.y || 0) : 0;
      const ascS = ra.ascendancyId ? (this._ascScale || 1) : 1;

      let center = null;
      if (orbit && (orbitX || orbitY)) {
        center = [(orbitX - ox) * ascS, (orbitY - oy) * ascS];
      } else {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), r = R[Math.abs(orbit)] * ascS;
        if (r && d < r * 2) {
          const p = Math.sqrt(r * r - d * d / 4) * Math.sign(orbit);
          center = [a.x + dx / 2 + p * dy / d, a.y + dy / 2 - p * dx / d];
        } else if (!orbit && ra.group === rb.group && ra.orbit === rb.orbit && ra.orbit) {
          center = [(G[ra.group].x - ox) * ascS, (G[ra.group].y - oy) * ascS];
        }
      }

      let arc = null;
      if (center) {
        const [x, y] = center;
        const s = Math.atan2(a.y - y, a.x - x), t = Math.atan2(b.y - y, b.x - x);
        const turn = (t - s + Math.PI * 4) % (Math.PI * 2);
        arc = { x, y, r: Math.hypot(a.x - x, a.y - y), s, t, ccw: turn > Math.PI };
      }
      const pad = arc ? 900 : 50;
      list.push({
        e: { from, to }, a, b, arc,
        ascId: ra.ascendancyId || '',
        minX: Math.min(a.x, b.x) - pad,
        maxX: Math.max(a.x, b.x) + pad,
        minY: Math.min(a.y, b.y) - pad,
        maxY: Math.max(a.y, b.y) + pad
      });
    };

    // 1. Najpierw krawędzie z `connections` (mają dokładne łuki orbit/orbitX/orbitY).
    for (const e of this.graph.edges) {
      if (e.synthetic) continue;
      addEdge(e.from, e.to, e.orbit, e.orbitX, e.orbitY);
    }

    // 2. Następnie pozostałe rzeczywiste połączenia z `out` (w tym łuki w grupie i połączenia do notable).
    for (const n of this._nodes) {
      if (n.key === 'root' || n.hidden) continue;
      const rn = this.raw.nodes[n.key];
      if (!rn?.out) continue;
      for (const to of rn.out) {
        if (to === 'root') continue;
        addEdge(n.key, String(to), 0, 0, 0);
      }
    }

    this._edgeCache = list;
  }

  async setBackgroundClass(className) {
    if (!className) return;
    const normalized = CLASSES.find(c => c.toLowerCase() === String(className).toLowerCase());
    if (normalized) await this.setClass(normalized);
  }

  async setClass(name) {
    if (!this.raw) return;
    this.activeClass = name;
    const clsIdx = this.raw.classes?.findIndex(c => c.name.toLowerCase() === name.toLowerCase()) ?? -1;
    const startNode = clsIdx >= 0
      ? this._nodes.find(n => Array.isArray(this.raw.nodes[n.key]?.classStartIndex) && this.raw.nodes[n.key].classStartIndex.includes(clsIdx))
      : null;
    const nextStartKey = startNode ? startNode.key : null;
    if (this.graph.activeStartKey && this.graph.activeStartKey !== nextStartKey && this.graph.selected.size > 0) {
      this.graph.clearSelection();
      this.onSelectionChange?.();
    }
    this.graph.setActiveStart(nextStartKey);
    this._activeStartNode = startNode || null;

    if (this.atlases) {
      try {
        const art = await loadAtlas(`background-${name.toLowerCase()}`);
        this.art = { ...art, frame: art.frames[`class${name}:Class0`]?.frame || null };
      } catch {
        this.art = null;
      }
    }
    this.setAscendancy('');
  }

  getAscendancies(className) {
    const cls = this.raw?.classes?.find(c => c.name.toLowerCase() === String(className || '').toLowerCase());
    return (cls?.ascendancies || []).filter(a => a && a.name);
  }

  // Węzły wybranej ascendancji przenosimy do środka, pozostałe ukrywamy.
  setAscendancy(id) {
    const prevAsc = this.asc || '';
    this.asc = id || '';
    let ascStart = null;
    const mine = [];
    let removedOtherAsc = false;
    for (const n of this._nodes) {
      const rn = this.raw.nodes[n.key];
      const own = rn?.ascendancyId;
      [n.x, n.y] = this.home.get(n.key);
      n.hidden = n.key === 'root' || (own && own !== this.asc);
      if (own && own === this.asc) {
        mine.push(n);
        if (rn.isAscendancyStart) ascStart = n;
      }
      if (prevAsc !== this.asc && own && own !== this.asc && this.graph.selected.has(n.key)) {
        this.graph.selected.delete(n.key);
        removedOtherAsc = true;
      }
    }
    this.graph.setActiveAscStart(ascStart ? ascStart.key : null);
    this._ascOffset = { x: 0, y: 0 };
    this._ascScale = 1;
    if (mine.length) {
      const mid = k => (Math.min(...mine.map(n => n[k])) + Math.max(...mine.map(n => n[k]))) / 2;
      const cx = mid('x'), cy = mid('y');
      this._ascOffset = { x: cx, y: cy };
      mine.forEach(n => { n.x -= cx; n.y -= cy; });
      const maxR = Math.max(...mine.map(n => Math.hypot(n.x, n.y)));
      if (maxR > 1220) {
        this._ascScale = 1220 / maxR;
        mine.forEach(n => { n.x *= this._ascScale; n.y *= this._ascScale; });
      }
    }
    this._buildEdgeCache();
    if (removedOtherAsc) {
      this.graph.selectionChanged();
      this.onSelectionChange?.();
    }
    this.requestDraw();
  }

  fitToBounds() {
    this.scale = Math.max(0.05, this.canvas.height / 8500);
    this.tx = this.canvas.width / 2;
    this.ty = this.canvas.height / 2;
    this.requestDraw();
  }
  resetView() { this.fitToBounds(); }

  zoomBy(factor) {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const worldBefore = this.screenToWorld(cx, cy);
    this.scale = Math.min(Math.max(this.scale * factor, 0.02), 2);
    const worldAfter = this.screenToWorld(cx, cy);
    this.tx += (worldBefore.x - worldAfter.x) * this.scale;
    this.ty += (worldBefore.y - worldAfter.y) * this.scale;
    this.requestDraw();
  }

  _drawSpriteFrame(at, f, x, y, size) {
    if (!at || !f) return;
    const w = size || f.w / at.scale, h = size || f.h / at.scale;
    this.ctx.drawImage(at.img, f.x, f.y, f.w, f.h, x - w / 2, y - h / 2, w, h);
  }

  _drawImpl() {
    if (!this.raw || !this._masteryNodes || !this._skillNodes || !this._edgeCache) return;
    const c = this.ctx, sel = this.graph.selected;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(this.scale, 0, 0, this.scale, this.tx, this.ty);
    const v = this.viewportWorld();
    const vl = v.l, vr = v.r, vt = v.t, vb = v.b;

    const mPad = 450;
    const atMAct = this.atlases?.[4], atMDis = this.atlases?.[5];
    for (let i = 0; i < this._masteryNodes.length; i++) {
      const n = this._masteryNodes[i];
      if (n.hidden || n.x < vl - mPad || n.x > vr + mPad || n.y < vt - mPad || n.y > vb + mPad) continue;
      if (atMAct && atMDis) {
        if (sel.has(n.key)) {
          this._drawSpriteFrame(atMAct, n._mAct, n.x, n.y);
        } else {
          this._drawSpriteFrame(atMDis, n._mInact, n.x, n.y);
          this._drawSpriteFrame(atMDis, n._mDis, n.x, n.y);
        }
      } else {
        c.drawImage(sel.has(n.key) ? this._glowActive : this._glowIdle, n.x - 180, n.y - 180, 360, 360);
      }
    }

    this.drawEdges(c, '', v);
    if (vl < 1500 && vr > -1500 && vt < 1500 && vb > -1500) {
      if (this.atlases && this.art?.frame) {
        this._drawSpriteFrame(this.art, this.art.frame, 0, 0, 2920);
        const atGroup = this.atlases[3];
        this._drawSpriteFrame(atGroup, atGroup.frames['startNode:MainCircle']?.frame, 0, 0);
      } else {
        this.drawStartCircle(c);
      }
      if (this._activeStartNode) {
        const sn = this._activeStartNode;
        c.beginPath();
        c.arc(sn.x, sn.y, 76, 0, Math.PI * 2);
        c.fillStyle = 'rgba(238, 213, 146, 0.25)';
        c.fill();
        c.beginPath();
        c.arc(sn.x, sn.y, 50, 0, Math.PI * 2);
        c.fillStyle = '#1b1710';
        c.fill();
        c.lineWidth = Math.max(8, 2 / this.scale);
        c.strokeStyle = '#eed592';
        c.stroke();
      }
    }

    if (this.asc) {
      c.fillStyle = 'rgba(0,0,0,.65)';
      c.beginPath(); c.arc(0, 0, 1430, 0, Math.PI * 2); c.fill();
      this.drawEdges(c, this.asc, v);
    }
    for (let i = 0; i < this._skillNodes.length; i++) {
      const n = this._skillNodes[i];
      if (!n.hidden && n.x > vl - 150 && n.x < vr + 150 && n.y > vt - 150 && n.y < vb + 150) {
        this.drawSkill(n);
      }
    }
  }

  drawStartCircle(c) {
    c.save();
    const grad = c.createRadialGradient(0, 0, 120, 0, 0, 1150);
    grad.addColorStop(0, 'rgba(32, 28, 20, 0.85)');
    grad.addColorStop(0.65, 'rgba(18, 16, 12, 0.55)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.arc(0, 0, 1150, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = 'rgba(120, 102, 68, 0.35)';
    c.lineWidth = Math.max(8, 1.2 / this.scale);
    for (const r of [680, 960]) {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }

  drawEdges(c, ascId, v) {
    const sel = this.graph.selected;
    const startK = this.graph.activeStartKey;
    const ascStartK = this.graph.activeAscStartKey;
    const isEdgeOn = (f, t) => sel.size > 0 && (sel.has(f) || f === startK || f === ascStartK) && (sel.has(t) || t === startK || t === ascStartK) && (sel.has(f) || sel.has(t));
    const vl = v.l, vr = v.r, vt = v.t, vb = v.b;
    c.lineCap = 'round';

    // Jedno grupowe rysowanie wszystkich nieaktywnych krawędzi naraz.
    c.beginPath();
    for (let i = 0; i < this._edgeCache.length; i++) {
      const item = this._edgeCache[i];
      if (item.ascId !== ascId) continue;
      if (item.maxX < vl || item.minX > vr || item.maxY < vt || item.minY > vb) continue;
      if (isEdgeOn(item.e.from, item.e.to)) continue;
      if (item.arc) {
        const arc = item.arc;
        c.moveTo(item.a.x, item.a.y);
        c.arc(arc.x, arc.y, arc.r, arc.s, arc.t, arc.ccw);
      } else {
        c.moveTo(item.a.x, item.a.y);
        c.lineTo(item.b.x, item.b.y);
      }
    }
    c.strokeStyle = '#3f3d35';
    c.lineWidth = Math.max(7, 1 / this.scale);
    c.stroke();

    if (!sel.size) return;

    // Aktywne ścieżki: dwie szybkie warstwy bez kosztownego shadowBlur.
    c.beginPath();
    let hasActive = false;
    for (let i = 0; i < this._edgeCache.length; i++) {
      const item = this._edgeCache[i];
      if (item.ascId !== ascId) continue;
      if (item.maxX < vl || item.minX > vr || item.maxY < vt || item.minY > vb) continue;
      if (!isEdgeOn(item.e.from, item.e.to)) continue;
      hasActive = true;
      if (item.arc) {
        const arc = item.arc;
        c.moveTo(item.a.x, item.a.y);
        c.arc(arc.x, arc.y, arc.r, arc.s, arc.t, arc.ccw);
      } else {
        c.moveTo(item.a.x, item.a.y);
        c.lineTo(item.b.x, item.b.y);
      }
    }
    if (!hasActive) return;
    const activeW = Math.max(14, 1 / this.scale);
    c.strokeStyle = 'rgba(238, 213, 146, 0.25)';
    c.lineWidth = activeW * 2.1;
    c.stroke();
    c.strokeStyle = '#eed592';
    c.lineWidth = activeW;
    c.stroke();
  }

  drawSkill(n) {
    const c = this.ctx;
    if (this.atlases) {
      if (n._isAscStart) {
        this._drawSpriteFrame(this.atlases[2], n._fAscStart, n.x, n.y);
        return;
      }
      const s = this.graph.selected.has(n.key) ? 'a'
        : (n.key === this.hoveredKey || this.graph.canAllocate(n.key)) ? 'c' : 'u';
      if (s === 'a') {
        c.beginPath();
        c.arc(n.x, n.y, n._baseR * 1.65, 0, Math.PI * 2);
        c.fillStyle = 'rgba(238, 213, 146, 0.22)';
        c.fill();
      }
      if (n._iconA || n._iconU) {
        this._drawSpriteFrame(s === 'a' ? this.atlases[0] : this.atlases[1], s === 'a' ? n._iconA : n._iconU, n.x, n.y);
      }
      const ff = s === 'a' ? n._frameA : s === 'c' ? n._frameC : n._frameU;
      this._drawSpriteFrame(this.atlases[2], ff, n.x, n.y);
      if (n.key === this.focusedKey) {
        c.strokeStyle = '#fff';
        c.lineWidth = 3 / this.scale;
        c.beginPath();
        c.arc(n.x, n.y, 90, 0, Math.PI * 2);
        c.stroke();
      }
      return;
    }

    const s = this.graph.selected.has(n.key) ? 'a'
      : (n.key === this.hoveredKey || this.graph.canAllocate(n.key)) ? 'c' : 'u';
    const kind = n._kind;
    const baseR = n._baseR;
    const r = Math.max(baseR, (kind === 'keystone' ? 5 : kind === 'notable' ? 3.5 : 2.3) / this.scale);
    const accent = n._accent;
    const hovered = n.key === this.hoveredKey;

    if (s === 'a') {
      c.beginPath();
      c.arc(n.x, n.y, r * 1.55, 0, Math.PI * 2);
      c.fillStyle = 'rgba(238, 213, 146, 0.22)';
      c.fill();
    }

    const stroke = hovered ? '#ffffff' : s === 'a' ? '#eed592' : s === 'c' ? '#a68c55' : '#585042';
    const lw = Math.max(s === 'a' ? 7 : 4.5, (s === 'a' ? 1.5 : 1) / this.scale);

    if (kind === 'jewel') {
      c.beginPath();
      c.moveTo(n.x, n.y - r);
      c.lineTo(n.x + r, n.y);
      c.lineTo(n.x, n.y + r);
      c.lineTo(n.x - r, n.y);
      c.closePath();
      c.fillStyle = s === 'a' ? '#1a2742' : '#0b0e14';
      c.fill();
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();

      c.beginPath();
      const ir = r * 0.45;
      c.moveTo(n.x, n.y - ir);
      c.lineTo(n.x + ir, n.y);
      c.lineTo(n.x, n.y + ir);
      c.lineTo(n.x - ir, n.y);
      c.closePath();
      c.fillStyle = s === 'a' ? accent : 'rgba(96, 165, 250, 0.25)';
      c.fill();
    } else {
      c.beginPath();
      c.arc(n.x, n.y, r, 0, Math.PI * 2);
      c.fillStyle = s === 'a' ? '#1b1710' : '#0c0d11';
      c.fill();
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();

      if (kind === 'notable' || kind === 'keystone') {
        c.beginPath();
        c.arc(n.x, n.y, r * 0.74, 0, Math.PI * 2);
        c.lineWidth = lw * 0.65;
        c.strokeStyle = s === 'a' ? 'rgba(238, 213, 146, 0.7)' : 'rgba(130, 118, 92, 0.4)';
        c.stroke();
      }

      c.beginPath();
      c.arc(n.x, n.y, r * (s === 'a' ? 0.52 : 0.38), 0, Math.PI * 2);
      c.fillStyle = s === 'a' ? accent : s === 'c' ? 'rgba(212, 175, 90, 0.45)' : 'rgba(130, 120, 100, 0.28)';
      c.fill();
    }

    if (n.key === this.focusedKey) {
      c.strokeStyle = '#fff';
      c.lineWidth = 3 / this.scale;
      c.beginPath();
      c.arc(n.x, n.y, r + 24, 0, Math.PI * 2);
      c.stroke();
    }
  }

  hitTest(sx, sy) {
    const p = this.screenToWorld(sx, sy);
    let best = null, dist = Math.max(60, 8 / this.scale);
    const list = this._nodes || Object.values(this.graph.nodes);
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.hidden) continue;
      if (Math.abs(n.x - p.x) >= dist || Math.abs(n.y - p.y) >= dist) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < dist) { best = n.key; dist = d; }
    }
    return best;
  }

  // Poprawka: przeciągnięcie widoku nie może zaznaczać węzła.
  onMouseDown(e) { this.down = [e.clientX, e.clientY]; super.onMouseDown(e); }
  onMouseUp(e) {
    const click = this.isDragging && this.down && Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) < 5;
    this.isDragging = false;
    if (!click) return;
    const r = this.canvas.getBoundingClientRect();
    const hit = this.hitTest(e.clientX - r.left, e.clientY - r.top);
    if (!hit) return;
    this.graph.togglePath(hit);
    this.onSelectionChange?.();
    this.requestDraw();
  }
}
