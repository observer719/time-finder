import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  ArrowRight,
  CalendarCheck,
  Car,
  Check,
  Pause,
  Play,
} from "./icons";
import "./group-chat.css";

const friends = [
  "Sam",
  "Jess",
  "Dani",
  "Maya",
  "Ben",
  "Amira",
  "Ravi",
  "Em",
  "Liv",
  "Jay",
] as const;
type Friend = (typeof friends)[number];
const topics = ["Pick a date", "What to bring", "Carpooling"];
const supplies = [
  "Rolls & sausages",
  "Veggie skewers",
  "Drinks",
  "Ice",
  "Cool box",
] as const;

type Message = [
  Friend,
  string,
  string,
  { poll?: boolean; vote?: number[]; pin?: boolean }?,
];

function conversation(saturday: string): Message[][] {
  return [
    [
      ["Jess", "18:03", "Right. Beach BBQ this weekend? ☀️"],
      [
        "Dani",
        "18:04",
        "Are we actually doing it this time or just talking about it again 😂",
      ],
      ["Jess", "18:04", "Which day works?", { poll: true, vote: [0, 1] }],
      ["Sam", "18:05", "Voted! Saturday only for me", { vote: [0] }],
      [
        "Maya",
        "18:06",
        "Either Saturday if we start after 10",
        { vote: [0, 2] },
      ],
      ["Amira", "18:08", "Done. This Saturday looks good x", { vote: [0] }],
      ["Jess", "18:35", "Four votes. There are TEN of us 😭"],
      [
        "Jess",
        "18:36",
        "Can everyone who hasn’t voted just tell me here please",
      ],
      ["Sam", "18:37", "I voted! Saturday 👍"],
      ["Ben", "18:37", "Is Sam coming?"],
      ["Sam", "18:37", "Mate. That’s my face on Saturday 😂"],
      ["Maya", "18:38", "Shall we say 11?"],
      ["Amira", "18:38", "11 works for me x"],
      ["Ravi", "18:39", "I can do all three. Same spot by the steps?"],
      ["Em", "18:40", "Wait which Saturday are we talking about"],
      [
        "Jess",
        "18:40",
        saturday + " looks good so far. And yeah, by the steps",
      ],
      [
        "Liv",
        "18:41",
        "Ahh I was looking at the week after. Can do either Saturday!",
      ],
      ["Jay", "18:42", "Just swapped my shift. Count me in for Saturday"],
      [
        "Dani",
        "18:43",
        "sorry just got out of the gym. Sunday at 11 yeah?",
      ],
      ["Em", "18:44", "SATURDAY Dani. I’m coming too"],
      ["Dani", "18:44", "Oh good 😂 I’m free both days anyway"],
      ["Ben", "18:49", "I can do either. Are we still doing the BBQ?"],
      [
        "Jess",
        "18:50",
        "Yes Ben 😂 " + saturday + " at 11 by the steps. I’m pinning this",
        { pin: true },
      ],
    ],
    [
      [
        "Jess",
        "19:02",
        "Who’s bringing what? Last time we had six bags of crisps and no lunch",
      ],
      ["Jay", "19:03", "Doing a food shop now. How many of us are there?"],
      ["Liv", "19:04", "9 I think"],
      ["Sam", "19:04", "10 if you count me this time"],
      ["Jay", "19:05", "10 it is. I’ll get rolls and sausages"],
      ["Amira", "19:05", "I’ll make those veggie skewers from last time"],
      ["Maya", "19:06", "The ones with the halloumi??"],
      ["Amira", "19:06", "yesss"],
      ["Jess", "19:08", "Any requests for drinks?"],
      ["Dani", "19:09", "Something that isn’t sparkling water please 🙏"],
      ["Jess", "19:11", "Lemonade and still water then. I’ll get those"],
      ["Liv", "19:18", "Found the cool box. Does someone have ice?"],
      ["Sam", "19:19", "I’ll grab two bags on the way 🧊"],
      ["Em", "19:20", "Who’s doing the rolls?"],
      [
        "Jay",
        "19:21",
        "Me. Why do they come in packs of 6 and the sausages in 8",
      ],
      ["Ben", "19:43", "Just at the till. Do we need ice?"],
      ["Sam", "19:43", "Me! Two bags! Scroll up 😂"],
      ["Ben", "19:44", "ok good. putting it back"],
      ["Liv", "19:45", "Thank you. We had more ice than food last time 😭"],
    ],
    [
      ["Maya", "20:02", "I can fit 3 in the car. Station at 10.15?"],
      ["Sam", "20:02", "Yes please! I’ll be outside the little shop"],
      ["Em", "20:03", "Can Dani and I squeeze in too?"],
      ["Maya", "20:03", "Yep, got you both. That’s me full"],
      [
        "Jess",
        "20:07",
        "Any chance of a lift from town? Don’t fancy carrying all the drinks on the bus",
      ],
      ["Ravi", "20:09", "I’ve got 3 spare seats. Library at half ten?"],
      ["Jess", "20:09", "Yes! Lifesaver ❤️"],
      [
        "Jay",
        "20:10",
        "Room for two more? Amira and I are just round the corner",
      ],
      [
        "Ravi",
        "20:11",
        "Yep, round the back by the car park, not the main doors",
      ],
      [
        "Liv",
        "20:16",
        "I’ve got the cool box so ideally someone with an actual boot this time",
      ],
      [
        "Ben",
        "20:19",
        "I’ll clear the golf clubs out 😂 High Street at 10.30?",
      ],
      ["Liv", "20:20", "Perfect, see you there!"],
      ["Ben", "20:22", "Do I need to swing by for Sam as well?"],
      ["Sam", "20:23", "I’m going with Maya"],
      ["Maya", "20:23", "Can confirm I have Sam, Em and Dani"],
      ["Dani", "20:27", "Which side of the station?"],
      [
        "Sam",
        "20:28",
        "The one with the shop. I’ll be the bloke holding two bags of ice",
      ],
      ["Jess", "20:30", "See you all Saturday ☀️"],
      ["Ben", "20:31", "Can someone pin the date?"],
      ["Jess", "20:31", "Ben."],
    ],
  ];
}

