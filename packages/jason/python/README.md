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
