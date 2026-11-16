import { access } from 'node:fs/promises';
try { await access(new URL('../private-content/taw/index.html', import.meta.url)); } catch { throw new Error('Private TAW report payload missing. See PRIVATE_REPORTS.md; do not deploy without restoring it.'); }
try { await access(new URL("../private-content/seven-review/index.html", import.meta.url)); } catch { throw new Error("Private Seven review payload missing. See PRIVATE_REPORTS.md; do not deploy without restoring it."); }

await import("./check-bost-demo.mjs");
