import { AIService } from './ai-service.js';
import { AutomationError, sanitizeForLog } from './automation-core.js';
import { sendEvolutionText } from './evolution-client.js';

function payloadObject(value){if(value&&typeof value==='object')return value;try{return JSON.parse(value||'{}');}catch{return{};}}
function text(value,max=4000){return String(value||'').trim().slice(0,max);}

async function supportContext(client,row){
  if(row.support_context_enabled===false)return[];
  const exists=await client.query("SELECT to_regclass('public.support_tickets') ready");if(!exists.rows[0]?.ready)return[];
  const result=await client.query(`SELECT id,subject,status,priority,service_slug,created_at,resolved_at FROM public.support_tickets
    WHERE ($1<>'' AND RIGHT(regexp_replace(COALESCE(phone,''),'\D','','g'),11)=RIGHT($1,11)) OR ($2<>'' AND LOWER(email)=LOWER($2))
    ORDER BY created_at DESC LIMIT 10`,[row.phone||'',row.email||'']);return result.rows;
}

async function contextForMessage(client,messageId){
  const result=await client.query(`SELECT m.id message_id,m.body,m.created_at,c.id conversation_id,c.status conversation_status,c.ai_enabled,c.context,
      ct.id contact_id,ct.name contact_name,ct.phone,ct.email,ct.company_name,ct.segment_slug,ct.crm_lead_id,ct.opt_out_at,
      i.id instance_id,i.organization_id,i.instance_name,i.api_url_env,i.api_key_env,i.webhook_secret_env,i.enabled,
      i.connection_status,i.configuration,s.enabled bot_enabled,s.assistant_name,s.business_name,s.personality_mode,s.system_prompt,s.welcome_message,s.after_hours_message,
      s.handoff_message,s.closing_message,s.primary_purpose,s.fallback_purpose,s.fallback_enabled,s.site_content_enabled,
      s.crm_context_enabled,s.support_context_enabled,s.max_auto_messages,s.context_limit,s.max_response_tokens,s.human_transfer_enabled
    FROM public.whatsapp_messages m JOIN public.whatsapp_conversations c ON c.id=m.conversation_id
    JOIN public.whatsapp_contacts ct ON ct.id=c.contact_id JOIN public.whatsapp_instances i ON i.id=c.instance_id
    JOIN public.whatsapp_bot_settings s ON s.instance_id=i.id WHERE m.id=$1 AND m.direction='inbound'`,[messageId]);
  return result.rows[0]||null;
}

// Orçamento de caracteres por seção do contexto. Sem tetos, a base de
// conhecimento (100 artigos), o conteúdo do site (30 × 6.000) e os catálogos
// somavam centenas de milhares de caracteres e o provider de IA respondia
// 413. Os tetos abaixo mantêm o essencial (prioridade primeiro) e o
// AIService ainda aplica um limite total com nova tentativa reduzida.
function budgetRows(rows,maxChars,mapRow){
  const kept=[];let used=0;
  for(const row of rows||[]){
    const mapped=mapRow(row);const size=JSON.stringify(mapped).length;
    if(kept.length&&used+size>maxChars)break;
    kept.push(mapped);used+=size;
  }
  return kept;
}

