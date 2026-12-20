import { desc, eq } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { systemTerms, systemAudit } from "@/db/system-schema";
import { getCurrentSystemUser, jsonErr, jsonOk, handleRouteError } from "@/lib/system-auth";
import { getAssociationRoot } from "@/lib/system-permissions";

export async function PATCH(req: Request, context: {params: Promise<{id:string}>}) {
  const actor = await getCurrentSystemUser();
  const root = await getAssociationRoot();
  if(!actor || root?.ownerId!==actor.id) return jsonErr("فقط دبیر مجاز است.",403);
  const {id} = await context.params;
  const active = (await req.json().catch(()=>null))?.isActive;
  if(typeof active!=="boolean") return jsonErr("وضعیت دوره معتبر نیست.");
  try {
    await systemDb.transaction(async tx=>{
      const [term] = await tx.select().from(systemTerms).orderBy(desc(systemTerms.startDate)).limit(1);
      if(!term || term.id!==id) throw Error("فقط آخرین دوره را می‌توان باز یا بسته کرد.");
      if(active===term.isActive) return;
      const now=new Date().toISOString();
      await tx.update(systemTerms).set({isActive:active,endDate:active?null:now}).where(eq(systemTerms.id,id));
      await tx.insert(systemAudit).values({id:crypto.randomUUID(),actorId:actor.id,circleId:root.id,
        entityType:"term",entityId:id,action:active?"term.reopened":"term.closed",createdAt:now});
    });
    return jsonOk({ok:true});
  } catch(e) {return handleRouteError(e)}
}
