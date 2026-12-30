#!/usr/bin/env python3
"""Rebuild the deterministic connector ZIP from reviewed sources (no credentials)."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
base = Path('public/nexus/connector')
core = Path('public/js/project-nexus-core.js').read_bytes()
assert (base/'core.js').read_bytes() == core, 'Connector and workspace must share the exact core.'
with ZipFile('public/nexus/project-nexus-connector.zip', 'w') as z:
    for p in sorted(base.iterdir()):
        info = ZipInfo('project-nexus-connector/'+p.name, date_time=(2026,12,30,0,0,0))
        info.compress_type = ZIP_DEFLATED
        z.writestr(info, p.read_bytes())
