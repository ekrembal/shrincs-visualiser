import { bech32, bech32m, hex } from "@scure/base"
import { sha256 } from "@noble/hashes/sha2.js"

export type Config = {
  sf: boolean
  sl: boolean
  single?: boolean
  balanced: boolean
  depth: number
}
export type Wallet = Config & {
  address: string
  pk: string
  used: number
  created: number
}
export type Coin = {
  txid: string
  vout: number
  value: number
  status: { confirmed: boolean }
}
export const capacity = (c: Config) =>
  !c.sf ? 0 : c.single ? 1 : c.balanced ? 2 ** c.depth : c.depth + 1
export const pathDepth = (c: Config, n: number) =>
  c.single ? 1 : c.balanced ? c.depth : Math.min(n + 1, c.depth)
export const sigSize = (d: number) =>
  d === 0 ? 5777 : 531 + Math.ceil(Math.min(64, d) / 8) + 16 * d
export const bytes = (...data: number[]) => Uint8Array.from(data)
export const join = (...parts: Uint8Array[]) =>
  Uint8Array.from(parts.flatMap((part) => Array.from(part)))
function tagged(tag: string, ...data: Uint8Array[]) {
  const prefix = sha256(new TextEncoder().encode(tag))
  return sha256(join(prefix, prefix, ...data))
}
function le(n: number, len = 4) {
  if (!Number.isSafeInteger(n) || n < 0 || n >= 2 ** (len * 8))
    throw Error("Invalid transaction integer")
  return Uint8Array.from(
    { length: len },
    (_, i) => Math.floor(n / 256 ** i) & 255
  )
}
const field = (x: Uint8Array) =>
  join(x.length < 253 ? bytes(x.length) : join(bytes(253), le(x.length, 2)), x)
export function commitment(pk: string) {
  const key = hex.decode(pk)
  if (key.length !== 48) throw Error("Expected a 48-byte public key")
  const script = join(bytes(48), key, bytes(0xd2))
  const root = tagged("TapLeaf", bytes(0xc0), field(script))
  const address = bech32m.encode("tb", [2, ...bech32m.toWords(root)])
  return { script, root, address, spk: join(bytes(0x52, 32), root) }
}
function outputScript(address: string) {
  try {
    const codec = address.toLowerCase().startsWith("tb1q") ? bech32 : bech32m
    const {
      prefix,
      words: [v, ...words],
    } = codec.decode(address as `${string}1${string}`)
    const data = codec.fromWords(words)
    if (
      prefix === "tb" &&
      ((v === 0 && [20, 32].includes(data.length)) ||
        ((v === 1 || v === 2) && data.length === 32))
    )
      return join(bytes(v ? 80 + v : 0), field(data))
  } catch {
    /* Use one message for malformed and wrong-network addresses. */
  }
  throw Error("Enter a valid tb1q, tb1p or tb1z address on SHRINCSnet.")
}
export function plan(
  w: Wallet,
  coin: Coin,
  dest: string,
  amount: number,
  rate: number,
  stateful: boolean
) {
  const { script, root, spk, address } = commitment(w.pk)
  if (address !== w.address) throw Error("Wallet commitment mismatch")
  if (stateful ? w.used >= capacity(w) : !w.sl)
    throw Error("Signing path unavailable")
  const recipient = outputScript(dest)
  const selfTransfer = dest.toLowerCase() === address
  if (selfTransfer && !w.sl && w.used + 1 >= capacity(w))
    throw Error(
      "This is the last signing key. Sending back to this address would lock the funds. Send the full output to another address."
    )
  if (!Number.isSafeInteger(rate) || rate < 1 || rate > 100)
    throw Error("Use a rate of 1–100 sat/vB.")
  if (
    !/^[a-f0-9]{64}$/i.test(coin.txid) ||
    !Number.isSafeInteger(coin.value) ||
    coin.value <= 0
  )
    throw Error("Invalid funding output")
  const version = le(2),
    lock = le(0),
    sequence = le(0xfffffffd)
  const outpoint = join(hex.decode(coin.txid).reverse(), le(coin.vout))
  const input = join(outpoint, bytes(0), sequence)
  const length = sigSize(stateful ? pathDepth(w, w.used) : 0)
  const witness = (sig: Uint8Array) =>
    join(bytes(3), field(sig), field(script), field(bytes(0xc1)))
  const output = (value: number, script: Uint8Array) =>
    join(le(value, 8), field(script))
  const stripped = (outputs: Uint8Array, count: number) =>
    join(version, bytes(1), input, bytes(count), outputs, lock)
  const vsize = (outputs: Uint8Array) =>
    stripped(outputs, 1).length +
    Math.ceil((2 + witness(new Uint8Array(length)).length) / 4)
  const one = output(0, recipient)
  const max = coin.value - vsize(one) * rate
  const sent = amount === 0 ? max : amount
  if (!Number.isSafeInteger(sent) || sent < 546 || sent > max)
    throw Error(
      "Amount must be at least 546 sats and fit the selected output after fees."
    )
  const change = max - sent - 43 * rate
  if (sent !== max && change < 546)
    throw Error(
      "Change below 546 sats. Reduce the amount or send the full output."
    )
  if (sent !== max && !w.sl && w.used + 1 >= capacity(w))
    throw Error(
      "Last stateful leaf. Send the full output to avoid unspendable change."
    )
  if (selfTransfer && sent !== max && !w.sl && capacity(w) - w.used < 3)
    throw Error(
      "A partial self-transfer creates two outputs. Send all to leave one spendable output."
    )
  const outputs = join(
    output(sent, recipient),
    ...(sent === max ? [] : [output(change, spk)])
  )
  const count = sent === max ? 1 : 2
  const raw = stripped(outputs, count)
  const digest = tagged(
    "TapSighash",
    bytes(0, 0),
    version,
    lock,
    sha256(outpoint),
    sha256(le(coin.value, 8)),
    sha256(field(spk)),
    sha256(sequence),
    sha256(outputs),
    bytes(2),
    le(0),
    root,
    bytes(3),
    le(0xffffffff)
  )
  return {
    dest,
    selfTransfer,
    sent,
    fee: vsize(outputs) * rate,
    vsize: vsize(outputs),
    change: count === 2 ? change : 0,
    digest,
    length,
    txid: hex.encode(sha256(sha256(raw)).reverse()),
    serialize(sig: Uint8Array) {
      if (sig.length !== length) throw Error("Unexpected signature size")
      return hex.encode(
        join(version, bytes(0, 1), raw.slice(4, -4), witness(sig), lock)
      )
    },
  }
}

