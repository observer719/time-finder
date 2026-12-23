import { describe, expect, it } from "vitest";
import { client, join, makePlan, setup } from "./helpers";

const now = () => new Date("2027-01-03T16:00:00Z");
describe("Guest proposals", () => {
  it("applies the event timezone, identity, lock, feature and confirmation checks on the server", async () => {
    const {app} = setup({now});
    const {base,org} = await makePlan(app,{tz:"Australia/Sydney"});
    const guest = client(app);
    const {participant} = await join(guest,base,"Ari");
    const url = base+"/proposals";
    const value = {date:"2027-01-05",time:"10:30",participant_id:participant.id};
    expect((await client(app).post(url,value)).status).toBe(403);
    expect((await guest.post(url,{...value,date:"2027-01-04"})).status).toBe(400);
    expect((await guest.post(url,{...value,time:"25:10"})).status).toBe(400);
    await org.patch(base,{lock_edits:true});
    expect((await guest.post(url,value)).status).toBe(423);
    await org.patch(base,{lock_edits:false,features:{proposals:false}});
    expect((await guest.post(url,value)).status).toBe(409);
    await org.patch(base,{features:{proposals:true}});
    const r = await guest.post(url,value);
    expect(r.status).toBe(201);
    expect((await guest.post(url,value)).status).toBe(409);
    expect((await guest.post(url+"/"+r.data.id+"/accept")).status).toBe(403);
    expect((await guest.del(url+"/"+r.data.id)).status).toBe(200);
    await org.patch(base,{chosen_date:"2027-01-08"});
    expect((await guest.post(url,value)).status).toBe(409);
  });

  it("only adds the complete trip after review and hides private suggestions", async () => {
    const {app} = setup({now});
    const {base,org} = await makePlan(app,{show_results:false,length_days:2,start_on:6});
    const guest = client(app), other = client(app);
    const {participant} = await join(guest,base,"Maya");
    const url=base+"/proposals";
    const value={date:"2027-02-06",time:"09:00",participant_id:participant.id};
    expect((await guest.post(url,{...value,date:"2027-02-07"})).status).toBe(400);
    const r=await guest.post(url,value);
    expect(r.status).toBe(201);
    const path=url+"/"+r.data.id;
    expect((await other.get(base)).data.proposals).toEqual([]);
    expect((await other.del(path)).status).toBe(403);
    expect((await guest.get(base)).data.plan.dates).not.toContain(value.date);
    expect((await org.post(path+"/accept")).status).toBe(200);
    const view=(await other.get(base)).data;
    expect(view.plan.dates.slice(-2)).toEqual(["2027-02-06","2027-02-07"]);
    expect(view.proposals[0]).toMatchObject({accepted:true,participant_id:null});
    expect((await guest.del(path)).status).toBe(403);
    expect((await org.del(path)).status).toBe(200);
    expect((await org.get(base)).data.proposals).toEqual([]);
  });
});
