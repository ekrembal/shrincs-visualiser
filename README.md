# SHRINCS address builder

This is a browser-based lab for the experimental [SHRINCSnet signet](https://shrincsnet.com/). Use test coins only. The signer and wallet are unaudited.

## Run locally

Install dependencies with `npm ci`, then run `npm run dev` and open the printed localhost URL. Use the same browser profile, hostname and port to reopen a wallet. A separate origin, including the production preview port, has its own wallets.

The first visit creates a local address. Change tree settings to preview a key, then select **Generate address** to save a new one. **Addresses** reopens older keys. Select **Single** for exactly one usable stateful WOTS+C key. SHRINCS reserves height 255 for stateless signatures, so the one-key mode commits a random, non-signing sibling at depth one. Its signature is 548 bytes. Balanced and unbalanced depths range from 1 to 10 in this UI. The tree groups larger subtrees and the stateless diagram shows a schematic sample of each layer.

1. Select **Request faucet** to ask for 100,000 test sats. The browser solves the [faucet challenge](https://faucet.shrincsnet.com/) locally. The network rate-limits claims.
2. In **Transactions**, select one unspent output. Enter a SHRINCSnet destination and fee rate. A blank amount sends the output less fees. Partial spends return change to the same address. The UI accepts standard tb1q, tb1p and tb1z recipients and uses a conservative 546 sat output floor. **Send to myself** fills in the current address. With stateless signing disabled, keep enough unused keys for the returned outputs. Check the recipient's network yourself since multiple test networks share the same address prefix.
3. **Sign transaction** creates and verifies the signature locally. **Inspect signature** opens its byte ranges and chain positions. **Broadcast transaction** submits the signed transaction. Only the latest signed transaction for each address is retained. Copy its hex before creating another if you need to keep it.
4. For offline exploration, open **Signature inspector** and choose an example. Examples use disposable keys and synthetic inputs and cannot be broadcast. A pasted witness signature can be parsed by itself. Verifying it would also require its public key and signing message.

## Signing and storage

The [network rules](https://shrincsnet.com/llms-full.txt) enforce a single version `0xc0` tapscript leaf on P2MR. The script pushes the 48-byte SHRINCS public key and executes `OP_CHECKSHRINCS`. Its TapLeaf hash is the witness v2 program. The control block is `c1`. The signature covers a BIP 342 default sighash with key version 3 and the context `bitcoin/tapscript`. A single `0xc2` leaf would skip script execution on this network.

The [pinned BDK implementation](https://github.com/shrincsnet/bdk-dev/tree/88a2202a87c4cce92db474c5c0c4997ada2d4cab/crates/shrincs) runs as WebAssembly in a dedicated worker. Disabling stateful signing uses a depth-zero FXMSS structure. For new keys, disabling stateless signing sets the 16-byte stateless root to zero, making the choice visible in the public key. Older addresses retain their original random placeholder because changing it would change the address and the signing digest. Both slots remain in the public key.

A strict IndexedDB transaction reserves each stateful counter before signing. An error or an abandoned transaction can consume a leaf. Never roll back or clone browser storage. With stateless signing disabled, keep enough unused leaves to spend every output. Exhaustion permanently prevents further signatures. Each secret is encrypted with a non-exportable browser key stored alongside it in IndexedDB. Code running on the same origin can still use those keys. Clearing site data, eviction or losing the browser profile loses access. There is no backup or recovery feature.

## GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) runs lint, browser tests and the Pages build on pull requests and pushes to main. When Pages is enabled with GitHub Actions as the source, each successful push to main publishes the site. To deploy after enabling Pages, run **Test and publish GitHub Pages** from the Actions tab on main.

The Pages build uses the explorer API directly. The faucet requires a same-origin claim, so **Open faucet** opens the official site with the receiving address filled in. Return to Transactions to check the balance. Use a dedicated browser profile for test keys. Other sites on the same GitHub Pages origin share browser storage.

Run `npm run build:pages` and `npm run preview -- --base /shrincs-visualiser/` for a local preview of this build.

## Build and test

- `npm run build` checks TypeScript and creates the production bundle. `npm run preview` serves it with the API proxies.
- For another host, use HTTPS and reproduce the same-origin proxy routes in `vite.config.ts`. The static files alone support local signing examples but do not provide the network routes.
- `npm run lint` runs ESLint.
- Run `npx playwright install chromium` then `npm test`, or use `CHROME_CHANNEL=chrome npm test` for installed Chrome. Tests mock funding, claims and broadcasts. They generate real signatures.
- To cross-check test transactions, set `REFERENCE_DIR` to an existing empty directory when running the tests. Point `PYTHONPATH` at the SHRINCSnet bitcoin-dev checkout's `test/functional` directory and run `python3 tests/reference.py "$REFERENCE_DIR"/*.json`.

The generated files in `src/wasm` are included for normal Vite builds. Rebuild after editing the Rust wrapper with these commands.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.113 --locked
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path signer/Cargo.toml
wasm-bindgen --target web --out-dir src/wasm --out-name shrincs signer/target/wasm32-unknown-unknown/release/shrincs_browser.wasm
```
