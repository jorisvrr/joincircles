import { communityName, gatheringCategories, gatheringVisibility } from "@/lib/platform";

type Values = {
  id?: string;
  title?: string;
  summary?: string;
  category?: string;
  visibility?: string;
  approval?: string;
  starts?: string;
  hours?: number;
  capacity?: number;
  area?: string;
  place?: string;
  arrangements?: string;
  communities?: string[];
};

/** Fields for creating or editing a gathering. Times are entered in Amsterdam time. */
export function GatheringFields({ values = {} }: { values?: Values }) {
  return (
    <>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <input type="hidden" name="zone" value="+01:00" />
      <label className="field">
        <span>Title</span>
        <input name="title" defaultValue={values.title} maxLength={100} required placeholder="Supper for eight" />
      </label>
      <label className="field">
        <span>What it is</span>
        <textarea name="summary" defaultValue={values.summary} maxLength={1500} placeholder="What to expect, who it's for" />
      </label>
      <div className="grid2">
        <label className="field">
          <span>Kind</span>
          <select name="category" defaultValue={values.category ?? "social"}>
            {Object.entries(gatheringCategories).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Places</span>
          <input name="capacity" type="number" inputMode="numeric" min={1} max={500} defaultValue={values.capacity ?? 8} required />
        </label>
      </div>
      <div className="grid2">
        <label className="field">
          <span>Starts (Amsterdam time)</span>
          <input name="starts_at" type="datetime-local" defaultValue={values.starts} required />
        </label>
        <label className="field">
          <span>Hours</span>
          <input name="hours" type="number" inputMode="decimal" step="0.5" min={0.5} max={72} defaultValue={values.hours ?? 3} required />
        </label>
      </div>
      <label className="field">
        <span>Area, shown to everyone who can see it</span>
        <input name="area" defaultValue={values.area} maxLength={120} placeholder="A private home in Oud-Zuid" />
      </label>
      <label className="field">
        <span>Exact place, only for confirmed guests</span>
        <input name="place" defaultValue={values.place} maxLength={300} placeholder="Address and how to get in" />
      </label>
      <label className="field">
        <span>Arrangements, only for confirmed guests</span>
        <textarea name="arrangements" defaultValue={values.arrangements} maxLength={1000} placeholder="Optional" style={{ minHeight: 80 }} />
      </label>
      <fieldset className="field">
        <legend>Who can find it</legend>
        <div className="chips">
          {Object.entries(gatheringVisibility).map(([k, l]) => (
            <label className="chip" key={k}>
              <input type="radio" name="visibility" value={k} defaultChecked={(values.visibility ?? "connections") === k} />
              {l}
            </label>
          ))}
        </div>
        <small className="hint">Invite only stays hidden from everyone you don't invite.</small>
      </fieldset>
      <fieldset className="field">
        <legend>For “Your communities”, which ones</legend>
        <div className="chips">
          {Object.entries(communityName).map(([slug, name]) => (
            <label className="chip" key={slug}>
              <input type="checkbox" name="communities" value={slug} defaultChecked={values.communities?.includes(slug)} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>When someone asks to join</legend>
        <div className="chips">
          <label className="chip"><input type="radio" name="approval" value="ask" defaultChecked={(values.approval ?? "ask") === "ask"} />Ask me first</label>
          <label className="chip"><input type="radio" name="approval" value="direct" defaultChecked={values.approval === "direct"} />Let them join</label>
        </div>
      </fieldset>
    </>
  );
}
