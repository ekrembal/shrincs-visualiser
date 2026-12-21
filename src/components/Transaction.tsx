import { useEffect, useState } from "react"
import {
  ArrowUpRight,
  CheckCircle2,
  Droplets,
  PenLine,
  RefreshCw,
  ScanLine,
  Send,
  WalletCards,
} from "lucide-react"
import { Field, FieldGroup, FieldLabel } from "./ui/field"
import { Input } from "./ui/input"
import { Button } from "./ui/button"
import { Data, Options, TxLink, fmt, err, short } from "./common"
import { capacity, plan, type Wallet, type Coin } from "../lib/bitcoin"
import { onPages, faucetUrl, coins, link, type Signed } from "../lib/wallet"

export function Transaction({
  w,
  signed,
  busy,
  fund,
  sign,
  send,
  inspect,
  submitted,
}: {
  w: Wallet
  signed?: Signed
  busy: boolean
  fund: () => void
  sign: (tx: ReturnType<typeof plan>, sf: boolean) => void
  send: () => void
  inspect: () => void
  submitted: boolean
}) {
  const [outputs, setOutputs] = useState<Coin[]>([])
  const [reload, refresh] = useState(0)
  const [selected, setSelected] = useState("")
  const [status, setStatus] = useState("Checking balance…")
  const [dest, setDest] = useState("")
  const [amount, setAmount] = useState("")
  const [rate, setRate] = useState("2")
  const [path, setPath] = useState("sf")
  const remaining = capacity(w) - w.used
  const noSpareLeaves = !w.sl && remaining <= outputs.length
  const sf = remaining > 0 && (!w.sl || path === "sf")
  const coin =
    outputs.find((o) => o.txid + ":" + o.vout === selected) ?? outputs[0]
  useEffect(() => {
    let stopped = false
    async function check() {
      try {
        const result = await coins(w.address)
        if (!stopped) {
          setOutputs(result)
          setStatus(result.length ? "" : "No spendable outputs yet.")
        }
      } catch (e) {
        if (!stopped) {
          setOutputs([])
          setStatus(err(e))
        }
      }
    }
    void check()
    const timer = setInterval(check, 20000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [w.address, reload, busy])
  let tx: ReturnType<typeof plan> | undefined
  let problem = ""
  if (coin && dest) {
    try {
      if (amount !== "" && !/^[1-9]\d*$/.test(amount))
        throw Error("Enter a positive whole number or leave blank to send all.")
      const draft = plan(w, coin, dest.trim(), Number(amount), Number(rate), sf)
      if (
        draft.selfTransfer &&
        !w.sl &&
        outputs.length + Number(draft.change > 0) >= remaining
      )
        throw Error(
          "This self-transfer would leave more outputs than unused keys. Send the full output to another address."
        )
      if (noSpareLeaves && draft.change)
        throw Error(
          "Send the full output. No spare one-time key remains for change."
        )
      tx = draft
    } catch (e) {
      problem = err(e)
    }
  }
  return (
    <div className="transactions">
      <section className="panel padded stack">
        <h2>
          <WalletCards />
          Funding address
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh balance"
            onClick={() => {
              setStatus("Checking balance…")
              refresh(reload + 1)
            }}
          >
            <RefreshCw />
          </Button>
        </h2>
        <Data name="P2MR · SHRINCSnet" value={w.address} />
        <strong className="balance">
          {fmt(outputs.reduce((n, c) => n + c.value, 0))} sats
        </strong>
        {status && <p role="status">{status}</p>}
        {outputs.map((o) => (
          <Button
            key={o.txid + o.vout}
            variant={o === coin ? "secondary" : "outline"}
            aria-pressed={o === coin}
            onClick={() => setSelected(o.txid + ":" + o.vout)}
          >
            {short(o.txid)}:{o.vout} · {fmt(o.value)} sats{" "}
            {o.status.confirmed ? "" : "· pending"}
          </Button>
        ))}
        <p>
          {remaining} unused stateful keys · Stateless{" "}
          {w.sl ? "enabled" : "disabled"}
        </p>
        <Button
          variant="outline"
          disabled={busy || noSpareLeaves}
          onClick={fund}
          data-agent-confirm="Request 100,000 test sats"
        >
          <Droplets />
          {onPages ? "Open faucet ↗" : "Request 100,000 sats"}
        </Button>
        {!onPages && (
          <a target="_blank" rel="noreferrer" href={faucetUrl(w.address)}>
            Open faucet <ArrowUpRight />
          </a>
        )}
        <a target="_blank" rel="noreferrer" href={link("address", w.address)}>
          Address in explorer <ArrowUpRight />
        </a>
      </section>
      <div className="stack">
        <section className="panel padded stack">
          <h2>
            <Send />
            Create transaction
          </h2>
          <FieldGroup>
            <Field>
              <div className="row between">
                <FieldLabel htmlFor="dest">Recipient address</FieldLabel>
                <Button
                  variant="link"
                  size="sm"
                  aria-label="Send to myself"
                  onClick={() => setDest(w.address)}
                >
                  Send to myself
                </Button>
              </div>
              <Input
                id="dest"
                placeholder="tb1z…, tb1p… or tb1q…"
                value={dest}
                onValueChange={setDest}
              />
            </Field>
            <div className="row split">
              <Field>
                <FieldLabel htmlFor="amount">Amount (sats)</FieldLabel>
                <Input
                  inputMode="numeric"
                  id="amount"
                  placeholder="Send all"
                  value={amount}
                  onValueChange={setAmount}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="rate">Fee rate (sat/vB)</FieldLabel>
                <Input
                  inputMode="numeric"
                  id="rate"
                  value={rate}
                  onValueChange={setRate}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel>Signing path</FieldLabel>
              <Options
                label="Signing path"
                value={sf ? "sf" : "sl"}
                onChange={setPath}
                choices={[
                  ["sf", "Stateful", !remaining],
                  ["sl", "Stateless", !w.sl],
                ]}
              />
            </Field>
          </FieldGroup>
          {tx && (
            <div className="review">
              <b>
                {tx.selfTransfer ? "Self-transfer · " : "Send "}
                {fmt(tx.sent)} sats
              </b>
              <p>
                Fee {fmt(tx.fee)} sats · {fmt(tx.vsize)} vB · Change{" "}
                {fmt(tx.change)} sats to this address
              </p>
            </div>
          )}
          {problem && <p role="alert">{problem}</p>}
          <p>
            {sf
              ? "Signing permanently consumes one leaf, even if you never broadcast."
              : w.sl
                ? "Stateless signatures use 5,777 bytes."
                : "All signing keys are exhausted."}
          </p>
          {!w.sl && remaining < outputs.length && (
            <p role="alert">
              More outputs than signing keys remain. This builder can only spend
              one output per signature.
            </p>
          )}
          <Button
            disabled={busy || !tx || (submitted && tx.txid === signed?.txid)}
            onClick={() => tx && sign(tx, sf)}
            data-agent-confirm="Sign this test transaction"
          >
            <PenLine />
            Sign transaction
          </Button>
        </section>
        {signed && (
          <section className="panel padded stack">
            <h2>
              <CheckCircle2 />
              {submitted ? "Broadcast accepted" : "Last signed transaction"}
            </h2>
            <Data name="Recipient" value={signed.dest} />
            <b>
              {fmt(signed.sent)} sats · {fmt(signed.fee)} sats fee
            </b>
            <Data name="Transaction ID" value={signed.txid} />
            <details>
              <summary>Signed transaction hex</summary>
              <Data name="Raw transaction" value={signed.raw} />
            </details>
            <div className="actions">
              <Button variant="outline" onClick={inspect}>
                <ScanLine />
                Inspect signature
              </Button>
              {submitted ? (
                <TxLink id={signed.txid} />
              ) : (
                <Button
                  data-agent-confirm={
                    "Broadcast " + signed.sent + " test sats to " + signed.dest
                  }
                  disabled={busy}
                  onClick={send}
                >
                  <Send />
                  Broadcast transaction
                </Button>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
