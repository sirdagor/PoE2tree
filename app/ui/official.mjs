// Renderer korzystający z oficjalnych atlasów GGG (folder assets/).
import { Renderer } from './renderer.mjs';

const R = [0, 82, 162, 335, 493, 662, 846, 251, 1080, 1322]; // promienie orbit
const CLASSES = ['Monk','Witch','Ranger','Duelist','Shadow','Warrior','Sorceress','Huntress','Mercenary','Druid'];
const STATE = { a: 'Allocated', c: 'CanAllocate', u: 'Unallocated' };

async function atlas(name) {
  const json = await (await fetch(`../assets/${name}.json`)).json();
  const img = new Image();
  img.src = `../assets/${name}.webp`;
  await img.decode();
  return { img, frames: json.frames, scale: Number(json.meta.scale) };
}

export class OfficialRenderer extends Renderer {
  async load() {
    const names = ['skills','skills-disabled','frame','group-background','mastery-effect-active','mastery-effect-disabled'];
    this.atlases = await Promise.all(names.map(atlas));
    this.raw = await (await fetch('../data/data.json')).json();
    this.home = new Map(Object.values(this.graph.nodes).map(n => [n.key, [n.x, n.y]]));
    this.buildControls();
    await this.setClass('Monk');
    this.fitToBounds();
  }

