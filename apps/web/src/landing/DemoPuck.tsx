const palette = [
  "#ffb399",
  "#91e5c7",
  "#ffb7d6",
  "#9bcafa",
  "#cbb1ff",
  "#ffdc78",
  "#abe58b",
  "#d0d7eb",
];
export function Badge({
  text,
  colour,
  name = text,
  state = "free",
  pop = false,
}: {
  text: string;
  colour: number;
  name?: string;
  state?: string;
  pop?: boolean;
}) {
  return (
    <span
      title={name + " · " + state}
      aria-label={name + " " + state}
      class={"badge puck" + colour + " " + state + (pop ? " pop" : "")}
      style={{
        background: palette[colour],
        transform: "rotate(" + (((colour * 13) % 21) - 9) + "deg)",
      }}
    >
      {state === "busy" ? "×" : text}
      {state === "maybe" && <small>?</small>}
    </span>
  );
}

const names = ["Chris Green", "Alex Lee", "Priya Roy", "Sam Mills", "Jess King", "Noah Tran", "Maya Patel", "Ben Wong"];
export function Friend({ id, pop = false }: { id: number; pop?: boolean }) {
  const name = names[id];
  return <Badge text={id === 3 ? "⚽" : name.split(" ").map(word => word[0]).join("")} name={name} colour={id} pop={pop} />;
}
