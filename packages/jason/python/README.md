# vortex-jason (Python)

> Part of `packages/jason` — Vortex Secure Container v1 (MessagePack→Zstd→XChaCha20-Poly1305+Argon2id via libsodium). Engine `720f0de` — `@vortex/jason` built before server, `jasonLimiter` 10/m, `requireAuthWithApiKeys` gated.

# vortex-jason (Python)

```bash
pip install -e .
pip install pysodium msgpack
```

```python
from vortex_jason import load_jason, dump_jason

data = load_jason("export.jason", password="correct horse")
dump_jason({"hello": "world"}, "out.jason", key=open("/run/secrets/jason.key","rb").read())
```