async function buildContext(client,row){
  const historyLimit=Math.max(1,Math.min(20,Number(row.context_limit)||12));
  const [history,knowledge,services,plans,bioPlans,addons,templates,siteContent,lead,support]=await Promise.all([
    client.query(`SELECT direction,sender_type,LEFT(body,1000) body,created_at FROM public.whatsapp_messages WHERE conversation_id=$1 AND body IS NOT NULL ORDER BY created_at DESC LIMIT $2`,[row.conversation_id,historyLimit]),
    client.query(`SELECT title,category,question_variations,short_answer,full_answer,recommended_followups,related_service_slugs,requires_human_handoff
      FROM public.whatsapp_knowledge_articles WHERE status='active' AND (instance_id=$1 OR (instance_id IS NULL AND organization_id IS NOT DISTINCT FROM $2)) ORDER BY priority,title LIMIT 100`,[row.instance_id,row.organization_id]),
    client.query(`SELECT slug,name,category,price_cents,price_label,recurring,('/'||slug) AS path FROM public.commercial_services WHERE active=TRUE ORDER BY sort_order,name LIMIT 100`),
    client.query(`SELECT id,name,monthly_amount_cents,activation_amount_cents,('/planos#'||id) AS path FROM public.commercial_plans WHERE active=TRUE ORDER BY sort_order,id`),
    client.query(`SELECT id,name,amount_cents AS annual_monthly_price_cents,activation_amount_cents,'/nextia-bio' AS path FROM public.commercial_bio_plans WHERE active=TRUE ORDER BY sort_order,id`),
    client.query(`SELECT code,name,description,amount_cents,billing_cycle,service_slug FROM public.commercial_addons WHERE active=TRUE ORDER BY service_slug,code`),
    client.query(`SELECT id,slug,service_slug,name,category,description,price_cents AS monthly_price_cents,activation_fee_cents,('/modelos/'||slug) AS path FROM public.commercial_store_templates WHERE active=TRUE ORDER BY sort_order,name LIMIT 100`),
    row.site_content_enabled!==false?client.query(`SELECT title,slug,excerpt,LEFT(content_markdown,1500) content_markdown,related_service_slug,cta_label,cta_path
      FROM public.content_entries WHERE status='published' ORDER BY published_at DESC LIMIT 10`):Promise.resolve({rows:[]}),
    row.crm_lead_id&&row.crm_context_enabled!==false?client.query(`SELECT public_code,name,company_name,segment_slug,service_slug,product_slug,plan_slug,status,score,LEFT(notes,500) notes FROM public.crm_leads WHERE id=$1`,[row.crm_lead_id]):Promise.resolve({rows:[]}),
    supportContext(client,row),
  ]);
  const recentHistory=history.rows.reverse().map(item=>({...item,body:text(item.body,800)}));
  const boundedKnowledge=budgetRows(knowledge.rows,14000,article=>({
    title:text(article.title,200),category:text(article.category,80),
    question_variations:Array.isArray(article.question_variations)?article.question_variations.slice(0,5).map(item=>text(item,200)):article.question_variations,
    short_answer:text(article.short_answer,300),full_answer:text(article.full_answer,800),
    recommended_followups:Array.isArray(article.recommended_followups)?article.recommended_followups.slice(0,3).map(item=>text(item,200)):article.recommended_followups,
    related_service_slugs:article.related_service_slugs,requires_human_handoff:article.requires_human_handoff,
  })).slice(0,25);
  const boundedSiteContent=budgetRows(siteContent.rows,6000,entry=>({
    title:text(entry.title,200),slug:entry.slug,excerpt:text(entry.excerpt,300),content_markdown:text(entry.content_markdown,1200),
    related_service_slug:entry.related_service_slug,cta_label:text(entry.cta_label,100),cta_path:entry.cta_path,
  }));
  const boundedTemplates=budgetRows(templates.rows,6000,template=>({...template,description:text(template.description,200)})).slice(0,40);
  const boundedAddons=budgetRows(addons.rows,4000,addon=>({...addon,description:text(addon.description,200)})).slice(0,60);
  return sanitizeForLog({
    channel:'whatsapp',assistant:{name:row.assistant_name,business:row.business_name,personality:row.personality_mode,instructions:text(row.system_prompt,3000)},
    contact:{name:row.contact_name,company:row.company_name,segment:row.segment_slug},currentMessage:text(row.body,2000),
    recentHistory,knowledge:boundedKnowledge,serviceCatalog:services.rows.slice(0,60),planCatalog:plans.rows,bioPlanCatalog:bioPlans.rows,serviceAddons:boundedAddons,storeTemplates:boundedTemplates,siteContent:boundedSiteContent,crm:lead.rows[0]||null,supportTickets:support,
    pricingNote:'Todos os valores monetários estão em centavos (ex.: 5900 = R$ 59,00). Apresente os preços em reais usando vírgula decimal. planCatalog contém os valores do ciclo mensal; bioPlanCatalog contém os valores do ciclo anual do Nextia Bio (annual_monthly_price_cents). Para detalhes, preços e contratação do Nextia Bio, indique o link https://nextia.dev.br/nextia-bio.',
    rules:{doNotInvent:true,oneQuestionAtATime:true,handoffAvailable:row.human_transfer_enabled!==false},
  });
}

async function pauseForHuman(client,row,messageId,reason){
  await client.query(`UPDATE public.whatsapp_conversations SET status='human',ai_enabled=FALSE,human_takeover_at=NOW(),updated_at=NOW() WHERE id=$1`,[row.conversation_id]);
  await client.query(`INSERT INTO public.whatsapp_handoffs(conversation_id,reason,status) VALUES($1,$2,'pending')`,[row.conversation_id,text(reason,500)||'Solicitação da IA']);
  await client.query(`INSERT INTO public.notifications(user_id,title,message,type) SELECT id,'Atendimento humano solicitado',$1,'warning' FROM public.profiles WHERE role='admin'`,[`${row.contact_name} precisa de atendimento humano no WhatsApp.`]);
  await client.query(`INSERT INTO public.whatsapp_message_logs(instance_id,conversation_id,message_id,event_type,status,details)
    VALUES($1,$2,$3,'ai.handoff','warning',$4)`,[row.instance_id,row.conversation_id,messageId,JSON.stringify({reason:text(reason,500)})]);
}