  buildControls() {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);display:flex;gap:8px;z-index:5';
    this.classSel = document.createElement('select');
    this.ascSel = document.createElement('select');
    this.classSel.ariaLabel = 'Klasa';
    this.ascSel.ariaLabel = 'Ascendancja';
    CLASSES.forEach(c => this.classSel.add(new Option(c)));
    this.classSel.onchange = () => this.setClass(this.classSel.value);
    this.ascSel.onchange = () => this.setAscendancy(this.ascSel.value);
    box.append(this.classSel, this.ascSel);
    document.body.append(box);
  }

  async setClass(name) {
    const art = await atlas(`background-${name.toLowerCase()}`);
    this.art = { ...art, key: `class${name}:Class0` };
    const cls = this.raw.classes.find(c => c.name === name);
    this.ascSel.length = 0;
    this.ascSel.add(new Option('Bez ascendancji', ''));
    cls.ascendancies.filter(a => a.name).forEach(a => this.ascSel.add(new Option(a.name, a.id)));
    this.setAscendancy('');
  }

  // Węzły wybranej ascendancji przenosimy do środka, pozostałe ukrywamy.
  setAscendancy(id) {
    this.asc = id;
    const mine = [];
    for (const n of Object.values(this.graph.nodes)) {
      const own = this.raw.nodes[n.key]?.ascendancyId;
      [n.x, n.y] = this.home.get(n.key);
      n.hidden = n.key === 'root' || (own && own !== id);
      if (own && own === id) mine.push(n);
    }
    if (mine.length) {
      const mid = k => (Math.min(...mine.map(n => n[k])) + Math.max(...mine.map(n => n[k]))) / 2;
      const cx = mid('x'), cy = mid('y');
      mine.forEach(n => { n.x -= cx; n.y -= cy; });
    }
    this.requestDraw();
  }

  fitToBounds() {
    this.scale = this.canvas.height / 8500;
    this.tx = this.canvas.width / 2;
    this.ty = this.canvas.height / 2;
    this.requestDraw();
  }
  resetView() { this.fitToBounds(); }

  sprite(i, key, x, y, size) {
    const at = typeof i === 'number' ? this.atlases[i] : i;
    const f = at.frames[key]?.frame;
    if (!f) return;
    const w = size || f.w / at.scale, h = size || f.h / at.scale;
    this.ctx.drawImage(at.img, f.x, f.y, f.w, f.h, x - w / 2, y - h / 2, w, h);
  }

  _drawImpl() {
    if (!this.art) return;
    const c = this.ctx, nodes = Object.values(this.graph.nodes), sel = this.graph.selected;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(this.scale, 0, 0, this.scale, this.tx, this.ty);
    const v = this.viewportWorld();
    const seen = (n, pad = 600) => n.x > v.l - pad && n.x < v.r + pad && n.y > v.t - pad && n.y < v.b + pad;

    for (const n of nodes) {
      const img = this.raw.nodes[n.key]?.activeEffectImage;
      if (!img || n.hidden || !seen(n)) continue;
      const on = sel.has(n.key);
      this.sprite(on ? 4 : 5, `masteryEffect${on ? 'Active' : 'Inactive'}:${img}`, n.x, n.y);
      if (!on) this.sprite(5, `masteryEffectDisabled:${img}`, n.x, n.y);
    }
    this.drawEdges(c, e => !this.raw.nodes[e.from]?.ascendancyId);

    this.sprite(this.art, this.art.key, 0, 0, 2650);
    this.sprite(3, 'startNode:MainCircle', 0, 0);
    if (this.asc) {
      c.fillStyle = 'rgba(0,0,0,.65)';
      c.beginPath(); c.arc(0, 0, 1300, 0, 7); c.fill();
      this.drawEdges(c, e => this.raw.nodes[e.from]?.ascendancyId === this.asc);
    }
    for (const n of nodes) if (!n.hidden && seen(n, 150)) this.drawSkill(n);
  }

  drawEdges(c, filter) {
    const sel = this.graph.selected, v = this.viewportWorld(), G = this.raw.groups;
    for (const e of this.graph.edges) {
      const a = this.graph.nodes[e.from], b = this.graph.nodes[e.to];
      if (!a || !b || a.hidden || b.hidden || !filter(e)) continue;
      const ra = this.raw.nodes[e.from], rb = this.raw.nodes[e.to];
      if (ra?.ascendancyId !== rb?.ascendancyId || a.type === 'mastery' || b.type === 'mastery') continue;
      if (Math.max(a.x, b.x) < v.l - 900 || Math.min(a.x, b.x) > v.r + 900 ||
          Math.max(a.y, b.y) < v.t - 900 || Math.min(a.y, b.y) > v.b + 900) continue;
      const on = sel.has(e.from) && sel.has(e.to);
      c.strokeStyle = on ? '#d9b56a' : '#45433a';
      c.lineWidth = Math.max(on ? 14 : 7, 1 / this.scale);
      c.beginPath();
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), r = R[Math.abs(e.orbit)];
      let center = null;
      if (r && d < r * 2) {
        const p = Math.sqrt(r * r - d * d / 4) * Math.sign(e.orbit);
        center = [a.x + dx / 2 + p * dy / d, a.y + dy / 2 - p * dx / d];
      } else if (!e.orbit && ra.group === rb.group && ra.orbit === rb.orbit && ra.orbit && !ra.ascendancyId) {
        center = [G[ra.group].x, G[ra.group].y];
      }
      if (center) {
        const [x, y] = center;
        const s = Math.atan2(a.y - y, a.x - x), t = Math.atan2(b.y - y, b.x - x);
        const turn = (t - s + Math.PI * 4) % (Math.PI * 2);
        c.arc(x, y, Math.hypot(a.x - x, a.y - y), s, t, turn > Math.PI);
      } else {
        c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
      }
      c.stroke();
    }
  }

  drawSkill(n) {
    const raw = this.raw.nodes[n.key];
    if (!raw || n.type === 'classStart' || raw.classStartIndex || raw.isMastery) return;
    if (raw.isAscendancyStart) return this.sprite(2, 'frame:AscendancyStartNode', n.x, n.y);
    const s = this.graph.selected.has(n.key) ? 'a'
      : (n.key === this.hoveredKey || this.graph.canAllocate(n.key)) ? 'c' : 'u';
    const kind = raw.isKeystone ? 'keystone' : raw.isNotable ? 'notable' : 'normal';
    if (!raw.isJewelSocket) {
      this.sprite(s === 'a' ? 0 : 1, `${kind}${s === 'a' ? 'Active' : 'Inactive'}:${raw.icon}`, n.x, n.y);
    }
    const asc = raw.ascendancyId ? 'AscendancyFrame' : '';
    let frame;
    if (raw.isJewelSocket) frame = 'JewelFrame' + STATE[s];
    else if (kind === 'keystone') frame = 'KeystoneFrame' + STATE[s];
    else if (asc) frame = asc + (kind === 'notable' ? 'Notable' : 'Normal') + STATE[s];
    else if (kind === 'notable') frame = 'NotableFrame' + STATE[s];
    else frame = { a: 'PSSkillFrameActive', c: 'PSSkillFrameHighlighted', u: 'PSSkillFrame' }[s];
    this.sprite(2, 'frame:' + frame, n.x, n.y);
    if (n.key === this.focusedKey) {
      const c = this.ctx;
      c.strokeStyle = '#fff'; c.lineWidth = 3 / this.scale;
      c.beginPath(); c.arc(n.x, n.y, 90, 0, 7); c.stroke();
    }
  }

  hitTest(sx, sy) {
    const p = this.screenToWorld(sx, sy);
    let best = null, dist = Math.max(60, 8 / this.scale);
    for (const n of Object.values(this.graph.nodes)) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (!n.hidden && d < dist) { best = n.key; dist = d; }
    }
    return best;
  }

  // Poprawka: przeciągnięcie widoku nie może zaznaczać węzła.
  onMouseDown(e) { this.down = [e.clientX, e.clientY]; super.onMouseDown(e); }
  onMouseUp(e) {
    const click = this.isDragging && Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) < 5;
    this.isDragging = false;
    if (!click) return;
    const r = this.canvas.getBoundingClientRect();
    const hit = this.hitTest(e.clientX - r.left, e.clientY - r.top);
    if (!hit) return;
    this.graph.toggle(hit);
    this.graph.selectionChanged();
    this.onSelectionChange?.();
    this.requestDraw();
  }
}
