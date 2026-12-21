import { PageLoading } from "../components/Brand";
import { useEffect, useState } from "preact/hooks";

/** Loaded only when opened, so guests never download it. */
export function AnalyticsPage() {
  const [Page, setPage] = useState<any>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    import("./Analytics").then((m) => setPage(() => m.Analytics), () => setFailed(true));
  }, []);
  if (failed) return <main class="wrap"><p role="alert">Analytics couldn’t load.</p><button class="btn" onClick={() => location.reload()}>Try again</button></main>;
  return Page ? <Page /> : <PageLoading />;
}
