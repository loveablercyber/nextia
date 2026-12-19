// Rótulos e formatações compartilhadas da ordem de serviço (OS).
export const SERVICE_ORDER_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Aberta",
  AWAITING_APPROVAL: "Aguardando aprovação",
  APPROVED: "Aprovada",
  IN_PROGRESS: "Em execução",
  PAUSED: "Pausada",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

export const SERVICE_ORDER_STATUS_CLASSES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  AWAITING_APPROVAL: "bg-amber-100 text-amber-800",
  APPROVED: "bg-blue-100 text-blue-800",
  IN_PROGRESS: "bg-green-100 text-green-800",
  PAUSED: "bg-orange-100 text-orange-800",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  CANCELLED: "bg-red-100 text-red-700",
};

export const SERVICE_ORDER_OPEN_STATUSES = [
  "DRAFT",
  "AWAITING_APPROVAL",
  "APPROVED",
  "IN_PROGRESS",
  "PAUSED",
];

export const TIME_ENTRY_TYPE_LABELS: Record<string, string> = {
  SERVICE: "Serviço",
  TRAVEL: "Deslocamento",
  ADMIN: "Administrativo",
};

export function serviceOrderLabel(order?: { order_number?: number | string | null; label?: string } | null): string {
  if (!order) return "OS";
  if (order.label) return order.label;
  return order.order_number ? `OS-${String(order.order_number).padStart(4, "0")}` : "OS";
}

export function formatMinutes(totalMinutes?: number | null): string {
  const minutes = Math.max(0, Math.floor(Number(totalMinutes) || 0));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}min` : `${hours}h`;
}

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
