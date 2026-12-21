// Docker HEALTHCHECK: GET <BASE_URL path>/healthz on the local port.
const port = process.env.PORT ?? "8787";
const path = new URL(process.env.BASE_URL ?? "http://x").pathname.replace(/\/+$/, "");
fetch(`http://127.0.0.1:${port}${path}/healthz`)
  .then((r) => process.exit(r.ok ? 0 : 1))
  .catch(() => process.exit(1));
