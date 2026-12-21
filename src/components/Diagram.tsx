import { useState, useSyncExternalStore, type ReactNode } from "react"
import {
  Binary,
  Boxes,
  Expand,
  KeyRound,
  Layers3,
  Minimize,
  Minus,
  Network,
  Plus,
  Workflow,
} from "lucide-react"
import { Button } from "./ui/button"
import { Options, fmt } from "./common"
import { capacity, type Config } from "../lib/bitcoin"

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
function Fork({
  x,
  y,
  x2,
  y2,
}: {
  x: number
  y: number
  x2: number
  y2: number
}) {
  const mid = (y + y2) / 2
  const r = Math.min(6, Math.abs(x - x2) / 2, (y2 - y) / 4)
  const dir = Math.sign(x2 - x)
  return (
    <path
      d={`M${x} ${y} V${mid - r} q0 ${r} ${r * dir} ${r} H${x2 - r * dir} q${r * dir} 0 ${dir * r} ${r} V${y2}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
    />
  )
}
function Dot({ x, y, root = false }: { x: number; y: number; root?: boolean }) {
  return (
    <circle
      cx={x}
      cy={y}
      r={root ? 8 : 6.5}
      fill={root ? "currentColor" : "var(--card)"}
      stroke="currentColor"
      strokeWidth="2.4"
    />
  )
}
function Leaf({
  x,
  y,
  label,
  spent,
}: {
  x: number
  y: number
  label: string
  spent: boolean
}) {
  return (
    <g transform={`translate(${x},${y})`} opacity={spent ? 0.38 : 1}>
      <rect x="-11" y="-12" width="22" height="24" rx="5" fill="currentColor" />
      <path
        d="M-5 -5h10M-5 0h10M-5 5h6"
        stroke="white"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <text y="30" className="index">
        {label}
      </text>
    </g>
  )
}
function Stateful({ config: c, used }: { config: Config; used: number }) {
  if (c.single)
    return (
      <g className="blue">
        <Fork x={0} y={0} x2={-78} y2={155} />
        <g color="var(--muted-foreground)" strokeDasharray="4 4">
          <Fork x={0} y={0} x2={78} y2={155} />
          <rect
            x={67}
            y={143}
            width={22}
            height={24}
            rx={5}
            fill="var(--card)"
            stroke="currentColor"
            strokeWidth={2}
          />
        </g>
        <Dot x={0} y={0} root />
        <Leaf x={-78} y={155} label={used ? "Used" : "Key 0"} spent={!!used} />
        <text x={78} y={185} className="index">
          Padding
        </text>
      </g>
    )
  const rows = Math.min(c.depth, c.balanced ? 3 : 5)
  const gap = 155 / rows
  const width = 304
  const x = (i: number, d: number) =>
    c.balanced
      ? ((i + 0.5) / 2 ** d - 0.5) * width
      : i === 1
        ? 140 - (280 * (d - 1)) / rows
        : (-140 * d) / rows
  const nodes: ReactNode[] = []
  const lines: ReactNode[] = []
  for (let d = 0; d <= rows; d++) {
    for (const i of range(c.balanced ? 2 ** d : d ? 2 : 1)) {
      const px = x(i, d),
        py = d * gap
      const id = d + "-" + i
      const leaf = d === rows || (!c.balanced && i === 1)
      if (d)
        lines.push(
          <Fork
            key={id}
            x={x(Math.floor(i / 2), d - 1)}
            y={(d - 1) * gap}
            x2={px}
            y2={py}
          />
        )
      const n = c.balanced ? i * 2 ** (c.depth - rows) : i === 1 ? d - 1 : d
      const collapsed = c.depth > rows && d === rows && (c.balanced || i === 0)
      nodes.push(
        leaf ? (
          <Leaf
            key={id}
            x={px}
            y={py}
            label={
              collapsed
                ? "×" +
                  (c.balanced ? 2 ** (c.depth - rows) : c.depth - rows + 1)
                : String(n)
            }
            spent={n < used}
          />
        ) : (
          <Dot key={id} x={px} y={py} root={!d} />
        )
      )
    }
  }
  return (
    <g className="blue">
      {lines}
      {nodes}
    </g>
  )
}
function MiniTree({
  x,
  y,
  small = false,
}: {
  x: number
  y: number
  small?: boolean
}) {
  return (
    <g transform={`translate(${x},${y}) scale(${small ? 0.68 : 1})`}>
      <path
        d="M0 0 -10 10 -15 20 M-10 10 -5 20 M0 0 10 10 5 20 M10 10 15 20"
        stroke="currentColor"
        strokeWidth="1.65"
        fill="none"
      />
      {[0, 1, 2].map((d) =>
        range(2 ** d).map((i) => (
          <circle
            key={d + "-" + i}
            cx={((i + 0.5 - 2 ** d / 2) * 40) / 2 ** d}
            cy={d * 10}
            r={d === 0 ? 3.8 : 2.6}
            fill="currentColor"
          />
        ))
      )}
    </g>
  )
}
function Stateless() {
  return (
    <g className="purple">
      {range(5).map((i) => {
        const y = i * 34
        const n = [1, 2, 3, 4, 5][i]
        return (
          <g key={i}>
            {range(n).map((j) => (
              <g key={j}>
                {i > 0 && (
                  <path
                    d={`M${(Math.min(j, n - 2) - (n - 2) / 2) * 42} ${y - 14} L${(j - (n - 1) / 2) * 42} ${y}`}
                    fill="none"
                    stroke="currentColor"
                    opacity=".55"
                    strokeDasharray="3 2"
                    strokeWidth="1.4"
                  />
                )}
                <MiniTree x={(j - (n - 1) / 2) * 42} y={y} />
              </g>
            ))}
            <text x="139" y={y + 14} className="index">
              L{4 - i}
            </text>
          </g>
        )
      })}
      <path
        d="M0 158V166 M-130 166H130"
        stroke="currentColor"
        strokeDasharray="3 2"
      />
      {range(10).map((i) => (
        <MiniTree key={i} x={(i - 4.5) * 29} y={174} small />
      ))}
    </g>
  )
}
const narrow = matchMedia("(max-width:660px)")
function subscribe(notify: () => void) {
  narrow.addEventListener("change", notify)
  return () => narrow.removeEventListener("change", notify)
}
function Overview({
  c,
  used,
  inspect,
}: {
  c: Config
  used: number
  inspect: (sf: boolean) => void
}) {
  const mobile = useSyncExternalStore(subscribe, () => narrow.matches)
  const both = c.sl && c.sf
  const center = mobile ? 192 : 420
  const left = both && !mobile ? 220 : center,
    right = both && !mobile ? 620 : center
  return (
    <svg
      className="overview"
      viewBox={mobile ? "0 0 384 " + (both ? 710 : 405) : "0 0 840 408"}
      aria-label="SHRINCS signing paths"
      role="img"
    >
      {[true, false].map((sf) => {
        if (sf ? !c.sf : !c.sl) return null
        const x = sf ? left : right
        const y = mobile && both && !sf ? 424 : 117
        const action = () => inspect(sf)
        return (
          <g key={String(sf)} className={sf ? "blue" : "purple"}>
            {y > 117 ? (
              <path
                d="M310 38 H364 Q374 38 374 48 V414 Q374 424 364 424 H286"
                stroke="currentColor"
                strokeWidth="1.7"
                fill="none"
              />
            ) : (
              <Fork x={center} y={58} x2={x} y2={102} />
            )}
            <path
              d={`M${x} ${y + 17}v26`}
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <g
              className="branch"
              transform={`translate(${x} ${y})`}
              tabIndex={0}
              role="button"
              aria-label={
                sf ? "Inspect stateful tree" : "Inspect stateless hypertree"
              }
              onClick={action}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  action()
                }
              }}
            >
              <rect
                x="-94"
                y="-18"
                width="188"
                height="36"
                rx="8"
                fill="var(--tint)"
                stroke="currentColor"
                strokeOpacity=".4"
              />
              {sf ? (
                <Network x="-79" y="-9" size={18} />
              ) : (
                <Layers3 x="-79" y="-9" size={18} />
              )}
              <text x="12" y="5" fill="currentColor">
                {sf ? "Stateful · FXMSS" : "Stateless · SLH-DSA"}
              </text>
              <g transform="translate(0 44)">
                {sf ? <Stateful config={c} used={used} /> : <Stateless />}
              </g>
              <text className="caption" y="267">
                {sf
                  ? c.single
                    ? "Single · 1 WOTS+C key"
                    : (c.balanced ? "Balanced" : "Unbalanced") +
                      " · " +
                      fmt(capacity(c)) +
                      " WOTS+C keys"
                  : "5 XMSS layers · 10 FORS trees"}
              </text>
            </g>
          </g>
        )
      })}
      <g transform={`translate(${center} 38)`}>
        <rect x="-123" y="-23" rx="9" width="246" height="46" fill="#182541" />
        <KeyRound x="-107" y="-10" size={20} color="white" />
        <text fill="white" x="-11" y="5">
          SHRINCS public key
        </text>
        <rect x="65" y="-12" width="46" height="24" rx="5" fill="#344360" />
        <text x="88" y="4.5" fill="#e8edff" fontSize="13">
          48 B
        </text>
      </g>
    </svg>
  )
}

export function Chains({
  sf,
  steps,
  layer = 0,
  values,
}: {
  sf: boolean
  steps?: number[]
  layer?: number
  values?: string
}) {
  const [selected, setSelected] = useState(0)
  const n = sf ? 32 : 35
  const index = Math.min(n - 1, selected)
  const stop = steps?.[layer * n + index]
  return (
    <div className={sf ? "chains blue" : "chains purple"}>
      <h3>
        {sf ? "WOTS+C" : "WOTS+TW"} · {n} chains × 15 hashes
      </h3>
      <p>
        {sf
          ? "The 32 chain positions sum to 240."
          : "32 message chains and 3 checksum chains."}{" "}
        {steps
          ? "Filled cells end at the signed value."
          : "Choose a chain to explore its 16 positions."}
      </p>
      <div className="matrix">
        {range(n).map((i) => (
          <Button
            key={i}
            variant="ghost"
            aria-label={"Chain " + i}
            aria-pressed={i === index}
            title={
              steps
                ? "Chain " + i + " · position " + steps[layer * n + i]
                : "Chain " + i
            }
            onClick={() => setSelected(i)}
          >
            {range(16).map((j) => (
              <i
                key={j}
                data-lit={steps && j <= steps[layer * n + i]}
                data-checksum={i >= 32}
              />
            ))}
          </Button>
        ))}
      </div>
      <b>
        Chain {index} ·{" "}
        {stop === undefined
          ? "0 → 15"
          : stop + " signing hashes · " + (15 - stop) + " verification hashes"}
      </b>
      {values && (
        <code className="chainvalue">
          {values.slice(index * 32, (index + 1) * 32)}
        </code>
      )}
    </div>
  )
}

export function Diagram({
  config: c,
  used,
  pk,
}: {
  config: Config
  used: number
  pk?: string
}) {
  const [view, setView] = useState("tree")
  const [focus, setFocus] = useState<boolean>()
  const [zoom, setZoom] = useState(1)
  const [full, setFull] = useState(false)
  const sf = c.sf && (!c.sl || focus !== false)
  const detail = focus !== undefined && (focus ? c.sf : c.sl)
  return (
    <section
      className={"panel diagram" + (full ? " expanded" : "")}
      onKeyDown={(e) => {
        if (e.key === "Escape") setFull(false)
      }}
    >
      <div className="panelhead">
        <h2>
          <Workflow />
          Key structure
        </h2>
        <Options
          label="Visualization"
          value={view}
          onChange={(v) => {
            setView(v)
            setFocus(undefined)
            setZoom(1)
          }}
          choices={[
            [
              "tree",
              <>
                <Network />
                Tree
              </>,
            ],
            [
              "chains",
              <>
                <Binary />
                Winternitz
              </>,
            ],
          ]}
        />
      </div>
      <div className="canvas">
        <div
          className="art"
          style={{
            width: zoom * 100 + "%",
            maxWidth: zoom === 1 && !full && view === "tree" ? 805 : undefined,
          }}
        >
          {view === "tree" ? (
            <Overview
              c={c}
              used={used}
              inspect={(v) => setFocus(focus === v ? undefined : v)}
            />
          ) : (
            <>
              <Options
                label="Winternitz path"
                value={sf ? "sf" : "sl"}
                onChange={(v) => setFocus(v === "sf")}
                choices={[
                  ["sf", "Stateful", !c.sf],
                  ["sl", "Stateless", !c.sl],
                ]}
              />
              <Chains sf={sf} />
            </>
          )}
        </div>
      </div>
      {view === "tree" && detail && (
        <div className="detail">
          <strong>{sf ? "FXMSS" : "SLH-DSA"} root</strong>{" "}
          <code>
            {pk ? pk.slice(sf ? 64 : 32, sf ? 96 : 64) : "Generate to compute"}
          </code>
          <p>
            {sf
              ? used +
                " consumed · " +
                (capacity(c) - used) +
                " unused. " +
                (c.single
                  ? "The depth-one proof includes a random sibling with no signing key."
                  : c.balanced
                    ? "Each proof has " + c.depth + " siblings."
                    : "The shortest proofs are used first.")
              : "Each XMSS tree has height 9. Each FORS tree has height 13. Layer widths are schematic."}
          </p>
        </div>
      )}
      <div className="toolbar">
        <div className="legend">
          <span>
            <i />
            Merkle node
          </span>
          <span>
            <Boxes />
            WOTS+ key
          </span>
          <span>
            <Network />
            FORS tree
          </span>
        </div>
        <div className="row tools">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() => setZoom(zoom - 0.25)}
          >
            <Minus />
          </Button>
          <Button variant="ghost" title="Reset zoom" onClick={() => setZoom(1)}>
            {zoom * 100}%
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Zoom in"
            disabled={zoom >= 2}
            onClick={() => setZoom(zoom + 0.25)}
          >
            <Plus />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={full ? "Exit full screen" : "Expand diagram"}
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize /> : <Expand />}
          </Button>
        </div>
      </div>
    </section>
  )
}
