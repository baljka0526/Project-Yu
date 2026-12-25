import { inviteToken, matchRequest, shareInvitation, type Comparison } from "./lib/match";
import { useState, useEffect, useRef } from "react";
import { profiles, quizResult, questions, validAnswers, matchLabel } from "./data/quiz";
import big from "../Illustration and icons/Big Illustration.svg";
import home from "../Illustration and icons/Home.svg";
import quiz from "../Illustration and icons/Quiz.svg";
import edit from "../Illustration and icons/Edit.svg";
import back from "../Illustration and icons/Left Chevron.svg";
import login from "../Illustration and icons/Login.svg";
import share from "./assets/share.svg";
import { Loader } from "./Loader";

const drawings = import.meta.glob<string>("../Illustration and icons/*.svg", {eager:true, import:"default"});
const portrait = (i:number) => drawings["../Illustration and icons/"+profiles[i].name+".svg"];
type Navigate = (path:string)=>void;

export function Dock({active,navigate}:{active:string;navigate:Navigate}) {
  return <nav className="tc-dock" aria-label="Үндсэн цэс">
    <div>{[["/",home,"Нүүр"],["/quiz",quiz,"Сонжоо"]].map(([path,icon,label],i)=>
      <button key={path} aria-label={label} aria-current={(i===0?active==="home":active==="quiz")?"page":undefined} onClick={()=>navigate(path)}><span aria-hidden="true" style={{maskImage:"url("+JSON.stringify(icon)+")"}}/></button>)}</div>
    <button className="tc-write" onClick={()=>navigate("/review")}><img src={edit} alt=""/>Шүүмж бичих</button>
  </nav>;
}

export function QuizBanner({compact=false,open}:{compact?:boolean;open:()=>void}) {
  const title="Сонжоо - Та ямар төрлийн хоолонд дуртай вэ?";
  const content=<><span className="tc-time">5 минут</span><strong>{title}</strong>
    <span className="tc-caption">Өөрийн хоолны мэдрэмжийг тодорхойлж хамт хоол идмээр байгаа хүнтэйгээ нийцлээ шалга.</span>
    {!compact&&<span className="tc-action">Эхлэх</span>}<img src={big} alt=""/></>;
  return <button className={'tc-banner'+(compact?' compact':'')} onClick={open} aria-label={compact?title:"Эхлэх"}>{content}</button>;
}

function Person({id}:{id:number}){
  return <article className={'tc-person tc-type-'+id}><img alt="" src={portrait(id)}/><h3>{profiles[id].name}</h3><p>{profiles[id].tag}</p></article>
}

function MatchGraphic({me=4,friend=5,percent=67,labels}:{labels?:string[];me?:number;friend?:number;percent?:number}){
  return <div className="tc-pair">
    {[me,friend].map((id,i)=><div className="tc-sample" key={i}><Person id={id}/><span>{labels?.[i]??(i?"Найзын төрөл":"Таны төрөл")}</span></div>)}
    <div className="tc-percent">Нийцэл<strong>{percent}%</strong></div>
  </div>
}

const about="Иддэг хоол таарахгүй бол ер нь л бүх зүйл таарахгүй шүү дээ. Найзууддаа, анх болзох гэж байгаа хүндээ, ажлын хамтрагч нартайгаа хэрхэн нийцэж байгаагаа тодорхойлоорой.";
function Introduction({start,invited}:{start:()=>void;invited:boolean}){
  return <main className="tc-quiz tc-intro">
    {invited && <p className="tc-note">Нийцлээ харахын тулд сонжооны төгсгөлд нэвтэрнэ. Дүнг та хоёрт тус тусад нь имэйлээр илгээнэ.</p>}
    <QuizBanner open={start}/>
    <section><h2>Foodie Төрлүүд</h2><p>Өөрийгөө сонжчихоод найзууддаа хуваалцаад өөрийн нийцлийг тодорхойлоорой.</p>
    <div className="tc-types">{profiles.map((p,id)=><Person id={id} key={p.name}/>)}</div></section>
    <section><h2>Нийцэл гэж юу вэ?</h2><p>{about}</p><MatchGraphic/>
    <button className="tc-action" onClick={start}>Сонжоо бөглөх</button></section>
  </main>
}

