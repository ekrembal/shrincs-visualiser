import { useEffect, useState } from "react"

import { hex } from "@scure/base"
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Droplets,
  ExternalLink,
  Layers3,
  Minus,
  Network,
  Plus,
  ScanLine,
  SlidersHorizontal,
  WalletCards,
} from "lucide-react"
import { Button } from "./ui/button"
import { Switch } from "./ui/switch"
import { Options, Data, CopyText, fmt } from "./common"
import { Diagram } from "./Diagram"
import {
  capacity,
  commitment,
  pathDepth,
  sigSize,
  type Config,
  type Wallet,
} from "../lib/bitcoin"
import { link, onPages } from "../lib/wallet"

export function Configuration({
  config: c,
  onChange,
  used,
}: {
  config: Config
  onChange: (c: Config) => void
  used: number
}) {
  const set = (patch: Partial<Config>) => onChange({ ...c, ...patch })
  const size = used < capacity(c) ? sigSize(pathDepth(c, used)) : 0
  return (
    <section className="panel config">
      <div className="panelhead">
        <h2>
          <SlidersHorizontal />
          Configuration
        </h2>
      </div>
      <div className="settings">
        <div className="row between">
          <h3>
            <span className="symbol blue">
              <Network />
            </span>
            Stateful <small>FXMSS</small>
          </h3>
          <Switch
            aria-label="Stateful signing"
            disabled={!c.sl}
            checked={c.sf}
            onCheckedChange={(sf) => set({ sf })}
          />
        </div>
        {c.sf ? (
          <>
            <label>Merkle tree type</label>
            <Options
              label="Merkle tree type"
              value={c.single ? "single" : c.balanced ? "b" : "u"}
              onChange={(v) =>
                set({
                  single: v === "single",
                  balanced: v !== "u",
                  depth: v === "single" ? 1 : c.depth,
                })
              }
              choices={[
                ["single", "Single"],
                ["b", "Balanced"],
                ["u", "Unbalanced"],
              ]}
            />
            <div className="row between depth">
              <div>
                {c.single ? "Signing capacity" : "Tree depth"}
                <p>
                  {c.single
                    ? "1 one-time key"
                    : fmt(capacity(c)) + " one-time keys"}
                </p>
              </div>
              <div className="stepper">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Decrease depth"
                  disabled={c.single}
                  onClick={() =>
                    set(
                      c.depth === 1 ? { single: true } : { depth: c.depth - 1 }
                    )
                  }
                >
                  <Minus />
                </Button>
                <strong>{c.single ? "1 key" : c.depth}</strong>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Increase depth"
                  disabled={c.depth === 10}
                  onClick={() =>
                    set(c.single ? { single: false } : { depth: c.depth + 1 })
                  }
                >
                  <Plus />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <p>No stateful leaves. Every signature uses SLH-DSA.</p>
        )}
      </div>
      <div className="settings">
        <div className="row between">
          <h3>
            <span className="symbol purple">
              <Layers3 />
            </span>
            Stateless <small>SLH-DSA</small>
          </h3>
          <Switch
            aria-label="Stateless signing"
            disabled={!c.sf}
            checked={c.sl}
            onCheckedChange={(sl) => set({ sl })}
          />
        </div>
        <p>
          {c.sl
            ? "Sign without tracking one-time keys using a five-layer hypertree."
            : "No fallback. After the last leaf, this address cannot spend again."}
        </p>
      </div>
      <div className="sizes">
        <label>Signature size</label>
        {c.sf && (
          <div>
            <span>
              <i className="blue" />
              Stateful
            </span>
            <strong>{size ? fmt(size) + " B" : "Exhausted"}</strong>
          </div>
        )}
        {c.sl && (
          <div>
            <span>
              <i className="purple" />
              Stateless
            </span>
            <strong>5,777 B</strong>
          </div>
        )}
      </div>
    </section>
  )
}

function QR({ address }: { address: string }) {
  const [url, setUrl] = useState("")
  useEffect(() => {
    import("qrcode")
      .then((q) =>
        q.toDataURL(address, {
          margin: 1,
          width: 240,
          color: { dark: "#132039" },
        })
      )
      .then(setUrl)
  }, [address])
  return url ? (
    <img className="qr" alt="P2MR address QR code" src={url} />
  ) : null
}
export function Address({
  w,
  fund,
  send,
  busy,
}: {
  w: Wallet
  fund: () => void
  send: () => void
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const { script, root, spk } = commitment(w.pk)
  return (
    <section className="panel address">
      <div className="addressbody">
        <QR key={w.address} address={w.address} />
        <div className="grow">
          <h2>
            <WalletCards />
            P2MR address <small>Single path</small>
          </h2>
          <div className="row addressline">
            <code>{w.address}</code>
            <CopyText text={w.address} label="address" />
            <a
              title="Open in explorer"
              aria-label="Open address in explorer"
              href={link("address", w.address)}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink />
            </a>
          </div>
          <Button
            variant="ghost"
            className="disclose"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronDown /> : <ChevronRight />}Address details
          </Button>
        </div>
        <div className="actions">
          <Button
            variant="outline"
            disabled={busy || (!w.sl && w.used >= capacity(w))}
            onClick={fund}
            data-agent-confirm="Request 100,000 test sats"
          >
            <Droplets />
            {onPages ? "Open faucet ↗" : "Request faucet"}
          </Button>
          <Button onClick={send}>
            Spend <ArrowUpRight />
          </Button>
        </div>
      </div>
      {open && (
        <div className="details">
          <Data name="Public seed" value={w.pk.slice(0, 32)} />
          <Data
            name={w.sl ? "Stateless root" : "Unused stateless commitment"}
            value={w.pk.slice(32, 64)}
          />
          <Data
            name={w.sf ? "Stateful root" : "Depth-zero commitment"}
            value={w.pk.slice(64)}
          />
          <Data name="SHRINCS public key" value={w.pk} />
          <Data
            name="Leaf script · PUSH48 + public key + OP_CHECKSHRINCS"
            value={hex.encode(script)}
          />
          <Data
            name="TapLeaf hash · version 0xc0 · no siblings"
            value={hex.encode(root)}
          />
          <Data name="Witness v2 scriptPubKey" value={hex.encode(spk)} />
          <Data name="Control block" value="c1" />
        </div>
      )}
    </section>
  )
}
export function Builder({
  config,
  w,
  onChange,
  fund,
  send,
  busy,
}: {
  config: Config
  w?: Wallet
  onChange: (config: Config) => void
  fund: () => void
  send: () => void
  busy: boolean
}) {
  return (
    <>
      <div className="builder">
        <Configuration
          config={config}
          onChange={onChange}
          used={w?.used ?? 0}
        />
        <Diagram config={config} used={w?.used ?? 0} pk={w?.pk} />
      </div>
      {w ? (
        <Address w={w} fund={fund} send={send} busy={busy} />
      ) : (
        <div className="panel pending">
          <ScanLine />
          {busy
            ? "Generating your key pair…"
            : "Preview only. Generate an address to use these settings."}
        </div>
      )}
    </>
  )
}
