"""Run with the SHRINCSnet bitcoin-dev test/functional directory on PYTHONPATH."""
from io import BytesIO
import json
from pathlib import Path
import sys

from test_framework.crypto.shrincs import shrincs_verify
from test_framework.messages import CTransaction, CTxOut
from test_framework.script import CScript, TaprootSignatureHash
from test_framework.p2mr import p2mr_construct
from test_framework.segwit_addr import encode_segwit_address

for file in sys.argv[1:]:
    data = json.loads(Path(file).read_text())
    tx = CTransaction()
    tx.deserialize(BytesIO(bytes.fromhex(data["raw"])))
    assert tx.txid_hex == data["txid"]
    assert tx.vin[0].prevout.hash == int(data["coin"]["txid"],16)
    assert tx.vin[0].prevout.n == data["coin"]["vout"]
    assert data["coin"]["value"] - sum(out.nValue for out in tx.vout) == 2*tx.get_vsize()
    assert encode_segwit_address("tb", 2, tx.vout[0].scriptPubKey[2:]) == data["destination"]
    sig, script, control = tx.wit.vtxinwit[0].scriptWitness.stack
    assert control == b"\xc1" and sig.hex() == data["signature"]
    assert len(script) == 50 and script[0] == 48 and script[-1] == 0xd2
    tree = p2mr_construct([("key", CScript(script), 0xc0)])
    assert encode_segwit_address("tb", 2, tree.merkle_root) == data["source"]
    prev = CTxOut(data["coin"]["value"], tree.scriptPubKey)
    digest = TaprootSignatureHash(tx, [prev], 0, 0, scriptpath=True,
        leaf_script=CScript(script), leaf_ver=0xc0, key_version=3, codeseparator_pos=0xffffffff)
    assert shrincs_verify(digest, sig, b"bitcoin/tapscript", script[1:49])
    print(file, len(sig), "bytes verified")
