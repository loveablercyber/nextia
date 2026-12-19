import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams, useSearchParams, Link } from 'react-router-dom';
import { 
  Zap, MessageCircle, Send, CheckCircle2, Clock, 
  ArrowLeft, AlertTriangle, User, ShieldAlert, Sparkles, ClipboardList, Star
} from 'lucide-react';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { hasPermission } from '../config/permissions';
import {
  SERVICE_ORDER_STATUS_CLASSES,
  SERVICE_ORDER_STATUS_LABELS,
  formatDateTime,
  formatMinutes,
} from '../lib/serviceOrder';

interface Ticket {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  subject: string;
  message: string;
  status: 'aberto' | 'respondido' | 'fechado';
  created_at: string;
  resolved_at?: string;
  user_id?: string;
}

interface Message {
  id: string;
  sender_role: 'client' | 'admin' | 'technician';
  message: string;
  created_at: string;
  sender_name: string;
}

interface SupportAiSuggestion {
  reply: string;
  category: string;
  priority: 'baixa' | 'normal' | 'alta' | 'urgente';
  summary: string;
  requires_human: boolean;
  confidence?: number;
}

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const token = searchParams.get('token');
  const { user } = useAuth();
  const canManageSupport = hasPermission(user, 'support.manage');
  const embeddedInClientPanel = location.pathname.startsWith('/painel/');

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState('');
  const [sending, setSending] = useState(false);
  const [generatingSuggestion, setGeneratingSuggestion] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<SupportAiSuggestion | null>(null);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [serviceOrder, setServiceOrder] = useState<any>(null);
  const [serviceOrderParts, setServiceOrderParts] = useState<any[]>([]);
  const [ticketReview, setTicketReview] = useState<any>(null);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSending, setReviewSending] = useState(false);
  const [reviewMessage, setReviewMessage] = useState('');

  const fetchTicket = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const url = `/api/support/get-ticket?id=${id}${token ? `&token=${token}` : ''}`;
      const response = await fetch(url, {
        credentials: 'include',
        cache: 'no-store'
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Erro ao carregar chamado');
      }

      const data = await response.json();
      setTicket(data.ticket);
      setMessages(data.messages);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Não foi possível carregar as informações do chamado.');
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    if (id) {
      fetchTicket();
    }
  }, [id, fetchTicket]);

  const isTicketOwner = Boolean(user && ticket && ticket.user_id === user.id);

  useEffect(() => {
    if (!id || !isTicketOwner) return;
    fetch(`/api/client/service-order?ticketId=${id}`, { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((data) => {
        if (!data) return;
        setServiceOrder(data.order || null);
        setServiceOrderParts(data.parts || []);
        setTicketReview(data.review || null);
      })
      .catch(() => undefined);
  }, [id, isTicketOwner]);

  const submitReview = async () => {
    if (!id || reviewRating < 1) return;
    setReviewSending(true);
    setReviewMessage('');
    try {
      const response = await fetch('/api/client/ticket-review', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: id, rating: reviewRating, comment: reviewComment }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Erro ao registrar avaliação');
      setTicketReview(data.review);
      setReviewMessage('Avaliação registrada. Obrigado!');
    } catch (err: any) {
      setReviewMessage(err.message || 'Não foi possível registrar a avaliação.');
    } finally {
      setReviewSending(false);
    }
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !id) return;

    setSending(true);
    setReplyError('');
    try {
      const response = await fetch('/api/support/reply-ticket', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: id,
          message: replyText,
          token: token || undefined
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Erro ao enviar resposta');
      }

      const data = await response.json();
      setMessages(prev => [...prev, data.message, ...(data.autoReply ? [data.autoReply] : [])]);
      setReplyText('');
      
      // Update ticket status locally to reflect changes
      if (ticket) {
        setTicket({ 
          ...ticket, 
          status: canManageSupport || data.autoReply ? 'respondido' : 'aberto'
        });
      }
    } catch (err: any) {
      console.error(err);
      setReplyError(err.message || 'Erro ao enviar mensagem. Tente novamente.');
    } finally {
      setSending(false);
    }
  };

  const generateAiSuggestion = async () => {
    if (!id || !canManageSupport) return;
    setGeneratingSuggestion(true);
    setAssistantError(null);
    try {
      const response = await fetch('/api/admin/support-ticket/ai-suggestion', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: id })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível gerar a sugestão da IA.');
      setAiSuggestion(data.suggestion);
      setReplyText(data.suggestion.reply);
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'Não foi possível gerar a sugestão da IA.');
    } finally {
      setGeneratingSuggestion(false);
    }
  };

  const getStatusBadge = (status: Ticket['status']) => {
    switch (status) {
      case 'aberto':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-blue-600 bg-blue-50 border border-blue-100 rounded-full">
            <Clock className="w-3.5 h-3.5" />
            Aberto
          </span>
        );
      case 'respondido':
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-green-600 bg-green-50 border border-green-100 rounded-full">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Respondido
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-gray-500 bg-gray-50 border border-gray-100 rounded-full">
            <ShieldAlert className="w-3.5 h-3.5" />
            Resolvido / Fechado
          </span>
        );
    }
  };

  if (loading) {
    return (
      <div className={`${embeddedInClientPanel ? 'min-h-64' : 'min-h-screen bg-[#FAFAFA]'} flex items-center justify-center`}>
        <div className="text-center space-y-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#5B4FE9] mx-auto" />
          <p className="text-sm text-gray-500 font-medium">Carregando detalhes do chamado...</p>
        </div>
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className={`${embeddedInClientPanel ? 'min-h-64' : 'min-h-screen bg-[#FAFAFA]'} flex items-center justify-center p-4`}>
        <div className="max-w-md w-full bg-white rounded-3xl border border-gray-100 p-8 shadow-sm text-center">
          <div className="w-16 h-16 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-black text-gray-900 mb-2">Acesso Negado ou Erro</h2>
          <p className="text-gray-500 text-sm mb-6">
            {error || 'Não foi possível carregar as informações deste chamado de suporte.'}
          </p>
          <div className="flex flex-col gap-3">
            <Link to="/">
              <Button variant="primary" fullWidth>Ir para a página inicial</Button>
            </Link>
            {user ? (
              <Link to="/painel">
                <Button variant="secondary" fullWidth>Ir para o Painel do Cliente</Button>
              </Link>
            ) : (
              <Link to="/login">
                <Button variant="outline" fullWidth>Fazer Login</Button>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Pre-fill parameters for guest registration
  const registrationParams = new URLSearchParams({
    email: ticket.email,
    name: ticket.name,
    company: ticket.company || ''
  }).toString();

  const isGuest = !user;

  return (
    <div className={embeddedInClientPanel ? 'pb-6' : 'min-h-screen bg-[#FAFAFA] pb-12 pt-24'}>
      <div className={embeddedInClientPanel ? 'mx-auto max-w-7xl' : 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'}>
        
        {/* Guest conversion banner */}
        {isGuest && (
          <div className="mb-6 p-4 sm:p-5 bg-gradient-to-r from-[#5B4FE9]/10 to-[#7c3aed]/10 border border-[#5B4FE9]/20 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#5B4FE9] to-[#7c3aed] flex items-center justify-center text-white flex-shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <div className="text-center sm:text-left">
                <h4 className="text-sm font-bold text-gray-900">Acompanhando como visitante</h4>
                <p className="text-xs text-gray-500">
                  Crie sua conta para centralizar seus chamados, projetos e faturas em um só lugar.
                </p>
              </div>
            </div>
            <Link to={`/cadastro?${registrationParams}`} className="w-full sm:w-auto">
              <Button variant="gradient" size="sm" className="shadow-sm">
                Criar minha conta grátis
              </Button>
            </Link>
          </div>
        )}

        {/* Back navigation */}
        <div className="mb-6">
          <Link
            to={canManageSupport ? '/admin/suporte' : user ? '/painel/suporte' : '/'}
            className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar para a página anterior
          </Link>
        </div>

        {/* Ticket Title & Status Header */}
        <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-gray-900">{ticket.subject}</h1>
              {getStatusBadge(ticket.status)}
            </div>
            <p className="text-xs text-gray-400">
              Chamado #{ticket.id} • Aberto em {new Date(ticket.created_at).toLocaleString('pt-BR')}
            </p>
          </div>
        </div>

        {/* Grid layout */}
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left / Center — Message Chat Area */}
          <div className="lg:col-span-2 flex flex-col space-y-4">
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm flex-1 flex flex-col min-h-[400px]">
              <h3 className="font-bold text-gray-900 text-sm mb-6 border-b border-gray-100 pb-3 flex items-center gap-2">
                <MessageCircle className="w-4.5 h-4.5 text-[#5B4FE9]" />
                Histórico de mensagens
              </h3>

              {/* Chat flow list */}
              <div className="space-y-6 flex-1 overflow-y-auto max-h-[500px] mb-6 pr-2">
                {messages.map((msg) => {
                  const isSupport = msg.sender_role === 'admin' || msg.sender_role === 'technician';
                  return (
                    <div
                      key={msg.id}
                      className={`flex gap-3 max-w-[85%] ${
                        isSupport ? 'mr-auto' : 'ml-auto flex-row-reverse'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold ${
                          isSupport
                            ? 'bg-pink-100 text-pink-600' 
                            : 'bg-indigo-100 text-indigo-600'
                        }`}
                      >
                        {isSupport ? 'NX' : <User className="w-3.5 h-3.5" />}
                      </div>
                      <div className="space-y-1">
                        <div className={`flex items-center gap-2 text-[10px] text-gray-400 ${
                          isSupport ? '' : 'justify-end'
                        }`}>
                          <span className="font-semibold text-gray-600">{msg.sender_name}</span>
                          <span>•</span>
                          <span>{new Date(msg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <div
                          className={`p-4 rounded-2xl text-sm leading-relaxed ${
                            isSupport
                              ? 'bg-gray-100 text-gray-800 rounded-tl-none'
                              : 'bg-gradient-to-br from-[#5B4FE9] to-[#7c3aed] text-white rounded-tr-none'
                          }`}
                        >
                          {msg.message}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply form */}
              {ticket.status !== 'fechado' && (canManageSupport || Boolean(token) || user?.id === ticket.user_id) ? (
                <form onSubmit={handleReplySubmit} className="border-t border-gray-100 pt-4 space-y-3">
                  {canManageSupport && (
                    <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="flex items-center gap-2 text-sm font-bold text-violet-950">
                            <Sparkles className="h-4 w-4" /> Assistente de suporte
                          </p>
                          <p className="mt-1 text-xs text-violet-700">Gera um rascunho com base no chamado. Revise antes de enviar.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void generateAiSuggestion()}
                          disabled={generatingSuggestion}
                          className="min-h-10 rounded-xl bg-violet-700 px-4 text-xs font-bold text-white transition hover:bg-violet-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {generatingSuggestion ? 'Analisando…' : 'Sugerir resposta com IA'}
                        </button>
                      </div>
                      {aiSuggestion && (
                        <div className="mt-3 grid gap-2 text-xs text-violet-900 sm:grid-cols-3">
                          <span><b>Categoria:</b> {aiSuggestion.category}</span>
                          <span><b>Prioridade:</b> {aiSuggestion.priority}</span>
                          <span><b>Revisão humana:</b> {aiSuggestion.requires_human ? 'obrigatória' : 'recomendada'}</span>
                          <p className="sm:col-span-3"><b>Resumo:</b> {aiSuggestion.summary}</p>
                        </div>
                      )}
                      {assistantError && <p role="alert" className="mt-3 text-xs font-semibold text-red-700">{assistantError}</p>}
                    </div>
                  )}
                  {replyError && <p role="alert" className="text-xs font-semibold text-red-700">{replyError}</p>}
                  <div className="flex items-end gap-3">
                    <textarea
                      required
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Digite sua resposta..."
                      disabled={sending}
                      rows={3}
                      className="min-h-20 flex-1 resize-y rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#5B4FE9] disabled:opacity-50"
                    />
                    <Button type="submit" variant="gradient" disabled={sending} loading={sending}>
                      <Send className="w-4 h-4" />
                      <span className="hidden sm:inline">Responder</span>
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="border-t border-gray-100 pt-4 text-center py-4 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                  <p className="text-sm text-gray-500 font-semibold">
                    {ticket.status === 'fechado' ? 'Este chamado foi finalizado e marcado como resolvido.' : 'Você possui acesso somente para consulta deste chamado.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right sidebar — Ticket Info Cards */}
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
              <h3 className="font-bold text-gray-900 text-sm mb-4 border-b border-gray-100 pb-3">
                Informações do Solicitante
              </h3>
              <div className="space-y-3.5 text-xs">
                <div>
                  <span className="text-gray-400 block mb-1">Nome</span>
                  <span className="font-semibold text-gray-950 block">{ticket.name}</span>
                </div>
                <div>
                  <span className="text-gray-400 block mb-1">E-mail</span>
                  <span className="font-semibold text-gray-950 block break-all">{ticket.email}</span>
                </div>
                {ticket.phone && (
                  <div>
                    <span className="text-gray-400 block mb-1">WhatsApp / Celular</span>
                    <span className="font-semibold text-gray-950 block">{ticket.phone}</span>
                  </div>
                )}
                {ticket.company && (
                  <div>
                    <span className="text-gray-400 block mb-1">Negócio / Empresa</span>
                    <span className="font-semibold text-gray-950 block">{ticket.company}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
              <h3 className="font-bold text-gray-900 text-sm mb-4 border-b border-gray-100 pb-3">
                Status do Chamado
              </h3>
              <div className="space-y-3.5 text-xs">
                <div>
                  <span className="text-gray-400 block mb-1">Status Atual</span>
                  <span className="block mt-1 font-semibold">{ticket.status.toUpperCase()}</span>
                </div>
                <div>
                  <span className="text-gray-400 block mb-1">Data de Criação</span>
                  <span className="font-medium text-gray-700 block">
                    {new Date(ticket.created_at).toLocaleDateString('pt-BR')} às {new Date(ticket.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                {ticket.resolved_at && (
                  <div>
                    <span className="text-green-600 block mb-0.5 font-bold">Resolvido em</span>
                    <span className="font-semibold text-green-700 block">
                      {new Date(ticket.resolved_at).toLocaleDateString('pt-BR')} às {new Date(ticket.resolved_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {isTicketOwner && serviceOrder && (
              <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
                <h3 className="font-bold text-gray-900 text-sm mb-4 border-b border-gray-100 pb-3 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-[#5B4FE9]" />
                  Ordem de serviço {serviceOrder.label}
                </h3>
                <div className="space-y-3.5 text-xs">
                  <div>
                    <span className="text-gray-400 block mb-1">Situação</span>
                    <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${SERVICE_ORDER_STATUS_CLASSES[serviceOrder.status] || 'bg-slate-100 text-slate-700'}`}>
                      {SERVICE_ORDER_STATUS_LABELS[serviceOrder.status] || serviceOrder.status}
                    </span>
                    {serviceOrder.timer_running && (
                      <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-800">atendimento em andamento</span>
                    )}
                  </div>
                  {serviceOrder.technician_name && (
                    <div>
                      <span className="text-gray-400 block mb-1">Técnico responsável</span>
                      <span className="font-semibold text-gray-950 block">{serviceOrder.technician_name}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-gray-400 block mb-1">Tempo de atendimento</span>
                    <span className="font-semibold text-gray-950 block">{formatMinutes(serviceOrder.total_minutes)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block mb-1">Aberta em</span>
                    <span className="font-medium text-gray-700 block">{formatDateTime(serviceOrder.opened_at)}</span>
                  </div>
                  {serviceOrder.finished_at && (
                    <div>
                      <span className="text-gray-400 block mb-1">Concluída em</span>
                      <span className="font-medium text-gray-700 block">{formatDateTime(serviceOrder.finished_at)}</span>
                    </div>
                  )}
                  {serviceOrder.diagnosis && (
                    <div>
                      <span className="text-gray-400 block mb-1">Diagnóstico</span>
                      <span className="font-medium text-gray-700 block whitespace-pre-wrap">{serviceOrder.diagnosis}</span>
                    </div>
                  )}
                  {serviceOrder.solution && (
                    <div>
                      <span className="text-gray-400 block mb-1">Solução realizada</span>
                      <span className="font-medium text-gray-700 block whitespace-pre-wrap">{serviceOrder.solution}</span>
                    </div>
                  )}
                  {serviceOrder.materials && (
                    <div>
                      <span className="text-gray-400 block mb-1">Materiais utilizados</span>
                      <span className="font-medium text-gray-700 block whitespace-pre-wrap">{serviceOrder.materials}</span>
                    </div>
                  )}
                  {serviceOrderParts.length > 0 && (
                    <div>
                      <span className="text-gray-400 block mb-1">Peças e materiais</span>
                      <ul className="space-y-1">
                        {serviceOrderParts.map((part: any) => (
                          <li key={part.id} className="font-medium text-gray-700">
                            {part.name} × {part.quantity} — {(Number(part.estimated_price_cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {ticket.status === 'fechado' && (
                  <div className="mt-5 border-t border-gray-100 pt-4">
                    <p className="text-sm font-bold text-gray-900">Avalie o atendimento</p>
                    {ticketReview ? (
                      <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-amber-700">
                        <Star className="w-4 h-4" /> Sua avaliação: {ticketReview.rating}/5
                        {ticketReview.comment ? ` — ${ticketReview.comment}` : ''}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        <div className="flex gap-1" role="radiogroup" aria-label="Nota de 1 a 5">
                          {[1, 2, 3, 4, 5].map((value) => (
                            <button
                              key={value}
                              type="button"
                              role="radio"
                              aria-checked={reviewRating === value}
                              aria-label={`${value} estrela${value > 1 ? 's' : ''}`}
                              onClick={() => setReviewRating(value)}
                              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-gray-200"
                            >
                              <Star className={`w-5 h-5 ${value <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} />
                            </button>
                          ))}
                        </div>
                        <textarea
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                          rows={2}
                          placeholder="Conte como foi o atendimento (opcional)"
                          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 placeholder-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#5B4FE9]"
                        />
                        <Button type="button" variant="gradient" fullWidth disabled={reviewSending || reviewRating < 1} loading={reviewSending} onClick={submitReview}>
                          Enviar avaliação
                        </Button>
                      </div>
                    )}
                    {reviewMessage && <p className="mt-2 text-xs font-semibold text-gray-600">{reviewMessage}</p>}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
