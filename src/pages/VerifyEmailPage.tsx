import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Zap, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import Button from '../components/ui/Button';

export default function VerifyEmailPage() {
  const location = useLocation();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Confirmando seu e-mail...');

  useEffect(() => {
    document.title = 'Confirmar e-mail — Nextia';
    const token = new URLSearchParams(location.search).get('token');
    if (!token) {
      setStatus('error');
      setMessage('Link de verificação inválido. Solicite um novo link no seu perfil.');
      return;
    }
    fetch('/api/auth/verify-email', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Não foi possível confirmar o e-mail.');
        setStatus('success');
        setMessage(data.message || 'E-mail confirmado com sucesso!');
      })
      .catch((err: any) => {
        setStatus('error');
        setMessage(err.message || 'Não foi possível confirmar o e-mail.');
      });
  }, [location.search]);

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center px-4 py-12">
      <div className="max-w-sm w-full">
        <Link to="/" className="flex items-center gap-2 mb-10 justify-center">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#5B4FE9] to-[#7c3aed] flex items-center justify-center">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <span className="text-2xl font-black text-gray-900">Nextia</span>
        </Link>

        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 text-center">
          {status === 'loading' && <Loader2 className="w-10 h-10 text-[#5B4FE9] mx-auto mb-4 animate-spin" />}
          {status === 'success' && <CheckCircle className="w-10 h-10 text-green-600 mx-auto mb-4" />}
          {status === 'error' && <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-4" />}
          <h1 className="text-2xl font-black text-gray-900 mb-2">
            {status === 'success' ? 'E-mail confirmado' : status === 'error' ? 'Não foi possível confirmar' : 'Confirmando e-mail'}
          </h1>
          <p className="text-gray-500 mb-6">{message}</p>
          {status !== 'loading' && (
            <Link to="/painel">
              <Button variant="gradient" size="lg" fullWidth>
                Ir para o meu painel
              </Button>
            </Link>
          )}
          {status === 'error' && (
            <p className="text-sm text-gray-500 mt-4">
              Entre na sua conta e solicite um novo link em <strong>Meu Perfil</strong>.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
