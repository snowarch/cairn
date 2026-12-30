// The passive tree on a canvas, drawn with GGG's own sprite sheets.
import { html, call, artUrl, useEffect, useRef } from './core.js'

const sheets = {}
// Every sheet is stored at half size: one pixel is two units of the tree.
export function sheet(name, ref = 'main') {
  return sheets[`${ref}/${name}`] ??= Promise.all([
    fetch(`cairn://tree/${ref}/${name}.json`).then(r => r.json()),
    fetch(`cairn://tree/${ref}/${name}.webp`).then(r => r.blob()).then(createImageBitmap),
  ]).then(([{ frames }, image]) => ({ image, frames: Object.fromEntries(Object.entries(frames).map(([k, v]) => [k.slice(k.indexOf(':') + 1), v.frame])), full: Object.fromEntries(Object.entries(frames).map(([k, v]) => [k, v.frame])) }))
    .catch(error => { delete sheets[`${ref}/${name}`]; throw error })
}
const images = {}
function itemImage(path, done) {
  if (images[path]) return images[path].complete && images[path].naturalWidth ? images[path] : null
  const image = images[path] = new Image()
  image.onload = done
  image.src = artUrl(path)
  return null
}

const FRAMES = {
  normal: ['PSSkillFrame', 'PSSkillFrameHighlighted', 'PSSkillFrameActive'],
  notable: ['NotableFrameUnallocated', 'NotableFrameCanAllocate', 'NotableFrameAllocated'],
  keystone: ['KeystoneFrameUnallocated', 'KeystoneFrameCanAllocate', 'KeystoneFrameAllocated'],
  jewel: ['JewelFrameUnallocated', 'JewelFrameCanAllocate', 'JewelFrameAllocated'],
  blighted: ['BlightedNotableFrameUnallocated', 'BlightedNotableFrameCanAllocate', 'BlightedNotableFrameAllocated'],
  ascNormal: ['AscendancyFrameNormalUnallocated', 'AscendancyFrameNormalCanAllocate', 'AscendancyFrameNormalAllocated'],
  ascNotable: ['AscendancyFrameNotableUnallocated', 'AscendancyFrameNotableCanAllocate', 'AscendancyFrameNotableAllocated'],
}
const REACH = { keystone: 105, notable: 74, jewel: 74, normal: 50, attribute: 50, start: 45 }

// The nodes a character can see, where they are drawn, and the lines between them.
export function layout(data, className, ascendancy) {
  const classIndex = data.classes.findIndex(c => c.name === className)
  const cls = data.classes[classIndex]
  const asc = cls?.ascendancies.find(a => a?.name === ascendancy)
  const replaced = new Set(data.classes.flatMap(c => [c.swaps, ...c.ascendancies.filter(Boolean).map(a => a.swaps)]).flatMap(s => Object.values(s).map(String)))
  const swaps = { ...cls?.swaps, ...asc?.swaps }
  const home = asc && Object.values(data.nodes).find(n => n.type === 'start' && n.asc === asc.id)
  const base = asc && !home ? cls.ascendancies.find(a => a && Object.keys(asc.swaps).length && a !== asc && asc.id.startsWith(a.id)) : null
  const ascId = base?.id ?? asc?.id
  const origin = home ?? (base && Object.values(data.nodes).find(n => n.type === 'start' && n.asc === base.id))
  const nodes = new Map()
  for (const [id, raw] of Object.entries(data.nodes)) {
    if (replaced.has(id) || (raw.only && raw.only !== asc?.id)) continue
    if (raw.asc && raw.asc !== ascId) continue
    const node = { ...raw, ...(swaps[id] && data.nodes[swaps[id]] && (({ name, icon, stats, type, flavour }) => ({ name, icon, stats, type, flavour }))(data.nodes[swaps[id]])), id: +id }
    if (raw.asc) { node.dx = -asc.x - origin.x; node.dy = -asc.y - origin.y; node.x += node.dx; node.y += node.dy }
    nodes.set(+id, node)
  }
  const edges = []
  for (const a of nodes.values()) {
    for (const to of a.out) {
      const b = nodes.get(to)
      if (!b || a.hidden || b.hidden || a.type === 'mastery' || b.type === 'mastery' || !!a.asc !== !!b.asc) continue
      const arc = a.arcs?.find(c => c[0] === to)
      let center = arc && [arc[2] + (a.dx ?? 0), arc[3] + (a.dy ?? 0)]
      if (!center && a.g === b.g && a.o === b.o && a.o > 0) { const g = data.groups[a.g]; center = [g[0] + (a.dx ?? 0), g[1] + (a.dy ?? 0)] }
      edges.push({ a, b, center })
    }
  }
  const effects = new Map()
  for (const node of nodes.values()) if (node.type === 'mastery' && node.effect) effects.set(node.g, node)
  return { nodes, edges, effects, classIndex, ascIndex: asc ? cls.ascendancies.indexOf(asc) + 1 : 0 }
}

