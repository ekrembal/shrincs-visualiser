import { test, expect } from "@playwright/test"
import { createHash } from "node:crypto"
import { writeFileSync } from "node:fs"
import { commitment, parseSignature, plan } from "../src/lib/bitcoin"

const coin = {
  txid: "12ab".repeat(16),
  vout: 2,
  value: 100000,
  status: { confirmed: true },
}
const destination = commitment("a0".repeat(48)).address
test("configuration, keyboard, UI SDK bridge and narrow layout", async ({
  page,
}) => {
  await page.goto("/")
  const address = page.locator(".addressline code")
  await expect(address).toHaveText(/^tb1z/)
  const sf = page.getByRole("switch", { name: "Stateful signing" })
  const sl = page.getByRole("switch", { name: "Stateless signing" })
  await sf.press("Space")
  await expect(sl).toBeDisabled()
  await sf.press("Space")
  await sl.press("Space")
  await expect(sf).toBeDisabled()
  await sl.press("Space")
  await page.getByText("Unbalanced", { exact: true }).click()
  await expect(page.getByText("4 one-time keys")).toBeVisible()
  await page.getByRole("button", { name: "Increase depth" }).click()
  await expect(page.getByText("5 one-time keys")).toBeVisible()
  const result = await page.evaluate(async () => {
    const { createAgent } = await import("/tests/bridge.ts")
    return createAgent().act({
      steps: [{ ref: "Decrease depth", action: "press" }],
    })
  })
  expect(result).toBeTruthy()
  await expect(page.getByText("4 one-time keys")).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator(".canvas")).toBeVisible()
  expect(
    await page
      .locator(".canvas")
      .evaluate((el) => el.scrollWidth - el.clientWidth)
  ).toBeLessThan(2)
  await page.getByText("Winternitz", { exact: true }).click()
  expect(
    await page
      .locator(".matrix i")
      .first()
      .evaluate((el) => el.clientWidth)
  ).toBeGreaterThan(1)
})

