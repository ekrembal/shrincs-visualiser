import { useState, type ReactNode } from "react"
import { Check, Copy, ExternalLink } from "lucide-react"
import { Button } from "./ui/button"
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group"
import { link } from "../lib/wallet"

export function Options({
  label,
  value,
  onChange,
  choices,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  choices: [string, ReactNode, boolean?][]
}) {
  return (
    <ToggleGroup
      aria-label={label}
      className="options"
      value={[value]}
      deselectable={false}
      onValueChange={(v) => {
        if (v[0]) onChange(v[0])
      }}
    >
      {choices.map(([id, title, disabled]) => (
        <ToggleGroupItem key={id} value={id} disabled={disabled}>
          {title}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
export function CopyText({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={"Copy " + label}
      title={done ? "Copied" : "Copy " + label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1600)
        } catch {
          window.prompt("Copy " + label, text)
        }
      }}
    >
      {done ? <Check /> : <Copy />}
    </Button>
  )
}
export function Data({ name, value }: { name: string; value: string }) {
  return (
    <div className="datum">
      <span>{name}</span>
      <div className="row">
        <code>{value}</code>
        <CopyText text={value} label={name} />
      </div>
    </div>
  )
}
export function TxLink({ id }: { id: string }) {
  return (
    <a href={link("tx", id)} target="_blank" rel="noreferrer">
      View transaction <ExternalLink />
    </a>
  )
}
export const short = (s: string) => s.slice(0, 10) + "…" + s.slice(-8)
export const fmt = (n: number) => n.toLocaleString("en-US")
export const err = (e: unknown) => (e instanceof Error ? e.message : String(e))
