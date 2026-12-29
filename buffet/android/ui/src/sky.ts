// The moving background: shooting stars and a flaring sun, drawn with tiny pixel characters in white and grey.
// Everything is worked out on a grid of characters, 12 times a second, and stops while nobody can see it.
const RAMP = ' .:-=+x*%#@', W = 4, H = 6, FPS = 12
// Each character is 3 by 5 dots, one number per row.
const DOTS: Record<string, number[]> = {'.': [0, 0, 0, 0, 2], ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0], '=': [0, 7, 0, 7, 0], '+': [0, 2, 7, 2, 0], x: [0, 5, 2, 5, 0], '*': [5, 2, 7, 2, 5], '%': [5, 1, 2, 4, 5], '#': [5, 7, 5, 7, 5], '@': [7, 5, 7, 5, 7]}
const GLYPHS = [...RAMP].map(c => (DOTS[c] ?? []).flatMap((row, y) => [4, 2, 1].flatMap((bit, x) => row & bit ? [[x, y]] : [])))
type Star = {x: number, y: number, vx: number, vy: number, tail: number}
type Loop = {at: number, wide: number, high: number, age: number, life: number}

export function sky(canvas: HTMLCanvasElement) {
 const pen = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)'), pick = (a: number, b: number) => a + Math.random() * (b - a)
 let cols = 0, rows = 0, image: ImageData, dots: Uint32Array, light: Float32Array, grain: Float32Array, fixed: number[] = [], stars: Star[] = [], loops: Loop[] = [], wait = .6, sun = false, t = 0, timer = 0
 function size() {
  // Whole screen pixels per dot, so the characters stay sharp.
  const dot = Math.max(1, Math.round(1.5 * devicePixelRatio)) / devicePixelRatio
  cols = Math.ceil(innerWidth / dot / W); rows = Math.ceil(innerHeight / dot / H)
  canvas.width = cols * W; canvas.height = rows * H
  canvas.style.width = `${canvas.width * dot}px`; canvas.style.height = `${canvas.height * dot}px`
  image = pen.createImageData(canvas.width, canvas.height); dots = new Uint32Array(image.data.buffer)
  light = new Float32Array(cols * rows); grain = Float32Array.from(light, () => Math.random())
  fixed = Array.from({length: Math.round(cols * rows / 110)}, () => Math.random() * light.length | 0)
 }
 const add = (x: number, y: number, v: number) => {x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < cols && y < rows && v > light[y * cols + x]) light[y * cols + x] = v}
 function burn(dt: number) {
  // The sun sits half off the right edge. Heights count 1.5 because characters are taller than wide.
  const R = Math.min(cols * .34, rows * .5), cx = cols + R * .38, cy = rows * .5
  for (let y = Math.max(0, Math.floor(cy - R * 1.2)); y < Math.min(rows, cy + R * 1.2); y++) for (let x = Math.max(0, Math.floor(cx - R * 1.8)); x < cols; x++) {
   const dx = x - cx, dy = (y - cy) * 1.5, d = Math.hypot(dx, dy) / R, a = Math.atan2(dy, dx)
   const churn = Math.sin(x * .55 + t * .7) * Math.sin(y * .8 - t * .5) + Math.sin((x + y) * .31 + t * .4)
   const rays = 1 + .5 * Math.sin(a * 9 + t * .35) + .35 * Math.sin(a * 23 - t * .6)
   const v = d < 1 ? .5 + .16 * churn + .35 * d ** 8 : .62 * Math.exp((1 - d) * 5.5) * rays
   if (v > .06) add(x, y, v)
  }
  if (loops.length < 3 && Math.random() < dt * .7) loops.push({at: Math.PI + pick(-.75, .75), wide: pick(.1, .3), high: pick(.35, 1.15), age: 0, life: pick(5, 9)})
  loops = loops.filter(l => (l.age += dt) < l.life)
  for (const l of loops) {
   const k = l.age / l.life, up = Math.min(1, k * 2.4) ** .6, fade = Math.min(1, (1 - k) * 2.5)
   for (let u = 0; u <= 1; u += .012) {
    const lift = Math.sin(Math.PI * u) ** .8, r = R * (1 + l.high * up * lift), a = l.at + l.wide * (2 * u - 1) * (1 + lift * .5), v = fade * (.62 + .38 * Math.sin(u * 16 - t * 5))
    for (let s = 0; s < 3; s++) add(cx + Math.cos(a) * (r - s * 1.1), cy + Math.sin(a) * (r - s * 1.1) / 1.5, v * (1 - s * .3))
   }
  }
 }
 function draw(dt: number) {
  t += dt; light.fill(0)
  // Faint stars that stay in place and twinkle, away from the form when pairing.
  for (const at of fixed) if (sun || at > light.length * .36) light[at] = grain[at] < .15 ? .42 + .1 * Math.sin(t * 1.3 + at) : .1 + .06 * Math.sin(t * (.4 + grain[at]) + at)
  if (sun) burn(dt)
  if ((wait -= dt) < 0) {
   // They cross the middle of the screen, sometimes two at once.
   wait = Math.random() < .3 ? .35 : pick(1.4, 3.6)
   const speed = pick(24, 44), slope = pick(.16, .34)
   stars.push({x: -2, y: rows * (sun ? pick(.16, .5) : pick(.42, .54)), vx: speed, vy: speed * slope, tail: pick(18, 40)})
  }
  stars = stars.filter(s => s.x - s.tail < cols)
  for (const s of stars) {
   s.x += s.vx * dt; s.y += s.vy * dt
   for (let k = s.tail; k >= 0; k -= .5) add(s.x - k, s.y - k * s.vy / s.vx, (1 - k / s.tail) ** 1.5)
   add(s.x - 1, s.y - 1, .4); add(s.x - 1, s.y + 1, .4); add(s.x + 1, s.y, .7)
  }
  dots.fill(0)
  for (let y = 0, at = 0; y < rows; y++) for (let x = 0; x < cols; x++, at++) if (light[at] > 0) {
   // A little grain keeps the shades from forming stripes.
   const v = Math.min(1, light[at] + (light[at] < .17 ? 0 : 1) * (grain[(at + (t * 3 | 0) * 37) % grain.length] - .5) * .14), glyph = GLYPHS[Math.max(0, Math.round(v * 10))]
   if (!glyph.length) continue
   const g = Math.round(70 + 185 * v), ink = 0xff000000 | g << 16 | g << 8 | g, from = y * H * canvas.width + x * W
   for (const [a, b] of glyph) dots[from + b * canvas.width + a] = ink
  }
  pen.putImageData(image, 0, 0)
 }
 function run() {
  clearInterval(timer)
  if (calm.matches) {stars = [{x: cols * .62, y: rows * .5, vx: 10, vy: 2.5, tail: 26}]; wait = 99; draw(0)}
  else if (!document.hidden) timer = window.setInterval(() => draw(1 / FPS), 1000 / FPS)
 }
 size(); run()
 addEventListener('resize', () => {size(); if (calm.matches) run()})
 document.addEventListener('visibilitychange', run); calm.addEventListener('change', run)
 return {flares(on: boolean) {sun = on; canvas.classList.toggle('dim', on); if (!on) loops = []; if (calm.matches) run()}, draw}
}