async function sendAndRecord(client,row,reply,{senderType='ai',aiRunId=null}={}){
  const sent=await sendEvolutionText(row,{number:row.phone,text:reply});
  const message=(await client.query(`INSERT INTO public.whatsapp_messages(conversation_id,provider_message_id,direction,sender_type,body,payload,delivery_status,sent_at)
    VALUES($1,$2,'outbound',$3,$4,$5,'sent',NOW()) RETURNING *`,[row.conversation_id,sent.providerMessageId,senderType,reply,JSON.stringify({aiRunId})])).rows[0];
  await client.query(`UPDATE public.whatsapp_conversations SET last_message_at=NOW(),last_message_preview=$2,updated_at=NOW() WHERE id=$1`,[row.conversation_id,reply.slice(0,300)]);
  await client.query(`INSERT INTO public.whatsapp_message_logs(instance_id,conversation_id,message_id,event_type,status,details)
    VALUES($1,$2,$3,'message.sent','success',$4)`,[row.instance_id,row.conversation_id,message.id,JSON.stringify({senderType,aiRunId})]);
  return message;
}

export async function processWhatsAppInbound(client,event,{fetchImpl=globalThis.fetch}={}){
  const payload=payloadObject(event.payload);if(!payload.messageId)throw new AutomationError('Evento do WhatsApp sem messageId.',{code:'WHATSAPP_MESSAGE_ID_MISSING',retryable:false});
  const row=await contextForMessage(client,payload.messageId);if(!row)throw new AutomationError('Mensagem recebida não encontrada.',{code:'WHATSAPP_MESSAGE_NOT_FOUND',retryable:false});
  if(!row.enabled||!row.bot_enabled||!row.ai_enabled||row.conversation_status==='human'){
    const reason=!row.enabled?'instance_disabled':!row.bot_enabled?'bot_disabled':row.conversation_status==='human'?'human_takeover':'conversation_ai_disabled';
    await client.query(`INSERT INTO public.whatsapp_message_logs(instance_id,conversation_id,message_id,event_type,status,details)
      VALUES($1,$2,$3,'ai.skipped','warning',$4)`,[row.instance_id,row.conversation_id,row.message_id,JSON.stringify({reason})]);
    return{skipped:reason};
  }
  if(payload.optedOut||row.opt_out_at){
    const reply='Tudo certo. Você não receberá mais mensagens de marketing. Ainda pode falar conosco quando precisar de atendimento.';
    await sendAndRecord(client,row,reply,{senderType:'system'});return{optedOut:true};
  }
  const outboundCount=await client.query(`SELECT COUNT(*)::int total FROM public.whatsapp_messages WHERE conversation_id=$1 AND direction='outbound' AND sender_type='ai' AND created_at>=NOW()-INTERVAL '24 hours'`,[row.conversation_id]);
  if(Number(outboundCount.rows[0]?.total||0)>=Number(row.max_auto_messages||12)){
    await pauseForHuman(client,row,row.message_id,'Limite de mensagens automáticas atingido.');return{handoff:true,reason:'message_limit'};
  }
  const context=await buildContext(client,row);const service=new AIService(client,{fetchImpl});
  const generated=await service.generate({purpose:row.primary_purpose||'whatsapp_sales_reply',source:{},contextOverride:context,enabledSetting:'whatsapp.ai_enabled',maxTokens:row.max_response_tokens||400,entityType:'whatsapp_message',entityId:row.message_id});
  const result=generated.result||{};const reply=text(result.reply,4000);if(!reply)throw new AutomationError('A IA não retornou uma resposta utilizável.',{code:'WHATSAPP_AI_EMPTY_REPLY',retryable:true});
  const handoff=result.handoff===true&&row.human_transfer_enabled!==false;
  if(handoff)await pauseForHuman(client,row,row.message_id,result.handoff_reason||`Intenção: ${result.intent||'não classificada'}`);
  const sent=await sendAndRecord(client,row,reply,{aiRunId:generated.aiRunId});
  const allowedStages=new Set(['new','contact','qualified']);
  if(row.crm_lead_id&&allowedStages.has(String(result.crm_stage||''))){
    await client.query(`UPDATE public.crm_leads SET status=$2,last_contact_at=NOW(),last_touch_source='whatsapp_ai',last_touch_at=NOW(),updated_at=NOW() WHERE id=$1 AND status NOT IN ('won','lost','archived')`,[row.crm_lead_id,result.crm_stage]);
    await client.query(`INSERT INTO public.crm_lead_history(lead_id,action,to_status,metadata) VALUES($1,'whatsapp.ai_classified',$2,$3)`,[row.crm_lead_id,result.crm_stage,JSON.stringify({intent:result.intent,confidence:result.confidence,messageId:row.message_id})]);
  }
  return{messageId:sent.id,aiRunId:generated.aiRunId,handoff,intent:result.intent||null};
}

export async function markWhatsAppInboundFailed(client,event,error){
  const payload=payloadObject(event.payload);if(!payload.messageId)return;
  await client.query(`INSERT INTO public.whatsapp_message_logs(conversation_id,message_id,event_type,status,error_code,error_message)
    SELECT conversation_id,id,'ai.failed','error',$2,$3 FROM public.whatsapp_messages WHERE id=$1`,
  [payload.messageId,String(error?.code||'WHATSAPP_AI_FAILED').slice(0,100),String(error?.message||error).slice(0,1000)]);
}