const trace = (path, { a, b, center }) => {
  path.moveTo(a.x, a.y)
  if (!center) return path.lineTo(b.x, b.y)
  const [from, to] = [Math.atan2(a.y - center[1], a.x - center[0]), Math.atan2(b.y - center[1], b.x - center[0])]
  let sweep = to - from
  if (sweep > Math.PI) sweep -= 2 * Math.PI
  if (sweep < -Math.PI) sweep += 2 * Math.PI
  path.arc(center[0], center[1], Math.hypot(a.x - center[0], a.y - center[1]), from, to, sweep < 0)
}

class TreeCanvas {
  constructor(canvas) {
    this.canvas = canvas
    this.context = canvas.getContext('2d', { alpha: false })
    this.view = { x: 0, y: 0, z: 0.12 }
    this.props = {}
    this.observer = new ResizeObserver(() => { this.resize(); this.draw() })
    this.observer.observe(canvas)
    this.resize()
  }
  destroy() { this.observer.disconnect(); cancelAnimationFrame(this.frame) }
  resize() {
    const ratio = devicePixelRatio || 1
    this.width = this.canvas.clientWidth; this.height = this.canvas.clientHeight; this.ratio = ratio
    this.canvas.width = this.width * ratio; this.canvas.height = this.height * ratio
  }
  async load(className, ref) {
    const names = ['skills', 'skills-disabled', 'frame', 'jewel', 'mastery-effect-active', 'mastery-effect-disabled', 'group-background', 'background', `background-${className.toLowerCase()}`]
    const loaded = await Promise.all(names.map(n => sheet(n, ref)))
    this.sheets = Object.fromEntries(names.map((n, i) => [n.startsWith('background-') ? 'class' : n, loaded[i]]))
    this.draw()
  }
  set(props) {
    const old = this.props
    this.props = props
    if (props.map !== old.map || props.allocated !== old.allocated || props.marks !== old.marks) this.paths = null
    if (props.map !== old.map) this.fit()
    this.draw()
  }
  // Frames the passives the character has taken.
  fit() {
    const { map, allocated, inset = 0 } = this.props
    const taken = [...allocated].map(id => map.nodes.get(id)).filter(n => n && !n.asc)
    const [xs, ys] = [taken.map(n => n.x).concat(-2100, 2100), taken.map(n => n.y).concat(-2100, 2100)]
    const [x0, x1, y0, y1] = [Math.min(...xs) - 500, Math.max(...xs) + 500, Math.min(...ys) - 500, Math.max(...ys) + 500]
    const z = Math.min((this.width - inset) / (x1 - x0), this.height / (y1 - y0), 0.35)
    this.view = { x: (x0 + x1) / 2 + inset / 2 / z, y: (y0 + y1) / 2, z }
  }
  center(node) { this.view = { ...this.view, x: node.x + (this.props.inset ?? 0) / 2 / Math.max(this.view.z, 0.22), y: node.y, z: Math.max(this.view.z, 0.22) }; this.draw() }
  world(px, py) { const { x, y, z } = this.view; return [(px - this.width / 2) / z + x, (py - this.height / 2) / z + y] }
  at(px, py) {
    const [x, y] = this.world(px, py)
    let best = null, near = Infinity
    for (const n of this.props.map?.nodes.values() ?? []) {
      const reach = REACH[n.type]
      if (!reach) continue
      const d = Math.hypot(n.x - x, n.y - y)
      if (d < Math.max(reach, 9 / this.view.z) && d < near) { near = d; best = n }
    }
    return best
  }
  zoom(px, py, factor) {
    const [x, y] = this.world(px, py)
    const z = Math.min(0.9, Math.max(0.022, this.view.z * factor))
    this.view = { x: x - (px - this.width / 2) / z, y: y - (py - this.height / 2) / z, z }
    this.draw()
  }
  pan(dx, dy) { this.view.x -= dx / this.view.z; this.view.y -= dy / this.view.z; this.draw() }
  draw() { cancelAnimationFrame(this.frame); this.frame = requestAnimationFrame(() => this.render()) }

