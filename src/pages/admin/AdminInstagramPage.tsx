import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  Hand,
  Info,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings,
  Trash2,
  Undo2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Tipos (contrato da API /api/admin/instagram — Instagram + Messenger) */
/* ------------------------------------------------------------------ */

type Channel = 'instagram' | 'messenger';
type ChannelOrAll = Channel | 'all';

interface ChannelConfig {
  channel: Channel;
  botEnabled: boolean;
  testMode: boolean;
  connected: boolean;
  appId: string;
  /** Instagram: ID da conta IG. Messenger: ID da Página do Facebook. */
  externalAccountId: string;
  /** Instagram: @usuário. Messenger: nome da Página. */
  username: string;
  apiHost: string;
  graphVersion: string;
  hasAppSecret: boolean;
  hasAccessToken: boolean;
  hasVerifyToken: boolean;
  tokenExpiresAt: string | null;
  tokenAlert: 'expirando' | 'expirado' | null;
  welcomeMessage: string;
  handoffMessage: string;
  fallbackMessage: string;
  storeUrl: string;
  whatsappUrl: string;
  testRecipientIds: string[];
  lastWebhookAt: string | null;
  lastError: string | null;
  webhookUrl: string;
}

interface ChannelMetrics {
  conversations: number;
  openConversations: number;
  botReplies: number;
  humanTransfers: number;
  leads: number;
  keywordReplies: number;
  messagesToday: number;
  blockedWindow: number;
}

type ConversationStatus = 'bot' | 'human' | 'waiting' | 'closed';

interface IgConversation {
  id: string;
  channel: Channel;
  externalUserId: string;
  username: string | null;
  displayName: string | null;
  status: ConversationStatus;
  botPaused: boolean;
  leadId: string | null;
  lastInboundAt: string | null;
  windowExpiresAt: string | null;
  windowOpen: boolean;
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  source: string | null;
  intent: string | null;
}

type MatchType = 'contains' | 'exact' | 'starts';

interface IgRule {
  id: string;
  channel: ChannelOrAll;
  keyword: string;
  matchType: MatchType;
  replyText: string;
  active: boolean;
  priority: number;
}

interface IgQuickReply {
  id: string;
  channel: ChannelOrAll;
  title: string;
  body: string;
  active: boolean;
  sortOrder: number;
}

interface IgEvent {
  id: string;
  channel: Channel;
  eventType: string;
  status: string;
  error: string | null;
  createdAt: string;
}

interface IgOverview {
  configs: { instagram: ChannelConfig; messenger: ChannelConfig };
  metrics: ChannelMetrics;
  metricsByChannel: { instagram: ChannelMetrics; messenger: ChannelMetrics };
  conversations: IgConversation[];
  rules: IgRule[];
  quickReplies: IgQuickReply[];
  events: IgEvent[];
}

interface IgMessage {
  id: string;
  direction: 'in' | 'out';
  senderType: 'customer' | 'bot' | 'human' | 'system';
  body: string;
  messageType: string;
  status: string;
  error: string | null;
  createdAt: string;
}

interface IgConversationDetail {
  conversation: IgConversation;
  messages: IgMessage[];
}

type TabKey = 'conversas' | 'palavras' | 'config' | 'como-conectar';

const CHANNEL_LABEL: Record<Channel, string> = {
  instagram: 'Instagram',
  messenger: 'Messenger',
};