// Draw from the rendered line breaks so the exported image matches the card.
async function cardImage(card: HTMLElement) {
  const img = card.querySelector("img")!;
  await Promise.all([img.decode(), document.fonts.ready]);
  const box = card.getBoundingClientRect();
  const canvas = document.createElement("canvas");
  const scale = 1080 / box.width;
  canvas.width = 1080;
  canvas.height = Math.ceil(box.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = getComputedStyle(card).backgroundColor;
  ctx.fillRect(0, 0, box.width, box.height);
  const rect = img.getBoundingClientRect();
  ctx.drawImage(img, rect.left-box.left, rect.top-box.top, rect.width, rect.height);
  for (const element of card.querySelectorAll<HTMLElement>("[data-line]")) {
    const node = element.firstChild!;
    const style = getComputedStyle(element);
    ctx.font = style.fontWeight+" "+style.fontSize+" "+style.fontFamily;
    ctx.fillStyle = style.color;
    ctx.textBaseline = "middle";
    const range = document.createRange();
    const lines = new Map<number, string>();
    for (let i=0; i<element.textContent!.length; i++) {
      range.setStart(node,i);
      range.setEnd(node,i+1);
      const {top,height} = range.getBoundingClientRect();
      const y = top + height/2 - box.top;
      lines.set(y, (lines.get(y) ?? "") + range.toString());
    }
    const x = element.getBoundingClientRect().left - box.left;
    lines.forEach((text,y)=>ctx.fillText(text,x,y));
  }
  const blob = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve));
  if (!blob) throw Error("PNG");
  return new File([blob],"TasteChek.png",{type:"image/png"});
}

type QuizProps = {email?:string; storedType:number; saveType:(id:number)=>Promise<void>; navigate:Navigate; signedIn:boolean; onLogin:()=>void; notify:(text:string)=>void};
const resumeKey = "tastechek:quiz-login";

