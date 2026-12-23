import { useEffect, useRef } from "preact/hooks";
import { graphemes, PREVIEW_MAX_BYTES } from "@timefinder/shared";
import "../styles/invite-design.css";

const themes = {
  Sunny: ["#ffdc65", "#211b37", "#ff875c", "#fff9e6"],
  Midnight: ["#241b55", "#fffaff", "#beadff", "#ffdc6b"],
  Picnic: ["#b6eadc", "#173938", "#fff9eb", "#ff805b"],
};
export type Theme = keyof typeof themes;

function renderCard(canvas:HTMLCanvasElement, title:string, theme:Theme) {
  const c = canvas.getContext("2d")!;
  const [paper,ink,accent,detail] = themes[theme];
  const line = (x:number,y:number,r:number,fill:string) => {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle=fill; c.fill();
  };
  const font=(size:number)=>{ c.font="900 "+size+"px Nunito, sans-serif"; };
  c.fillStyle=paper; c.fillRect(0,0,1200,630);
  // Clock mark, wordmark and a single illustrated motif that stays readable in a small chat bubble.
  line(98,83,32,ink);
  c.beginPath(); c.moveTo(98,63); c.lineTo(98,83); c.lineTo(111,90);
  c.strokeStyle=paper;c.lineWidth=7;c.lineCap="round";c.stroke();
  c.fillStyle=ink;font(37);c.fillText("Time Finder",146,96);
  c.save(); c.translate(951,306); c.rotate(.18);
  if (theme==="Sunny") {
    c.fillStyle=accent;c.beginPath();
    for(let i=0;i<28;i++) {
      const r=i%2 ? 146 : 213;
      c.lineTo(r*Math.cos(i*Math.PI/14),r*Math.sin(i*Math.PI/14));
    }
    c.closePath();c.fill();
  } else if (theme==="Midnight") {
    line(0,0,172,accent);line(95,-107,134,paper);
    for(const [x,y,r] of [[128,-94,56],[36,-139,26],[-178,130,31],[170,101,22]]) {
      c.fillStyle=detail;c.beginPath();
      for(let i=0;i<8;i++) {
        const d=i%2?r/3:r;
        c.lineTo(x+d*Math.cos(i*Math.PI/4),y+d*Math.sin(i*Math.PI/4));
      }
      c.fill();
    }
    c.translate(-45,49);c.scale(.77,.77);
  } else {
    for(let i=0;i<9;i++) line(130*Math.cos(i*2*Math.PI/9),130*Math.sin(i*2*Math.PI/9),72,accent);
    line(0,0,114,detail);
  }
  const face=theme==="Midnight" ? paper:ink;
  line(-46,-16,13,face);line(46,-16,13,face);
  c.strokeStyle=face;c.lineWidth=11;c.beginPath();c.arc(0,0,67,.52,Math.PI-.52);c.stroke();c.restore();
  // Fit up to three lines. Split unbroken text only between graphemes.
  const text = title.trim().replace(/\s+/g," ") || "Your event";
  function wrap(size:number) {
    font(size);
    const lines:string[]=[];
    const rest=graphemes(text);
    while (rest.length) {
      let n=1;
      while(n<rest.length && c.measureText(rest.slice(0,n+1).join("")).width<=655) n++;
      const space=rest.slice(0,n).lastIndexOf(" ");
      if(n<rest.length && rest[n]!==" " && space>0) n=space;
      lines.push(rest.splice(0,n).join("").trim());
      if(rest[0]===" ") rest.shift();
    }
    return lines;
  }
  let size=138, rows=wrap(size);
  while(size>38 && (rows.length>3 || rows.length*size>318)) rows=wrap(size-=4);
  if(rows.length>3) rows=[...rows.slice(0,2),rows.slice(2).join(" ")];
  c.fillStyle=ink;c.textBaseline="middle";
  rows.forEach((row,i)=>c.fillText(row,65,309 + (i-(rows.length-1)/2)*size*1.04,655));
  font(47); c.fillText("Which days might work?",68,533,670);
  c.textBaseline="alphabetic";
}

export async function makeCard(title:string, theme:Theme) {
  const canvas=document.createElement("canvas");
  canvas.width=1200; canvas.height=630;
  await document.fonts.load("900 60px Nunito",title || "Time Finder").catch(()=>{});
  renderCard(canvas,title,theme);
  const jpeg=await new Promise<Blob|null>(done=>canvas.toBlob(done,"image/jpeg",.91));
  if(!jpeg || jpeg.size>PREVIEW_MAX_BYTES) throw new Error("Try a shorter thumbnail title or a different picture.");
  return jpeg;
}

export function InviteDesign({title, heading, theme, setTheme, setHeading}:{
  title:string; heading:string; theme:Theme|null; setTheme:(t:Theme)=>void; setHeading:(v:string)=>void;
}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const text=heading.trim()||title;
  useEffect(()=>{
    if(!theme) return;
    let live=true;
    const draw=()=>{if (live && ref.current) renderCard(ref.current,text,theme);};
    draw();
    document.fonts.ready.then(draw);
    return ()=>{live=false;};
  },[theme,text]);
  return <section class="inviteDesign" aria-label="Invitation thumbnail">
    <h3>Invitation thumbnail</h3>
    <div class="cardDesigner">
      <div>
        <label class="field"><span>Thumbnail text</span><input maxLength={60} value={heading} placeholder={title||"Your event"} onInput={e=>{setHeading(e.currentTarget.value);if(!theme)setTheme("Sunny");}}/></label>
        <div class="themeChoices" role="group" aria-label="Thumbnail style">
          {(Object.keys(themes) as Theme[]).map(t=><button key={t} type="button" aria-pressed={theme===t} onClick={()=>setTheme(t)}>
            <i style={{background:themes[t][0]}}/>{t}
          </button>)}
        </div>
        <small>Anyone with the link can see the picture. Keep private details out.</small>
      </div>
      {theme ? <canvas width={1200} height={630} ref={ref} role="img" aria-label={(text || "Your event") + ". Which days might work?"}/> : <p>Using your picture below. Pick a style to switch back.</p>}
    </div>
  </section>;
}
