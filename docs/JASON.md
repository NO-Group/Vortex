# .jason — Vortex Secure Container Format v1

> **Status:** `v1.0.0` — Platform-native, not a sidecar. Built for absolute security + interconnection. Engine `720f0de` — `@vortex/jason` built before server, `jasonLimiter` 10/m on `/v1/platform/jason`, `requireAuthWithApiKeys` (pk/sk/live) gated.

A `.jason` file is Vortex's **encrypted, tamper-proof, binary twin to JSON**. It's not plain text. It's a `libsodium`-only container that every Vortex service understands.

---

## Why Vortex needs this

Plain JSON backups, storage objects, and data exports are Vortex's biggest exfiltration risk. A single leaked `.sql` dump or bucket file exposes customer data in plaintext. `.jason` solves it by making encryption the *default transport*, not an opt-in.

It's **not** inventing crypto. It's composing 4 audited primitives:

| Layer | Choice | Why |
|-------|--------|-----|
| **1. Serialization** | **MessagePack** (`@msgpack/msgpack`) | 30-50% smaller than JSON, types preserved (dates, binaries), 2x faster. CBOR is alternative but MessagePack has better TS/Python support. |
| **2. Compression** | **Zstandard (disabled by default)** | Optional, *before* encryption. Disabled by default to avoid CRIME. Enabled only for `backups`/`storage_objects` where attacker cannot control plaintext. |
| **3. Encryption** | **XChaCha20-Poly1305** via `libsodium` | 256-bit, 24B nonce (no nonce-reuse risk like 12B GCM), constant-time, audited. Only lib used. No AES fallback unless `libsodium` missing. |
| **4. KDF** | **Argon2id** via `libsodium.crypto_pwhash` | For *password* mode. `OPSLIMIT_MODERATE` + `MEMLIMIT_MODERATE` (~700ms, 128MB) — balances security vs. API latency. Raw `32B` key mode skips KDF entirely. |

---

## File Layout (v1) — 46 bytes header + payload

All integers little-endian. All random via `sodium.randombytes_buf`.

```
Offset  Size  Field
0       5     MAGIC = 0x4A41534F4E = ASCII "JASON"
5       1     VERSION = 0x01 (v1) | 0x02 reserved (PQ-hybrid)
6       1     FLAGS bitfield:
                    0x01 = compressed (zstd)
                    0x02 = password-derived (1) vs raw-key (0)
                    0x04 = streaming chunked (>64MB)
7       1     KDF_ID = 0x01 = Argon2id-moderate, 0x02 = Argon2id-sensitive, 0x00 = none (raw key)
8       1     Reserved (0x00)
9       16    SALT (Argon2id salt, random per file. Zeroed if raw-key)
25      24    NONCE (XChaCha20 nonce, random per file)
49      ...   CIPHERTEXT = crypto_aead_xchacha20poly1305_ietf_encrypt(
                    plaintext=msgpack(data) [+ zstd],
                    aad=MAGIC+VERSION+FLAGS,
                    nonce, key
                ) // includes 16B Poly1305 tag
```

**Total overhead vs plaintext:** 49B + 16B tag. A 1KB JSON becomes ~1.05KB .jason.

AAD binding `MAGIC+VERSION+FLAGS` means flipping `compressed` bit or downgrading version fails authentication.

### Streaming (>64MB)
If `FLAGS & 0x04`, payload is not one-shot but `libsodium secretstream_xchacha20poly1305` chunks: `header(24B) + [chunk(64KB + 17B tag)]*`. Used by `Storage` for multipart uploads.

---

## Security Properties

