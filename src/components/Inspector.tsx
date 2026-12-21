import { useState } from "react"
import { Binary, CheckCircle2, FileCode2, ScanLine } from "lucide-react"
import { Textarea } from "./ui/textarea"
import { Button } from "./ui/button"
import { Field, FieldLabel } from "./ui/field"
import { Chains } from "./Diagram"
import { CopyText, Data, err, fmt } from "./common"
import { parseSignature, type Part } from "../lib/bitcoin"
import type { Signed } from "../lib/wallet"

function AuthPath({ data, index }: { data: string; index: string }) {
  const siblings = data.match(/.{32}/g) ?? []
  const [level, setLevel] = useState(0)
  const right = Boolean(BigInt(index) & (1n << BigInt(level)))
  return (
    <div className="authpath">
      <div className="row between">
        <Button
          variant="outline"
          disabled={!level}
          onClick={() => setLevel(level - 1)}
        >
          Previous
        </Button>
        <strong>
          Level {level + 1} of {siblings.length}
        </strong>
        <Button
          variant="outline"
          disabled={level === siblings.length - 1}
          onClick={() => setLevel(level + 1)}
        >
          Next
        </Button>
      </div>
      <div className="proof">
        <b>{level === siblings.length - 1 ? "FXMSS root" : "Parent hash"}</b>
        <svg viewBox="0 0 240 36">
          <path
            d="M120 0v18H20v18M120 18H220v18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
        <div className="row">
          <span>
            {right ? "Sibling" : level ? "Current hash" : "WOTS+C key"}
          </span>
          <span>
            {right ? (level ? "Current hash" : "WOTS+C key") : "Sibling"}
          </span>
        </div>
      </div>
      <p>
        {right ? "Left" : "Right"} sibling · <code>{siblings[level]}</code>
      </p>
    </div>
  )
}
function Piece({
  part,
  signature,
  index,
}: {
  part: Part
  signature?: Signed
  index: string
}) {
  const wots = part.kind === "wots" && part.size > 2
  const layer = part.name.startsWith("XMSS") ? Number(part.name[5]) : 0
  return (
    <div className="piece">
      <h3>
        {part.name}
        <CopyText text={part.data} label="field hex" />
      </h3>
      <p>
        Bytes {part.start}–{part.start + part.size - 1} · {fmt(part.size)} B
      </p>
      {wots && (
        <Chains
          sf={part.size === 512}
          steps={signature?.steps}
          layer={layer}
          values={part.data}
        />
      )}
      {part.name === "Indicator" && (
        <p>
          {part.data === "ff"
            ? "0xff selects the stateless signature format."
            : "The first byte gives the leaf height. Subtract it from 255 to get the authentication depth."}
        </p>
      )}
      {part.name === "Randomizer R" && (
        <p>
          The verifier combines this 16-byte value with the public key and
          message to reconstruct the signing digest.
        </p>
      )}
      {part.name === "Leaf index" && (
        <p>
          Index {index} at this depth. Each bit, starting with the lowest,
          determines which side of the path contains the sibling.
        </p>
      )}
      {part.name === "WOTS+C counter" && (
        <p>
          This two-byte counter selects the 32 chain positions whose sum is 240.
        </p>
      )}
      {part.kind === "auth" && index && (
        <AuthPath data={part.data} index={index} />
      )}
      {part.kind === "fors" && (
        <p>One 16-byte value followed by 13 sibling hashes.</p>
      )}
      {part.kind === "auth" && (
        <p>
          {part.size / 16} sibling hashes, ordered from the leaf toward the
          root.
        </p>
      )}
      {part.size <= 2 && <p>Decimal value · {parseInt(part.data, 16)}</p>}
      <div className="hex">
        {part.data.match(/.{1,32}/g)?.map((value, i) => (
          <div key={part.start + i * 16}>
            <span>{wots ? "Chain " + i : part.start + i * 16}</span>
            <code>{value}</code>
          </div>
        ))}
      </div>
    </div>
  )
}
export function Inspector({
  signed,
  load,
  busy,
}: {
  signed?: Signed
  load: (sf: boolean) => void
  busy: boolean
}) {
  const [value, setValue] = useState(signed?.signature ?? "")
  const [raw, setRaw] = useState(value)
  const [selected, select] = useState(
    value ? (value.startsWith("ff") ? 12 : 4) : 0
  )
  const [error, setError] = useState("")
  const parsed = raw ? parseSignature(raw) : null
  const active = signed?.signature === raw ? signed : undefined
  function parse() {
    try {
      const sig = parseSignature(value)
      setRaw(sig.raw)
      select(0)
      setError("")
    } catch (e) {
      setError(err(e))
      setRaw("")
    }
  }
  return (
    <>
      <section className="panel padded stack">
        <h2>
          <FileCode2 />
          Signature input
        </h2>
        <Field>
          <FieldLabel htmlFor="signature">
            SHRINCS witness item · hex
          </FieldLabel>
          <Textarea
            id="signature"
            maxLength={24000}
            placeholder="Paste a signature or load an example below"
            value={value}
            onValueChange={(v) => {
              setValue(v)
              setRaw("")
              setError("")
            }}
          />
        </Field>
        <div className="actions">
          <Button onClick={parse}>
            <ScanLine />
            Parse signature
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => load(true)}>
            Stateful example
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => load(false)}>
            Stateless example
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      {parsed && (
        <section className="panel padded stack">
          <div className="row between wrap">
            <h2>
              <Binary />
              {parsed.d ? "Stateful · FXMSS" : "Stateless · SLH-DSA"}{" "}
              <small>{fmt(parsed.size)} B</small>
            </h2>
            {active ? (
              <span className="verified">
                <CheckCircle2 />
                {active.demo
                  ? "Verified example · disposable key"
                  : "Verified locally"}
              </span>
            ) : (
              <span>Encoding only · unverified</span>
            )}
          </div>
          <p>
            {parsed.d
              ? "Leaf index " +
                parsed.index +
                " · depth " +
                parsed.d +
                " · 32 Winternitz chains"
              : "10 FORS trees · 5 XMSS layers · 35 Winternitz chains per layer"}
          </p>
          <div className="segments">
            {parsed.parts.map((part, i) => (
              <Button
                variant="ghost"
                title={part.name + " · " + part.size + " B"}
                key={part.start}
                aria-label={"Inspect " + part.name}
                data-kind={part.kind}
                aria-pressed={selected === i}
                style={{ flexGrow: part.size }}
                onClick={() => select(i)}
              />
            ))}
          </div>
          <div className="parser">
            <div className="parts">
              {parsed.parts.map((part, i) => (
                <Button
                  variant="ghost"
                  key={part.start}
                  aria-pressed={selected === i}
                  onClick={() => select(i)}
                >
                  <i data-kind={part.kind} />
                  {part.name}
                  <span>{part.size} B</span>
                </Button>
              ))}
            </div>
            <Piece
              key={selected}
              part={parsed.parts[selected]}
              signature={active}
              index={parsed.index}
            />
          </div>
          {active && (
            <Data name="Transaction signature hash" value={active.digest} />
          )}
        </section>
      )}
    </>
  )
}
