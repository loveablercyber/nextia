import { Link, useLocation } from "react-router-dom";

const items = [
  { to: "/tecnico", label: "Início", exact: true },
  { to: "/tecnico/chamados", label: "Chamados", exact: false },
  { to: "/tecnico/os", label: "OS", exact: false },
  { to: "/tecnico/agenda", label: "Agenda", exact: false },
  { to: "/tecnico/recursos", label: "Recursos", exact: false },
];

export default function TechnicianBottomNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Navegação do técnico" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-white p-2 pb-[max(8px,env(safe-area-inset-bottom))] md:hidden">
      {items.map((item) => {
        const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center p-2 text-center text-xs font-bold ${active ? "text-[#1677FF]" : "text-[#07162B]"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
