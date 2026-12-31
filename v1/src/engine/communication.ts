/** Transport opaque payloads without interpreting their contents or recipients. */
import { distance, stepHours, type Point } from './world.js'

export interface Packet<Payload> {
  recipient: string
  arrives: number
  payload: Payload
}

/** Calculate courier transit once at dispatch, with a minimum of one physical step. */
export function deliveryHour(hour: number, origin: Point, destination: Point) {
  return hour + Math.max(1, Math.ceil(distance(origin, destination))) * stepHours
}

/** Remove only packets that have reached their destination, in arrival order. */
export function collectArrivals<Payload>(packets: Packet<Payload>[], hour: number) {
  packets.sort((first, second) => first.arrives - second.arrives)
  const future = packets.findIndex(packet => packet.arrives > hour)
  return packets.splice(0, future < 0 ? packets.length : future)
}