const CHANNEL_OR_ALL_LABEL: Record<ChannelOrAll, string> = {
  instagram: 'Só Instagram',
  messenger: 'Só Messenger',
  all: 'Os dois (Instagram e Messenger)',
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const API = '/api/admin/instagram';

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || `Erro ${response.status} ao falar com o servidor.`);
  }
  return data;
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** ISO -> valor de <input type="datetime-local"> no fuso local. */
function toLocalInputValue(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const inputCls =
  'w-full min-h-12 rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base text-slate-950 placeholder:text-slate-500 focus:border-slate-950 focus:outline-none';
const labelCls = 'block text-base font-bold text-slate-950 mb-2';
const cardCls = 'rounded-2xl border border-slate-300 bg-white p-5 shadow-sm';
const btnPrimary =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-base font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50';
const btnSecondary =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-slate-950 bg-white px-6 py-3 text-base font-bold text-slate-950 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50';
const btnDanger =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-red-700 bg-white px-6 py-3 text-base font-bold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50';

function BigToggle({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl border-2 px-5 py-3 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'border-emerald-700 bg-emerald-50' : 'border-slate-400 bg-slate-100'
      }`}
    >
      <span>
        <span className="block text-lg font-bold text-slate-950">{label}</span>
        {description ? <span className="block text-base text-slate-800">{description}</span> : null}
      </span>
      <span
        className={`shrink-0 rounded-full px-4 py-2 text-base font-extrabold ${
          checked ? 'bg-emerald-700 text-white' : 'bg-slate-600 text-white'
        }`}
      >
        {checked ? 'LIGADO' : 'DESLIGADO'}
      </span>
    </button>
  );
}

function ChannelBadge({ channel }: { channel: Channel }) {
  return channel === 'instagram' ? (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-pink-700 bg-pink-50 px-3 py-1 text-base font-extrabold text-pink-950">
      <Camera className="h-5 w-5" /> Instagram
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-blue-700 bg-blue-50 px-3 py-1 text-base font-extrabold text-blue-950">
      <MessageCircle className="h-5 w-5" /> Messenger
    </span>
  );
}

function ChannelOrAllBadge({ channel }: { channel: ChannelOrAll }) {
  if (channel === 'all') {
    return (
      <span className="inline-block rounded-full border-2 border-slate-950 bg-slate-950 px-3 py-1 text-base font-extrabold text-white">
        Os dois canais
      </span>
    );
  }
  return <ChannelBadge channel={channel} />;
}

function StatusBadge({ status }: { status: ConversationStatus }) {
  const map: Record<ConversationStatus, { label: string; cls: string }> = {
    bot: { label: '🤖 Bot atendendo', cls: 'bg-sky-100 text-sky-950 border-sky-700' },
    human: { label: '🧑 Humano atendendo', cls: 'bg-emerald-100 text-emerald-950 border-emerald-700' },
    waiting: { label: '⏳ Aguardando humano', cls: 'bg-amber-100 text-amber-950 border-amber-700' },
    closed: { label: 'Encerrada', cls: 'bg-slate-200 text-slate-900 border-slate-500' },
  };
  const item = map[status];
  return (
    <span className={`inline-block rounded-full border-2 px-3 py-1 text-base font-bold ${item.cls}`}>
      {item.label}
    </span>
  );
}

function WindowBadge({ conversation }: { conversation: IgConversation }) {
  if (conversation.windowOpen) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border-2 border-emerald-700 bg-emerald-50 px-3 py-1 text-base font-bold text-emerald-950">
        <Clock className="h-5 w-5" /> Janela 24h aberta
        {conversation.windowExpiresAt ? ` até ${formatDateTime(conversation.windowExpiresAt)}` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-red-700 bg-red-50 px-3 py-1 text-base font-bold text-red-950">
      <Clock className="h-5 w-5" /> Janela 24h fechada
      {conversation.windowExpiresAt ? ` (fechou ${formatDateTime(conversation.windowExpiresAt)})` : ''}
    </span>
  );
}

function ChannelOrAllSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: ChannelOrAll;
  onChange: (next: ChannelOrAll) => void;
}) {
  return (
    <select
      id={id}
      className={inputCls}
      value={value}
      onChange={(e) => onChange(e.target.value as ChannelOrAll)}
    >
      <option value="all">Os dois (Instagram e Messenger)</option>
      <option value="instagram">Só Instagram</option>
      <option value="messenger">Só Messenger</option>
    </select>
  );
}

/* ------------------------------------------------------------------ */
/* Formulário de configuração (um por canal)                           */
/* ------------------------------------------------------------------ */

interface ConfigForm {
  botEnabled: boolean;
  testMode: boolean;
  appId: string;
  appSecret: string;
  accessToken: string;
  verifyToken: string;
  externalAccountId: string;
  username: string;
  apiHost: string;
  graphVersion: string;
  tokenExpiresAt: string;
  welcomeMessage: string;
  handoffMessage: string;
  fallbackMessage: string;
  storeUrl: string;
  whatsappUrl: string;
  testRecipientIds: string;
}

function configToForm(config: ChannelConfig): ConfigForm {
  return {
    botEnabled: config.botEnabled,
    testMode: config.testMode,
    appId: config.appId ?? '',
    appSecret: '',
    accessToken: '',
    verifyToken: '',
    externalAccountId: config.externalAccountId ?? '',
    username: config.username ?? '',
    apiHost: (config.apiHost ?? '').includes('facebook') ? 'facebook' : 'instagram',
    graphVersion: config.graphVersion ?? '',
    tokenExpiresAt: toLocalInputValue(config.tokenExpiresAt),
    welcomeMessage: config.welcomeMessage ?? '',
    handoffMessage: config.handoffMessage ?? '',
    fallbackMessage: config.fallbackMessage ?? '',
    storeUrl: config.storeUrl ?? '',
    whatsappUrl: config.whatsappUrl ?? '',
    testRecipientIds: (config.testRecipientIds ?? []).join('\n'),
  };
}

/** Payload do PUT /config/:channel (segredos só enviados se preenchidos). */
function formToPayload(form: ConfigForm): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    botEnabled: form.botEnabled,
    testMode: form.testMode,
    appId: form.appId.trim(),
    externalAccountId: form.externalAccountId.trim(),
    username: form.username.trim(),
    apiHost: form.apiHost,
    graphVersion: form.graphVersion.trim(),
    tokenExpiresAt: form.tokenExpiresAt ? new Date(form.tokenExpiresAt).toISOString() : null,
    welcomeMessage: form.welcomeMessage,
    handoffMessage: form.handoffMessage,
    fallbackMessage: form.fallbackMessage,
    storeUrl: form.storeUrl.trim(),
    whatsappUrl: form.whatsappUrl.trim(),
    testRecipientIds: form.testRecipientIds
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  };
  if (form.appSecret.trim()) payload.appSecret = form.appSecret.trim();
  if (form.accessToken.trim()) payload.accessToken = form.accessToken.trim();
  if (form.verifyToken.trim()) payload.verifyToken = form.verifyToken.trim();
  return payload;
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function AdminInstagramPage() {
  const [overview, setOverview] = useState<IgOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('conversas');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [channelFilter, setChannelFilter] = useState<ChannelOrAll>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<IgConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyText, setReplyText] = useState('');

  const [simChannel, setSimChannel] = useState<Channel>('instagram');
  const [simKind, setSimKind] = useState<'direct' | 'comment' | 'postback'>('direct');
  const [simUsername, setSimUsername] = useState('');
  const [simText, setSimText] = useState('');
  const [simPayload, setSimPayload] = useState('NEXTIA_PLANOS');
  const [simResult, setSimResult] = useState<{ conversationId: string; reply: string } | null>(null);

  const [configChannel, setConfigChannel] = useState<Channel>('instagram');
  const [forms, setForms] = useState<Record<Channel, ConfigForm> | null>(null);
  const [testRecipientId, setTestRecipientId] = useState('');
  const [testText, setTestText] = useState('Olá! Esta é uma mensagem de teste do bot da Nextia. 🙂');
  const [copied, setCopied] = useState(false);

  const loadOverview = useCallback(async () => {
    const data = await api<IgOverview>('/overview');
    setOverview(data);
    return data;
  }, []);

  const initForms = useCallback((data: IgOverview) => {
    setForms({
      instagram: configToForm(data.configs.instagram),
      messenger: configToForm(data.configs.messenger),
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await loadOverview();
        if (!cancelled) initForms(data);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Erro ao carregar.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadOverview, initForms]);

  const refresh = useCallback(async () => {
    setActionError(null);
    try {
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar.');
    }
  }, [loadOverview]);

  const openConversation = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setActionError(null);
    try {
      const data = await api<IgConversationDetail>(`/conversations/${id}`);
      setDetail(data);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao abrir a conversa.');
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  /** Executa uma ação, mostra sucesso/erro e recarrega overview (+ detalhe aberto). */
  const runAction = useCallback(
    async (key: string, fn: () => Promise<string>) => {
      setBusy(key);
      setNotice(null);
      setActionError(null);
      try {
        const message = await fn();
        setNotice(message);
        await loadOverview();
        if (selectedId) {
          const data = await api<IgConversationDetail>(`/conversations/${selectedId}`);
          setDetail(data);
        }
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Algo deu errado. Tente de novo.');
      } finally {
        setBusy(null);
      }
    },
    [loadOverview, selectedId],
  );

  if (loading) {
    return (
      <div className={`${cardCls} text-center`}>
        <RefreshCw className="mx-auto mb-3 h-10 w-10 animate-spin text-slate-950" />
        <p className="text-lg font-bold text-slate-950">Carregando o bot do Instagram e Messenger…</p>
      </div>
    );
  }

  if (!overview || !forms) {
    return (
      <div className="rounded-2xl border-2 border-red-700 bg-red-50 p-6">
        <p className="flex items-center gap-2 text-xl font-extrabold text-red-950">
          <AlertTriangle className="h-7 w-7" /> Não consegui carregar o módulo Instagram/Messenger
        </p>
        <p className="mt-2 text-lg text-red-950">{loadError ?? 'Erro desconhecido.'}</p>
        <button
          type="button"
          className={`${btnPrimary} mt-4`}
          onClick={() => {
            setLoading(true);
            setLoadError(null);
            loadOverview()
              .then(initForms)
              .catch((err: unknown) =>
                setLoadError(err instanceof Error ? err.message : 'Erro ao carregar.'),
              )
              .finally(() => setLoading(false));
          }}
        >
          <RefreshCw className="h-6 w-6" /> Tentar de novo
        </button>
      </div>
    );
  }

  const { configs, metrics, metricsByChannel } = overview;

  /** Liga/desliga bot ou modo teste de um canal direto do topo (PUT completo do canal). */
  const patchChannelFromHeader = (channel: Channel, patch: Partial<ConfigForm>, success: string) => {
    void runAction(`header-${channel}`, async () => {
      const payload = formToPayload({ ...configToForm(configs[channel]), ...patch });
      await api(`/config/${channel}`, { method: 'PUT', body: JSON.stringify(payload) });
      setForms((prev) => (prev ? { ...prev, [channel]: { ...prev[channel], ...patch } } : prev));
      return success;
    });
  };

  const metricRows: Array<{ label: string; value: (m: ChannelMetrics) => number }> = [
    { label: 'Conversas (total)', value: (m) => m.conversations },
    { label: 'Conversas abertas', value: (m) => m.openConversations },
    { label: 'Respostas do bot', value: (m) => m.botReplies },
    { label: 'Transferências p/ humano', value: (m) => m.humanTransfers },
    { label: 'Leads gerados', value: (m) => m.leads },
    { label: 'Respostas por palavra-chave', value: (m) => m.keywordReplies },
    { label: 'Mensagens hoje', value: (m) => m.messagesToday },
    { label: 'Bloqueadas (janela 24h)', value: (m) => m.blockedWindow },
  ];

  const tabs: Array<{ key: TabKey; label: string; icon: typeof MessagesSquare }> = [
    { key: 'conversas', label: 'Conversas', icon: MessagesSquare },
    { key: 'palavras', label: 'Palavras-chave e respostas', icon: Zap },
    { key: 'config', label: 'Configuração', icon: Settings },
    { key: 'como-conectar', label: 'Como conectar', icon: BookOpen },
  ];

  const visibleConversations = overview.conversations.filter(
    (c) => channelFilter === 'all' || c.channel === channelFilter,
  );

  return (
    <div className="space-y-5 text-base text-slate-950">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-extrabold text-slate-950">
          Instagram e Messenger — Bot de atendimento
        </h2>
        <button type="button" className={btnSecondary} onClick={() => void refresh()}>
          <RefreshCw className="h-6 w-6" /> Atualizar
        </button>
      </div>

      {/* ---------------- Topo: um card por canal ---------------- */}
      <section className="grid gap-5 lg:grid-cols-2">
        {(['instagram', 'messenger'] as Channel[]).map((channel) => {
          const config = configs[channel];
          const Icon = channel === 'instagram' ? Camera : MessageCircle;
          return (
            <div key={channel} className={cardCls}>
              <div className="flex flex-wrap items-center gap-3">
                <Icon className="h-10 w-10 text-slate-950" />
                <h3 className="text-2xl font-extrabold text-slate-950">{CHANNEL_LABEL[channel]}</h3>
                {config.testMode ? (
                  <span className="rounded-full border-2 border-amber-800 bg-amber-300 px-4 py-2 text-lg font-extrabold text-amber-950">
                    ⚠️ MODO TESTE — nada é enviado de verdade
                  </span>
                ) : (
                  <span className="rounded-full border-2 border-red-800 bg-red-600 px-4 py-2 text-lg font-extrabold text-white">
                    🔴 MODO REAL — envia de verdade
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {config.connected ? (
                  <span className="inline-flex items-center gap-2 rounded-full border-2 border-emerald-700 bg-emerald-50 px-4 py-2 text-lg font-extrabold text-emerald-950">
                    <CheckCircle2 className="h-6 w-6" /> Conectado
                    {config.username
                      ? channel === 'instagram'
                        ? ` — @${config.username.replace(/^@/, '')}`
                        : ` — ${config.username}`
                      : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full border-2 border-red-700 bg-red-50 px-4 py-2 text-lg font-extrabold text-red-950">
                    <XCircle className="h-6 w-6" /> Não conectado
                  </span>
                )}
                <span className="text-base font-semibold text-slate-800">
                  Último webhook: {formatDateTime(config.lastWebhookAt)}
                </span>
              </div>

              {config.tokenAlert ? (
                <div className="mt-4 rounded-2xl border-2 border-red-700 bg-red-50 p-4">
                  <p className="flex items-center gap-2 text-lg font-extrabold text-red-950">
                    <AlertTriangle className="h-7 w-7 shrink-0" />
                    {config.tokenAlert === 'expirado'
                      ? `Token do ${CHANNEL_LABEL[channel]} EXPIROU — o bot parou até gerar um novo token.`
                      : `Token do ${CHANNEL_LABEL[channel]} está EXPIRANDO — gere um novo antes que o bot pare.`}
                  </p>
                  <p className="mt-1 text-base font-semibold text-red-950">
                    Validade: {formatDateTime(config.tokenExpiresAt)}. Passo a passo na aba “Como
                    conectar”.
                  </p>
                </div>
              ) : null}

              {config.lastError ? (
                <div className="mt-4 rounded-2xl border-2 border-amber-700 bg-amber-50 p-4">
                  <p className="text-lg font-extrabold text-amber-950">Último erro registrado:</p>
                  <p className="mt-1 break-words text-base font-semibold text-amber-950">
                    {config.lastError}
                  </p>
                </div>
              ) : null}

              <div className="mt-4 space-y-3">
                <BigToggle
                  label={`Bot do ${CHANNEL_LABEL[channel]}`}
                  description={
                    config.botEnabled
                      ? 'Respondendo automaticamente quem chama.'
                      : 'Desligado: nenhuma resposta automática neste canal.'
                  }
                  checked={config.botEnabled}
                  disabled={busy === `header-${channel}`}
                  onChange={(next) =>
                    patchChannelFromHeader(
                      channel,
                      { botEnabled: next },
                      next
                        ? `Bot do ${CHANNEL_LABEL[channel]} ligado.`
                        : `Bot do ${CHANNEL_LABEL[channel]} desligado.`,
                    )
                  }
                />
                <BigToggle
                  label="Modo teste (simulado)"
                  description={
                    config.testMode
                      ? 'Ligado: o bot só simula, nada sai de verdade. Seguro para testar.'
                      : 'Desligado: as respostas são enviadas de verdade para os clientes.'
                  }
                  checked={config.testMode}
                  disabled={busy === `header-${channel}`}
                  onChange={(next) =>
                    patchChannelFromHeader(
                      channel,
                      { testMode: next },
                      next
                        ? `${CHANNEL_LABEL[channel]} em MODO TESTE: nada será enviado de verdade.`
                        : `${CHANNEL_LABEL[channel]} em MODO REAL: as mensagens passam a ser enviadas de verdade.`,
                    )
                  }
                />
              </div>
            </div>
          );
        })}
      </section>

      {notice ? (
        <div className="rounded-2xl border-2 border-emerald-700 bg-emerald-50 p-4" role="status">
          <p className="flex items-center gap-2 text-lg font-bold text-emerald-950">
            <CheckCircle2 className="h-7 w-7 shrink-0" /> {notice}
          </p>
        </div>
      ) : null}
      {actionError ? (
        <div className="rounded-2xl border-2 border-red-700 bg-red-50 p-4" role="alert">
          <p className="flex items-center gap-2 text-lg font-bold text-red-950">
            <AlertTriangle className="h-7 w-7 shrink-0" /> {actionError}
          </p>
        </div>
      ) : null}

      {/* ---------------- Métricas: total + por canal ---------------- */}
      <section>
        <h3 className="mb-3 text-xl font-extrabold text-slate-950">
          Números dos dois canais juntos
        </h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metricRows.map((row) => (
            <div key={row.label} className={`${cardCls} text-center`}>
              <p className="text-4xl font-extrabold text-slate-950">{row.value(metrics)}</p>
              <p className="mt-1 text-base font-bold text-slate-800">{row.label}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {(['instagram', 'messenger'] as Channel[]).map((channel) => (
            <div key={channel} className={cardCls}>
              <p className="flex items-center gap-2 text-lg font-extrabold text-slate-950">
                <ChannelBadge channel={channel} /> números do canal
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                {metricRows.map((row) => (
                  <li
                    key={row.label}
                    className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-1"
                  >
                    <span className="text-base font-semibold text-slate-800">{row.label}</span>
                    <span className="text-xl font-extrabold text-slate-950">
                      {row.value(metricsByChannel[channel])}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- Abas ---------------- */}
      <nav className="flex flex-wrap gap-2" aria-label="Seções do Instagram e Messenger">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(item.key)}
              className={`inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl border-2 px-4 py-3 text-lg font-extrabold ${
                active
                  ? 'border-slate-950 bg-slate-950 text-white'
                  : 'border-slate-400 bg-white text-slate-950 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-6 w-6 shrink-0" /> {item.label}
            </button>
          );
        })}
      </nav>

      {/* ---------------- Aba: Conversas ---------------- */}
      {tab === 'conversas' ? (
        <section className="space-y-5">
          {/* Simulação */}
          <div className="rounded-2xl border-2 border-amber-700 bg-amber-50 p-5">
            <h3 className="flex items-center gap-2 text-xl font-extrabold text-amber-950">
              <FlaskConical className="h-7 w-7" /> Simular mensagem de teste
            </h3>
            <p className="mt-1 text-base font-semibold text-amber-950">
              TESTE: simula um cliente chamando no Instagram ou no Messenger para você ver a
              resposta do bot. Nenhuma mensagem real é enviada.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div>
                <label htmlFor="sim-channel" className={labelCls}>Canal</label>
                <select
                  id="sim-channel"
                  className={inputCls}
                  value={simChannel}
                  onChange={(e) => {
                    const next = e.target.value as Channel;
                    setSimChannel(next);
                    if (next === 'instagram' && simKind === 'postback') setSimKind('direct');
                  }}
                >
                  <option value="instagram">Instagram</option>
                  <option value="messenger">Messenger (Página do Facebook)</option>
                </select>
              </div>
              <div>
                <label htmlFor="sim-kind" className={labelCls}>Tipo de mensagem</label>
                <select
                  id="sim-kind"
                  className={inputCls}
                  value={simKind}
                  onChange={(e) => setSimKind(e.target.value as 'direct' | 'comment' | 'postback')}
                >
                  <option value="direct">
                    {simChannel === 'instagram' ? 'Direct (mensagem privada)' : 'Mensagem no Messenger'}
                  </option>
                  <option value="comment">Comentário em publicação</option>
                  {simChannel === 'messenger' ? (
                    <option value="postback">Botão do Messenger (menu)</option>
                  ) : null}
                </select>
              </div>
              <div>
                <label htmlFor="sim-user" className={labelCls}>Usuário do cliente</label>
                <input
                  id="sim-user"
                  className={inputCls}
                  placeholder="ex.: maria.silva"
                  value={simUsername}
                  onChange={(e) => setSimUsername(e.target.value)}
                />
              </div>
              {simKind === 'postback' ? (
                <div>
                  <label htmlFor="sim-payload" className={labelCls}>Botão apertado</label>
                  <select
                    id="sim-payload"
                    className={inputCls}
                    value={simPayload}
                    onChange={(e) => setSimPayload(e.target.value)}
                  >
                    <option value="NEXTIA_PLANOS">Ver planos (NEXTIA_PLANOS)</option>
                    <option value="NEXTIA_TESTAR">Testar grátis (NEXTIA_TESTAR)</option>
                    <option value="NEXTIA_WHATSAPP">Falar no WhatsApp (NEXTIA_WHATSAPP)</option>
                    <option value="NEXTIA_HUMANO">Falar com humano (NEXTIA_HUMANO)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label htmlFor="sim-text" className={labelCls}>Texto da mensagem</label>
                  <input
                    id="sim-text"
                    className={inputCls}
                    placeholder="ex.: SITE"
                    value={simText}
                    onChange={(e) => setSimText(e.target.value)}
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              className={`${btnPrimary} mt-4`}
              disabled={busy === 'simulate' || (simKind !== 'postback' && !simText.trim())}
              onClick={() =>
                void runAction('simulate', async () => {
                  const body: Record<string, unknown> = {
                    channel: simChannel,
                    kind: simKind,
                    username: simUsername.trim() || 'cliente.teste',
                    text: simKind === 'postback' ? '' : simText.trim(),
                  };
                  if (simKind === 'postback') body.payload = simPayload;
                  const result = await api<{ conversationId: string; reply: string; simulated: boolean }>(
                    '/simulate',
                    { method: 'POST', body: JSON.stringify(body) },
                  );
                  setSimResult({ conversationId: result.conversationId, reply: result.reply });
                  return 'Simulação feita. Veja abaixo o que o bot responderia.';
                })
              }
            >
              <FlaskConical className="h-6 w-6" /> Simular agora (teste)
            </button>
            {simResult ? (
              <div className="mt-4 rounded-2xl border-2 border-slate-950 bg-white p-4">
                <p className="text-base font-extrabold text-slate-950">Resposta do bot (simulada):</p>
                <p className="mt-1 whitespace-pre-wrap text-lg text-slate-950">{simResult.reply}</p>
                <button
                  type="button"
                  className={`${btnSecondary} mt-3`}
                  onClick={() => void openConversation(simResult.conversationId)}
                >
                  <MessagesSquare className="h-6 w-6" /> Abrir esta conversa
                </button>
              </div>
            ) : null}
          </div>

          {/* Filtro por canal */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar conversas por canal">
            <span className="text-lg font-extrabold text-slate-950">Mostrar:</span>
            {(
              [
                { key: 'all', label: 'Todos os canais' },
                { key: 'instagram', label: '📷 Só Instagram' },
                { key: 'messenger', label: '💬 Só Messenger' },
              ] as Array<{ key: ChannelOrAll; label: string }>
            ).map((option) => (
              <button
                key={option.key}
                type="button"
                aria-pressed={channelFilter === option.key}
                onClick={() => setChannelFilter(option.key)}
                className={`min-h-12 rounded-xl border-2 px-5 py-2 text-base font-extrabold ${
                  channelFilter === option.key
                    ? 'border-slate-950 bg-slate-950 text-white'
                    : 'border-slate-400 bg-white text-slate-950 hover:bg-slate-100'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(320px,440px)_1fr]">
            {/* Lista de conversas (caixa única) */}
            <div className={cardCls}>
              <h3 className="text-xl font-extrabold text-slate-950">
                Conversas ({visibleConversations.length})
              </h3>
              {visibleConversations.length === 0 ? (
                <p className="mt-3 text-lg font-semibold text-slate-800">
                  Nenhuma conversa aqui ainda. Use a simulação acima para testar o bot.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {visibleConversations.map((conversation) => {
                    const name =
                      conversation.displayName ||
                      (conversation.username
                        ? conversation.channel === 'instagram'
                          ? `@${conversation.username.replace(/^@/, '')}`
                          : conversation.username
                        : conversation.externalUserId);
                    const selected = conversation.id === selectedId;
                    return (
                      <li key={conversation.id}>
                        <button
                          type="button"
                          onClick={() => void openConversation(conversation.id)}
                          className={`w-full rounded-2xl border-2 p-4 text-left ${
                            selected
                              ? 'border-slate-950 bg-slate-100'
                              : 'border-slate-300 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-lg font-extrabold text-slate-950">{name}</span>
                            {conversation.unreadCount > 0 ? (
                              <span className="shrink-0 rounded-full bg-red-600 px-3 py-1 text-base font-extrabold text-white">
                                {conversation.unreadCount} nova{conversation.unreadCount > 1 ? 's' : ''}
                              </span>
                            ) : null}
                          </span>
                          {conversation.lastMessagePreview ? (
                            <span className="mt-1 block truncate text-base font-semibold text-slate-800">
                              {conversation.lastMessagePreview}
                            </span>
                          ) : null}
                          <span className="mt-2 flex flex-wrap gap-2">
                            <ChannelBadge channel={conversation.channel} />
                            <StatusBadge status={conversation.status} />
                            <WindowBadge conversation={conversation} />
                          </span>
                          <span className="mt-2 block text-base font-semibold text-slate-700">
                            Última mensagem: {formatDateTime(conversation.lastMessageAt)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Detalhe da conversa */}
            <div className={cardCls}>
              {detailLoading ? (
                <p className="flex items-center gap-2 text-lg font-bold text-slate-950">
                  <RefreshCw className="h-6 w-6 animate-spin" /> Abrindo conversa…
                </p>
              ) : !detail ? (
                <p className="text-lg font-semibold text-slate-800">
                  Toque em uma conversa da lista para ver o histórico e responder.
                </p>
              ) : (
                <ConversationDetail
                  detail={detail}
                  quickReplies={overview.quickReplies.filter(
                    (qr) =>
                      qr.active &&
                      (qr.channel === 'all' || qr.channel === detail.conversation.channel),
                  )}
                  replyText={replyText}
                  setReplyText={setReplyText}
                  busy={busy}
                  testMode={configs[detail.conversation.channel].testMode}
                  runAction={runAction}
                />
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* ---------------- Aba: Palavras-chave e respostas ---------------- */}
      {tab === 'palavras' ? (
        <section className="space-y-5">
          <RulesManager rules={overview.rules} busy={busy} runAction={runAction} />
          <QuickRepliesManager quickReplies={overview.quickReplies} busy={busy} runAction={runAction} />
        </section>
      ) : null}

      {/* ---------------- Aba: Configuração ---------------- */}
      {tab === 'config' ? (
        <section className="space-y-5">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Canal da configuração">
            {(['instagram', 'messenger'] as Channel[]).map((channel) => {
              const Icon = channel === 'instagram' ? Camera : MessageCircle;
              const active = configChannel === channel;
              return (
                <button
                  key={channel}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setConfigChannel(channel)}
                  className={`inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl border-2 px-4 py-3 text-lg font-extrabold ${
                    active
                      ? channel === 'instagram'
                        ? 'border-pink-800 bg-pink-700 text-white'
                        : 'border-blue-800 bg-blue-700 text-white'
                      : 'border-slate-400 bg-white text-slate-950 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-6 w-6" /> Configurar o {CHANNEL_LABEL[channel]}
                </button>
              );
            })}
          </div>

          {(() => {
            const channel = configChannel;
            const config = configs[channel];
            const form = forms[channel];
            const setForm = (patch: Partial<ConfigForm>) =>
              setForms((prev) => (prev ? { ...prev, [channel]: { ...prev[channel], ...patch } } : prev));
            const secretPlaceholder = (has: boolean) =>
              has ? 'já salvo — deixe vazio para manter' : 'cole aqui';
            return (
              <>
                <div className={cardCls}>
                  <h3 className="flex flex-wrap items-center gap-3 text-xl font-extrabold text-slate-950">
                    <ChannelBadge channel={channel} /> Configuração do {CHANNEL_LABEL[channel]}
                    {config.testMode ? (
                      <span className="rounded-full border-2 border-amber-800 bg-amber-300 px-3 py-1 text-base font-extrabold text-amber-950">
                        ⚠️ MODO TESTE
                      </span>
                    ) : (
                      <span className="rounded-full border-2 border-red-800 bg-red-600 px-3 py-1 text-base font-extrabold text-white">
                        🔴 MODO REAL
                      </span>
                    )}
                  </h3>

                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <BigToggle
                      label="Bot ligado"
                      description="Responde automaticamente neste canal."
                      checked={form.botEnabled}
                      onChange={(next) => setForm({ botEnabled: next })}
                    />
                    <BigToggle
                      label="Modo teste (simulado)"
                      description="Ligado = nada é enviado de verdade. Desligue só quando estiver pronto."
                      checked={form.testMode}
                      onChange={(next) => setForm({ testMode: next })}
                    />
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <div>
                      <label htmlFor="cfg-app-id" className={labelCls}>ID do aplicativo (App ID da Meta)</label>
                      <input id="cfg-app-id" className={inputCls} value={form.appId}
                        onChange={(e) => setForm({ appId: e.target.value })} placeholder="ex.: 123456789012345" />
                    </div>
                    <div>
                      <label htmlFor="cfg-external-id" className={labelCls}>
                        {channel === 'instagram' ? 'ID da conta do Instagram' : 'ID da Página do Facebook'}
                      </label>
                      <input id="cfg-external-id" className={inputCls} value={form.externalAccountId}
                        onChange={(e) => setForm({ externalAccountId: e.target.value })}
                        placeholder={channel === 'instagram' ? 'ex.: 17841400008460056' : 'ex.: 102938475610293'} />
                    </div>
                    <div>
                      <label htmlFor="cfg-username" className={labelCls}>
                        {channel === 'instagram' ? 'Usuário do Instagram (@)' : 'Nome da Página do Facebook'}
                      </label>
                      <input id="cfg-username" className={inputCls} value={form.username}
                        onChange={(e) => setForm({ username: e.target.value })}
                        placeholder={channel === 'instagram' ? 'ex.: nextia.digital' : 'ex.: Nextia'} />
                    </div>
                    <div>
                      <label htmlFor="cfg-api-host" className={labelCls}>Servidor da API (apiHost)</label>
                      <select id="cfg-api-host" className={inputCls} value={form.apiHost}
                        onChange={(e) => setForm({ apiHost: e.target.value })}>
                        <option value="instagram">Instagram (graph.instagram.com)</option>
                        <option value="facebook">Facebook (graph.facebook.com)</option>
                      </select>
                      <p className="mt-1 text-base font-semibold text-slate-700">
                        {channel === 'instagram'
                          ? 'Instagram com login do Instagram: use “Instagram”. Instagram ligado a uma Página: use “Facebook”.'
                          : 'Messenger usa sempre “Facebook” (graph.facebook.com).'}
                      </p>
                    </div>
                    <div>
                      <label htmlFor="cfg-graph-version" className={labelCls}>Versão da API (graphVersion)</label>
                      <input id="cfg-graph-version" className={inputCls} value={form.graphVersion}
                        onChange={(e) => setForm({ graphVersion: e.target.value })} placeholder="ex.: v21.0" />
                    </div>
                    <div>
                      <label htmlFor="cfg-token-expires" className={labelCls}>Validade do token de acesso</label>
                      <input id="cfg-token-expires" type="datetime-local" className={inputCls}
                        value={form.tokenExpiresAt}
                        onChange={(e) => setForm({ tokenExpiresAt: e.target.value })} />
                      <p className="mt-1 text-base font-semibold text-slate-700">
                        Preencha para o sistema avisar antes de o token expirar.
                      </p>
                    </div>
                  </div>

                  <h4 className="mt-6 text-lg font-extrabold text-slate-950">
                    Chaves secretas (nunca aparecem na tela depois de salvas)
                  </h4>
                  <div className="mt-3 grid gap-4 md:grid-cols-3">
                    <div>
                      <label htmlFor="cfg-app-secret" className={labelCls}>
                        Segredo do aplicativo (App Secret) {config.hasAppSecret ? '✅ salvo' : '❌ falta'}
                      </label>
                      <input id="cfg-app-secret" type="password" autoComplete="off" className={inputCls}
                        value={form.appSecret} placeholder={secretPlaceholder(config.hasAppSecret)}
                        onChange={(e) => setForm({ appSecret: e.target.value })} />
                    </div>
                    <div>
                      <label htmlFor="cfg-access-token" className={labelCls}>
                        Token de acesso {config.hasAccessToken ? '✅ salvo' : '❌ falta'}
                      </label>
                      <input id="cfg-access-token" type="password" autoComplete="off" className={inputCls}
                        value={form.accessToken} placeholder={secretPlaceholder(config.hasAccessToken)}
                        onChange={(e) => setForm({ accessToken: e.target.value })} />
                    </div>
                    <div>
                      <label htmlFor="cfg-verify-token" className={labelCls}>
                        Token de verificação do webhook {config.hasVerifyToken ? '✅ salvo' : '❌ falta'}
                      </label>
                      <input id="cfg-verify-token" type="password" autoComplete="off" className={inputCls}
                        value={form.verifyToken} placeholder={secretPlaceholder(config.hasVerifyToken)}
                        onChange={(e) => setForm({ verifyToken: e.target.value })} />
                      <p className="mt-1 text-base font-semibold text-slate-700">
                        Você inventa este token e cola o mesmo valor lá na Meta ao cadastrar o webhook.
                      </p>
                    </div>
                  </div>

                  <h4 className="mt-6 text-lg font-extrabold text-slate-950">Mensagens do bot</h4>
                  <div className="mt-3 space-y-4">
                    <div>
                      <label htmlFor="cfg-welcome" className={labelCls}>Boas-vindas (primeira mensagem)</label>
                      <textarea id="cfg-welcome" rows={3} className={inputCls} value={form.welcomeMessage}
                        onChange={(e) => setForm({ welcomeMessage: e.target.value })} />
                    </div>
                    <div>
                      <label htmlFor="cfg-handoff" className={labelCls}>
                        Transferência para humano (quando o cliente pede atendente)
                      </label>
                      <textarea id="cfg-handoff" rows={3} className={inputCls} value={form.handoffMessage}
                        onChange={(e) => setForm({ handoffMessage: e.target.value })} />
                    </div>
                    <div>
                      <label htmlFor="cfg-fallback" className={labelCls}>
                        Quando o bot não entende (fallback)
                      </label>
                      <textarea id="cfg-fallback" rows={3} className={inputCls} value={form.fallbackMessage}
                        onChange={(e) => setForm({ fallbackMessage: e.target.value })} />
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <div>
                      <label htmlFor="cfg-store-url" className={labelCls}>Link da loja (storeUrl)</label>
                      <input id="cfg-store-url" className={inputCls} value={form.storeUrl}
                        onChange={(e) => setForm({ storeUrl: e.target.value })}
                        placeholder="https://nextia.dev.br/loja" />
                    </div>
                    <div>
                      <label htmlFor="cfg-whatsapp-url" className={labelCls}>Link do WhatsApp (whatsappUrl)</label>
                      <input id="cfg-whatsapp-url" className={inputCls} value={form.whatsappUrl}
                        onChange={(e) => setForm({ whatsappUrl: e.target.value })}
                        placeholder="https://wa.me/55..." />
                    </div>
                    <div className="md:col-span-2">
                      <label htmlFor="cfg-test-ids" className={labelCls}>
                        IDs que podem receber teste (um por linha)
                      </label>
                      <textarea id="cfg-test-ids" rows={3} className={inputCls} value={form.testRecipientIds}
                        onChange={(e) => setForm({ testRecipientIds: e.target.value })}
                        placeholder={'Um ID por linha'} />
                      <p className="mt-1 text-base font-semibold text-slate-700">
                        Em modo teste, só estes IDs recebem de verdade (se o backend permitir); os
                        demais são simulados.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border-2 border-slate-400 bg-slate-50 p-4">
                    <p className="text-base font-extrabold text-slate-950">
                      URL do webhook do {CHANNEL_LABEL[channel]} (cole esta URL lá na Meta)
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input readOnly className={`${inputCls} flex-1`} value={config.webhookUrl}
                        aria-label={`URL do webhook do ${CHANNEL_LABEL[channel]}`}
                        onFocus={(e) => e.target.select()} />
                      <button
                        type="button"
                        className={btnSecondary}
                        onClick={() => {
                          void navigator.clipboard
                            ?.writeText(config.webhookUrl)
                            .then(() => {
                              setCopied(true);
                              window.setTimeout(() => setCopied(false), 2500);
                            })
                            .catch(() => setActionError('Não consegui copiar. Toque na URL, selecione e copie manualmente.'));
                        }}
                      >
                        <Copy className="h-6 w-6" /> {copied ? 'Copiada! ✅' : 'Copiar URL'}
                      </button>
                    </div>
                    <p className="mt-2 text-base font-semibold text-slate-800">
                      Último webhook recebido: {formatDateTime(config.lastWebhookAt)}
                    </p>
                  </div>

                  <button
                    type="button"
                    className={`${btnPrimary} mt-5`}
                    disabled={busy === `save-config-${channel}`}
                    onClick={() =>
                      void runAction(`save-config-${channel}`, async () => {
                        await api(`/config/${channel}`, {
                          method: 'PUT',
                          body: JSON.stringify(formToPayload(form)),
                        });
                        setForm({ appSecret: '', accessToken: '', verifyToken: '' });
                        return `Configuração do ${CHANNEL_LABEL[channel]} salva.`;
                      })
                    }
                  >
                    <Save className="h-6 w-6" /> Salvar configuração do {CHANNEL_LABEL[channel]}
                  </button>
                  <button
                    type="button"
                    className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-red-700 bg-white px-5 text-base font-extrabold text-red-800"
                    disabled={busy === `clear-secrets-${channel}`}
                    onClick={() =>
                      void runAction(`clear-secrets-${channel}`, async () => {
                        await api(`/config/${channel}`, {
                          method: 'PUT',
                          body: JSON.stringify({
                            clearSecrets: true, appId: '', externalAccountId: '', username: '',
                            testMode: true,
                          }),
                        });
                        setForm({ appSecret: '', accessToken: '', verifyToken: '' });
                        return `Segredos do ${CHANNEL_LABEL[channel]} apagados. Canal desconectado e em modo teste.`;
                      })
                    }
                  >
                    <Trash2 className="h-6 w-6" /> Apagar segredos salvos do {CHANNEL_LABEL[channel]}
                  </button>
                </div>

                {/* Enviar teste */}
                <div className="rounded-2xl border-2 border-amber-700 bg-amber-50 p-5">
                  <h3 className="flex items-center gap-2 text-xl font-extrabold text-amber-950">
                    <Send className="h-7 w-7" /> Enviar mensagem de teste no {CHANNEL_LABEL[channel]}
                  </h3>
                  <p className="mt-1 text-base font-semibold text-amber-950">
                    {config.testMode
                      ? '⚠️ O canal está em MODO TESTE: o envio é SIMULADO, nada chega de verdade (exceto IDs de teste, se liberados).'
                      : '🔴 O canal está em MODO REAL: esta mensagem SERÁ enviada de verdade para o ID informado.'}
                  </p>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div>
                      <label htmlFor="test-recipient" className={labelCls}>
                        ID de quem recebe (recipientId)
                      </label>
                      <input id="test-recipient" className={inputCls} value={testRecipientId}
                        onChange={(e) => setTestRecipientId(e.target.value)}
                        placeholder="ID do usuário no canal" />
                    </div>
                    <div>
                      <label htmlFor="test-text" className={labelCls}>Texto da mensagem</label>
                      <input id="test-text" className={inputCls} value={testText}
                        onChange={(e) => setTestText(e.target.value)} />
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`${btnPrimary} mt-4`}
                    disabled={busy === 'test-send' || !testRecipientId.trim() || !testText.trim()}
                    onClick={() =>
                      void runAction('test-send', async () => {
                        const result = await api<{ simulated: boolean; status: string }>('/test-send', {
                          method: 'POST',
                          body: JSON.stringify({
                            channel,
                            recipientId: testRecipientId.trim(),
                            text: testText.trim(),
                          }),
                        });
                        return result.simulated
                          ? `Teste SIMULADO no ${CHANNEL_LABEL[channel]} (modo teste): nada foi enviado de verdade. Status: ${result.status}.`
                          : `Mensagem de teste ENVIADA de verdade no ${CHANNEL_LABEL[channel]}. Status: ${result.status}.`;
                      })
                    }
                  >
                    <Send className="h-6 w-6" />
                    {config.testMode ? 'Enviar teste (simulado)' : 'Enviar teste (de verdade!)'}
                  </button>
                </div>
              </>
            );
          })()}

          {/* Eventos recentes */}
          <div className={cardCls}>
            <h3 className="text-xl font-extrabold text-slate-950">Eventos recentes (os dois canais)</h3>
            {overview.events.length === 0 ? (
              <p className="mt-2 text-lg font-semibold text-slate-800">Nenhum evento registrado ainda.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {overview.events.map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-3"
                  >
                    <ChannelBadge channel={event.channel} />
                    <span className="text-base font-bold text-slate-950">{event.eventType}</span>
                    <span className="text-base font-semibold text-slate-800">status: {event.status}</span>
                    <span className="text-base font-semibold text-slate-700">
                      {formatDateTime(event.createdAt)}
                    </span>
                    {event.error ? (
                      <span className="w-full break-words text-base font-bold text-red-800">
                        Erro: {event.error}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {/* ---------------- Aba: Como conectar ---------------- */}
      {tab === 'como-conectar' ? (
        <section className="space-y-5">
          <div className="rounded-2xl border-2 border-sky-700 bg-sky-50 p-5">
            <h3 className="flex items-center gap-2 text-xl font-extrabold text-sky-950">
              <Info className="h-7 w-7" /> Antes de começar — regras da Meta (valem para os dois canais)
            </h3>
            <ul className="mt-3 list-disc space-y-2 pl-6 text-lg font-semibold text-sky-950">
              <li>A API oficial da Meta é <strong>grátis</strong> para responder quem chamou você.</li>
              <li>
                O bot só responde <strong>quem chamou primeiro</strong>, dentro da{' '}
                <strong>janela de 24 horas</strong> depois da última mensagem do cliente.
              </li>
              <li>
                Comentário em publicação: dá para mandar <strong>1 resposta privada</strong> para a
                pessoa, em até <strong>7 dias</strong> do comentário.
              </li>
              <li>
                No Messenger, um <strong>humano</strong> pode responder fora da janela de 24h usando
                a tag de atendimento humano, em até <strong>7 dias</strong>.
              </li>
              <li>
                Não é ferramenta de marketing em massa: nada de mandar propaganda para quem não
                chamou (isso é pago e pode bloquear a conta).
              </li>
              <li>
                Comece sempre em <strong>MODO TESTE</strong> e só desligue quando estiver tudo
                conferido.
              </li>
            </ul>
          </div>

          <div className={cardCls}>
            <h3 className="flex items-center gap-2 text-2xl font-extrabold text-slate-950">
              <Camera className="h-8 w-8" /> Conectar o Instagram — passo a passo
            </h3>
            <ol className="mt-4 list-decimal space-y-3 pl-7 text-lg font-semibold text-slate-950">
              <li>
                Deixe a conta do Instagram como <strong>profissional</strong> (criador ou empresa):
                no app do Instagram, Configurações → Tipo de conta.
              </li>
              <li>
                Entre em <strong>developers.facebook.com</strong> com a conta da empresa e crie um{' '}
                <strong>aplicativo</strong> (tipo “Empresa”/“Business”).
              </li>
              <li>
                Dentro do aplicativo, adicione o produto <strong>Instagram</strong> (API do Instagram
                com login do Instagram ou ligada à Página do Facebook).
              </li>
              <li>
                Peça as permissões <strong>instagram_business_basic</strong> e{' '}
                <strong>instagram_business_manage_messages</strong> (e a de comentários, se for
                responder comentários).
              </li>
              <li>
                Na aba <strong>Configuração → Instagram</strong> aqui do Admin, invente um{' '}
                <strong>token de verificação do webhook</strong>, salve, e copie a{' '}
                <strong>URL do webhook do Instagram</strong>.
              </li>
              <li>
                Lá na Meta, cadastre o webhook com essa URL e o mesmo token de verificação, e assine
                os campos <strong>messages</strong> e <strong>comments</strong>.
              </li>
              <li>
                Gere o <strong>token de acesso de longa duração</strong> da conta do Instagram e cole
                na aba Configuração, junto com App ID, ID da conta, @usuário e a validade do token.
              </li>
              <li>
                Salve, confira se aparece <strong>“Conectado”</strong> no topo e teste em{' '}
                <strong>MODO TESTE</strong> (simulação e “Enviar teste”).
              </li>
              <li>
                Só quando estiver tudo certo, desligue o <strong>modo teste</strong> do Instagram
                para o bot responder de verdade.
              </li>
            </ol>
          </div>

          <div className={cardCls}>
            <h3 className="flex items-center gap-2 text-2xl font-extrabold text-slate-950">
              <MessageCircle className="h-8 w-8" /> Conectar o Messenger (Página do Facebook) — passo a passo
            </h3>
            <ol className="mt-4 list-decimal space-y-3 pl-7 text-lg font-semibold text-slate-950">
              <li>
                Tenha uma <strong>Página do Facebook</strong> da empresa (não é perfil pessoal) e
                seja administrador dela.
              </li>
              <li>
                No mesmo aplicativo em <strong>developers.facebook.com</strong> (ou crie um novo),
                adicione o produto <strong>Messenger</strong>.
              </li>
              <li>
                Peça as permissões <strong>pages_messaging</strong> e{' '}
                <strong>pages_manage_metadata</strong> para a Página.
              </li>
              <li>
                Na aba <strong>Configuração → Messenger</strong> aqui do Admin, invente um{' '}
                <strong>token de verificação do webhook</strong>, salve, e copie a{' '}
                <strong>URL do webhook do Messenger</strong> (é diferente da do Instagram).
              </li>
              <li>
                Lá na Meta, cadastre o webhook do Messenger com essa URL e o mesmo token, ligue o
                webhook à sua Página e assine os campos <strong>messages</strong>,{' '}
                <strong>messaging_postbacks</strong> (botões do menu) e <strong>feed</strong>{' '}
                (comentários nas publicações da Página).
              </li>
              <li>
                Gere o <strong>token de acesso da Página</strong> (Page Access Token, de longa
                duração) e cole na aba Configuração, junto com App ID, ID da Página, nome da Página
                e a validade do token. Servidor da API: <strong>Facebook</strong>.
              </li>
              <li>
                Salve, confira se aparece <strong>“Conectado”</strong> no topo e teste em{' '}
                <strong>MODO TESTE</strong>: simule uma mensagem, um comentário e os botões do menu
                (planos, testar, WhatsApp, humano).
              </li>
              <li>
                Só quando estiver tudo certo, desligue o <strong>modo teste</strong> do Messenger
                para responder de verdade. Lembre: fora da janela de 24h, só humano com tag, até 7
                dias.
              </li>
            </ol>
          </div>
        </section>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detalhe da conversa                                                 */
/* ------------------------------------------------------------------ */

type RunAction = (key: string, fn: () => Promise<string>) => Promise<void>;

function ConversationDetail({
  detail,
  quickReplies,
  replyText,
  setReplyText,
  busy,
  testMode,
  runAction,
}: {
  detail: IgConversationDetail;
  quickReplies: IgQuickReply[];
  replyText: string;
  setReplyText: (next: string) => void;
  busy: string | null;
  testMode: boolean;
  runAction: RunAction;
}) {
  const { conversation, messages } = detail;
  const name =
    conversation.displayName ||
    (conversation.username
      ? conversation.channel === 'instagram'
        ? `@${conversation.username.replace(/^@/, '')}`
        : conversation.username
      : conversation.externalUserId);
  const closed = conversation.status === 'closed';

  const senderLabel = (message: IgMessage): string => {
    if (message.senderType === 'customer') return name;
    if (message.senderType === 'bot') return '🤖 Bot';
    if (message.senderType === 'human') return '🧑 Você (humano)';
    return 'Sistema';
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-2xl font-extrabold text-slate-950">{name}</h3>
        <ChannelBadge channel={conversation.channel} />
        <StatusBadge status={conversation.status} />
        <WindowBadge conversation={conversation} />
        {testMode ? (
          <span className="rounded-full border-2 border-amber-800 bg-amber-300 px-3 py-1 text-base font-extrabold text-amber-950">
            ⚠️ MODO TESTE neste canal
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-base font-semibold text-slate-800">
        ID no canal: {conversation.externalUserId}
        {conversation.source ? ` · origem: ${conversation.source}` : ''}
        {conversation.intent ? ` · intenção: ${conversation.intent}` : ''}
        {conversation.leadId ? ' · virou lead ✅' : ''}
      </p>

      {!conversation.windowOpen && !closed ? (
        <div className="mt-3 rounded-2xl border-2 border-red-700 bg-red-50 p-4">
          <p className="flex items-start gap-2 text-lg font-bold text-red-950">
            <AlertTriangle className="mt-1 h-6 w-6 shrink-0" />
            {conversation.channel === 'messenger'
              ? 'A janela de 24 horas fechou. No Messenger, você (humano) ainda pode responder com a tag de atendimento humano por até 7 dias — o sistema tenta e avisa aqui se a Meta bloquear. O bot não responde fora da janela.'
              : 'A janela de 24 horas fechou: a Meta não deixa enviar mensagem agora. É preciso esperar o cliente chamar de novo.'}
          </p>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={busy === 'takeover' || closed || conversation.status === 'human'}
          onClick={() =>
            void runAction('takeover', async () => {
              await api(`/conversations/${conversation.id}/takeover`, {
                method: 'POST',
                body: JSON.stringify({}),
              });
              return 'Você assumiu o atendimento. O bot ficou pausado nesta conversa.';
            })
          }
        >
          <Hand className="h-6 w-6" /> Assumir atendimento (pausa o bot)
        </button>
        <button
          type="button"
          className={btnSecondary}
          disabled={busy === 'release' || closed || conversation.status === 'bot'}
          onClick={() =>
            void runAction('release', async () => {
              await api(`/conversations/${conversation.id}/release`, {
                method: 'POST',
                body: JSON.stringify({}),
              });
              return 'Conversa devolvida ao bot.';
            })
          }
        >
          <Undo2 className="h-6 w-6" /> Devolver ao bot
        </button>
        <button
          type="button"
          className={btnDanger}
          disabled={busy === 'close' || closed}
          onClick={() =>
            void runAction('close', async () => {
              await api(`/conversations/${conversation.id}/close`, {
                method: 'POST',
                body: JSON.stringify({}),
              });
              return 'Conversa encerrada.';
            })
          }
        >
          <X className="h-6 w-6" /> Encerrar conversa
        </button>
      </div>

      <div className="mt-5 max-h-[520px] space-y-3 overflow-y-auto rounded-2xl border border-slate-300 bg-slate-50 p-4">
        {messages.length === 0 ? (
          <p className="text-lg font-semibold text-slate-800">Nenhuma mensagem nesta conversa ainda.</p>
        ) : (
          messages.map((message) => {
            const mine = message.direction === 'out';
            return (
              <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl border-2 px-4 py-3 ${
                    mine
                      ? 'border-slate-950 bg-slate-950 text-white'
                      : 'border-slate-400 bg-white text-slate-950'
                  }`}
                >
                  <p className={`text-base font-extrabold ${mine ? 'text-white' : 'text-slate-950'}`}>
                    {senderLabel(message)}
                  </p>
                  <p className="whitespace-pre-wrap text-lg">{message.body}</p>
                  <p className={`mt-1 text-base font-semibold ${mine ? 'text-slate-200' : 'text-slate-700'}`}>
                    {formatDateTime(message.createdAt)} · {message.status}
                    {message.error ? ` · erro: ${message.error}` : ''}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {quickReplies.length > 0 ? (
        <div className="mt-4">
          <p className="text-base font-extrabold text-slate-950">
            Respostas rápidas (toque para colocar no campo):
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {quickReplies.map((qr) => (
              <button
                key={qr.id}
                type="button"
                className="min-h-12 rounded-xl border-2 border-slate-950 bg-white px-4 py-2 text-base font-bold text-slate-950 hover:bg-slate-100"
                onClick={() =>
                  setReplyText(replyText.trim() ? `${replyText.trim()}\n${qr.body}` : qr.body)
                }
              >
                {qr.title}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-4">
        <label htmlFor="manual-reply" className={labelCls}>
          Sua resposta manual {testMode ? '(modo teste: será simulada)' : ''}
        </label>
        <textarea
          id="manual-reply"
          rows={3}
          className={inputCls}
          placeholder="Escreva a resposta para o cliente…"
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          disabled={closed}
        />
        <button
          type="button"
          className={`${btnPrimary} mt-3`}
          disabled={busy === 'reply' || closed || !replyText.trim()}
          onClick={() =>
            void runAction('reply', async () => {
              const result = await api<{ message: IgMessage; simulated: boolean; blocked?: boolean }>(
                `/conversations/${conversation.id}/reply`,
                { method: 'POST', body: JSON.stringify({ text: replyText.trim() }) },
              );
              setReplyText('');
              if (result.blocked) {
                return 'A Meta BLOQUEOU o envio (janela de 24h fechada). A mensagem não foi entregue.';
              }
              return result.simulated
                ? 'Resposta registrada em MODO TESTE (simulada, não foi enviada de verdade).'
                : 'Resposta enviada para o cliente. ✅';
            })
          }
        >
          <Send className="h-6 w-6" /> {testMode ? 'Enviar resposta (simulada)' : 'Enviar resposta'}
        </button>
        {closed ? (
          <p className="mt-2 text-base font-bold text-slate-800">
            Conversa encerrada: não dá para responder. Se o cliente chamar de novo, abre uma nova.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Palavras-chave (regras)                                             */
/* ------------------------------------------------------------------ */

const MATCH_LABEL: Record<MatchType, string> = {
  contains: 'contém a palavra',
  exact: 'é exatamente a palavra',
  starts: 'começa com a palavra',
};

function RulesManager({
  rules,
  busy,
  runAction,
}: {
  rules: IgRule[];
  busy: string | null;
  runAction: RunAction;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [channel, setChannel] = useState<ChannelOrAll>('all');
  const [keyword, setKeyword] = useState('');
  const [matchType, setMatchType] = useState<MatchType>('contains');
  const [replyText, setReplyText] = useState('');
  const [priority, setPriority] = useState('0');
  const [active, setActive] = useState(true);

  const resetForm = () => {
    setEditingId(null);
    setChannel('all');
    setKeyword('');
    setMatchType('contains');
    setReplyText('');
    setPriority('0');
    setActive(true);
  };

  const startEdit = (rule: IgRule) => {
    setEditingId(rule.id);
    setChannel(rule.channel);
    setKeyword(rule.keyword);
    setMatchType(rule.matchType);
    setReplyText(rule.replyText);
    setPriority(String(rule.priority));
    setActive(rule.active);
  };

  const payload = () => ({
    channel,
    keyword: keyword.trim(),
    matchType,
    replyText: replyText.trim(),
    active,
    priority: Number.parseInt(priority, 10) || 0,
  });

  return (
    <div className={cardCls}>
      <h3 className="flex items-center gap-2 text-xl font-extrabold text-slate-950">
        <Zap className="h-7 w-7" /> Palavras-chave automáticas
      </h3>
      <p className="mt-1 text-lg font-semibold text-slate-800">
        Quando o cliente manda a palavra (no Direct, no Messenger ou num comentário), o bot responde
        sozinho com o texto cadastrado. Exemplo: comentou <strong>SITE</strong> → recebe a resposta
        privada com o link da loja. Escolha se a regra vale para o Instagram, para o Messenger ou
        para <strong>os dois</strong>.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="rule-channel" className={labelCls}>Vale para qual canal?</label>
          <ChannelOrAllSelect id="rule-channel" value={channel} onChange={setChannel} />
        </div>
        <div>
          <label htmlFor="rule-keyword" className={labelCls}>Palavra-chave</label>
          <input id="rule-keyword" className={inputCls} placeholder="ex.: SITE"
            value={keyword} onChange={(e) => setKeyword(e.target.value)} />
        </div>
        <div>
          <label htmlFor="rule-match" className={labelCls}>Como reconhecer</label>
          <select id="rule-match" className={inputCls} value={matchType}
            onChange={(e) => setMatchType(e.target.value as MatchType)}>
            <option value="contains">A mensagem contém a palavra</option>
            <option value="exact">A mensagem é exatamente a palavra</option>
            <option value="starts">A mensagem começa com a palavra</option>
          </select>
        </div>
        <div>
          <label htmlFor="rule-priority" className={labelCls}>
            Prioridade (maior número ganha quando duas regras batem)
          </label>
          <input id="rule-priority" type="number" className={inputCls} value={priority}
            onChange={(e) => setPriority(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="rule-reply" className={labelCls}>Resposta automática do bot</label>
          <textarea id="rule-reply" rows={3} className={inputCls}
            placeholder="ex.: Oi! Aqui está o link da nossa loja: https://nextia.dev.br/loja"
            value={replyText} onChange={(e) => setReplyText(e.target.value)} />
        </div>
      </div>

      <div className="mt-4">
        <BigToggle
          label="Regra ativa"
          description={active ? 'O bot usa esta palavra-chave.' : 'Desligada: o bot ignora esta palavra.'}
          checked={active}
          onChange={setActive}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={busy === 'rule-save' || !keyword.trim() || !replyText.trim()}
          onClick={() =>
            void runAction('rule-save', async () => {
              if (editingId) {
                await api(`/rules/${editingId}`, { method: 'PUT', body: JSON.stringify(payload()) });
                resetForm();
                return `Palavra-chave “${keyword.trim()}” atualizada (${CHANNEL_OR_ALL_LABEL[channel]}).`;
              }
              await api('/rules', { method: 'POST', body: JSON.stringify(payload()) });
              const saved = keyword.trim();
              resetForm();
              return `Palavra-chave “${saved}” criada (${CHANNEL_OR_ALL_LABEL[channel]}).`;
            })
          }
        >
          {editingId ? <Save className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
          {editingId ? 'Salvar alterações' : 'Adicionar palavra-chave'}
        </button>
        {editingId ? (
          <button type="button" className={btnSecondary} onClick={resetForm}>
            <X className="h-6 w-6" /> Cancelar edição
          </button>
        ) : null}
      </div>

      {rules.length === 0 ? (
        <p className="mt-5 text-lg font-semibold text-slate-800">Nenhuma palavra-chave cadastrada ainda.</p>
      ) : (
        <ul className="mt-5 space-y-3">
          {rules.map((rule) => (
            <li key={rule.id} className="rounded-2xl border-2 border-slate-300 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-extrabold text-slate-950">“{rule.keyword}”</span>
                <ChannelOrAllBadge channel={rule.channel} />
                <span className="rounded-full border-2 border-slate-500 bg-white px-3 py-1 text-base font-bold text-slate-900">
                  {MATCH_LABEL[rule.matchType]}
                </span>
                <span
                  className={`rounded-full border-2 px-3 py-1 text-base font-extrabold ${
                    rule.active
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                      : 'border-slate-500 bg-slate-200 text-slate-900'
                  }`}
                >
                  {rule.active ? '✅ Ativa' : 'Desligada'}
                </span>
                <span className="text-base font-bold text-slate-800">prioridade {rule.priority}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-lg text-slate-950">{rule.replyText}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnSecondary} onClick={() => startEdit(rule)}>
                  <Pencil className="h-6 w-6" /> Editar
                </button>
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={busy === `rule-toggle-${rule.id}`}
                  onClick={() =>
                    void runAction(`rule-toggle-${rule.id}`, async () => {
                      await api(`/rules/${rule.id}`, {
                        method: 'PUT',
                        body: JSON.stringify({
                          channel: rule.channel,
                          keyword: rule.keyword,
                          matchType: rule.matchType,
                          replyText: rule.replyText,
                          active: !rule.active,
                          priority: rule.priority,
                        }),
                      });
                      return rule.active
                        ? `Palavra-chave “${rule.keyword}” desligada.`
                        : `Palavra-chave “${rule.keyword}” ativada.`;
                    })
                  }
                >
                  {rule.active ? 'Desativar' : 'Ativar'}
                </button>
                <button
                  type="button"
                  className={btnDanger}
                  disabled={busy === `rule-delete-${rule.id}`}
                  onClick={() =>
                    void runAction(`rule-delete-${rule.id}`, async () => {
                      await api(`/rules/${rule.id}`, { method: 'DELETE' });
                      if (editingId === rule.id) resetForm();
                      return `Palavra-chave “${rule.keyword}” apagada.`;
                    })
                  }
                >
                  <Trash2 className="h-6 w-6" /> Apagar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Respostas rápidas                                                   */
/* ------------------------------------------------------------------ */

function QuickRepliesManager({
  quickReplies,
  busy,
  runAction,
}: {
  quickReplies: IgQuickReply[];
  busy: string | null;
  runAction: RunAction;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [channel, setChannel] = useState<ChannelOrAll>('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [active, setActive] = useState(true);

  const resetForm = () => {
    setEditingId(null);
    setChannel('all');
    setTitle('');
    setBody('');
    setActive(true);
  };

  const startEdit = (qr: IgQuickReply) => {
    setEditingId(qr.id);
    setChannel(qr.channel);
    setTitle(qr.title);
    setBody(qr.body);
    setActive(qr.active);
  };

  return (
    <div className={cardCls}>
      <h3 className="flex items-center gap-2 text-xl font-extrabold text-slate-950">
        <MessagesSquare className="h-7 w-7" /> Respostas rápidas (para você responder com 1 toque)
      </h3>
      <p className="mt-1 text-lg font-semibold text-slate-800">
        Textos prontos que aparecem como botões dentro da conversa. Escolha se cada resposta vale
        para o Instagram, para o Messenger ou para <strong>os dois</strong>.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="qr-channel" className={labelCls}>Vale para qual canal?</label>
          <ChannelOrAllSelect id="qr-channel" value={channel} onChange={setChannel} />
        </div>
        <div>
          <label htmlFor="qr-title" className={labelCls}>Nome do botão</label>
          <input id="qr-title" className={inputCls} placeholder="ex.: Preços e planos"
            value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="qr-body" className={labelCls}>Texto da resposta</label>
          <textarea id="qr-body" rows={3} className={inputCls}
            placeholder="ex.: Nossos planos começam em R$ 59/mês. Quer que eu te mande os detalhes?"
            value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
      </div>

      <div className="mt-4">
        <BigToggle
          label="Resposta rápida ativa"
          description={active ? 'Aparece como botão nas conversas.' : 'Escondida das conversas.'}
          checked={active}
          onChange={setActive}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={busy === 'qr-save' || !title.trim() || !body.trim()}
          onClick={() =>
            void runAction('qr-save', async () => {
              const payload = { channel, title: title.trim(), body: body.trim(), active };
              if (editingId) {
                await api(`/quick-replies/${editingId}`, {
                  method: 'PUT',
                  body: JSON.stringify(payload),
                });
                resetForm();
                return `Resposta rápida “${title.trim()}” atualizada (${CHANNEL_OR_ALL_LABEL[channel]}).`;
              }
              await api('/quick-replies', { method: 'POST', body: JSON.stringify(payload) });
              const saved = title.trim();
              resetForm();
              return `Resposta rápida “${saved}” criada (${CHANNEL_OR_ALL_LABEL[channel]}).`;
            })
          }
        >
          {editingId ? <Save className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
          {editingId ? 'Salvar alterações' : 'Adicionar resposta rápida'}
        </button>
        {editingId ? (
          <button type="button" className={btnSecondary} onClick={resetForm}>
            <X className="h-6 w-6" /> Cancelar edição
          </button>
        ) : null}
      </div>

      {quickReplies.length === 0 ? (
        <p className="mt-5 text-lg font-semibold text-slate-800">Nenhuma resposta rápida cadastrada ainda.</p>
      ) : (
        <ul className="mt-5 space-y-3">
          {quickReplies.map((qr) => (
            <li key={qr.id} className="rounded-2xl border-2 border-slate-300 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-extrabold text-slate-950">{qr.title}</span>
                <ChannelOrAllBadge channel={qr.channel} />
                <span
                  className={`rounded-full border-2 px-3 py-1 text-base font-extrabold ${
                    qr.active
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                      : 'border-slate-500 bg-slate-200 text-slate-900'
                  }`}
                >
                  {qr.active ? '✅ Ativa' : 'Desligada'}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-lg text-slate-950">{qr.body}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnSecondary} onClick={() => startEdit(qr)}>
                  <Pencil className="h-6 w-6" /> Editar
                </button>
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={busy === `qr-toggle-${qr.id}`}
                  onClick={() =>
                    void runAction(`qr-toggle-${qr.id}`, async () => {
                      await api(`/quick-replies/${qr.id}`, {
                        method: 'PUT',
                        body: JSON.stringify({
                          channel: qr.channel,
                          title: qr.title,
                          body: qr.body,
                          active: !qr.active,
                        }),
                      });
                      return qr.active
                        ? `Resposta rápida “${qr.title}” desligada.`
                        : `Resposta rápida “${qr.title}” ativada.`;
                    })
                  }
                >
                  {qr.active ? 'Desativar' : 'Ativar'}
                </button>
                <button
                  type="button"
                  className={btnDanger}
                  disabled={busy === `qr-delete-${qr.id}`}
                  onClick={() =>
                    void runAction(`qr-delete-${qr.id}`, async () => {
                      await api(`/quick-replies/${qr.id}`, { method: 'DELETE' });
                      if (editingId === qr.id) resetForm();
                      return `Resposta rápida “${qr.title}” apagada.`;
                    })
                  }
                >
                  <Trash2 className="h-6 w-6" /> Apagar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-5 flex items-start gap-2 text-base font-semibold text-slate-800">
        <Bot className="mt-0.5 h-6 w-6 shrink-0" />
        Dica: palavras-chave respondem sozinhas; respostas rápidas são para quando você assume a
        conversa.
      </p>
    </div>
  );
}