export type Part = {
  name: string
  start: number
  size: number
  data: string
  kind: string
}
export function parseSignature(value: string) {
  const raw = value.trim().replace(/^0x/i, "").replace(/\s/g, "").toLowerCase()
  if (!/^[0-9a-f]+$/.test(raw) || raw.length % 2)
    throw Error("Paste a SHRINCS signature in hexadecimal.")
  const d = 255 - parseInt(raw.slice(0, 2), 16)
  const expected = sigSize(d)
  const size = raw.length / 2
  if (size !== expected && size !== expected + 1)
    throw Error(
      "Expected " +
        expected +
        " bytes plus an optional sighash byte. Received " +
        size +
        "."
    )
  let start = 0
  const parts: Part[] = []
  const take = (name: string, n: number, kind: string) => {
    const data = raw.slice(2 * start, 2 * (start + n))
    parts.push({ name, start, size: n, data, kind })
    start += n
    return data
  }
  take("Indicator", 1, "meta")
  take("Randomizer R", 16, "meta")
  let index = ""
  if (d) {
    const idx = BigInt(
      "0x" + take("Leaf index", Math.ceil(Math.min(64, d) / 8), "meta")
    )
    if (idx >= 1n << BigInt(d)) throw Error("Leaf index exceeds tree width.")
    index = idx.toString()
    take("WOTS+C counter", 2, "wots")
    take("WOTS+C chains", 512, "wots")
    take("FXMSS authentication path", 16 * d, "auth")
  } else {
    for (let i = 0; i < 10; i++) take("FORS tree " + i, 224, "fors")
    for (let i = 0; i < 5; i++) {
      take("XMSS " + i + " · WOTS+TW", 560, "wots")
      take("XMSS " + i + " · authentication path", 144, "auth")
    }
  }
  if (
    size > start &&
    !["01", "02", "03", "81", "82", "83"].includes(
      take("Sighash type", 1, "meta")
    )
  )
    throw Error("Invalid explicit sighash type.")
  return { parts, d, size, index, raw }
}