function Result({id,email,signedIn,onLogin,notify,answers,start,token}: QuizProps & {
  id:number; answers:number[][]; start:()=>void; token:string|null
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLElement>(null);
  const profile = profiles[id];
  const [comparison,setComparison]=useState<Comparison>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const finished=validAnswers(answers);
  const automatic=!!token && finished;
  const started=useRef(false);
  const matchSection=useRef<HTMLElement>(null);
  useEffect(()=>{
    if (comparison && window.matchMedia("(max-width:999px)").matches) {
      matchSection.current?.scrollIntoView({block:"center"});
    }
  },[comparison]);
  useEffect(()=>{
    // Only completing the quiz triggers a message. Opening a link alone must not disclose a stored profile.
    if (!automatic || started.current) return;
    started.current=true;
    void connect(true);
  },[automatic]);

  async function connect(compare:boolean){
    if (busy) return;
    if (!signedIn && !compare) { dialog.current?.showModal(); return; }
    setBusy(true);
    setMessage("");
    try {
      const current=finished?answers:undefined;
      if (compare && token) {
        setComparison(await matchRequest("compare",current,token));
      } else {
        const link=await matchRequest("invite",current);
        const copied=await shareInvitation(link.token);
        if (copied) notify(copied);
      }
    } catch (error) {
      if (!(error instanceof Error) || error.name==="AbortError") return;
      if (error.message==="missing") { start(); return; }
      const messages:Record<string,string>={
        expired:"Урилгын хугацаа дууссан байна. Найзаасаа шинэ холбоос аваарай.",
        invalid:"Урилгын холбоос буруу байна.",
        self:"Энэ таны өөрийн урилга байна.",
        limit:"Энэ урилгын ашиглах хязгаарт хүрсэн байна.",
        email:"Имэйл илгээж чадсангүй. Дахин оролдоорой."
      };
      setMessage(messages[error.message]??"Холбогдож чадсангүй. Дахин оролдоорой.");
    } finally { setBusy(false); }
  }
  async function sendImage() {
    try {
        const file = await cardImage(card.current!);
        if (navigator.canShare?.({files:[file]})) {
          await navigator.share({files:[file]});
        } else {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(file);
          a.download = file.name;
          a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }
    } catch (error) {
      if (!(error instanceof DOMException && error.name==="AbortError")) notify("Хуваалцаж чадсангүй. Дахин оролдоорой.");
    }
  }
  return <main className="tc-quiz tc-finish">
    <article ref={card} className={"tc-result tc-type-"+id}>
      <img src={portrait(id)} alt=""/>
      <button aria-label="Үр дүнг зургаар хуваалцах" onClick={()=>void sendImage()}><img src={share} alt=""/></button>
      <h1><span data-line>Та бол</span><span data-line>{profile.name}</span></h1>
      <p data-line>{profile.tag}</p>
      <blockquote data-line>{'“'+profile.description+'”'}</blockquote>
    </article>
    {comparison ? <>
      <section ref={matchSection} className="tc-match" aria-live="polite">
        <h2>Та болон таны найзын нийцэл</h2>
        <strong className="tc-match-label">{matchLabel(comparison.percent)}</strong>
        <MatchGraphic me={comparison.guest} friend={comparison.owner} percent={comparison.percent}
          labels={[email || "Та",comparison.ownerEmail]}/>
        <p className="tc-note">{
          comparison.ownerEmailed && comparison.guestEmailed ? "Нийцлийн дүнг та хоёрт имэйлээр илгээлээ."
          : comparison.ownerEmailed ? "Найзад тань илгээлээ. Танд имэйл илгээж чадсангүй."
          : comparison.guestEmailed ? "Танд илгээлээ. Найзад тань имэйл илгээж чадсангүй."
          : "Нийцлийн дүнг имэйлээр илгээж чадсангүй."
        }</p>
        {(!comparison.ownerEmailed || !comparison.guestEmailed) && <button disabled={busy} onClick={()=>void connect(true)}>Имэйл дахин илгээх</button>}
      </section>
      <button className="tc-action" disabled={busy} onClick={()=>void connect(false)}>Бусад найздаа илгээх</button>
    </> : token ? <section className="tc-match" aria-live="polite">
      {busy || (automatic && !message) ? <p role="status">Нийцлийг тооцоолж байна…</p> :
        message ? <button className="tc-action" onClick={()=>void connect(true)}>Дахин оролдох</button> : <>
          <h2>Найз тань таныг урьж байна</h2>
          <p>Урилгыг хүлээн авбал хадгалсан хариултаар нийцлийг тооцож, дүнг та хоёрт имэйлээр илгээнэ.</p>
          <button className="tc-action" onClick={()=>void connect(true)}>Урилга хүлээн авах</button>
        </>}
    </section> : <>
      <div className="tc-next">Дараагийн алхам</div>
      <h2>Найздаа илгээгээд нийцлээ шалгаарай</h2>
      <p>Холбоос 24 цаг хүчинтэй. Хэд хэдэн найздаа илгээж болно. Нийцлийн дүн танд болон тухайн найзад тань имэйлээр очно. Таны имэйл хаягийн зарим хэсэг найзад тань харагдана.</p>
      <MatchGraphic/><p className="tc-note">67% нь нийцлийн жишээ юм.</p>
      <button className="tc-action" disabled={busy} onClick={()=>void connect(false)}>{busy?"Түр хүлээнэ үү…":"Найздаа илгээх"}</button>
    </>}
    {message && <p role="alert">{message}</p>}
    <dialog className="tc-login" aria-labelledby="tc-login-title" ref={dialog} onClick={e=>{if(e.target===dialog.current) dialog.current.close()}}>
      <div>
        <img src={login} alt=""/>
        <button aria-label="Хаах" onClick={()=>dialog.current?.close()}>×</button>
        <h2 id="tc-login-title">Нэвтрэх</h2>
        <p>Сонжоог найздаа илгээхийн тулд эхлээд нэвтэрээрэй.</p>
        <button className="tc-action" onClick={()=>{
          dialog.current?.close();
          sessionStorage.setItem(resumeKey,JSON.stringify(answers));
          onLogin();
        }}>Нэвтрэх</button>
      </div>
    </dialog>
  </main>
}

const draftKey = "tastechek:quiz-draft-v1";

function readDraft(): {step:number; answers:number[][]} {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
    if (draft && Number.isInteger(draft.step) && draft.step >= 0 && draft.step < questions.length &&
        Array.isArray(draft.answers) && draft.answers.length === questions.length &&
        questions.every(({options,limit},i)=>{
          const row = draft.answers[i];
          return Array.isArray(row) && row.length <= limit && (i >= draft.step || row.length > 0) &&
            row.every(n=>Number.isInteger(n) && n >= 0 && n < options.length);
        })) return draft;
  } catch { /* Storage may be disabled. */ }
  return {step:-1,answers:questions.map(()=>[])};
}

