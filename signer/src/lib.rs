use bdk_shrincs::{self as shr, internals::*, PublicKey, SecretKey, Structure};
use wasm_bindgen::prelude::*;

const CTX: &[u8] = b"bitcoin/tapscript";

#[wasm_bindgen]
pub fn generate(
    seed: &[u8],
    balanced: bool,
    depth: u8,
    unused_sl: &[u8],
    sibling: &[u8],
) -> Result<Vec<u8>, String> {
    let tree = if balanced {
        Structure::balanced(depth).map_err(|e| e.to_string())?
    } else {
        Structure::unbalanced(depth)
    };
    let (secret, _) = shr::keygen(seed.try_into().map_err(|_| "Expected 48 bytes")?, tree)
        .map_err(|e| e.to_string())?;
    let mut bytes = secret.to_bytes();
    // An independent random commitment leaves no known stateless signing key.
    if !unused_sl.is_empty() {
        if unused_sl.len() != 16 || depth == 0 {
            return Err("Invalid path configuration".into());
        }
        bytes[48..64].copy_from_slice(unused_sl);
    }
    let mut encoded = bytes.to_vec();
    if !sibling.is_empty() {
        if !balanced || depth != 1 {
            return Err("Single keys require a depth-one proof".into());
        }
        // Height 255 denotes stateless signatures. Commit one WOTS+C key at
        // height 254 and a random right sibling with no signing key.
        let padding: &Node = sibling
            .try_into()
            .map_err(|_| "Expected 16 bytes of padding")?;
        let h = Hasher::new(&secret.public_key().pk_seed());
        let leaf = fxmss_node(&h, seed[..16].try_into().unwrap(), 0, 254, true, 1);
        let root = h.h2(&Adrs::fxmss_tree(255, 0), &leaf, padding);
        encoded[66..].copy_from_slice(&root);
        encoded.extend_from_slice(padding);
    }
    Ok(encoded)
}

#[wasm_bindgen]
pub fn public_key(secret: &[u8]) -> Result<Vec<u8>, String> {
    Ok(read_key(secret)?.public_key().as_bytes().to_vec())
}

fn read_key(secret: &[u8]) -> Result<SecretKey, String> {
    if secret.len() != shr::SECRET_KEY_SIZE && secret.len() != shr::SECRET_KEY_SIZE + 16 {
        return Err("Invalid wallet key length".into());
    }
    SecretKey::from_bytes(secret[..shr::SECRET_KEY_SIZE].try_into().unwrap())
        .map_err(|e| e.to_string())
}

#[wasm_bindgen]
pub fn sign(
    secret: &[u8],
    msg: &[u8],
    counter: Option<u32>,
    randomness: &[u8],
) -> Result<Vec<u8>, String> {
    let sk = read_key(secret)?;
    let ctr = counter.map(u64::from);
    let sibling = &secret[shr::SECRET_KEY_SIZE..];
    if !sibling.is_empty()
        && (sk.structure() != Structure::balanced(1).unwrap() || ctr.is_some_and(|n| n != 0))
    {
        return Err("Only leaf zero is available for a single key".into());
    }
    if ctr.is_some_and(|n| sk.structure().leaf_position(n).is_none()) {
        return Err("No unused stateful leaves left".into());
    }
    let rng = randomness
        .try_into()
        .map_err(|_| "Expected 16 random bytes")?;
    let mut sig = shr::sign(msg, CTX, &sk, ctr, Some(rng)).map_err(|e| e.to_string())?;
    // BDK signs against the stored root but derives the default sibling
    // from its seed. Supply the committed sibling for this one-level proof.
    if !sibling.is_empty() && ctr.is_some() {
        let offset = sig.len() - sibling.len();
        sig[offset..].copy_from_slice(sibling);
    }
    if !shr::verify(msg, &sig, CTX, &sk.public_key()) {
        return Err("Signature verification failed".into());
    }
    Ok(sig)
}