for (const mode of [
  "balanced",
  "unbalanced",
  "stateless",
  "stateful only",
  "single",
  "single only",
  "single stateless",
]) {
  test(mode + " signs a spend and parses the witness", async ({ page }) => {
    await page.route("**/chain/address/*/utxo", (route) =>
      route.fulfill({ json: [coin] })
    )
    await page.route("**/faucet/challenge", (route) =>
      route.fulfill({ json: { challenge: "test", bits: 8 } })
    )
    let claimed = ""
    await page.route("**/faucet/claim", (route) => {
      const data = route.request().postDataJSON()
      expect(
        createHash("sha256")
          .update("test:" + data.nonce)
          .digest()[0]
      ).toBe(0)
      expect(Object.keys(data).sort()).toEqual([
        "address",
        "challenge",
        "nonce",
        "sats",
      ])
      claimed = data.address
      return route.fulfill({ json: { txid: coin.txid } })
    })
    let broadcast = ""
    let txid = ""
    await page.route("**/chain/tx", (route) => {
      broadcast = route.request().postData() || ""
      return route.fulfill({ body: txid })
    })
    await page.goto("/")
    const address = page.locator(".addressline code")
    await expect(address).toHaveText(/^tb1z/)
    if (mode === "unbalanced")
      await page.getByText("Unbalanced", { exact: true }).click()
    if (mode === "stateless")
      await page.getByRole("switch", { name: "Stateful signing" }).click()
    const single = mode.startsWith("single")
    if (single) {
      await page.getByText("Single", { exact: true }).click()
      await expect(
        page.getByText("1 one-time key", { exact: true })
      ).toBeVisible()
      await expect(page.getByText("Padding", { exact: true })).toBeVisible()
    }
    if (mode === "stateful only" || mode === "single only")
      await page.getByRole("switch", { name: "Stateless signing" }).click()
    if (mode !== "balanced")
      await page.getByRole("button", { name: "Generate address" }).click()
    await expect(address).toHaveText(/^tb1z/)
    const source = await address.innerText()
    if (mode === "stateful only" || mode === "single only") {
      await page.getByText("Address details", { exact: true }).click()
      const root = page
        .locator(".datum")
        .filter({ hasText: "Unused stateless commitment" })
      await expect(root.locator("code")).toHaveText("00".repeat(16))
      const pk = await page
        .locator(".datum")
        .filter({ hasText: "SHRINCS public key" })
        .locator("code")
        .innerText()
      expect(pk.slice(32, 64)).toBe("00".repeat(16))
      expect(commitment(pk).address).toBe(source)
    }
    await page.getByText("Request faucet", { exact: true }).click()
    await expect(page.getByText(/Faucet sent/)).toBeVisible()
    expect(claimed).toBe(source)
    const recipient = page.locator("#dest")
    const self = mode === "single" || mode === "single stateless"
    if (mode === "single only") {
      await recipient.fill(source)
      await expect(page.getByText(/last signing key/)).toBeVisible()
      await expect(
        page.getByText("Sign transaction", { exact: true })
      ).toBeDisabled()
    }
    if (mode === "single stateless")
      await page
        .locator(".options")
        .getByText("Stateless", { exact: true })
        .click()
    if (self) {
      await page.getByRole("button", { name: "Send to myself" }).click()
      await expect(recipient).toHaveValue(source)
      await expect(page.getByText(/Self-transfer/)).toBeVisible()
    } else await recipient.fill(destination)
    if (mode === "balanced") await page.locator("#amount").fill("50000")
    await page.getByText("Sign transaction", { exact: true }).click()
    await expect(
      page.getByText("Last signed transaction", { exact: true })
    ).toBeVisible()
    txid = await page
      .locator(".datum")
      .filter({ hasText: "Transaction ID" })
      .locator("code")
      .innerText()
    await page.getByText("Signed transaction hex", { exact: true }).click()
    const raw = await page.locator("details code").innerText()
    expect(broadcast).toBe("")
    await page.getByText("Broadcast transaction", { exact: true }).click()
    await expect(
      page.getByText("Broadcast accepted", { exact: true })
    ).toBeVisible()
    expect(broadcast).toBe(raw)
    await page.getByText("Inspect signature", { exact: true }).click()
    await expect(page.getByText("Verified locally")).toBeVisible()
    const signature = await page.locator("#signature").inputValue()
    const parsed = parseSignature(signature)
    expect(parsed.size).toBe(
      mode.endsWith("stateless")
        ? 5777
        : mode === "unbalanced" || single
          ? 548
          : 580
    )
    expect(raw.includes(signature)).toBe(true)
    expect(raw.endsWith("d201c100000000")).toBe(true)
    await page
      .locator(".parts button")
      .filter({
        hasText: mode.endsWith("stateless")
          ? "XMSS 0 · WOTS+TW"
          : "WOTS+C chains",
      })
      .click()
    expect(
      await page.locator(".matrix i[data-lit=true]").count()
    ).toBeGreaterThan(32)
    if (process.env.REFERENCE_DIR)
      writeFileSync(
        process.env.REFERENCE_DIR + "/" + mode + ".json",
        JSON.stringify({
          source,
          destination: self ? source : destination,
          coin,
          signature,
          raw,
          txid,
        })
      )
    await page.reload()
    await expect(address).toHaveText(source)
    await page.getByText("Spend", { exact: true }).click()
    await expect(page.getByText(/unused stateful keys/)).toContainText(
      (mode === "single stateless"
        ? 1
        : mode === "stateless" || single
          ? 0
          : mode === "unbalanced"
            ? 3
            : 7) + " unused"
    )
    if (mode === "single") {
      await expect(
        page.locator(".options").getByText("Stateful", { exact: true })
      ).toBeDisabled()
      const value = Number(Buffer.from(raw, "hex").readBigUInt64LE(49))
      await page.route("**/chain/address/*/utxo", (route) =>
        route.fulfill({ json: [{ ...coin, txid, vout: 0, value }] })
      )
      await page.getByRole("button", { name: "Refresh balance" }).click()
      await expect(
        page.getByText(value.toLocaleString("en-US") + " sats", { exact: true })
      ).toBeVisible()
      await recipient.fill(destination)
      await page.getByText("Sign transaction", { exact: true }).click()
      await expect(
        page.getByText("Broadcast transaction", { exact: true })
      ).toBeVisible()
      await page.getByText("Inspect signature", { exact: true }).click()
      await expect(page.getByText("Verified locally")).toBeVisible()
      expect(
        parseSignature(await page.locator("#signature").inputValue()).size
      ).toBe(5777)
    }
  })
}
test("malformed signatures, index bounds and wrong-network recipients", () => {
  expect(() => parseSignature("00")).toThrow()
  expect(() =>
    parseSignature("fe" + "00".repeat(16) + "02" + "00".repeat(530))
  ).toThrow()
  const pk = "01".repeat(48)
  expect(() =>
    plan(
      {
        pk,
        address: commitment(pk).address,
        used: 0,
        created: 0,
        sf: true,
        sl: true,
        depth: 2,
        balanced: true,
      },
      coin,
      "bc1q",
      0,
      2,
      true
    )
  ).toThrow(/tb1q/)
})
test("a stale tab cannot sign with a reserved leaf", async ({
  context,
  page,
}) => {
  await context.route("**/chain/address/*/utxo", (route) =>
    route.fulfill({ json: [coin] })
  )
  await page.goto("/")
  const address = await page.locator(".addressline code").innerText()
  const second = await context.newPage()
  await second.goto("/")
  for (const tab of [page, second]) {
    await expect(tab.locator(".addressline code")).toHaveText(address)
    await tab.getByText("Spend", { exact: true }).click()
    await tab.locator("#dest").fill(destination)
  }
  await page.getByText("Sign transaction", { exact: true }).click()
  await expect(
    page.getByText("Last signed transaction", { exact: true })
  ).toBeVisible()
  await second.locator("#amount").fill("15000")
  await second.getByText("Sign transaction", { exact: true }).click()
  await expect(second.getByRole("alert")).toContainText("another tab")
  await expect(
    second.getByText("7 unused stateful keys", { exact: false })
  ).toBeVisible()
  await second.getByText("Inspect signature", { exact: true }).click()
  await second
    .locator(".parts button")
    .filter({ hasText: "FXMSS authentication" })
    .click()
  await expect(second.getByText("Level 1 of 3")).toBeVisible()
  await second.getByText("Next", { exact: true }).click()
  await expect(second.getByText("Level 2 of 3")).toBeVisible()
})
