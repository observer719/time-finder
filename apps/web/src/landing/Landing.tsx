import { FeedbackLink, GitHubLink } from "../components/FeedbackLinks";
/** The landing page at / (A36). Design and words by Astra (ChatGPT), joined to this app's own sign-up. */
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, href } from "../lib/api";
import { eventCount, forecast, guests, liveStart, liveStep, localDay, type Live } from "./demo";
import { ArrowRight, CalendarCheck, CalendarPlus, Car, Check, Fingerprint, Menu, Moon, Pause, Play, Plus, ShieldCheck, Sparkles, Sun, Users, X } from "./icons";
import { expiryMessage } from "../components/AccountExpiry";
import { GuestPucks, ReplyCounts, ReplyKey, totals } from "./DemoPuck";
import { Demo } from "./WeekendDemo";
import { Note } from "./Note";
import { GroupChat } from "./GroupChat";
import moon from "./moon.svg";
import sun from "./sun.svg";

type Example = ReturnType<typeof forecast>;

/** A link within this page. The page has a <base>, so a bare "#how" would leave it. */
const here = (hash: string) => location.pathname + hash;
const fmt = (d: string, options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => new Date(d + "T12:00:00").toLocaleDateString("en-AU", options);

function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ComponentChildren;
  close: () => void;
}) {
  const d = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    d.current?.showModal();
  }, []);
  return (
    <dialog
      ref={d}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === d.current) close();
      }}
    >
      <section>
        <div class="row">
          <h2>{title}</h2>
          <button class="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
