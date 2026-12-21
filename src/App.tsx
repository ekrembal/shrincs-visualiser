import { useEffect, useState } from "react"
import {
  ArrowLeftRight,
  ArrowUpRight,
  Blocks,
  History,
  KeyRound,
  LoaderCircle,
  Moon,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sun,
} from "lucide-react"
import { useTheme } from "./components/theme-provider"
import { Button } from "./components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "./components/ui/dialog"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs"
import { Builder } from "./components/Builder"
import { Inspector } from "./components/Inspector"
import { Transaction } from "./components/Transaction"
import { TxLink, short, err } from "./components/common"
import {
  broadcast,
  claim,
  faucetUrl,
  onPages,
  create,
  defaults,
  example,
  initial,
  lastSigned,
  list,
  spend,
  type Signed,
} from "./lib/wallet"
import type { Wallet } from "./lib/bitcoin"
const titles = {
  builder: [
    "Address builder",
    "Configure the signing paths and explore your SHRINCS key structure.",
  ],
  transaction: [
    "Transactions",
    "Fund your address, sign locally and broadcast on SHRINCSnet.",
  ],
  inspector: [
    "Signature inspector",
    "Explore the byte layout of a SHRINCS signature.",
  ],
}
export default function App() {
  const [tab, setTab] = useState("builder")
  const [config, setConfig] = useState(defaults)
  const [w, setWallet] = useState<Wallet>()
  const [all, setAll] = useState<Wallet[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState("Preparing local wallet…")
  const [error, setError] = useState("")
  const [funded, setFunded] = useState("")
  const [sent, setSent] = useState("")
  const [signed, setSigned] = useState<Signed>()
  const [sample, setSample] = useState<Signed>()
  const { theme, setTheme } = useTheme()
  const [title, subtitle] = titles[tab as keyof typeof titles]
  async function activate(wallet: Wallet) {
    const [saved, history] = await Promise.all([
      lastSigned(wallet.address),
      list(),
    ])
    const current = history.find((v) => v.address === wallet.address) ?? wallet
    localStorage.setItem("current", wallet.address)
    setWallet(current)
    setAll(history)
    setConfig({
      sf: current.sf,
      sl: current.sl,
      depth: current.depth,
      balanced: current.balanced,
      single: current.single,
    })
    setSent(saved ? (localStorage.getItem("sent:" + wallet.address) ?? "") : "")
    setSigned(saved)
    setSample(undefined)
    setFunded("")
    setOpen(false)
  }
  useEffect(() => {
    initial()
      .then(activate)
      .catch((e) => setError(err(e)))
      .finally(() => setBusy(""))
  }, [])
  const matches =
    w &&
    config.sf === w.sf &&
    config.sl === w.sl &&
    !!config.single === !!w.single &&
    config.depth === w.depth &&
    config.balanced === w.balanced
  async function run(message: string, action: () => Promise<void>) {
    if (busy) return
    setBusy(message)
    setError("")
    try {
      await action()
    } catch (e) {
      setError(err(e))
    } finally {
      setBusy("")
    }
  }
  function fund() {
    if (w && onPages) {
      window.open(faucetUrl(w.address), "_blank", "noopener,noreferrer")
      setTab("transaction")
      return
    }
    if (w)
      void run("Requesting 100,000 sats from the faucet…", async () => {
        setFunded("")
        setTab("transaction")
        setFunded(await claim(w.address))
      })
  }
  const inspect = sample ?? signed
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => {
        if (v) setTab(v)
        setError("")
      }}
      className="app"
    >
      <header>
        <div className="shell top">
          <div className="brand">
            <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
            SHRINCS
          </div>
          <TabsList className="mainnav" variant="line" aria-label="Workspace">
            <TabsTrigger value="builder">
              <Blocks />
              Address builder
            </TabsTrigger>
            <TabsTrigger value="transaction" disabled={!w}>
              <ArrowLeftRight />
              Transactions
            </TabsTrigger>
            <TabsTrigger value="inspector">
              <ScanLine />
              Signature inspector
            </TabsTrigger>
          </TabsList>
          <div className="right row">
            <a
              className="network"
              href="https://shrincsnet.com/"
              target="_blank"
              rel="noreferrer"
            >
              <i />
              SHRINCSnet <ArrowUpRight />
            </a>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Toggle color theme"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun /> : <Moon />}
            </Button>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="intro">
          <div>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="actions">
            <Dialog
              open={open}
              onOpenChange={(v) => {
                setOpen(v)
                if (v)
                  void list()
                    .then(setAll)
                    .catch((e) => setError(err(e)))
              }}
            >
              <DialogTrigger
                render={
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    aria-label="Saved addresses"
                    title="Saved addresses"
                  />
                }
              >
                <History />
                <span>Addresses</span>
              </DialogTrigger>
              <DialogContent className="saved">
                <DialogTitle>Saved addresses</DialogTitle>
                <p>
                  Keys are stored in this browser only. Clearing site data
                  removes access.
                </p>
                {all.map((item) => (
                  <Button
                    key={item.address}
                    variant={
                      w?.address === item.address ? "secondary" : "outline"
                    }
                    onClick={() =>
                      run("Opening address…", () => activate(item))
                    }
                  >
                    {short(item.address)} ·{" "}
                    {item.sf
                      ? item.single
                        ? "Single"
                        : (item.balanced ? "BXMSS" : "UXMSS") + " " + item.depth
                      : ""}
                    {item.sf && item.sl ? " + " : ""}
                    {item.sl ? "SLH-DSA" : ""}
                  </Button>
                ))}
              </DialogContent>
            </Dialog>
            {tab === "builder" && (
              <Button
                disabled={!!busy}
                onClick={() =>
                  run("Generating a local key pair…", async () =>
                    activate(await create(config))
                  )
                }
              >
                {busy ? (
                  <LoaderCircle className="animate-spin" />
                ) : matches ? (
                  <RefreshCw />
                ) : (
                  <KeyRound />
                )}
                Generate address
              </Button>
            )}
          </div>
        </div>
        {busy && (
          <div className="notice" role="status">
            <LoaderCircle className="animate-spin" />
            {busy}
          </div>
        )}
        {error && (
          <div className="notice" role="alert">
            {error}
          </div>
        )}
        {funded && (
          <div role="status" className="notice">
            Faucet sent 100,000 test sats. <TxLink id={funded} />
          </div>
        )}
        <TabsContent value="builder">
          <Builder
            config={config}
            w={matches ? w : undefined}
            busy={!!busy}
            onChange={setConfig}
            send={() => setTab("transaction")}
            fund={fund}
          />
        </TabsContent>
        <TabsContent value="transaction">
          {w && (
            <Transaction
              key={w.address}
              w={w}
              signed={signed}
              busy={!!busy}
              submitted={!!signed && sent === signed.txid}
              fund={fund}
              sign={(tx, sf) =>
                run("Signing and verifying…", async () => {
                  try {
                    await spend(w, tx, sf)
                  } finally {
                    await activate(w)
                  }
                })
              }
              send={() =>
                signed &&
                run("Broadcasting…", async () => {
                  await broadcast(signed)
                  setSent(signed.txid)
                  localStorage.setItem("sent:" + signed.address, signed.txid)
                })
              }
              inspect={() => {
                setSample(undefined)
                setTab("inspector")
              }}
            />
          )}
        </TabsContent>
        <TabsContent value="inspector">
          <Inspector
            key={inspect?.signature}
            signed={inspect}
            busy={!!busy}
            load={(sf) =>
              w &&
              run("Signing with a disposable example key…", async () =>
                setSample(await example(sf, config, w.address))
              )
            }
          />
        </TabsContent>
        <footer>
          <ShieldCheck />
          Test network only · Keys stay in this browser. Clearing site data
          removes access.
        </footer>
      </main>
    </Tabs>
  )
}
