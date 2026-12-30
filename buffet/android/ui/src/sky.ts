// The moving backgrounds, drawn with tiny pixel characters in white and grey: shooting stars while pairing, and smoke and a
// sun behind the app. Worked out on a grid of characters, 12 times a second. They stop only while the app is not on screen.
const RAMP = ' .:-=+x*%#@', SOFT = ' ..::+x*%#@', W = 4, H = 6, FPS = 12
// Each character is 3 by 5 dots, one number per row.
const DOTS: Record<string, number[]> = {'.': [0, 0, 0, 0, 2], ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0], '=': [0, 7, 0, 7, 0], '+': [0, 2, 7, 2, 0], x: [0, 5, 2, 5, 0], '*': [5, 2, 7, 2, 5], '%': [5, 1, 2, 4, 5], '#': [5, 7, 5, 7, 5], '@': [7, 5, 7, 5, 7]}
const [GLYPHS, MIST] = [RAMP, SOFT].map(ramp => [...ramp].map(c => (DOTS[c] ?? []).flatMap((row, y) => [4, 2, 1].flatMap((bit, x) => row & bit ? [[x, y]] : []))))
type Star = {x: number, y: number, vx: number, vy: number, tail: number}
type Loop = {at: number, wide: number, high: number, age: number, life: number}
const pick = (a: number, b: number) => a + Math.random() * (b - a)

/* A grid of characters on a canvas. `frame` lights it up, once for every tick. */
function grid(canvas: HTMLCanvasElement, room: () => [number, number], frame: (g: Any, dt: number) => void, still: (g: Any) => void, fine = false) {
 const pen = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), g: Any = {cols: 0, rows: 0, t: 0, light: null, grain: null, ink: 0, unit: 1, add(x: number, y: number, v: number) {x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < g.cols && y < g.rows && v > g.light[y * g.cols + x]) g.light[y * g.cols + x] = v}}
 let image: ImageData, dots: Uint32Array, timer = 0, on = false
 function size() {
  // Whole screen pixels per dot, so the characters stay sharp.
  const dot = Math.max(1, Math.round((fine ? 1.2 : 1.5) * devicePixelRatio)) / devicePixelRatio, [wide, high] = room()
  g.unit = 6 / (dot * W)
  g.cols = Math.max(1, Math.ceil(wide / dot / W)); g.rows = Math.max(1, Math.ceil(high / dot / H))
  canvas.width = g.cols * W; canvas.height = g.rows * H
  canvas.style.width = `${canvas.width * dot}px`; canvas.style.height = `${canvas.height * dot}px`
  image = pen.createImageData(canvas.width, canvas.height); dots = new Uint32Array(image.data.buffer)
  g.light = new Float32Array(g.cols * g.rows); g.grain = Float32Array.from(g.light, () => Math.random())
  g.fixed = Array.from({length: Math.round(g.cols * g.rows / 110)}, () => Math.random() * g.light.length | 0)
 }
 function draw(dt: number) {
  g.t += dt; g.light.fill(0); frame(g, dt); dots.fill(0)
  const {light, grain, cols, rows, t} = g
  for (let y = 0, at = 0; y < rows; y++) for (let x = 0; x < cols; x++, at++) if (light[at] > 0) {
   // A little grain keeps the shades from forming stripes.
   const v = Math.min(1, light[at] + (light[at] < .17 ? 0 : 1) * (grain[(at + (t * 3 | 0) * 37) % grain.length] - .5) * .14), glyph = (g.ink ? MIST : GLYPHS)[Math.max(0, Math.round(v * 10))]
   if (!glyph.length) continue
   const c = Math.round(g.ink ? (20 + 235 * v ** 1.7) * g.ink : 70 + 185 * v), ink = 0xff000000 | c << 16 | c << 8 | c, from = y * H * canvas.width + x * W
   for (const [a, b] of glyph) dots[from + b * canvas.width + a] = ink
  }
  pen.putImageData(image, 0, 0)
 }
 function run() {
  clearInterval(timer)
  if (!on) return
  if (calm.matches) {still(g); draw(0)} else if (!document.hidden) timer = window.setInterval(() => draw(1 / FPS), 1000 / FPS)
 }
 const again = () => {if (on) {size(); draw(0)}}
 addEventListener('resize', again); document.addEventListener('visibilitychange', run); calm.addEventListener('change', run)
 return {go(yes: boolean) {if (on === yes) return; on = yes; if (yes) {size(); draw(0)} run()}, still() {if (on && calm.matches) run()}}
}
type Any = any
function shoot(g: Any, stars: Star[], dt: number) {
 for (const s of stars) {
  s.x += s.vx * dt; s.y += s.vy * dt
  for (let k = s.tail; k >= 0; k -= .5) g.add(s.x - k, s.y - k * s.vy / s.vx, (1 - k / s.tail) ** 1.5)
  g.add(s.x - 1, s.y - 1, .4); g.add(s.x - 1, s.y + 1, .4); g.add(s.x + 1, s.y, .7)
 }
 return stars.filter(s => s.x - s.tail < g.cols)
}
const twinkle = (g: Any, from: number, free = (_x: number, _y: number) => true) => {for (const at of g.fixed) if (at > g.light.length * from && free(at % g.cols, at / g.cols)) g.light[at] = g.grain[at] < .15 ? .42 + .1 * Math.sin(g.t * 1.3 + at) : .1 + .06 * Math.sin(g.t * (.4 + g.grain[at]) + at)}

