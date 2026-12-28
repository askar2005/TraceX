import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || password.length < 6) {
      setError('Please enter a valid email and password (minimum 6 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate('/', { replace: true });
    } catch (err: any) {
      if (!err?.response) {
        setError(
          'Unable to reach the authentication server. Verify the backend is online and CORS is configured for this origin.'
        );
      } else {
        const status = err.response.status;
        const detail = err.response?.data?.detail;
        if (status === 401) {
          setError(detail || 'Invalid email or password.');
        } else if (status === 403) {
          setError(detail || 'Your account is disabled. Contact an administrator.');
        } else if (status === 503) {
          setError('Authentication database is temporarily unavailable. Please retry.');
        } else if (status >= 500) {
          setError('Unexpected server error during sign-in. Please try again.');
        } else {
          setError(detail || 'Authentication failed.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand & Abstract Network Panel */}
      <div className="hidden lg:flex lg:col-span-6 bg-sidebar border-r border-border p-12 flex-col justify-between relative overflow-hidden">
        <div className="flex items-center gap-3 z-10">
          <div className="w-9 h-9 rounded-lg bg-surface-elevated border border-border flex items-center justify-center">
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4 text-olive"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="6" cy="6" r="2.5" />
              <circle cx="18" cy="6" r="2.5" />
              <circle cx="12" cy="18" r="2.5" />
              <path d="M8.2 7.2L15.8 7.2M7.3 8.1L10.8 15.6M16.7 8.1L13.2 15.6" />
            </svg>
          </div>
          <div>
            <span className="font-semibold text-[16px] text-ink-primary block">TraceX</span>
            <span className="text-[10px] uppercase tracking-[0.16em] text-ink-muted">
              Financial Intelligence
            </span>
          </div>
        </div>

        {/* Minimal Abstract Transaction Network SVG */}
        <div className="my-auto py-8 z-10">
          <svg
            viewBox="0 0 440 240"
            className="w-full max-w-md mx-auto opacity-85"
            fill="none"
          >
            <path
              d="M50 160 C130 60, 210 180, 290 90 C340 40, 380 95, 400 70"
              stroke="#303630"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <path d="M50 160 L165 95 L290 90 L380 165" stroke="#77816B" strokeWidth="1.5" />
            <path d="M165 95 L230 185 L290 90" stroke="#61738B" strokeWidth="1.2" />
            <circle cx="50" cy="160" r="7" fill="#171A17" stroke="#A6B497" strokeWidth="2" />
            <circle cx="165" cy="95" r="9" fill="#171A17" stroke="#A6B497" strokeWidth="2" />
            <circle cx="290" cy="90" r="10" fill="#221616" stroke="#EF7777" strokeWidth="2" />
            <circle cx="230" cy="185" r="7" fill="#171A17" stroke="#61738B" strokeWidth="2" />
            <circle cx="380" cy="165" r="7" fill="#171A17" stroke="#77816B" strokeWidth="2" />
            <circle cx="400" cy="70" r="6" fill="#171A17" stroke="#91B59A" strokeWidth="2" />
          </svg>
          <h2 className="text-[24px] font-semibold text-ink-primary mt-6 leading-snug max-w-md">
            Trace complex fund flows with explainable graph intelligence.
          </h2>
          <p className="text-[13px] text-ink-secondary mt-2 max-w-md leading-relaxed">
            Detect multi-hop layering, circular transfers, rapid pass-throughs, and statistical
            anomalies backed by verifiable transaction evidence.
          </p>
        </div>

        <p className="text-[11px] text-ink-muted z-10">
          TraceX Enterprise Prototype · Synthetic Demonstration Environment
        </p>
      </div>

      {/* Right Login Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <h1 className="text-[24px] font-semibold text-ink-primary">Sign in to TraceX</h1>
            <p className="text-[13px] text-ink-secondary mt-1">
              Enter your investigator or administrator credentials.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-risk-critical/35 bg-surface-alert p-3 text-[12px] text-ink-primary flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-risk-critical shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-[12px] font-medium text-ink-secondary mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-2.5" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="investigator@tracex.local"
                  className="input-fintech w-full pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-[12px] font-medium text-ink-secondary mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-ink-muted absolute left-3 top-2.5" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="input-fintech w-full pl-9 pr-9"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 text-ink-muted hover:text-ink-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-olive w-full py-2.5">
              {submitting ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <p className="text-[11px] text-ink-muted pt-3 border-t border-border-subtle leading-relaxed">
            Provision initial accounts via <code className="text-ink-secondary">python scripts/seed.py</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
