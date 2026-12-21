import { hex } from "@scure/base"
import { capacity, plan, type Wallet, type Config, type Coin } from "./bitcoin"

export const defaults: Config = { sf: true, sl: true, depth: 3, balanced: true }
export type Signed = {
  signature: string
  steps: number[]
  txid: string
  raw: string
  dest: string
  sent: number
  fee: number
  digest: string
  address: string
  demo?: boolean
}
type Secret = {
  key: CryptoKey
  iv: Uint8Array<ArrayBuffer>
  cipher: ArrayBuffer
}
type RecordEntry = { wallet: Wallet; secret: Secret; signed?: Signed }
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const open = indexedDB.open("shrincs-signet", 1)
  open.onupgradeneeded = () => open.result.createObjectStore("keys")
  open.onsuccess = () => resolve(open.result)
  open.onerror = () => reject(open.error)
})
async function update<T>(
  run: (store: IDBObjectStore, finish: (v: T) => void) => void
): Promise<T> {
  const database = await db
  return new Promise((resolve, reject) => {
    const tx = database.transaction("keys", "readwrite", {
      durability: "strict",
    })
    let result: T
    tx.oncomplete = () => resolve(result)
    tx.onabort = () =>
      reject(
        tx.error ||
          Error("Wallet changed in another tab. Refresh before signing.")
      )
    run(tx.objectStore("keys"), (value) => {
      result = value
    })
  })
}
export function list() {
  return update<Wallet[]>((store, done) => {
    const req = store.getAll()
    req.onsuccess = () =>
      done(
        req.result
          .map((r: RecordEntry) => r.wallet)
          .sort((a, b) => b.created - a.created)
      )
  })
}
function modify(address: string, fn: (entry: RecordEntry) => boolean) {
  return update<RecordEntry>((store, done) => {
    const req = store.get(address)
    req.onsuccess = () => {
      const entry = req.result
      if (!entry || !fn(entry)) return store.transaction.abort()
      store.put(entry, address)
      done(entry)
    }
  })
}
function job<T>(data: object): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(Error(e.message || "Worker failed"))
    }
    worker.postMessage(data)
  })
}
async function fresh(config: Config) {
  return job<{ secret: Uint8Array<ArrayBuffer>; address: string; pk: string }>({
    task: "generate",
    config,
  })
}
export async function create(config: Config) {
  const { secret, address, pk } = await fresh(config)
  const wallet: Wallet = {
    ...config,
    address,
    pk,
    used: 0,
    created: Date.now(),
  }
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    secret
  )
  secret.fill(0)
  await update<boolean>((store, done) => {
    store.add({ wallet, secret: { key, iv, cipher } }, address)
    done(true)
  })
  return wallet
}
let loading: Promise<Wallet> | undefined
export function initial() {
  return (loading ??= list().then(
    (wallets) =>
      wallets.find((w) => w.address === localStorage.getItem("current")) ??
      wallets[0] ??
      create(defaults)
  ))
}
export async function lastSigned(address: string) {
  return update<Signed | undefined>((store, done) => {
    const req = store.get(address)
    req.onsuccess = () => done(req.result?.signed)
  })
}
async function sign(
  w: Wallet,
  tx: ReturnType<typeof plan>,
  sf: boolean,
  secret: Uint8Array
): Promise<Signed> {
  const { signature, steps } = await job<Pick<Signed, "signature" | "steps">>({
    task: "sign",
    secret,
    msg: tx.digest,
    counter: sf ? w.used : undefined,
    pk: w.pk,
  }).finally(() => secret.fill(0))
  return {
    signature,
    steps,
    raw: tx.serialize(hex.decode(signature)),
    address: w.address,
    digest: hex.encode(tx.digest),
    txid: tx.txid,
    sent: tx.sent,
    fee: tx.fee,
    dest: tx.dest,
  }
}
export async function spend(
  w: Wallet,
  tx: ReturnType<typeof plan>,
  sf: boolean
) {
  const {
    secret: { iv, key, cipher },
  } = await modify(w.address, ({ wallet }) => {
    if (!sf) return wallet.sl
    if (wallet.used !== w.used || wallet.used >= capacity(wallet)) return false
    wallet.used++
    return true
  })
  const secret = new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher)
  )
  const signed = await sign(w, tx, sf, secret)
  await modify(w.address, (entry) => {
    entry.signed = signed
    return true
  })
  return signed
}
export async function example(sf: boolean, config: Config, dest: string) {
  const { secret, pk, address } = await fresh({ ...config, sl: true, sf: true })
  const w = { ...config, sl: true, sf: true, address, pk, used: 0, created: 0 }
  const tx = plan(
    w,
    {
      txid: "00".repeat(32),
      vout: 0,
      value: 100000,
      status: { confirmed: false },
    },
    dest,
    0,
    1,
    sf
  )
  return { ...(await sign(w, tx, sf, secret)), demo: true }
}

export const onPages = import.meta.env.MODE === "pages"
export const faucetUrl = (address: string) =>
  "https://faucet.shrincsnet.com/?address=" + encodeURIComponent(address)
const explorer = "https://mempool.shrincsnet.com"
export const link = (kind: string, id: string) =>
  explorer + "/" + kind + "/" + id
async function request(path: string, data?: string) {
  const url =
    onPages && path.startsWith("/chain/")
      ? explorer + path.replace("/chain/", "/api/")
      : path
  const resp = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(20000),
    ...(data
      ? {
          method: "POST",
          headers: {
            "Content-Type": path.startsWith("/faucet/")
              ? "application/json"
              : "text/plain",
          },
          body: data,
        }
      : {}),
  })
  const body = await resp.text()
  if (body.startsWith("<"))
    throw Error(
      "Network service unavailable. Start the app with npm run dev or npm run preview."
    )
  if (!resp.ok) {
    let message = body
    try {
      message = JSON.parse(body).error || body
    } catch {
      /* Esplora returns plain text. */
    }
    throw Error(message.slice(0, 250) || "Network error " + resp.status)
  }
  return body
}
export async function coins(address: string): Promise<Coin[]> {
  const result = JSON.parse(
    await request("/chain/address/" + address + "/utxo")
  )
  if (!Array.isArray(result)) throw Error("Unexpected explorer response")
  return result.sort((a, b) => b.value - a.value)
}
export async function claim(address: string) {
  const { challenge, bits } = JSON.parse(await request("/faucet/challenge"))
  const nonce = await job<string>({ task: "solve", challenge, bits })
  const info = JSON.parse(
    await request(
      "/faucet/claim",
      JSON.stringify({ address, sats: 100000, challenge, nonce })
    )
  )
  if (!/^[0-9a-f]{64}$/.test(info.txid))
    throw Error(info.error || "No transaction ID in faucet response.")
  return info.txid as string
}
export async function broadcast(signed: Signed) {
  if (signed.demo) throw Error("Example transactions cannot be broadcast.")
  const txid = await request("/chain/tx", signed.raw)
  if (txid.trim() !== signed.txid)
    throw Error("Unexpected transaction ID returned by the explorer.")
}