/* Pairing: stars that stay in place, away from the form, and ones that shoot across the middle, sometimes two at once. */
export function night(canvas: HTMLCanvasElement) {
 let stars: Star[] = [], wait = .6
 // Large letters make the form longer. The shooting stars stay below it.
 const under = (rows: number) => (document.getElementById('pairForm')?.getBoundingClientRect().bottom ?? 0) / innerHeight * rows
 const g = grid(canvas, () => [innerWidth, innerHeight], (g, dt) => {
  twinkle(g, .36)
  if ((wait -= dt) < 0) {wait = Math.random() < .3 ? .35 : pick(1.4, 3.6); const v = pick(24, 44); stars.push({x: -2, y: Math.max(g.rows * pick(.42, .54), under(g.rows)), vx: v, vy: v * pick(.16, .34), tail: pick(18, 40)})}
  stars = shoot(g, stars, dt)
 }, g => {stars = [{x: g.cols * .62, y: g.rows * .5, vx: 10, vy: 2.5, tail: 26}]; wait = 99})
 return {run(on: boolean) {g.go(on)}}
}

/* Behind the app: smoke that drifts over the whole screen, a sun that glides to another place on every tab, and shooting stars.
   More agents at work means more flares. Pages with a lot to read get a darker one. */
export type Place = 'agents' | 'tasks' | 'activity' | 'usage' | 'page'
const SUNS: Record<Place, (cols: number, rows: number, line: (px: number) => number) => [x: number, y: number, r: number]> = {
 agents: (c, _, line) => [c * .8, line(134), 9.5], tasks: (c, _, line) => [c * .87, line(78), 6.5], activity: (c, _, line) => [c * .84, line(112), 8], usage: (c, r) => [c * .5, r, 17], page: (c, r) => [c * .72, r + 12, 15]
}
export function space(canvas: HTMLCanvasElement) {
 let busy = 0, place: Place = 'agents', loops: Loop[] = [], stars: Star[] = [], wait = 2, heat = .35, ink = 1, at: number[] | null = null
 // The keyboard makes the window shorter. The sky keeps its size, so it does not jump.
 let wide = 0, high = 0
 const room = (): [number, number] => {high = innerWidth === wide ? Math.max(high, innerHeight) : innerHeight; wide = innerWidth; return [wide, high]}
 const g = grid(canvas, room, (g, dt) => {
  const {t, rows, cols, light} = g, ease = Math.min(1, dt * 2.2), text = Number(document.documentElement.style.getPropertyValue('--text')) || 1
  const to = SUNS[place](cols, rows, px => px * text / high * rows)
  at = at ? at.map((v, k) => v + (to[k] - v) * ease) : [...to]
  heat += ((busy ? 1 : .35) - heat) * Math.min(1, dt * 1.5); ink += ((place === 'page' ? .34 : 1) - ink) * Math.min(1, dt * 7); g.ink = ink
  const [cx, cy] = at, u = g.unit, R = at[2] * u, reach = 3.2, top = 126 * text / high * rows * 1.5
  // Heights count 1.5 because characters are taller than wide.
  for (let y = 0, n = 0; y < rows; y++) {
   const h = y * 1.5 / u, bend = 1.9 * Math.sin(h * .031 + t * .17) + .8 * Math.sin(h * .083 - t * .23), dy = (y - cy) * 1.5
   // The title and the line under it are on the left, above the sun's middle.
   const free = y < cy ? cols * .5 : -9, soft = h * u < top ? .55 : 1
   for (let x = 0; x < cols; x++, n++) {
    const w = x / u, smoke = Math.sin(w * .055 + bend + t * .21) + Math.sin(h * .052 - w * .034 - t * .29 + bend * .6) + .5 * Math.sin(w * .13 + h * .09 + t * .4)
    let v = smoke > .15 ? Math.min(.46, (smoke - .15) * .24) * soft : 0
    const dx = x - cx, d = Math.hypot(dx, dy) / R
    if (d < reach) {
     const a = Math.atan2(dy, dx), near = Math.min(1, Math.max(0, (x - free) / 7))
     // On the ball the grain turns with it, and gets narrower towards the edge.
     const lon = d < 1 ? Math.atan2(dx / R, Math.sqrt(1 - d * d)) * 4 + t * .35 : 0, lat = dy / R * 4, churn = d < 1 ? Math.sin(lon * 1.7 + 1.3 * Math.sin(lat * 1.4 + t * .2)) * Math.sin(lat * 2.1 - t * .25 + Math.sin(lon)) + .5 * Math.sin(lon * 3.1 - lat * 2.3 + t * .5) : 0, rays = 1 + .5 * Math.sin(a * 9 + t * .35) + .35 * Math.sin(a * 23 - t * .6)
     const shine = (d < 1 ? .6 + .27 * churn + .3 * d ** 6 : (.5 + .3 * heat) * Math.exp((1 - d) * (4.6 - 1.4 * heat)) * rays) * near
     v = d < 1 ? Math.max(shine, v * (1 - near)) : Math.max(v, shine)
    }
    light[n] = v
   }
  }
  twinkle(g, 0, (x, y) => light[(y | 0) * cols + x] < .05)
  if (loops.length < Math.min(4, busy + 1) && Math.random() < dt * (.12 + .5 * heat)) loops.push({at: -Math.PI / 2 + pick(-1.1, 1.1), wide: pick(.14, .36), high: pick(.3, .5 + .7 * heat), age: 0, life: pick(4, 8)})
  loops = loops.filter(l => (l.age += dt) < l.life)
  for (const l of loops) {
   const k = l.age / l.life, up = Math.min(1, k * 2.4) ** .6, fade = Math.min(1, (1 - k) * 2.5)
   for (let u = 0; u <= 1; u += .02) {
    const lift = Math.sin(Math.PI * u) ** .8, r = R * (1 + l.high * up * lift), a = l.at + l.wide * (2 * u - 1) * (1 + lift * .5), v = fade * (.7 + .3 * Math.sin(u * 16 - t * 5))
    for (let s = 0; s < 2; s++) {const x = cx + Math.cos(a) * (r - s * 1.1), y = cy + Math.sin(a) * (r - s * 1.1) / 1.5; g.add(x, y, v * (1 - s * .3) * Math.min(1, Math.max(0, (x - cols * .5 + (y < cy ? 0 : 99)) / 7)))}
   }
  }
  if ((wait -= dt) < 0) {wait = pick(3, 8); const v = pick(26, 40) * u; stars.push({x: -2, y: rows * pick(.02, .8), vx: v, vy: v * pick(.06, .22), tail: pick(14, 30) * u})}
  stars = shoot(g, stars, dt)
 }, () => {loops = [{at: -1.9, wide: .3, high: .7, age: 2, life: 9}]; stars = []; wait = 99; heat = 1; ink = place === 'page' ? .34 : 1; at = null}, true)
 return {run(on: boolean) {g.go(on)}, look(where: Place, working: number) {const moved = where !== place; place = where; busy = working; if (moved) g.still()}}
}
