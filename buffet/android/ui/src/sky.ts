// The moving backgrounds, drawn with tiny pixel characters in white and grey: shooting stars while pairing, and a sun
// that sets behind the first card. Worked out on a grid of characters, 12 times a second, and still while nobody can see it.
const RAMP = ' .:-=+x*%#@', W = 4, H = 6, FPS = 12
// Each character is 3 by 5 dots, one number per row.
const DOTS: Record<string, number[]> = {'.': [0, 0, 0, 0, 2], ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0], '=': [0, 7, 0, 7, 0], '+': [0, 2, 7, 2, 0], x: [0, 5, 2, 5, 0], '*': [5, 2, 7, 2, 5], '%': [5, 1, 2, 4, 5], '#': [5, 7, 5, 7, 5], '@': [7, 5, 7, 5, 7]}
const GLYPHS = [...RAMP].map(c => (DOTS[c] ?? []).flatMap((row, y) => [4, 2, 1].flatMap((bit, x) => row & bit ? [[x, y]] : [])))
type Star = {x: number, y: number, vx: number, vy: number, tail: number}
type Loop = {at: number, wide: number, high: number, age: number, life: number}
const pick = (a: number, b: number) => a + Math.random() * (b - a)

/* A grid of characters on a canvas. `frame` lights it up, once for every tick. */
function grid(canvas: HTMLCanvasElement, room: () => [number, number], frame: (g: Any, dt: number) => void, still: (g: Any) => void) {
 const pen = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), g: Any = {cols: 0, rows: 0, t: 0, light: null, grain: null, add(x: number, y: number, v: number) {x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < g.cols && y < g.rows && v > g.light[y * g.cols + x]) g.light[y * g.cols + x] = v}}
 let image: ImageData, dots: Uint32Array, timer = 0, on = false
 function size() {
  // Whole screen pixels per dot, so the characters stay sharp.
  const dot = Math.max(1, Math.round(1.5 * devicePixelRatio)) / devicePixelRatio, [wide, high] = room()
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
   const v = Math.min(1, light[at] + (light[at] < .17 ? 0 : 1) * (grain[(at + (t * 3 | 0) * 37) % grain.length] - .5) * .14), glyph = GLYPHS[Math.max(0, Math.round(v * 10))]
   if (!glyph.length) continue
   const c = Math.round(70 + 185 * v), ink = 0xff000000 | c << 16 | c << 8 | c, from = y * H * canvas.width + x * W
   for (const [a, b] of glyph) dots[from + b * canvas.width + a] = ink
  }
  pen.putImageData(image, 0, 0)
 }
 function run() {
  clearInterval(timer)
  if (!on) return
  if (calm.matches) {still(g); draw(0)} else if (!document.hidden) timer = window.setInterval(() => draw(1 / FPS), 1000 / FPS)
 }
 const again = () => {size(); if (on) draw(0)}
 size()
 addEventListener('resize', again); document.addEventListener('visibilitychange', run); calm.addEventListener('change', run)
 return {go(yes: boolean) {if (on === yes) return; on = yes; if (yes) draw(0); run()}, stop() {on = false; clearInterval(timer); removeEventListener('resize', again); document.removeEventListener('visibilitychange', run); calm.removeEventListener('change', run)}}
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
 return {run(on: boolean) {canvas.hidden = !on; g.go(on)}}
}

/* The sun over the first card. More agents at work means more flares. It makes room for the line that ends at `text`. */
export function sun(canvas: HTMLCanvasElement) {
 let busy = 0, text = 0, loops: Loop[] = [], stars: Star[] = [], wait = pick(3, 8), heat = 0
 const g = grid(canvas, () => [Math.min(innerWidth, 460), canvas.parentElement.offsetHeight || 120], (g, dt) => {
  // The title and the line under it are on the left.
  const end = text / canvas.offsetWidth * g.cols
  twinkle(g, 0, (x, y) => x > Math.max(g.cols * .6, end + 1) || y < g.rows * .3)
  heat += ((busy ? 1 : .35) - heat) * Math.min(1, dt * 1.5)
  // Heights count 1.5 because characters are taller than wide. Its middle is on the card's edge.
  const {t, rows, cols} = g, R = 9.5, cx = Math.min(cols - 4, Math.max(cols - 13, end + R)), cy = rows + 1.2, from = Math.max(cols * .5, end - 2), near = (x: number) => Math.min(1, Math.max(0, (x - from) / 7))
  for (let y = 0; y < rows; y++) for (let x = Math.max(0, Math.floor(cx - R * 3.4)); x < cols; x++) {
   const dx = x - cx, dy = (y - cy) * 1.5, d = Math.hypot(dx, dy) / R, a = Math.atan2(dy, dx)
   const churn = Math.sin(x * .55 + t * .7) * Math.sin(y * .8 - t * .5) + Math.sin((x + y) * .31 + t * .4), rays = 1 + .5 * Math.sin(a * 9 + t * .35) + .35 * Math.sin(a * 23 - t * .6)
   const v = d < 1 ? .5 + .16 * churn + .35 * d ** 8 : (.4 + .3 * heat) * Math.exp((1 - d) * (4.6 - 1.4 * heat)) * rays
   if (v > .06) g.add(x, y, v * near(x))
  }
  if (loops.length < Math.min(4, busy + 1) && Math.random() < dt * (.12 + .5 * heat)) loops.push({at: -Math.PI / 2 + pick(-1.1, 1.1), wide: pick(.14, .36), high: pick(.3, .5 + .7 * heat), age: 0, life: pick(4, 8)})
  loops = loops.filter(l => (l.age += dt) < l.life)
  for (const l of loops) {
   const k = l.age / l.life, up = Math.min(1, k * 2.4) ** .6, fade = Math.min(1, (1 - k) * 2.5)
   for (let u = 0; u <= 1; u += .02) {
    const lift = Math.sin(Math.PI * u) ** .8, r = R * (1 + l.high * up * lift), a = l.at + l.wide * (2 * u - 1) * (1 + lift * .5), v = fade * (.62 + .38 * Math.sin(u * 16 - t * 5))
    for (let s = 0; s < 2; s++) {const x = cx + Math.cos(a) * (r - s * 1.1); g.add(x, cy + Math.sin(a) * (r - s * 1.1) / 1.5, v * (1 - s * .3) * near(x))}
   }
  }
  if ((wait -= dt) < 0) {wait = pick(7, 16); const v = pick(26, 40); stars.push({x: -2, y: rows * pick(.02, .2), vx: v, vy: v * pick(.02, .07), tail: pick(12, 24)})}
  stars = shoot(g, stars, dt)
 }, () => {loops = [{at: -1.9, wide: .3, high: .7, age: 2, life: 9}]; stars = []; wait = 99; heat = 1})
 return {run(on: boolean, n: number, end: number) {busy = n; text = end; g.go(on)}, stop: g.stop}
}
