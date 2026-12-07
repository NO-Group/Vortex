"""
vortex-jason Python reader — mirrors @vortex/jason TS library.
Requires: pip install pysodium msgpack

Format: 5B MAGIC + 1B VERSION + 1B FLAGS + 1B KDF + 1B RES + 16B SALT + 24B NONCE + CIPHERTEXT(...+16B tag)
"""
import struct
from typing import Any

MAGIC = b"JASON"
VERSION_V1 = 0x01
SALTSIZE = 16
NONCESIZE = 24
KEYSIZE = 32
HEADER_SIZE = 49  # 5+1+1+1+1+16+24
FLAG_PASSWORD = 0x02
KDF_NONE = 0x00
KDF_MODERATE = 0x01

def _load_deps():
    try:
        import pysodium
        import msgpack
    except ImportError as e:
        raise ImportError(f"vortex-jason needs pysodium and msgpack: pip install pysodium msgpack ({e})") from e
    return pysodium, msgpack

def _derive_key(password: str, salt: bytes) -> bytes:
    pysodium, _ = _load_deps()
    # libsodium crypto_pwhash — MODERATE
    return pysodium.crypto_pwhash(
        KEYSIZE,
        password.encode(),
        salt,
        pysodium.crypto_pwhash_OPSLIMIT_MODERATE,
        pysodium.crypto_pwhash_MEMLIMIT_MODERATE,
        pysodium.crypto_pwhash_ALG_ARGON2ID13,
    )

def load_jason(path_or_bytes, *, password: str | None = None, key: bytes | None = None) -> Any:
    """Open a .jason file or bytes. One of password or key required."""
    if isinstance(path_or_bytes, (str)):
        with open(path_or_bytes, "rb") as f:
            buf = f.read()
    elif isinstance(path_or_bytes, (bytes, bytearray, memoryview)):
        buf = bytes(path_or_bytes)
    else:
        raise TypeError("load_jason expects path str or bytes")

    if len(buf) < HEADER_SIZE + 16:
        raise ValueError("jason: file too small")
    if buf[0:5] != MAGIC:
        raise ValueError("jason: bad magic")
    version = buf[5]
    if version != VERSION_V1:
        raise ValueError(f"jason: unsupported version {version:#x}")
    flags = buf[6]
    kdf_id = buf[7]
    salt = buf[9:25]
    nonce = buf[25:49]
    ciphertext = buf[49:]
    aad = buf[0:5] + bytes([version, flags, kdf_id, 0x00])

    if flags & FLAG_PASSWORD:
        if not password:
            raise ValueError("jason: password required")
        key_bytes = _derive_key(password, salt)
    else:
        if not key:
            raise ValueError("jason: key (32B) required")
        if len(key) != KEYSIZE:
            raise ValueError("jason: key must be 32B")
        key_bytes = key

    pysodium, msgpack = _load_deps()
    try:
        packed = pysodium.crypto_aead_xchacha20poly1305_ietf_decrypt(ciphertext, aad, nonce, key_bytes)
    except Exception as e:
        raise ValueError("jason: authentication failed (tampered or wrong key)") from e
    finally:
        if flags & FLAG_PASSWORD:
            try:
                pysodium.sodium_memzero(key_bytes)
            except Exception:
                pass

    # Optional decompression placeholder — flags & 0x01 reserved for zstd
    return msgpack.unpackb(packed, raw=False)

def dump_jason(data: Any, dest: str, *, password: str | None = None, key: bytes | None = None):
    """Seal data to a .jason file (Python equivalent of seal)."""
    pysodium, msgpack = _load_deps()
    if not password and not key:
        raise ValueError("need key or password")
    flags = FLAG_PASSWORD if password else 0
    kdf_id = KDF_MODERATE if password else KDF_NONE
    salt = pysodium.randombytes(SALTSIZE) if password else bytes(SALTSIZE)
    if password:
        key_bytes = _derive_key(password, salt)
    else:
        assert key is not None
        key_bytes = key
    nonce = pysodium.randombytes(NONCESIZE)
    aad = MAGIC + bytes([VERSION_V1, flags, kdf_id, 0x00])
    packed = msgpack.packb(data, use_bin_type=True)
    ct = pysodium.crypto_aead_xchacha20poly1305_ietf_encrypt(packed, aad, nonce, key_bytes)
    header = MAGIC + bytes([VERSION_V1, flags, kdf_id, 0x00]) + salt + nonce
    out = header + ct
    if flags & FLAG_PASSWORD:
        try: pysodium.sodium_memzero(key_bytes)
        except Exception: pass
    with open(dest, "wb") as f:
        f.write(out)
    return dest