// This is a separate run of the same BBQ. Only actions in Time Finder affect the plan.
type PlanStep = [
  Friend,
  {
    free?: number[];
    bring?: (typeof supplies)[number];
    drive?: { pickup: string; seats: number };
    ride?: { driver: Friend; passengers: Friend[] };
  },
];
const planSteps: PlanStep[][] = [
  [
    ["Jess", { free: [0, 1] }],
    ["Sam", { free: [0] }],
    ["Maya", { free: [0, 2] }],
    ["Amira", { free: [0] }],
    ["Ravi", { free: [0, 1, 2] }],
    ["Liv", { free: [0, 2] }],
    ["Jay", { free: [0] }],
    ["Em", { free: [0] }],
    ["Dani", { free: [0, 1] }],
    ["Ben", { free: [0, 1] }],
  ],
  [
    ["Jay", { bring: "Rolls & sausages" }],
    ["Amira", { bring: "Veggie skewers" }],
    ["Jess", { bring: "Drinks" }],
    ["Liv", { bring: "Cool box" }],
    ["Sam", { bring: "Ice" }],
  ],
  [
    ["Maya", { drive: { pickup: "Station · 10.15 am", seats: 3 } }],
    ["Sam", { ride: { driver: "Maya", passengers: ["Sam"] } }],
    ["Maya", { ride: { driver: "Maya", passengers: ["Em", "Dani"] } }],
    ["Ravi", { drive: { pickup: "Library · 10.30 am", seats: 3 } }],
    ["Jess", { ride: { driver: "Ravi", passengers: ["Jess"] } }],
    ["Ravi", { ride: { driver: "Ravi", passengers: ["Jay", "Amira"] } }],
    ["Ben", { drive: { pickup: "High Street · 10.30 am", seats: 1 } }],
    ["Liv", { ride: { driver: "Ben", passengers: ["Liv"] } }],
  ],
];

