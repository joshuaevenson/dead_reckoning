export type Point = { x: number, y: number }
export const chart = {
  Vesta: { x: 0, y: 6 },
  Iris: { x: 4, y: 2 },
  Juno: { x: 4, y: 10 },
  Ceres: { x: 8, y: 6 },
  Pallas: { x: 12, y: 2 },
  Rhea: { x: 12, y: 10 },
  Titan: { x: 16, y: 6 },
} satisfies Record<string, Point>
export type Port = keyof typeof chart
export const ports = Object.keys(chart) as Port[]
const roads: [Port, Port][] = [
  ['Vesta', 'Iris'], ['Iris', 'Ceres'], ['Ceres', 'Pallas'], ['Pallas', 'Titan'],
  ['Vesta', 'Juno'], ['Juno', 'Ceres'], ['Ceres', 'Rhea'], ['Rhea', 'Titan'],
]

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const portAt = (p: Point) => ports.find(name => distance(p, chart[name]) < 0.001)

export function sector(p: Point) {
  return ports.reduce((a, b) => distance(p, chart[a]) < distance(p, chart[b]) ? a : b)
}

export function describe(p: Point) {
  const name = portAt(p)
  if (name) return name
  const nearest = sector(p)
  return `near ${nearest} (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`
}

export type Leg = { to: Port, speed: number }
const openSpeed = 0.58

// A column already on a road can continue in either direction after a new order.
function speed(p: Point, to: Port) {
  for (const [a, b] of roads) {
    if (a !== to && b !== to) continue
    if (distance(chart[a], p) + distance(p, chart[b]) < distance(chart[a], chart[b]) + 0.001) return 1
  }
  return openSpeed
}

export function route(start: Point, goal: Port, direct = false): Leg[] {
  if (portAt(start) === goal) return []
  const frontier = [{ point: start, hours: 0, legs: [] as Leg[] }]
  const visited = new Set<Port>()
  while (frontier.length) {
    frontier.sort((a, b) => b.hours - a.hours)
    const { point, hours, legs } = frontier.pop()!
    const here = portAt(point)
    if (here === goal) return legs
    if (here && visited.has(here)) continue
    if (here) visited.add(here)
    for (const to of ports) {
      if (visited.has(to) || (direct && to !== goal)) continue
      const rate = speed(point, to)
      frontier.push({
        point: chart[to], hours: hours + distance(point, chart[to]) / rate,
        legs: [...legs, { to, speed: rate }],
      })
    }
  }
  throw new Error('Unreachable destination')
}

export function travelHours(start: Point, legs: Leg[], forced: boolean) {
  let hours = 0
  for (const leg of legs) {
    hours += distance(start, chart[leg.to]) / leg.speed
    start = chart[leg.to]
  }
  return Math.ceil(hours * 4 / (forced ? 1.5 : 1)) / 4
}
