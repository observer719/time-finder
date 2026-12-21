import { render } from "preact";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
import "@fontsource/caveat/600.css";
import "./landing.css";
import { Landing } from "./Landing";

let choice: string | null = null;
try { choice = localStorage.getItem("timefinder.theme"); } catch { /* Use the device setting. */ }
document.documentElement.classList.toggle("dark", choice ? choice === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
render(<Landing />, document.getElementById("app")!);