function planAt(steps: PlanStep[]) {
  const replies = new Map<Friend, number[]>();
  const items = new Map<string, Friend>();
  const cars = new Map<
    Friend,
    { pickup: string; seats: number; riders: Friend[] }
  >();
  for (const [name, change] of steps) {
    if (change.free) replies.set(name, change.free);
    if (change.bring) items.set(change.bring, name);
    if (change.drive) cars.set(name, { ...change.drive, riders: [] });
    if (change.ride)
      cars.get(change.ride.driver)?.riders.push(...change.ride.passengers);
  }
  const travelling = [...cars.values()].reduce(
    (count, car) => count + 1 + car.riders.length,
    0,
  );
  return { replies, items, cars, travelling };
}

function availableOn(answers: Map<Friend, number[]>, day: number) {
  return [...answers.keys()].filter((name) => answers.get(name)?.includes(day));
}

function Face({ name }: { name: Friend }) {
  const index = friends.indexOf(name);
  return (
    <span
      class="friendFace"
      aria-hidden="true"
      style={{
        backgroundPosition:
          (index % 5) * 25 + "% " + (index < 5 ? "0%" : "100%"),
      }}
    />
  );
}

function Faces({ names }: { names: readonly Friend[] }) {
  return (
    <span class="friendStack" role="img" aria-label={names.join(", ")}>
      {names.map((name) => (
        <Face key={name} name={name} />
      ))}
    </span>
  );
}

function PinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path d="M15 3l6 6-3 1-5 5v4l-8-8h4l5-5zM9 15l-6 6" />
    </svg>
  );
}

function GroupPoll({
  dates,
  votes,
}: {
  dates: string[];
  votes: Map<Friend, number[]>;
}) {
  return (
    <div class="chatPoll">
      <span>Choose all that work</span>
      {dates.map((date, index) => {
        const names = availableOn(votes, index);
        return (
          <div key={date}>
            <div class="pollOption">
              <strong>{date}</strong>
              {names.length > 0 && <Faces names={names} />}
              <strong>{names.length}</strong>
            </div>
            <div class="pollTrack">
              <div
                style={{ width: (100 * names.length) / friends.length + "%" }}
              />
            </div>
          </div>
        );
      })}
      <strong>
        {votes.size} of {friends.length} voted
      </strong>
    </div>
  );
}

