// @ts-nocheck
import { useEffect, useState } from "react";
import { ArrowLeft, Download, Loader2, MonitorSmartphone, Wrench } from "lucide-react";
import { Link } from "react-router-dom";
import TechnicianBottomNav from "../../components/technician/TechnicianBottomNav";

type Resource = { id: string; name: string; description: string; category: string; platform: string; version?: string; url: string; manufacturer?: string; model?: string };
type Equipment = { id: string; name: string; equipment_type: string; manufacturer?: string; model?: string; serial_number?: string; operating_system?: string; status: string; customer_name: string; customer_company?: string };

const labels: Record<string, string> = { tool: "Toolkit", driver: "Drivers", document: "Documentação", script: "Scripts", knowledge: "Base de conhecimento" };

export default function TechnicianResourcesPage() {
  const [resources, setResources] = useState<Resource[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all(
      ["/api/technician/resources", "/api/technician/equipment"].map(async (url) => {
        const r = await fetch(url, { credentials: "include", cache: "no-store" });
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        return d;
      }),
    )
      .then(([a, b]) => { setResources(a.resources); setEquipment(b.equipment); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const shown = filter === "all" ? resources : resources.filter((r) => r.category === filter);

  return (
    <main className="min-h-screen bg-[#F4F8FC] px-5 pb-24 pt-8 text-[#07162B]">
      <div className="mx-auto max-w-7xl">
        <Link to="/tecnico" className="flex items-center gap-2 font-bold"><ArrowLeft className="h-4 w-4" />Dashboard</Link>
        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-bold text-[#1677FF]">Hub técnico</p>
            <h1 className="text-3xl font-black">Toolkit, drivers e conhecimento</h1>
          </div>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="min-h-11 rounded-xl border bg-white px-4">
            <option value="all">Todos</option>
            {Object.entries(labels).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>

        {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>}

        {loading ? (
          <Loader2 className="mt-10 animate-spin" />
        ) : (
          <>
            <section className="mt-7">
              {!shown.length ? (
                <div className="flex min-h-48 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
                  <Wrench className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 font-bold">{resources.length ? "Nenhum recurso nesta categoria." : "Nenhum recurso cadastrado ainda."}</p>
                  <p className="mt-1 text-sm text-slate-500">{resources.length ? "Escolha outra categoria para ver os recursos disponíveis." : "Quando a Nextia publicar ferramentas, drivers e documentos, eles aparecem aqui."}</p>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {shown.map((r) => (
                    <article key={r.id} className="flex flex-col rounded-2xl border bg-white p-5">
                      <div className="flex justify-between"><Wrench className="text-[#1677FF]" /><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#1677FF]">{labels[r.category] || r.category}</span></div>
                      <h2 className="mt-4 text-lg font-black">{r.name}</h2>
                      <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{r.description}</p>
                      <p className="mt-3 text-xs text-slate-500">{[r.manufacturer, r.model, r.platform, r.version].filter(Boolean).join(" · ")}</p>
                      <a href={r.url} target="_blank" rel="noreferrer" className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1677FF] font-bold text-white"><Download className="h-4 w-4" />Abrir recurso oficial</a>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-12">
              <h2 className="text-2xl font-black">Equipamentos dos clientes atribuídos</h2>
              {!equipment.length ? (
                <div className="mt-4 flex min-h-48 flex-col items-center justify-center rounded-2xl border bg-white p-6 text-center">
                  <MonitorSmartphone className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 font-bold">Nenhum equipamento atribuído a você.</p>
                  <p className="mt-1 text-sm text-slate-500">Os equipamentos dos clientes dos seus chamados aparecem aqui quando forem cadastrados.</p>
                </div>
              ) : (
                <>
                  <div className="mt-4 grid gap-4 md:hidden">
                    {equipment.map((e) => (
                      <article key={e.id} className="rounded-2xl border bg-white p-5">
                        <p className="font-black">{e.name}</p>
                        <p className="text-sm text-slate-500">{e.equipment_type}</p>
                        <dl className="mt-3 space-y-1 text-sm">
                          <div className="flex justify-between gap-3"><dt className="text-slate-500">Cliente</dt><dd className="text-right font-bold">{e.customer_name}{e.customer_company && ` · ${e.customer_company}`}</dd></div>
                          <div className="flex justify-between gap-3"><dt className="text-slate-500">Identificação</dt><dd className="text-right">{[e.manufacturer, e.model, e.serial_number].filter(Boolean).join(" · ") || "—"}</dd></div>
                          <div className="flex justify-between gap-3"><dt className="text-slate-500">Sistema</dt><dd className="text-right">{e.operating_system || "—"}</dd></div>
                          <div className="flex justify-between gap-3"><dt className="text-slate-500">Status</dt><dd className="text-right font-bold">{e.status}</dd></div>
                        </dl>
                      </article>
                    ))}
                  </div>
                  <div className="mt-4 hidden overflow-x-auto rounded-2xl border bg-white md:block">
                    <table className="w-full min-w-[760px] text-left">
                      <thead className="bg-slate-50"><tr><th className="p-4">Cliente</th><th className="p-4">Equipamento</th><th className="p-4">Identificação</th><th className="p-4">Sistema</th><th className="p-4">Status</th></tr></thead>
                      <tbody>
                        {equipment.map((e) => (
                          <tr key={e.id} className="border-t">
                            <td className="p-4"><b>{e.customer_name}</b><p className="text-xs">{e.customer_company}</p></td>
                            <td className="p-4"><b>{e.name}</b><p>{e.equipment_type}</p></td>
                            <td className="p-4">{[e.manufacturer, e.model, e.serial_number].filter(Boolean).join(" · ")}</td>
                            <td className="p-4">{e.operating_system || "—"}</td>
                            <td className="p-4 font-bold">{e.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
      <TechnicianBottomNav />
    </main>
  );
}
