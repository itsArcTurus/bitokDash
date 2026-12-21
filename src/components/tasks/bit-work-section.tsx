"use client";
import {useEffect,useState} from "react";
import {useToast} from "@/components/ui/toast";
type Step={id:string;title:string;assigneeId:string;completed:boolean;requiresId?:string|null};
type Work={id:string;title:string;assigneeName?:string;bitId:string;bitTitle:string;status:string;steps:Step[];stepNames:Record<string,string>;canManage:boolean;canChangeStatus:boolean};
export function BitWorkSection({bits,termId,canCreate}:{bits:Array<{id:string;name:string}>;termId?:string|null;canCreate:boolean}){
 const {showToast}=useToast();
 const [work,setWork]=useState<Work[]>([]);
 const [bit,setBit]=useState("");
 const [members,setMembers]=useState<Array<{userId:string;fullName:string;leftAt?:string}>>([]);
 const [count,setCount]=useState(0);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
   const id = window.location.hash.slice(1);
   if (id.startsWith("work-")) document.getElementById(id)?.scrollIntoView({block:"center"});
 },[work]);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   const refresh=()=>setRevision(value=>value+1);
   window.addEventListener("bitok:data-changed",refresh);
   return ()=>window.removeEventListener("bitok:data-changed",refresh);
 },[]);
 const url="/api/standalone-tasks";
 useEffect(()=>{
   let active=true;
   fetch(url+"?termId="+encodeURIComponent(termId??""),{cache:"no-store"}).then(async r=>{
     if(!r.ok) throw Error();
     if(active) setWork((await r.json()).tasks.filter((item:Work)=>Array.isArray(item.steps)));
   }).catch(()=>{if(active)showToast("دریافت کارهای بیت انجام نشد.","error");});
   return ()=>{active=false;};
 },[termId,showToast,revision]);
 useEffect(()=>{
   if(!bit)return;
   const controller=new AbortController();
   fetch("/api/circles/"+encodeURIComponent(bit)+"/members",{signal:controller.signal}).then(async r=>{
     if(!r.ok) throw Error();
     const data=await r.json();
     if(!controller.signal.aborted)setMembers(data.members.filter((member:{leftAt?:string})=>!member.leftAt));
   }).catch(()=>{if(!controller.signal.aborted)showToast("دریافت اعضای بیت انجام نشد.","error");});
   return ()=>controller.abort();
 },[bit,showToast]);
 async function save(method:string,body:object){
   if(busy)return false;
   setBusy(true);
   try {
     const response=await fetch(method==="DELETE" ? url+"/"+encodeURIComponent(String((body as {taskId:string}).taskId)) : url,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
     if(!response.ok)throw Error((await response.json()).error);
     const updated=await fetch(url+"?termId="+encodeURIComponent(termId??""),{cache:"no-store"});
     if(!updated.ok)throw Error("بارگیری دوبارهٔ کارها انجام نشد.");
     setWork((await updated.json()).tasks.filter((item:Work)=>Array.isArray(item.steps)));
     window.dispatchEvent(new Event("bitok:data-changed"));
     return true;
   }catch(error){showToast(error instanceof Error?error.message:"ذخیره انجام نشد.","error");return false;}
   finally{setBusy(false);}
 }
 return <section className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
   <h2 className="font-bold">کارهای بیت</h2>
   {canCreate&&bits.length>0&&<details><summary className="cursor-pointer">کار جدید</summary>
     <form className="mt-2 space-y-2" onSubmit={async e=>{
       e.preventDefault();
       const form=e.currentTarget, data=new FormData(form);
       const steps=data.getAll("step").map((title,i)=>({title,assigneeId:data.getAll("member")[i]}));
       if(await save("POST",{bitId:bit,title:data.get("title"),steps})){form.reset();setCount(0);setBit("");}
     }}>
       <input className="rounded border bg-[var(--bg-canvas)] p-2" name="title" placeholder="عنوان کار" aria-label="عنوان کار" required maxLength={160} />
       <select className="rounded border bg-[var(--bg-canvas)] p-2" aria-label="بیت" required value={bit} onChange={e=>{setBit(e.target.value);setMembers([]);}}>
         <option value="">انتخاب بیت</option>{bits.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
       </select>
       <div key={bit}>{Array.from({length:count},(_,i)=><div key={i} className="flex flex-wrap gap-2 py-1">
         <input className="rounded border bg-[var(--bg-canvas)] p-2" required name="step" maxLength={160} placeholder={"گام "+(i+1)} aria-label={"عنوان گام "+(i+1)} />
         <select className="rounded border bg-[var(--bg-canvas)] p-2" required name="member" aria-label={"مسئول گام "+(i+1)}>
           <option value="">انتخاب مسئول</option>{members.map(m=><option key={m.userId} value={m.userId}>{m.fullName}</option>)}
         </select>
       </div>)}</div>
       <div className="flex flex-wrap gap-3 text-sm text-[var(--accent)]">
         <button type="button" disabled={!bit||count>=30} onClick={()=>setCount(count+1)}>افزودن گام</button>
         {count>0&&<button type="button" onClick={()=>setCount(count-1)}>حذف گام آخر</button>}
         <button disabled={busy||!bit}>ثبت کار</button>
       </div>
     </form></details>}
   {!work.length&&<p className="text-sm text-[var(--ink-muted)]">کاری برای نمایش وجود ندارد.</p>}
   {work.map(item=>{
     const current=item.steps.find(step=>!step.completed);
     return <article key={item.id} id={"work-"+item.id}
       onDragOver={e=>{if(item.canManage&&e.dataTransfer.types.includes("application/bit-work"))e.preventDefault();}}
       onDrop={e=>{
         const taskId=e.dataTransfer.getData("application/bit-work");
         if(!taskId||taskId===item.id||!item.canManage)return;
         e.preventDefault();
         if(work.find(task=>task.id===taskId)?.bitId===item.bitId)void save("PATCH",{taskId,action:{beforeId:item.id}});
       }}
       className="space-y-2 rounded-xl border border-[var(--border-hairline)] p-3">
       {item.canManage&&<button type="button" draggable className="cursor-grab text-xs" aria-label="کشیدن برای مرتب‌سازی کار"
         onDragStart={e=>e.dataTransfer.setData("application/bit-work",item.id)}>⠿</button>}
       <h3 className="font-semibold">{item.title} · {item.bitTitle}</h3>
       <p className="text-sm">{current?"مسئول فعلی: "+item.stepNames[current.assigneeId]:item.status==="completed"?"تکمیل شد":item.assigneeName??"بدون مسئول"}</p>
       {item.canManage && <div className="flex gap-3 text-xs">
         {!item.steps.length && item.status !== "completed" && <button disabled={busy} onClick={()=>void save("PATCH",{taskId:item.id,action:{complete:""}})}>تکمیل کار</button>}
         <button disabled={busy} className="text-rose-600" onClick={()=>{if(window.confirm("کار به سطل زباله منتقل شود؟"))void save("DELETE",{taskId:item.id});}}>حذف کار</button>
       </div>}
       {item.steps.length > 0 && <details className="space-y-2" open>
       <summary className="cursor-pointer text-sm text-[var(--accent)]">گام‌ها و پیش‌نیازها</summary>
       <ol className="space-y-1">
         {item.steps.map((step,index)=><li key={step.id} draggable={item.canManage&&!step.completed&&!busy&&item.status==="in_progress"}
           onDragStart={e=>e.dataTransfer.setData("application/bit-step",JSON.stringify([item.id,step.id]))}
           onDragOver={e=>{if(item.canManage&&!step.completed&&e.dataTransfer.types.includes("application/bit-step"))e.preventDefault();}}
           onDrop={e=>{
             if(!item.canManage||step.completed)return;
             e.preventDefault();
             const payload=e.dataTransfer.getData("application/bit-step");
             if(!payload)return;
             const [workId,id]=JSON.parse(payload);
             if(workId!==item.id||id===step.id)return;
             const order=item.steps.filter(s=>!s.completed&&s.id!==id).map(s=>s.id);
             const bounds = e.currentTarget.getBoundingClientRect();
             const after = e.clientY > bounds.top + bounds.height / 2;
             order.splice(order.indexOf(step.id) + Number(after),0,id);
             void save("PATCH",{taskId:item.id,action:{order}});
           }}
           className="flex flex-wrap justify-between gap-2 rounded bg-[var(--bg-recessed)] p-2 text-sm">
           <span>{step.completed?"✓ ":step.id===current?.id?"در حال انجام · ":"منتظر · "}{step.title} · {item.stepNames[step.assigneeId]}</span>
           {item.canManage && !step.completed && item.status==="in_progress" && <div className="flex items-center gap-2">
             <select disabled={busy} aria-label={"پیش‌نیاز "+step.title} value={step.requiresId??""}
               onChange={e=>void save("PATCH",{taskId:item.id,action:{stepId:step.id,requiresId:e.target.value||null}})}
               className="rounded border bg-[var(--bg-canvas)] px-2 py-1 text-xs">
               <option value="">پیش‌نیاز طبق ترتیب</option>
               {item.steps.slice(0,index).map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.title}</option>)}
             </select>
             <button disabled={busy} className="text-rose-600" aria-label={"حذف "+step.title}
               onClick={()=>void save("PATCH",{taskId:item.id,action:{remove:step.id}})}>حذف</button>
           </div>}
           {step.id===current?.id&&item.canChangeStatus&&item.status==="in_progress"&&<button className="text-[var(--accent)]" disabled={busy} onClick={()=>void save("PATCH",{taskId:item.id,action:{complete:step.id}})}>تکمیل گام</button>}
         </li>)}
       </ol>
       </details>}
     </article>;
   })}
 </section>;
}
