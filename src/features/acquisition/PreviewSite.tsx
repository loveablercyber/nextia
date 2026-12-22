import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, CheckCircle2, Clock3, MapPin, Menu, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { segmentPresets, type PreviewContent } from './acquisitionPresets';
import SegmentHomeSections from './SegmentHomeSections';
import SiteRenderer from '../../components/store/SiteRenderer';
import type { StoreSegment, StoreTemplate } from '../../data/storeCatalog';

export type PreviewPage = 'inicio' | 'servicos' | 'agendamento' | 'contato';
export type AcquisitionPreview = { public_key?: string; segment_slug: string; template_slug: string; business_name: string; theme: { primaryColor?: string }; content: PreviewContent; revision: number; expires_at?: string; modules?: Array<{code:string;enabled:boolean}> };

export default function PreviewSite({ preview, page, onPage, device = 'desktop' }: { preview: AcquisitionPreview; page: PreviewPage; onPage: (page: PreviewPage) => void; device?: 'desktop' | 'mobile' }) {
  const preset = segmentPresets[preview.segment_slug] || segmentPresets['prestadores-de-servicos'];
  const rawServices = preview.content?.services?.length ? preview.content.services : preset.content.services;
  const content = { ...preset.content, ...(preview.content || {}), services: rawServices.map((item, index) => typeof item === 'string' ? { title: item, description: preset.content.services[index]?.description || '' } : item) };
  const primary = preview.theme?.primaryColor || preset.accent;
  const mobile = device === 'mobile';
  const goWhatsApp = `https://wa.me/${String(content.whatsapp || '').replace(/\D/g, '')}`;
  const moduleEnabled = (code: string) => !preview.modules || preview.modules.some((module) => module.code === code && module.enabled);
  const navigation = (['inicio','servicos','agendamento','contato'] as PreviewPage[]).filter((item) => item !== 'agendamento' || moduleEnabled('booking'));
  const [contact,setContact]=useState({name:'',email:'',phone:'',message:'',consent:false});
  const [contactStatus,setContactStatus]=useState('');
  const [sendingContact,setSendingContact]=useState(false);
  // Modelo da loja (site_templates): a demonstração renderiza o MESMO modelo
  // escolhido na vitrine, com o conteúdo do cliente — nada do renderizador
  // antigo do funil institucional entra no fluxo da loja.
  const [storeTemplate,setStoreTemplate]=useState<StoreTemplate|null>(null);
  const [storeSegment,setStoreSegment]=useState<StoreSegment|null>(null);
  useEffect(()=>{
    let cancelled=false;
    if(!preview.template_slug)return;
    fetch(`/api/store/templates/${encodeURIComponent(preview.template_slug)}`,{cache:'no-store'})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok||!data.template)throw new Error('sem modelo da loja');return data.template as StoreTemplate;})
      .then(template=>{if(!cancelled)setStoreTemplate(template);})
      .catch(()=>{if(!cancelled)setStoreTemplate(null);});
    fetch('/api/store/segments',{cache:'no-store'})
      .then(async response=>{const data=await response.json().catch(()=>({}));return (data.segments||[]) as StoreSegment[];})
      .then(segments=>{if(!cancelled)setStoreSegment(segments.find(entry=>entry.slug===preview.segment_slug)||null);})
      .catch(()=>{if(!cancelled)setStoreSegment(null);});
    return ()=>{cancelled=true;};
  },[preview.template_slug,preview.segment_slug]);

  async function submitContact(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!preview.public_key){setContactStatus('No editor, o formulário é apenas uma prévia. Publique ou abra a demonstração para testá-lo.');return;}
    setSendingContact(true);setContactStatus('');
    try{
      const response=await fetch(`/api/public/sites/${preview.public_key}/contact`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(contact)});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Não foi possível enviar a mensagem.');
      setContact({name:'',email:'',phone:'',message:'',consent:false});
      setContactStatus(`Mensagem recebida. Referência ${data.reference}.`);
    }catch(cause){setContactStatus(cause instanceof Error?cause.message:'Não foi possível enviar a mensagem.');}
    finally{setSendingContact(false);}
  }

  return <div className="relative min-h-[620px] overflow-hidden bg-white text-slate-950">
    <header className={`flex items-center justify-between border-b border-slate-200 bg-white ${mobile ? 'px-4 py-4' : 'px-7 py-5'}`}>
      <div><div className="flex flex-wrap items-center gap-2"><strong className={`${mobile ? 'text-base' : 'text-xl'} font-black tracking-tight`}>{preview.business_name}</strong><span className="rounded-full bg-indigo-50 px-2 py-1 text-[8px] font-black uppercase tracking-wide text-indigo-700">Demonstração Nextia Pro</span></div><span className="mt-0.5 block text-[9px] font-bold uppercase tracking-[.2em]" style={{ color: primary }}>{preset.name}</span></div>
      {mobile ? <button className="rounded-lg border border-slate-200 p-2" aria-label="Abrir menu"><Menu className="h-4 w-4" /></button> : <nav className="flex items-center gap-1 text-xs font-bold">{navigation.map((item)=><button key={item} onClick={()=>onPage(item)} className="rounded-lg px-3 py-2 capitalize" style={{color:page===item?primary:'#64748b',background:page===item?`${primary}12`:'transparent'}}>{item === 'agendamento' ? preset.bookingLabel : item}</button>)}</nav>}
    </header>

    {page === 'inicio' && storeTemplate && <SiteRenderer template={storeTemplate} segment={storeSegment} showExampleBadge={false} interactive content={{
      businessName: preview.business_name,
      headline: content.headline,
      subheadline: content.description,
      services: content.services.map(service=>({ name: service.title, description: service.description, priceLabel: '' })),
      phone: content.phone,
      address: content.address,
      about: content.aboutText,
    }}/>}

    {page === 'inicio' && !storeTemplate && <>
      <section className={`grid overflow-hidden ${mobile ? 'grid-cols-1' : 'grid-cols-[1.02fr_.98fr]'}`} style={{ background: `linear-gradient(135deg,${primary}12,#fff 62%)` }}>
        <div className={`${mobile ? 'order-2 px-5 py-8' : 'px-10 py-14'}`}>
          <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em]" style={{color:primary}}><Sparkles className="h-3.5 w-3.5" />{content.eyebrow}</span>
          <h1 className={`mt-4 font-black leading-[1.05] tracking-[-.035em] ${mobile ? 'text-3xl' : 'text-5xl'}`}>{content.headline}</h1>
          <p className={`mt-5 max-w-xl leading-7 text-slate-600 ${mobile ? 'text-sm' : 'text-base'}`}>{content.description}</p>
          <div className={`mt-7 flex ${mobile ? 'flex-col' : 'flex-wrap'} gap-3`}><button onClick={()=>onPage(moduleEnabled('booking')?'agendamento':'contato')} className="rounded-xl px-5 py-3 text-sm font-extrabold text-white" style={{background:primary}}>{content.cta}</button><button onClick={()=>onPage('servicos')} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-extrabold">Conhecer serviços</button></div>
          <div className={`mt-7 flex ${mobile ? 'flex-col gap-2' : 'gap-5'} text-[11px] font-semibold text-slate-500`}>{['Site seguro','Atendimento rápido','Experiência mobile'].map(item=><span key={item} className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" style={{color:primary}}/>{item}</span>)}</div>
        </div>
        <div className={`relative ${mobile ? 'order-1 h-56' : 'min-h-[440px]'}`}><img src={preset.image} alt={`Modelo de site para ${preset.name}`} className="absolute inset-0 h-full w-full object-cover"/><div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent"/><div className="absolute bottom-5 left-5 right-5 rounded-2xl border border-white/20 bg-black/45 p-4 text-white backdrop-blur"><span className="text-[10px] font-bold uppercase tracking-[.2em]">Atendimento facilitado</span><strong className="mt-1 block text-lg">WhatsApp, localização e agenda integrados</strong></div></div>
      </section>
      <SegmentHomeSections segment={preview.segment_slug} businessName={preview.business_name} content={content} preset={preset} primary={primary} mobile={mobile} onPage={onPage}/>
    </>}

    {page === 'servicos' && <section className={`${mobile ? 'p-5' : 'p-10'}`}><span className="text-xs font-black uppercase tracking-[.2em]" style={{color:primary}}>Feito para o seu segmento</span><h2 className={`${mobile?'text-3xl':'text-4xl'} mt-3 font-black`}>{content.servicesTitle}</h2><p className="mt-3 max-w-2xl text-slate-600">Uma estrutura completa para informar, gerar confiança e transformar visitas em contatos reais.</p><div className={`mt-8 grid gap-4 ${mobile ? 'grid-cols-1' : 'grid-cols-3'}`}>{content.services.map((service,index)=><article key={`${service.title}-${index}`} className="rounded-2xl border border-slate-200 p-5"><span className="text-3xl font-black opacity-20" style={{color:primary}}>0{index+1}</span><strong className="mt-4 block text-lg">{service.title}</strong><p className="mt-2 text-sm leading-6 text-slate-500">{service.description}</p><button onClick={()=>onPage('agendamento')} className="mt-5 text-sm font-extrabold" style={{color:primary}}>Tenho interesse →</button></article>)}</div></section>}

    {page === 'agendamento' && <section className={`${mobile ? 'p-5' : 'p-10'}`} style={{background:`linear-gradient(140deg,${primary}10,#fff)`}}><div className={`mx-auto grid max-w-4xl gap-6 ${mobile ? 'grid-cols-1' : 'grid-cols-[.8fr_1.2fr]'}`}><div><span className="flex h-12 w-12 items-center justify-center rounded-2xl text-white" style={{background:primary}}><CalendarDays className="h-6 w-6"/></span><h2 className={`${mobile?'text-3xl':'text-4xl'} mt-5 font-black`}>{content.bookingTitle}</h2><p className="mt-4 leading-7 text-slate-600">{content.bookingText}</p><div className="mt-6 space-y-3 text-sm text-slate-600"><span className="flex items-center gap-2"><Clock3 className="h-4 w-4" style={{color:primary}}/>Confirmação rápida</span><span className="flex items-center gap-2"><MessageCircle className="h-4 w-4" style={{color:primary}}/>Lembrete pelo WhatsApp</span><span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" style={{color:primary}}/>Seus dados protegidos</span></div></div><div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5"><label className="block text-xs font-bold text-slate-600">Serviço<select className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"><option>{content.services[0]?.title}</option>{content.services.slice(1).map(item=><option key={item.title}>{item.title}</option>)}</select></label><div className={`mt-4 grid gap-3 ${mobile?'grid-cols-1':'grid-cols-2'}`}><label className="text-xs font-bold text-slate-600">Data<input type="date" className="mt-2 w-full rounded-xl border border-slate-300 p-3"/></label><label className="text-xs font-bold text-slate-600">Horário<select className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"><option>09:00</option><option>14:00</option><option>16:30</option></select></label></div><button className="mt-5 w-full rounded-xl py-3 font-extrabold text-white" style={{background:primary}}>{content.bookingButton}</button><p className="mt-3 text-center text-[10px] text-slate-400">Demonstração: nenhuma solicitação será enviada.</p></div></div></section>}

    {page === 'contato' && <section className={`${mobile ? 'p-5' : 'p-10'}`}><div className={`grid overflow-hidden rounded-3xl border border-slate-200 ${mobile?'grid-cols-1':'grid-cols-2'}`}><div className="p-7"><span className="text-xs font-black uppercase tracking-[.2em]" style={{color:primary}}>Contato e localização</span><h2 className="mt-3 text-3xl font-black">Vamos conversar?</h2><p className="mt-3 text-sm leading-6 text-slate-600">Fale com a equipe de {preview.business_name} ou visite nosso endereço.</p><div className="mt-6 space-y-3 text-sm"><span className="flex items-center gap-2"><MessageCircle className="h-4 w-4" style={{color:primary}}/>{content.phone}</span><span className="flex items-center gap-2"><MapPin className="h-4 w-4" style={{color:primary}}/>{content.address}</span></div>{moduleEnabled('whatsapp')&&<a href={goWhatsApp} target="_blank" rel="noreferrer" className="mt-6 inline-flex rounded-xl px-5 py-3 text-sm font-extrabold text-white" style={{background:'#16a34a'}}>Conversar no WhatsApp</a>}</div><iframe title={`Mapa de ${preview.business_name}`} src={`https://www.google.com/maps?q=${encodeURIComponent(content.address)}&output=embed`} className={`${mobile?'h-60':'min-h-[360px]'} w-full border-0`} loading="lazy" referrerPolicy="no-referrer-when-downgrade"/></div>{moduleEnabled('contact-form')&&<form onSubmit={submitContact} className="mt-6 rounded-3xl border border-slate-200 bg-slate-50 p-6"><h3 className="text-xl font-black">Envie uma mensagem</h3><p className="mt-1 text-sm text-slate-500">A equipe receberá sua solicitação diretamente no painel.</p><div className={`mt-5 grid gap-3 ${mobile?'grid-cols-1':'grid-cols-2'}`}><input required minLength={2} maxLength={100} value={contact.name} onChange={event=>setContact({...contact,name:event.target.value})} placeholder="Seu nome" aria-label="Seu nome" className="rounded-xl border border-slate-300 bg-white p-3 text-sm"/><input type="email" value={contact.email} onChange={event=>setContact({...contact,email:event.target.value})} placeholder="Seu e-mail" aria-label="Seu e-mail" className="rounded-xl border border-slate-300 bg-white p-3 text-sm"/><input value={contact.phone} onChange={event=>setContact({...contact,phone:event.target.value})} placeholder="Telefone ou WhatsApp" aria-label="Telefone ou WhatsApp" className="rounded-xl border border-slate-300 bg-white p-3 text-sm"/><textarea required minLength={3} maxLength={4000} value={contact.message} onChange={event=>setContact({...contact,message:event.target.value})} placeholder="Como podemos ajudar?" aria-label="Mensagem" className={`rounded-xl border border-slate-300 bg-white p-3 text-sm ${mobile?'min-h-28':'row-span-2 min-h-32'}`}/></div><label className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-600"><input required type="checkbox" checked={contact.consent} onChange={event=>setContact({...contact,consent:event.target.checked})} className="mt-1"/>Autorizo o uso dos meus dados para receber o retorno desta solicitação.</label><button disabled={sendingContact} className="mt-4 rounded-xl px-5 py-3 text-sm font-extrabold text-white disabled:opacity-60" style={{background:primary}}>{sendingContact?'Enviando…':'Enviar mensagem'}</button>{contactStatus&&<p role="status" className="mt-3 text-xs font-semibold text-slate-600">{contactStatus}</p>}</form>}</section>}

    {moduleEnabled('whatsapp')&&<a href={goWhatsApp} target="_blank" rel="noreferrer" aria-label="Falar pelo WhatsApp" className="absolute bottom-4 right-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-600 text-white shadow-xl"><MessageCircle className="h-6 w-6"/></a>}
  </div>;
}
