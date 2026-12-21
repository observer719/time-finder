// Runs the same e2e suite in the installed Google Chrome, so no browser download is needed.
import base from "./playwright.config";
export default { ...base, projects: base.projects!.map((p) => ({ ...p, use: { ...p.use, channel: "chrome" } })) };
