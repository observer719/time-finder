import { render } from "preact";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
import "@fontsource/caveat/500.css";
import "./styles/app.css";
import "./styles/theme.css";
import "./styles/finish.css";
import { BrandTools } from "./components/Brand";
import { BASE } from "./lib/api";
import { AdminHome } from "./pages/Admin";
import { AnalyticsPage } from "./pages/AnalyticsEntry";
import { PlanEntry } from "./pages/PlanEntry";
import { AccountPage } from "./pages/Account";

const path = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : location.pathname;
// Only the random end matters: "beach-day-" in front is decoration (A47).
const planPath = /^\/[pa]\/(?:[a-z0-9-]+-)?([0-9A-Za-z]{10,22})\/?$/;
const isPlan = planPath.test(path);
const accountView = isPlan && new URLSearchParams(location.search).get("view") === "account";

function App() {
  if (accountView) return <AccountPage />;
  let m: RegExpMatchArray | null;
  if ((m = path.match(planPath))) return <PlanEntry slug={m[1]} />;
  if (/^\/admin\/?$/.test(path)) return <AdminHome />;
  if (/^\/admin\/analytics\/?$/.test(path)) return <AnalyticsPage />;
  if (/^\/account\/?$/.test(path)) return <AccountPage />;
  return <div class="wrap"><p>Nothing here.</p></div>;
}

render(<BrandTools account={accountView} plan={isPlan} />, document.getElementById("bar-tools")!);
render(<App />, document.getElementById("app")!);