const pendingKey = "tastechek:match-login";

function initialQuiz() {
  const token=inviteToken();
  try {
    const pending=JSON.parse(sessionStorage.getItem(pendingKey)??"null");
    if (pending && pending.expires>Date.now() && typeof pending.token==="string" &&
        (!token || token===pending.token) && validAnswers(pending.answers)) {
      return {token:pending.token as string,step:questions.length,answers:pending.answers as number[][]};
    }
  } catch { /* Ignore incomplete sign-ins. */ }
  return {token,...readDraft()};
}

export function Quiz(props:QuizProps) {
  const [initial] = useState(initialQuiz);
  const token=initial.token;
  const [fillMissing,setFillMissing]=useState(initial.step>=0 && sessionStorage.getItem("tc:missing")==="1");
  const [step,setStep] = useState(initial.step);
  const [answers,setAnswers] = useState(initial.answers);
  const [advancing,setAdvancing] = useState(false);
  const [result,setResult] = useState<number|null>(null);
  const question = questions[step];
  const selected = answers[step];
  useEffect(()=>{
    try {
      if (props.signedIn || step!==questions.length) sessionStorage.removeItem(pendingKey);
      if (step < 0 || result!==null || (props.storedType>=0 && !fillMissing)) {
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem("tc:missing");
      }
      else sessionStorage.setItem(draftKey, JSON.stringify({step:Math.min(step,questions.length-1),answers}));
    } catch { /* Allow completing the quiz without storage. */ }
  },[step,answers,result,props.storedType,props.signedIn,fillMissing]);

  useEffect(()=>{
    const saved = sessionStorage.getItem(resumeKey);
    if (!token && step===-1 && props.signedIn && saved!==null) {
      sessionStorage.removeItem(resumeKey);
      try {
        const restored=JSON.parse(saved);
        if (validAnswers(restored)) {setAnswers(restored);setResult(quizResult(restored));}
      } catch { /* Ignore obsolete drafts. */ }
    }
  },[props.signedIn,props.storedType,step,token]);
  const savedForAccount = useRef(false);
  useEffect(()=>{
    if (result===null || !props.signedIn || savedForAccount.current || !validAnswers(answers)) return;
    savedForAccount.current=true;
    if (props.storedType<0 || fillMissing) void props.saveType(result);
    void matchRequest("save",answers).catch(()=>props.notify("Хариултыг хадгалж чадсангүй. Урилга илгээх үед дахин оролдоно."));
  },[result,props.signedIn,props.storedType,props.saveType,answers,props.notify,fillMissing]);
  useEffect(()=>{
    window.scrollTo({top:0,behavior:"instant"});
  },[step,result]);
  useEffect(()=>{
    if (!advancing) return;
    const timer = setTimeout(()=>{setAdvancing(false);setStep(i=>i+1)},140);
    return ()=>clearTimeout(timer);
  },[advancing]);
  useEffect(()=>{
    if (step!==questions.length || (token && !props.signedIn)) return;
    const timer=setTimeout(()=>setResult(quizResult(answers)),1500);
    return ()=>clearTimeout(timer);
  },[step,answers,token,props.signedIn]);

  function choose(i:number) {
    if (advancing) return;
    let next:number[];
    if (question.limit===1) {
      next=[i];
      setAdvancing(true);
    } else if (selected.includes(i)) next=selected.filter(v=>v!==i);
    else if (selected.length<question.limit) next=[...selected,i];
    else return;
    setAnswers(values=>values.map((row,index)=>index===step?next:row));
  }

  if (token && !props.signedIn && step===questions.length) return <main className="tc-quiz tc-finish">
    <section className="tc-match">
      <img src={login} width="120" alt=""/>
      <h2>Нийцлээ харахын тулд нэвтэрнэ үү</h2>
      <p>Нэвтрэхэд дүнг та хоёрт тус тусад нь имэйлээр илгээнэ. Имэйл хаягуудыг хэсэгчлэн далдалж харуулна.</p>
      <button className="tc-action" onClick={()=>{
        try {
          sessionStorage.setItem(pendingKey,JSON.stringify({token,answers,expires:Date.now()+30*60*1000}));
          sessionStorage.removeItem(draftKey);
          sessionStorage.removeItem(resumeKey);
        } catch { props.notify("Хариултыг түр хадгалж чадсангүй. Хөтчийн хадгалах тохиргоог шалгаарай."); return; }
        props.onLogin();
      }}>Нэвтрэх</button>
      <button className="tc-back" onClick={()=>setStep(step-1)}><img src={back} alt=""/>Буцах</button>
    </section>
  </main>;
  if ((props.storedType>=0 && !fillMissing) || result!==null) return <>
    <Result {...props} token={token} answers={answers} start={()=>{
      props.notify("Нийцэл тооцоход өмнөх хариултууд дутуу байна. 13 асуултад нэг удаа хариулаарай.");
      sessionStorage.setItem("tc:missing","1");
      setFillMissing(true);
      setStep(0);
    }} id={fillMissing && result!==null ? result : props.storedType>=0?props.storedType:result!}/>
    <Dock active="quiz" navigate={props.navigate}/>
  </>;
  if (step<0) return <><Introduction invited={!!token} start={()=>setStep(0)}/><Dock active="quiz" navigate={props.navigate}/></>;
  if (!question) return <main className="tc-loading"><Loader/>Таны төрлийг тодорхойлж байна...</main>;
  const multi=question.limit>1;
  return <main className="tc-quiz tc-question">
    <button className="tc-back" onClick={()=>{setAdvancing(false);if(step===0)setFillMissing(false);setStep(step-1)}}><img src={back} alt=""/>Буцах</button>
    <div className="tc-progress">Асуулт {step+1}/{questions.length}
      <svg width="24" height="24" fill="none" strokeWidth="4" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="#eaebec"/>
        <circle cx="12" cy="12" r="10" pathLength="100" stroke="var(--coral-action)" strokeLinecap="round" transform="rotate(-90 12 12)" strokeDasharray={100*(step+1)/questions.length+" 100"}/>
      </svg>
    </div>
    <h1 aria-live="polite">{question.title}</h1>
    {question.limit===3 && <p>1-3 сонголт сонгоорой</p>}
    <div key={step} className={"tc-options"+(step>=8?" short":"")}>
      {question.options.map((label,i)=><button key={label} aria-pressed={selected.includes(i)}
        disabled={question.limit===3 && selected.length===3 && !selected.includes(i)}
        onClick={()=>choose(i)}>{label}</button>)}
    </div>
    {multi && <button className="tc-action" disabled={!selected.length} onClick={()=>setStep(step+1)}>Үргэлжлүүлэх</button>}
  </main>
}