// Return the actual Winternitz chain positions for a verified transaction.
#[wasm_bindgen]
pub fn trace(pk: &[u8], msg: &[u8], sig: &[u8]) -> Result<Vec<u8>, String> {
    let pk = PublicKey::from_slice(pk).map_err(|e| e.to_string())?;
    if !shr::verify(msg, sig, CTX, &pk) {
        return Err("Invalid SHRINCS signature".into());
    }
    let h = Hasher::new(&pk.pk_seed());
    let prefix = [0, CTX.len() as u8];
    let r = sig[1..17].try_into().unwrap();
    if let Some(shr::SignatureKind::Stateful {
        leaf_height,
        leaf_index,
    }) = shr::signature_kind(sig)
    {
        let digest = h_msg_sf(
            r,
            &pk.pk_seed(),
            &pk.sf_root(),
            leaf_height,
            leaf_index,
            &[&prefix, CTX, &pk.sl_root(), msg],
        );
        let off = 17 + (255 - leaf_height).min(64).div_ceil(8) as usize;
        let counter = u16::from_be_bytes([sig[off], sig[off + 1]]);
        return Ok(
            wots_c_map_digest(&h, &digest, leaf_height, leaf_index, counter)
                .ok_or("Invalid WOTS+C")?
                .map(|v| v as u8)
                .to_vec(),
        );
    }
    let digest = h_msg_sl(
        r,
        &pk.pk_seed(),
        &pk.sl_root(),
        &[&prefix, CTX, &pk.sf_root(), msg],
    );
    let mut tree = u64::from_be_bytes(digest[14..22].try_into().unwrap()) & ((1 << 36) - 1);
    let mut leaf = u16::from_be_bytes([digest[22], digest[23]]) as u32 & 511;
    let mut indices = [0u32; SPHX_FORS_COUNT];
    base_2b(&digest[..17], SPHX_FORS_HEIGHT, &mut indices);
    let mut roots = Vec::new();
    for (i, path) in sig[17..17 + FORS_SIGNATURE_SIZE]
        .chunks_exact(224)
        .enumerate()
    {
        let index = i as u32 * 8192 + indices[i];
        let node = h.th(&Adrs::fors_tree(0, tree, leaf, 0, index), &path[..16]);
        roots.extend(ascend(&h, node, index, &path[16..], |d, j| {
            Adrs::fors_tree(0, tree, leaf, d, j)
        }));
    }
    let mut root = h.th(&Adrs::fors_roots(0, tree, leaf), &roots);
    let mut out = Vec::new();
    for (i, path) in sig[17 + FORS_SIGNATURE_SIZE..]
        .chunks_exact(SPHX_XMSS_SIGNATURE_SIZE)
        .enumerate()
    {
        let layer = i as u8;
        out.extend(wots_tw_message_to_indexes(&root).map(|v| v as u8));
        let (wots, auth) = path.split_at(WOTS_TW_CHAINS_SIZE);
        let node = wots_tw_pubkey_from_sig(&h, wots, &root, layer, tree, leaf);
        root = ascend(&h, node, leaf, auth, |d, j| {
            Adrs::xmss_tree(layer, tree, d, j)
        });
        leaf = tree as u32 & 511;
        tree >>= 9;
    }
    if root != pk.sl_root() {
        return Err("Hypertree root mismatch".into());
    }
    Ok(out)
}

fn ascend(
    h: &Hasher,
    mut node: Node,
    mut idx: u32,
    path: &[u8],
    address: impl Fn(u32, u32) -> Adrs,
) -> Node {
    for (level, bytes) in path.chunks_exact(16).enumerate() {
        let sibling = bytes.try_into().unwrap();
        let parent = address(level as u32 + 1, idx >> 1);
        node = if idx & 1 == 0 {
            h.h2(&parent, &node, sibling)
        } else {
            h.h2(&parent, sibling, &node)
        };
        idx >>= 1;
    }
    node
}