function LivePlan({
  dates,
  topic,
  plan,
  playing,
}: {
  dates: string[];
  topic: number;
  plan: ReturnType<typeof planAt>;
  playing: boolean;
}) {
  const { items, replies, cars, travelling } = plan;
  const free = dates.map((_, i) => availableOn(replies, i));
  const best = Math.max(...free.map((list) => list.length));
  const total = friends.length;
  const done = [
    replies.size === total,
    items.size === supplies.length,
    travelling === total,
  ][topic];
  const result = [
    replies.size === total
      ? dates[0] + " at 11 am · All 10 can make it"
      : replies.size + " of " + total + " replied",
    done
      ? "All 5 items covered. Sam’s got the ice."
      : items.size + " of " + supplies.length + " items covered",
    done
      ? "Everyone has a lift. Sam’s with Maya."
      : travelling + " of " + total + " have a ride",
  ][topic];
  return (
    <div class="chatPlan" role="region" aria-label="Time Finder example">
      <div class="storyBar">
        <CalendarCheck />
        <h3>With Time Finder</h3>
        <span class="liveBadge shared">Example</span>
      </div>
      <div class="planHeadline">
        <strong>Beach BBQ</strong>
        <span>
          {topic !== 0 || done
            ? dates[0] + " · 11 am · By the steps"
            : "Jess shared one link with the group"}
        </span>
      </div>
      <h4>{["Who’s free?", "Bring list", "Carpool"][topic]}</h4>
      <div class="storyResult" key={topic}>
        {topic === 0 &&
          dates.map((date, i) => (
            <div
              key={date}
              class={
                "storyRow dateRow" +
                (best > 0 && free[i].length === best ? " bestDate" : "")
              }
            >
              <strong>{date}</strong>
              {free[i].length > 0 && <Faces names={free[i]} />}
              <b>{free[i].length} free</b>
            </div>
          ))}
        {topic === 1 &&
          supplies.map((item) => {
            const owner = items.get(item);
            return (
              <div
                key={item}
                class={"storyRow supplyRow" + (owner ? " claimed" : "")}
              >
                {owner ? <Check /> : <span class="emptyCheck" />}
                <strong>{item}</strong>
                {owner ? (
                  <>
                    <Face name={owner} />
                    {owner}
                  </>
                ) : (
                  <small>Needed</small>
                )}
              </div>
            );
          })}
        {topic === 2 && (
          <>
            {[...cars].map(([driver, { riders, pickup, seats }]) => (
              <div class="storyRow carRow" key={driver}>
                <Face name={driver} />
                <div>
                  <strong>{driver}’s car</strong>
                  <small>{pickup}</small>
                  <small>
                    {seats === riders.length
                      ? "Full"
                      : seats -
                        riders.length +
                        " seat" +
                        (seats - riders.length === 1 ? "" : "s") +
                        " left"}
                  </small>
                </div>
                {riders.length > 0 && <Faces names={riders} />}
              </div>
            ))}
            {cars.size < 3 && (
              <div class="storyRow waitingCar">
                <Car />
                Waiting for more drivers
              </div>
            )}
          </>
        )}
      </div>
      <p
        class={"storyOutcome" + (done ? " complete" : "")}
        aria-live={playing ? "off" : "polite"}
      >
        {done ? <Check /> : topic === 2 ? <Car /> : <CalendarCheck />}
        {result}
      </p>
    </div>
  );
}

// Each reply has a reading interval and a typing interval. Both the countdown
// and the transition use these durations, including the hold on a finished scene.
function sceneDurations(messages: Message[], topic: number, inPlan: boolean) {
  const intervals = inPlan
    ? planSteps[topic].slice(1).map(() => 950)
    : messages
        .slice(1)
        .flatMap((next, i) => [
          Math.min(2300, 700 + messages[i][2].length * 17),
          Math.min(1200, 500 + next[2].length * 10),
        ]);
  intervals.push(inPlan && topic === topics.length - 1 ? 0 : 4000);
  return intervals;
}

function PlaybackProgress({
  intervals,
  step,
  running,
  label,
  next,
  advance,
}: {
  intervals: number[];
  step: number;
  running: boolean;
  label: string;
  next?: string;
  advance: () => void;
}) {
  const duration = intervals[step];
  const elapsed = useRef(0);
  const [tick, setTick] = useState(0);
  const total = intervals.reduce((sum, n) => sum + n, 0);
  const position =
    intervals.slice(0, step).reduce((sum, n) => sum + n, 0) + tick;
  const seconds = Math.ceil((total - position) / 1000);
  const caption =
    duration === 0
      ? "Complete"
      : (next ? "Next · " + next : "Finishes") + " · " + seconds + "s";

  // A new step gets a fresh clock. Pausing keeps the exact point within a step.
  useLayoutEffect(() => {
    if (!running) return;
    const start = performance.now() - elapsed.current;
    const current = () => Math.min(duration, performance.now() - start);
    const timer = window.setTimeout(advance, duration - elapsed.current);
    const ticker = window.setInterval(() => setTick(current()), 100);
    return () => {
      elapsed.current = current();
      window.clearTimeout(timer);
      window.clearInterval(ticker);
    };
  }, [running, duration]);

  return (
    <div class="storyProgress">
      <progress
        max={total}
        value={position}
        aria-label={label}
        aria-valuetext={caption}
      />
      <span>{caption}</span>
    </div>
  );
}