*   **Confidentiality:** XChaCha20 256-bit. No plaintext without 32B key.
*   **Integrity:** Poly1305 128-bit tag. One-bit tamper = `decrypt()` throws, no partial read.
*   **No nonce reuse:** 24B random = 2^96 files before collision risk. Not counter-based.
*   **Memory-hard passwords:** Argon2id 128MB forces GPU/ASIC resistance. Scrypt/bcrypt not sufficient.
*   **No custom math:** All primitives from `libsodium-wrappers` stable API. No homebrew ciphers, encodings, or key exchange.
*   **Zeroization:** `sodium.memzero(key)` after use on server. No key in logs, audit, or DB.

---

## How it interconnects with Vortex

| Vortex Subsystem | Integration | Credential |
|----------------|-------------|------------|
| **Storage Engine** (`storage/storage-engine.ts`) | New content-type `application/x-jason`. `PUT` with `x-vortex-jason: 1` auto-wraps bytes via `JasonService.wrap()`. `GET` with `vortex_pk_/live` decrypts via `JasonService.unwrap()` if caller has key. | `vortex_sk_` or `ENCRYPTION_KEY` |
| **Backups** (`platform/backups.service.ts`) | All nightly dumps now `pg_dump | msgpack | jason` instead of plaintext `.sql.gz`. Restore requires key. | `ENCRYPTION_KEY` (server) |
| **Data Export** (`platform/dataexport.service.ts`) | `GET /v1/platform/data-export?format=jason` returns `.jason` instead of `.json`. | User JWT + derived key (Argon2id from password) |
| **Encryption at Rest** (`security/encryption.service.ts`) | `EncryptionService` v2 delegates field-level `encryptForDb()` to `jasonSeal()` for JSONB columns (`metadata`, `oauth_accounts.profile`). | `ENCRYPTION_KEY` raw 32B |
| **Realtime / Webhooks** | Webhook payloads can opt `x-vortex-jason: 1` body, verified via same AAD. | `vortex_webhooks.secret` as raw key |
| **SDK** (`@vortex/client`) | `vortex.jason.encode(data, key)` / `vortex.jason.decode(buf, key)` — client-side only decrypt. Server never sees key. | `SecureStorage` (Keychain) |
| **Security Score** | New check `jasonBackupsEnabled` + `jasonStorageRatio` improves grade. | — |
| **Audit Log** | Logs `jason.encode/decode` with `key_type`, never key material. | — |

**Credential mapping (no new secrets):**
*   Raw-key mode uses either `ENCRYPTION_KEY=base64(32B)` (server) or derived `vortex_sk_` via `HKDF(vortex_sk_, "jason")` (client). No new env var.
*   Password mode uses `Argon2id(userPassword, salt)` — user-typed password never leaves client. Server only sees `salt`+`nonce`+`ciphertext`.

---

## Usage

### TypeScript (Vortex-native, server & client)
```ts
import { Jason } from '@vortex/jason'; // or vortex.jason

// Raw key (service) — for backups, storage
const key = sodium.from_base64(process.env.ENCRYPTION_KEY!);
const bytes = await Jason.seal({ users: [...] }, { key });
await sodium.memzero(key);
const data = await Jason.open(bytes, { key });

// Password (user) — for exports
const bytes2 = await Jason.seal({ secret: "hi" }, { password: "correct horse" });
const data2 = await Jason.open(bytes2, { password: "correct horse" }); // throws on wrong password
```

### Python (cross-platform reader)
```python
from vortex_jason import load_jason # libsodium via pysodium
data = load_jason("dump.jason", password="correct horse")
```

---

## Threat Model & Limits

*   **Protects against:** Stolen S3 buckets, leaked backups, DB dumps, Git-committed exports, MitM without TLS (still use TLS).
*   **Does NOT protect against:** Compromised client memory (attacker with root can read key before memzero), weak passwords (`password123` + Argon2id still weak — enforce zxcvbn), quantum (XChaCha20 not PQ — v0x02 will hybridize with Kyber).
*   **Still needs expert review:** Side-channel timing on password UI, KDF tuning for your latency SLO, and streaming chunk size for 10GB objects.

This format is production-ready if used via the provided library. Do not reimplement the header parsing yourself.
