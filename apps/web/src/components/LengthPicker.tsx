import { MAX_LENGTH_DAYS } from "@timefinder/shared";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A48: how many days in a row the event takes, and the weekday it has to start on. */
export function LengthPicker({ length, startOn, onChange }: { length: number; startOn: number | null; onChange: (v: { length_days: number; start_on: number | null }) => void }) {
  return (
    <div class="row lengthPick" style="flex-wrap:nowrap">
      <label class="field" style="flex:1"><span>How long is it?</span>
        <select value={String(length)} onChange={(e) => { const n = Number(e.currentTarget.value); onChange({ length_days: n, start_on: n > 1 ? startOn : null }); }}>
          {Array.from({ length: MAX_LENGTH_DAYS }, (_, i) => <option key={i} value={String(i + 1)}>{i ? `${i + 1} days` : "1 day"}</option>)}
        </select></label>
      {length > 1 && <label class="field" style="flex:1"><span>Starts on</span>
        <select value={startOn === null ? "" : String(startOn)} onChange={(e) => onChange({ length_days: length, start_on: e.currentTarget.value === "" ? null : Number(e.currentTarget.value) })}>
          <option value="">Any day</option>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={String(d)}>{DAYS[d]}</option>)}
        </select></label>}
    </div>
  );
}