  sprite(name, key, x, y, scale = 2) {
    const s = this.sheets[name]
    const f = s.frames[key] ?? s.full[key]
    if (!f) return false
    this.context.drawImage(s.image, f.x, f.y, f.w, f.h, x - f.w * scale / 2, y - f.h * scale / 2, f.w * scale, f.h * scale)
    return true
  }
  icon(node, on, path) {
    const kinds = node.type === 'keystone' ? ['keystone', 'notable', 'normal'] : node.type === 'notable' ? ['notable', 'normal', 'keystone'] : ['normal', 'notable']
    for (const kind of kinds) if (this.sprite(on ? 'skills' : 'skills-disabled', `${kind}${on ? 'Active' : 'Inactive'}:${path}`, node.x, node.y)) return
  }

  render() {
    const c = this.context
    const { map, allocated, heat, matches, path, marks, jewels, choices, choiceData, sets, hover } = this.props
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = '#070605'
    c.fillRect(0, 0, this.canvas.width, this.canvas.height)
    if (!map || !this.sheets) return
    const { x, y, z } = this.view
    const k = z * this.ratio
    if (!this.pattern) this.pattern = c.createPattern(this.sheets.background.image, 'repeat')
    this.pattern.setTransform(new DOMMatrix([z * 4, 0, 0, z * 4, -x * k, -y * k]))
    c.globalAlpha = 0.5; c.fillStyle = this.pattern; c.fillRect(0, 0, this.canvas.width, this.canvas.height); c.globalAlpha = 1
    c.setTransform(k, 0, 0, k, this.canvas.width / 2 - x * k, this.canvas.height / 2 - y * k)
    c.imageSmoothingQuality = 'high'

    const art = Object.keys(this.sheets.class.frames)
    this.sprite('class', art.find(a => a === `Class${map.ascIndex}`) ?? 'Class0', 0, 0)
    this.sprite('group-background', 'MainCircleActive', 0, 0)

    if (!this.paths) {
      this.paths = { off: new Path2D(), near: new Path2D(), on: new Path2D(), add: new Path2D(), drop: new Path2D() }
      this.next = new Set()
      for (const e of map.edges) {
        const [a, b] = [allocated.has(e.a.id) || e.a.type === 'class' || e.a.type === 'start', allocated.has(e.b.id) || e.b.type === 'class' || e.b.type === 'start']
        const added = marks && (marks.add.has(e.a.id) || marks.add.has(e.b.id)) && (marks.add.has(e.a.id) || a) && (marks.add.has(e.b.id) || b)
        const real = allocated.has(e.a.id) || allocated.has(e.b.id)
        trace(added ? this.paths.add : a && b && real ? (marks?.remove.has(e.a.id) || marks?.remove.has(e.b.id) ? this.paths.drop : this.paths.on) : a !== b && real ? this.paths.near : this.paths.off, e)
        if (a !== b && real) this.next.add(a ? e.b.id : e.a.id)
      }
    }
    const line = (p, color, width) => { c.strokeStyle = color; c.lineWidth = width; c.stroke(p) }
    c.lineCap = 'butt'
    line(this.paths.off, '#000', 17); line(this.paths.off, '#463d30', 9)
    line(this.paths.near, '#000', 17); line(this.paths.near, '#7a6747', 9)
    line(this.paths.on, '#000', 20); line(this.paths.on, '#b58a45', 13); line(this.paths.on, '#f4dda0', 5)
    line(this.paths.add, '#7cc35a', 13); line(this.paths.drop, '#d1503f', 13)

    const [x0, y0] = this.world(-80, -80), [x1, y1] = this.world(this.width + 80, this.height + 80)
    const seen = [...map.nodes.values()].filter(n => n.x > x0 - 250 && n.x < x1 + 250 && n.y > y0 - 250 && n.y < y1 + 250)

    if (z > 0.05) {
      const lit = new Set()
      for (const id of allocated) { const n = map.nodes.get(id); if (n?.type === 'notable') lit.add(n.g) }
      for (const n of seen) if (n.type === 'mastery' && n.effect) { c.globalAlpha = lit.has(n.g) ? 0.9 : 0.35; this.sprite(lit.has(n.g) ? 'mastery-effect-active' : 'mastery-effect-disabled', n.effect, n.x, n.y) }
      c.globalAlpha = 1
    }

    if (heat) {
      c.globalCompositeOperation = 'lighter'
      for (const n of seen) {
        const v = heat.values.get(n.id)
        if (!v || v < 0.04) continue
        const r = (n.type === 'notable' || n.type === 'keystone' ? 230 : 130) * (0.75 + v * 0.7)
        const glow = c.createRadialGradient(n.x, n.y, 0, n.x, n.y, r)
        glow.addColorStop(0, `rgb(${heat.color} / ${0.25 + v * 0.75})`); glow.addColorStop(1, `rgb(${heat.color} / 0)`)
        c.fillStyle = glow; c.fillRect(n.x - r, n.y - r, r * 2, r * 2)
      }
      c.globalCompositeOperation = 'source-over'
    }

    const onPath = new Set(path ?? [])
    const dimmed = matches || marks
    for (const n of seen) {
      if (n.type === 'mastery' || n.type === 'class') continue
      const on = allocated.has(n.id)
      if (n.type === 'start') { this.sprite('frame', 'AscendancyStartNode', n.x, n.y); continue }
      c.globalAlpha = dimmed && !on && !matches?.has(n.id) && !marks?.add.has(n.id) ? 0.45 : 1
      const choice = on && choices?.[n.id]
      if (n.type !== 'jewel') this.icon(n, on, (choice && choiceData[choice]?.icon) || n.icon)
      const kind = n.asc ? (n.type === 'notable' ? 'ascNotable' : 'ascNormal') : n.blighted ? 'blighted' : n.type === 'attribute' ? 'normal' : n.type
      const frame = FRAMES[kind] ?? FRAMES.normal
      this.sprite('frame', frame[on ? 2 : this.next.has(n.id) || onPath.has(n.id) ? 1 : 0], n.x, n.y)
      if (n.type === 'jewel' && jewels?.[n.id]) {
        const image = itemImage(jewels[n.id], () => this.draw())
        if (image) c.drawImage(image, n.x - 52, n.y - 52, 104, 104)
      }
    }
    c.globalAlpha = 1

    const ring = (n, color, width = 9, extra = 14) => { c.strokeStyle = color; c.lineWidth = Math.max(width, 1.6 / z); c.beginPath(); c.arc(n.x, n.y, (REACH[n.type] ?? 50) + extra, 0, Math.PI * 2); c.stroke() }
    for (const n of seen) {
      if (sets?.[n.id]) ring(n, sets[n.id] === 1 ? '#d9684b' : '#5fa8dd', 7, 6)
      if (marks?.add.has(n.id)) ring(n, '#8fd36a')
      if (marks?.remove.has(n.id)) ring(n, '#e0574a')
      if (matches?.has(n.id)) ring(n, '#fff2cf', 12, 26)
      if (onPath.has(n.id)) ring(n, allocated.has(n.id) ? '#e0574a' : '#f4dda0', 8)
    }
    if (hover) ring(hover, '#fff', 6, 22)
  }
}