function Logo() {
  return (
    <a class="logo" href={location.pathname}>
      <svg class="clockMark" viewBox="0 0 52 52" aria-hidden="true">
        <g transform="rotate(-10 26 26)" stroke-linecap="round">
          <rect x="3" y="6" width="46" height="43" rx="14" fill="#6444ef" />
          <path d="M15 4v9M37 4v9" stroke="#241c44" stroke-width="5" />
          <circle cx="26" cy="29" r="15" fill="white" />
          <g stroke="#6444ef" stroke-width="4">
            <path class="hourHand" d="M26 29l7 4" />
            <path class="minuteHand" d="M26 29V19" />
          </g>
          <circle cx="26" cy="29" r="2.5" fill="#261b47" />
        </g>
      </svg>
      Time Finder
    </a>
  );
}
function Theme() {
  const [dark, set] = useState(document.documentElement.classList.contains("dark"));
  return (
    <button
      class="icon"
      aria-label="Toggle dark mode"
      onClick={() => {
        document.documentElement.classList.toggle("dark", !dark);
        try { localStorage.setItem("timefinder.theme", dark ? "light" : "dark"); } catch { /* Only this visit then. */ }
        set(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
/** Friends change their minds every few seconds. Still for reduced motion, and paused while the tab is hidden. */
function useLive(example: Example, paused: boolean): Live {
  const [live, set] = useState(() => liveStart(example));
  const previous = useRef(example);
  useEffect(() => {

    if (previous.current !== example) {
      previous.current = example;
      set(liveStart(example));
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;
    const plan = () => {
      clearTimeout(timer);
      if (paused || document.hidden || still.matches) return;
      timer = window.setTimeout(() => { set((now) => liveStep(now, example.entries)); plan(); }, 2500 + Math.random() * 3500);
    };
    const onStill = () => { if (still.matches) set(liveStart(example)); plan(); };
    plan();
    document.addEventListener("visibilitychange", plan);
    still.addEventListener("change", onStill);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", plan); still.removeEventListener("change", onStill); };
  }, [example, paused]);
  return previous.current === example ? live : liveStart(example);
}
/** A picture, not a control: "Try the demo" opens the demo. */
function StickerCalendar({
  example,
  live,
  playing, toggle, next,
  show,
}: {
  example: Example;
  live: Live;
  playing: boolean; toggle: () => void; next: () => void;
  show: (links: { href: string; text: string }[]) => void;
}) {
  const { title } = example;
  const { entries, best, changed } = live;
  const most = entries.find((e) => e.date === best)!.free.length;
  const first = entries[0].date;
  const last = entries[entries.length-1].date;
  const firstMonth = fmt(first, {month:"short", year: first.slice(0,4) === last.slice(0,4) ? undefined : "numeric"});
  const month = (first.slice(0,7) === last.slice(0,7) ? "" : firstMonth + " – ") + fmt(last,{month:"short",year:"numeric"});
  return (
    <div class="art">
      <div class="paperBack" />
      <div class="paper" key={title} aria-hidden="true">
        <div class="paperTitle">
          <b>{title}</b>
          <span>{month}</span>
        </div>
        <ReplyKey />
        <div class="miniGrid">
          <b>Saturday</b><b>Sunday</b>
          {entries.map(day => (
            <div key={day.date} data-date={day.date} class={day.date===best ? "best" : ""}>
              <div class="weekendDate">
                <strong>{fmt(day.date, { day:"numeric",month:"short" })}</strong>
                <ReplyCounts counts={totals(day)} />
              </div>
              <GuestPucks day={day} changed={changed?.date === day.date ? changed.person : undefined} />
            </div>
          ))}
        </div>
        <div class="winner">
          <span>
            <i>
              <Check />
            </i>{" "}
            {fmt(best)}
          </span>
          <b>{most} free</b>
        </div>
      </div>
      <img class="happy sun" src={sun} alt="" />
      <img class="happy moon" src={moon} alt="" />
      <div class="tape"></div>
      <Note show={show} />
      <div class="sampleControls" role="group" aria-label="Example events">
        <span aria-live={playing ? "off" : "polite"}><span class="sampleName">{title} · </span><Users />{guests.length} guests</span>
        <button onClick={toggle} aria-label={playing ? "Pause calendar examples" : "Play calendar examples"}>
          {playing ? <Pause /> : <Play />}
        </button>
        <button onClick={next} aria-label="Next calendar event">Next <ArrowRight /></button>
      </div>
    </div>
  );
}
const examples = [
  { label: "Best day", question: "When’s everyone free?" },
  { label: "Carpool map", question: "Make a carpool map" },
  { label: "Shopping list", question: "Make a shopping list" },
];
const slideDuration = 6000;

function AgentArt({ example, live }: { example: Example; live: Live }) {
  const best = live.entries.find(day => day.date === live.best)!;
  const [topic, select] = useState(0);
  const [playing, setPlaying] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const carousel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => setPlaying(!motion.matches);
    motion.addEventListener("change", onMotionChange);
    return () => motion.removeEventListener("change", onMotionChange);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const bounds = carousel.current?.getBoundingClientRect();
      if (!bounds || document.hidden) return;
      const visible =
        Math.min(innerHeight, bounds.bottom) - Math.max(0, bounds.top);
      if (visible >= bounds.height * 0.3) select((topic + 1) % examples.length);
    }, slideDuration);
    return () => clearInterval(timer);
  }, [playing, topic]);

  return (
    <div
      class="agentArt"
      ref={carousel}
      role="group"
      aria-roledescription="carousel"
      aria-label="What your agent can do"
    >
      <div class="orbit" />
      <div class="orbit inner" />
      <div
        class="agentStage"
        aria-live={playing ? "off" : "polite"}
        aria-atomic="true"
      >
        <div class="agentSlide" key={topic}>
          <div class="ask">{examples[topic].question}</div>
          <div class="reply">
            {topic === 0 ? (
              <>
                <span class="bot">
                  <i />
                  <i />
                </span>
                <span>
                  <strong>
                    {fmt(live.best, {
                      weekday: "long",
                      day: "numeric",
                      month: "short",
                    })}
                  </strong>
                  <small>{best.free.length} free · {best.maybe.length} tentative</small>
                </span>
                <CalendarCheck />
              </>
            ) : topic === 1 ? (
              <div class="rideMap">
                <span>Alex · 2 seats</span>
                <span>Maya · 1 seat</span>
                <div class="road" aria-hidden="true">
                  <svg viewBox="0 0 88 60" fill="none">
                    <path
                      d="M4 10 C48 10 33 50 84 50 M4 50 Q33 50 41 29"
                      stroke="currentColor"
                      stroke-dasharray="4 4"
                    />
                    <circle cx="4" cy="10" r="4" fill="#5f42dd" />
                    <circle cx="4" cy="50" r="4" fill="#5f42dd" />
                    <circle cx="84" cy="50" r="4" fill="#288555" />
                  </svg>
                  <Car class="driving" />
                </div>
                <b>{example.title}</b>
              </div>
            ) : (
              <div class="shopping">
                <strong>Still needed</strong>
                {example.supplies.map(item => <span key={item}>{item}</span>)}
                <span>Cold drinks</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <Sparkles class="glint" />
      <div class="examples" role="group" aria-label="Agent examples">
        {examples.map(({ label }, i) => (
          <button
            key={label}
            aria-pressed={topic === i}
            onClick={() => select(i)}
            onFocus={(event) => {
              if (event.currentTarget.matches(":focus-visible"))
                setPlaying(false);
            }}
          >
            {label}
          </button>
        ))}
        <button
          class="rotation"
          aria-label={playing ? "Pause examples" : "Play examples"}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
      </div>
    </div>
  );
}
export function Landing() {
  const landingView = new URLSearchParams(location.search).get("view");
  const [modal, open] = useState(landingView === "demo" || landingView === "agent" ? landingView : ""), [links, setLinks] = useState<{ href: string; text: string }[]>([]), [signedIn, setSignedIn] = useState(false);
  const [example, setExample] = useState(() => {
    const event = new URLSearchParams(location.search).get("event");
    const index = Number(event);
    return forecast(localDay(), event && Number.isInteger(index) && index >= 0 && index < eventCount
      ? index : Math.floor(Math.random() * eventCount));
  });
  const [playing, play] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const nextEvent = () => setExample(prev => forecast(localDay(), (prev.index + 1) % eventCount));
  useEffect(() => {
    if (modal === "demo") return;
    let timer: number;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      const today = localDay(now);
      setExample(previous => previous.start === today ? previous : forecast(today, previous.index));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [modal]);
  const paused = !playing || !!modal;
  const live = useLive(example, paused);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => play(!motion.matches);
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (paused) return;
    let timer: number;
    const schedule = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(nextEvent, 12_000);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", schedule); };
  }, [example, paused]);
  const show = (l: typeof links) => { setLinks(l); open("links"); };
  useEffect(() => { api<{ account: unknown }>("GET", "/account").then((r) => setSignedIn(!!r.account), () => {}); }, []);
  const accountUrl = href(signedIn ? "/account" : "/login");
  const closeModal = () => {
    if (landingView === "demo" || landingView === "agent") history.replaceState(null, "", location.pathname);
    open("");
  };
  const openModal = (name: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    open(name);
  };
  const account = signedIn ? "My events" : "Sign in";
  return (
    <>
      <header class="siteHeader">
        <div class="wrap row">
          <Logo />
          <nav>
            <a href={here("#how")}>How it works</a>
            <a href={here("#agents")}>
              <Sparkles />
              Bring your own agent
            </a>
            <FeedbackLink />
          </nav>
          <div class="actions">
            <GitHubLink compact />
            <Theme />
            <a class="accountBtn" href={accountUrl}>{account}</a>
            <a class="primary" href={href("/account")}>
              <Plus />
              New plan
            </a>
            <button class="icon menuBtn" aria-label="Open navigation" aria-haspopup="dialog" onClick={() => open("menu")}>
              <Menu />
            </button>
          </div>
        </div>
      </header>
    <main>
      <section class="hero wrap">
        <div class="pitch">
          <a class="freePromise" href={here("#privacy")}>
            <ShieldCheck /> 100% free for personal use <span>·</span>{" "}
            Privacy first
          </a>
          <h1>
            Find a day
            <br />
            that{" "}
            <em>
              clicks.
              <svg viewBox="0 0 280 22" preserveAspectRatio="none">
                <path
                  d="M5 18 Q106 -3 275 13 Q148 6 43 21"
                  fill="#ffb330"
                  stroke="#ffb330"
                  stroke-width="3"
                  stroke-linejoin="round"
                />
              </svg>
            </em>
          </h1>
          <p>
            Find a date, share lifts and decide what to bring. Guests join
            with a link, no account needed.
          </p>
          <div class="actions">
            <a class="primary" href={href("/account")}>
              Find a Time now <ArrowRight />
            </a>
            <a class="secondary" href={here("?view=demo&event=" + example.index)} onClick={openModal("demo")}>
              <Play />
              Try the demo
            </a>
          </div>
              <div class="passkeyMessage">
                <Fingerprint />
                <span>
                  <strong>Email optional. No password needed.</strong>
                  <small>
                    <a href="https://fidoalliance.org/passkeys/" target="_blank" rel="noopener noreferrer">Passkeys only <span aria-hidden="true">↗</span></a>
                  </small>
                </span>
              </div>
          <small>
            <Check /> No ads <span>·</span> No ad tracking <span>·</span>{" "}
            <a href={here("#privacy")}>Privacy</a>
          </small>
        </div>
        <StickerCalendar live={live} example={example} playing={playing} toggle={() => play(!playing)} next={nextEvent} show={show} />
      </section>
      <GroupChat start={example.start} />
      <section class="wrap agent" id="agents">
        <div>
          <Sparkles class="spark" />
          <h2>Bring your own agent</h2>
          <p>
            Find the best day, map out spare seats or turn the supplies
            still needed into a shopping list. Your assistant only sees the
            plan you choose.
          </p>
          <a class="connectAgent" href={here("?view=agent")} onClick={openModal("agent")}>
            See how to connect <ArrowRight />
          </a>
        </div>
        <AgentArt key={example.start} example={example} live={live} />
      </section>
      <section class="wrap how" id="how">
        <h2>How it works</h2>
        <p class="peopleFirst">
          Planning a picnic with friends shouldn’t cost a subscription or
          turn your group into an audience for ads. Personal events are
          free, whether you’re inviting three mates or the whole club.
        </p>
        <div class="steps">
          <div>
            <CalendarPlus />
            <h3>Pick some days</h3>
            <p>
              Name your event and choose a date range. Add a map or a bring
              list if you need one.
            </p>
          </div>
          <div>
            <Users />
            <h3>Share one link</h3>
            <p>
              Guests pick a sticker and tap the days they’re free. We save
              their answers to your event. No account needed.
            </p>
          </div>
          <div>
            <Car />
            <h3>Make it happen</h3>
            <p>
              Choose your best day, grab a seat in a car and tick off what
              everyone’s bringing.
            </p>
          </div>
        </div>
        <div class="promise" id="privacy">
          <ShieldCheck />
          <div>
            <h3>Share a plan, keep your privacy.</h3>
            <p>
              Friends can join with a nickname. If you choose a default sticker, we save it to your account for new events. No ad tracking. Delete your
              plan or account whenever you like. {expiryMessage}
            </p>
          </div>
        </div>
      </section>
    </main>
      <footer class="wrap row">
        <Logo />
        <a href={accountUrl}>{account}</a>
        <a href={here("#privacy")}>Privacy</a>
        <FeedbackLink />
        <GitHubLink />
      </footer>
      <p class="wrap credits">
        Free for personal use. Commercial use requires a license. Maps © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> · Protomaps. Place names: <a href="https://www.geonames.org" target="_blank" rel="noopener noreferrer">GeoNames</a> (CC BY 4.0). <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a>.
      </p>
      {modal && (
        <Modal key={modal} title={modal === "menu" ? "Menu" : modal === "agent" ? "Bring your own agent" : modal === "links" ? "Notes" : example.title + " demo"} close={closeModal}>
          {modal === "menu" ? (
            <nav class="mobileNav" aria-label="Site navigation" onClick={(e) => { if ((e.target as Element).closest("a")) open(""); }}>
              <a class="primary" href={accountUrl}><Fingerprint /> {account}</a>
              <a class="mobileNew" href={href("/account")}><Plus />New plan</a>
              <a href={here("#how")}><CalendarPlus /> How it works</a>
              <a href={here("#agents")}><Sparkles /> Bring your own agent</a>
              <a href={here("#privacy")}><ShieldCheck /> Privacy</a>
              <FeedbackLink />
              <GitHubLink />
            </nav>
          ) : modal === "agent" ? (
            <>
              <p>Use an assistant that supports remote MCP servers.</p>
              <ol>
                <li>Open your plan and turn on AI access. Choose read-only, or let it make changes.</li>
                <li>Copy the link and instructions into your assistant.</li>
                <li>Ask “Which Saturday works best, and who hasn’t replied?”</li>
              </ol>
              <p>Only connect an assistant you trust. You can turn access off in the plan at any time.</p>
              <a class="primary" href={href("/account")}>Make a plan <ArrowRight /></a>
            </>
          ) : modal === "links" ? (
            <ul class="noteLinks">{links.map((l) => <li key={l.href}><a href={l.href}>{l.text}</a></li>)}</ul>
          ) : (
            <Demo key={example.start} example={example} live={live} />
          )}
        </Modal>
      )}
    </>
  );
}