export function GroupChat({ start }: { start: string }) {
  // Desktop-mode iPads report a Mac platform. No platform information leaves the browser.
  const apple =
    /Mac|iPhone|iPad|iPod/.test(navigator.platform) ||
    /iPhone|iPad|iPod/.test(navigator.userAgent);
  const [topic, setTopic] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const today = new Date(start + "T12:00:00");
  const dates = [0, 1, 7].map((offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() + (6 - today.getDay() || 7) + offset);
    return d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  });
  const chat = conversation(dates[0]);
  const messages = chat[topic];
  const [inPlan, setInPlan] = useState(false);
  const [chatCount, setChatCount] = useState(1);
  const [planCount, setPlanCount] = useState(1);
  const count = inPlan ? planCount : chatCount;
  const lastStep =
    count === (inPlan ? planSteps[topic].length : messages.length);
  const ended = inPlan && lastStep && topic === topics.length - 1;
  const plan = planAt(planSteps[topic].slice(0, planCount));
  const votes = new Map<Friend, number[]>();
  let pinned = false;
  for (const [name, , , change] of chat[0].slice(
    0,
    topic ? undefined : chatCount,
  )) {
    if (change?.vote) votes.set(name, change.vote);
    if (change?.pin) pinned = true;
  }
  const [typing, setTyping] = useState(false);
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const running = playing && visible && !ended;
  const pause = () => setPlaying(false);
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const respectMotion = () => {
      if (motion.matches) pause();
    };
    let onScreen = false;
    const update = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.intersectionRatio >= 0.4;
        update();
      },
      { threshold: 0.4 },
    );
    observer.observe(box);
    motion.addEventListener("change", respectMotion);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", respectMotion);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  function chooseSide(showPlan: boolean) {
    setTyping(false);
    setInPlan(showPlan);
  }
  function jump(index: number, showPlan = inPlan) {
    chooseSide(showPlan);
    setTopic(index);
    setChatCount(1);
    setPlanCount(1);
  }
  function nextStep() {
    setTyping(false);
    if (!lastStep) {
      if (inPlan) setPlanCount(count + 1);
      else setChatCount(count + 1);
    } else if (!inPlan) {
      setPlanCount(1);
      chooseSide(true);
    } else if (!ended) jump(topic + 1, false);
  }
  const step = inPlan ? count - 1 : (count - 1) * 2 + Number(typing);
  function advance() {
    if (lastStep || inPlan || typing) nextStep();
    else setTyping(true);
  }

  useLayoutEffect(() => {
    const box = thread.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [chatCount, topic, inPlan]);
  useLayoutEffect(() => {
    const box = thread.current;
    if (!box || !playing) return;
    box.scrollTo({
      top: box.scrollHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [typing, playing]);

  function togglePlayback() {
    if (ended) {
      jump(0, false);
      setPlaying(true);
    } else if (playing) pause();
    else setPlaying(true);
  }
  function showPin() {
    pause();
    const box = thread.current;
    const pin = box?.querySelector<HTMLElement>(".pinnedMessage");
    if (box && pin) {
      box.scrollTop = pin.offsetTop + pin.offsetHeight - box.clientHeight + 16;
    }
  }

  const playLabel = ended ? "Replay" : playing ? "Pause" : "Play";
  return (
    <section
      id="group-chat"
      class="wrap chatStory"
      aria-labelledby="chat-heading"
    >
      <h2 id="chat-heading" class="versusHeading">
        <button aria-pressed={!inPlan} onClick={() => chooseSide(false)}>
          Group chat
        </button>
        <span>vs</span>
        <button aria-pressed={inPlan} onClick={() => chooseSide(true)}>
          Time Finder
        </button>
      </h2>
      <p>Ten friends. One BBQ. Two ways to plan.</p>
      <div class="topicPlayback">
        <div
          class="chatTopics"
          role="group"
          aria-label="Compare planning tasks"
        >
          {topics.map((label, i) => (
            <button
              key={label}
              aria-pressed={i === topic}
              onClick={() => jump(i)}
            >
              {label}
            </button>
          ))}
        </div>

        <PlaybackProgress
          key={topic + "-" + inPlan + "-" + step}
          intervals={sceneDurations(messages, topic, inPlan)}
          step={step}
          running={running}
          label={topics[topic] + (inPlan ? " · Time Finder" : " · Group chat")}
          next={inPlan ? topics[topic + 1] : "Time Finder"}
          advance={advance}
        />
      </div>
      <div class="storyStage" ref={stage}>
        <div class="chatCue" aria-hidden="true">
          {inPlan
            ? ["One link!", "One list!", "Lifts sorted!"][topic]
            : "Tired of this?"}
          <svg
            viewBox="0 0 108 68"
            fill="none"
            stroke="currentColor"
            stroke-width="3.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M100 6C67 7 37 31 50 38C67 48 74 12 43 20Q21 24 14 62M4 45L13 63L31 51" />
          </svg>
        </div>
        <div class="storyFrame">
          {inPlan ? (
            <LivePlan
              dates={dates}
              topic={topic}
              plan={plan}
              playing={running}
            />
          ) : (
            <div
              class={apple ? "chatWindow appleChat" : "chatWindow greenChat"}
            >
              <div class="storyBar">
                <Faces names={["Maya", "Jess", "Dani"]} />
                <h3>Beach BBQ</h3>
                <span>10 people</span>
              </div>
              <div class="chatBody">
                {pinned && (
                  <button class="chatPin" onClick={showPin}>
                    <PinIcon />
                    <span>
                      <strong>Jess pinned a message</strong>
                      {dates[0]} at 11 am · By the steps
                    </span>
                  </button>
                )}
                <div
                  class="chatThread"
                  ref={thread}
                  onWheel={pause}
                  onPointerDown={pause}
                  onKeyDown={pause}
                  onFocus={(e) => {
                    if (e.target === e.currentTarget) pause();
                  }}
                  tabIndex={0}
                  role="region"
                  aria-label="Example group chat"
                >
                  {chat.slice(0, topic + 1).map((part, i) => (
                    <div key={i} class="chatChapter">
                      {i > 0 && <b class="chatDivider">{topics[i]}</b>}
                      {part
                        .slice(0, i === topic ? count : part.length)
                        .map(([name, time, text, change], j) => (
                          <div
                            key={j}
                            class={
                              "chatMessage" +
                              (name === "Dani" ? " fromMe" : "") +
                              (change?.pin ? " pinnedMessage" : "")
                            }
                          >
                            <Face name={name} />
                            <div class="chatBubble">
                              <b>{name}</b>
                              {text}
                              {change?.poll && (
                                <GroupPoll dates={dates} votes={votes} />
                              )}
                              {!apple && (
                                <small aria-hidden="true">
                                  {time}
                                  {name === "Dani" && " ✓✓"}
                                </small>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  ))}
                  {typing && running && !lastStep && (
                    <div
                      class={
                        "chatTyping" +
                        (messages[count][0] === "Dani" ? " typingMe" : "")
                      }
                      role="status"
                    >
                      <Face name={messages[count][0]} />
                      <span>
                        {messages[count][0]} is typing <i />
                        <i />
                        <i />
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          <div class="chatControls">
            <button
              class="chatPlayback"
              onClick={togglePlayback}
              aria-label={
                playLabel +
                (ended ? " comparison" : inPlan ? " Time Finder" : " chat")
              }
            >
              {playing && !ended ? <Pause /> : <Play />}
              {playLabel}
            </button>
            <button
              class="stepChat"
              disabled={ended}
              onClick={() => {
                pause();
                nextStep();
              }}
              aria-label={
                lastStep
                  ? "Next example"
                  : inPlan
                    ? "Next update"
                    : "Next message"
              }
            >
              Next <ArrowRight />
            </button>
            <button class="nextChat" onClick={() => chooseSide(!inPlan)}>
              {inPlan ? "See group chat" : "See Time Finder"} <ArrowRight />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