export function TreeView({ map, className, version, view, onHover, onClick, ...props }) {
  const canvas = useRef()
  const tree = useRef()
  useEffect(() => {
    const own = tree.current = new TreeCanvas(canvas.current)
    if (view) view.current = own
    return () => own.destroy()
  }, [])
  useEffect(() => { tree.current.load(className, refOf(version)) }, [className, version])
  useEffect(() => { if (map) tree.current.set({ map, ...props }) })
  const drag = useRef(null)
  const place = e => { const box = canvas.current.getBoundingClientRect(); return [e.clientX - box.left, e.clientY - box.top] }
  return html`<canvas ref=${canvas}
    onWheel=${e => { e.preventDefault(); tree.current.zoom(...place(e), Math.exp(-e.deltaY * 0.0014)) }}
    onPointerDown=${e => { canvas.current.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, moved: false } }}
    onPointerMove=${e => {
      const d = drag.current
      if (d) {
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
        d.moved = true; tree.current.pan(e.clientX - d.x, e.clientY - d.y); d.x = e.clientX; d.y = e.clientY
        onHover?.(null)
      } else onHover?.(tree.current.at(...place(e)), e)
    }}
    onPointerUp=${e => { const d = drag.current; drag.current = null; if (d && !d.moved) { const n = tree.current.at(...place(e)); if (n) onClick?.(n, e) } }}
    onPointerLeave=${() => onHover?.(null)}></canvas>`
}

const REFS = { '0_4': '0.4.0', '0_5': '0.5.5' }
export const refOf = version => REFS[version] ?? 'main'
const loaded = {}
export const treeData = version => loaded[refOf(version)] ??= call('tree', { version }).catch(error => { delete loaded[refOf(version)]; throw error })
