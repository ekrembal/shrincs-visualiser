import init, { generate, public_key, sign, trace } from "../wasm/shrincs"
import { hex } from "@scure/base"
import { sha256 } from "@noble/hashes/sha2.js"
import { commitment, type Config } from "./bitcoin"
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
function solve(challenge: string, bits: number) {
  if (!challenge || !Number.isInteger(bits) || bits < 1 || bits > 24)
    throw Error("Unexpected faucet challenge")
  const encoder = new TextEncoder()
  for (let i = 0; i < 100000000; i++) {
    const digest = sha256(encoder.encode(challenge + ":" + i))
    if (
      Math.clz32(new DataView(digest.buffer, digest.byteOffset).getUint32(0)) >=
      bits
    )
      return String(i)
  }
  throw Error("Challenge expired. Try again.")
}
type Job =
  | { task: "generate"; config: Config }
  | {
      task: "sign"
      secret: Uint8Array
      msg: Uint8Array
      counter?: number
      pk: string
    }
  | { task: "solve"; challenge: string; bits: number }
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    if (data.task === "solve")
      return postMessage({ result: solve(data.challenge, data.bits) })
    await init()
    if (data.task === "generate") {
      const { sf, sl, depth, balanced, single } = data.config
      const secret = generate(
        random(48),
        single || balanced,
        !sf ? 0 : single ? 1 : depth,
        sl ? new Uint8Array() : new Uint8Array(16),
        sf && single ? random(16) : new Uint8Array()
      )
      const pk = hex.encode(public_key(secret))
      postMessage({ result: { pk, secret, address: commitment(pk).address } })
    } else {
      const sig = sign(data.secret, data.msg, data.counter, random(16))
      const steps = trace(hex.decode(data.pk), data.msg, sig)
      postMessage({ result: { signature: hex.encode(sig), steps: [...steps] } })
    }
  } catch (e) {
    postMessage({ error: String(e) })
  }
}
