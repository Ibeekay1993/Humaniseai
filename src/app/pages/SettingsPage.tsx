import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Cpu, Loader2, ShieldCheck, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, Input } from '@/components/ui/input';
import { FloatingSelect } from '@/components/ui/floating-select';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/features/authentication/AuthContext';
import {
  fetchProviderConfig,
  fetchUserPreferences,
  saveProviderConfig,
  testProviderConnection,
  updateUserPreferences,
} from '@/lib/api/client';
import {
  LANGUAGE_OPTIONS,
  REWRITE_LEVEL_OPTIONS,
  TONE_OPTIONS_META,
  WRITING_LEVEL_OPTIONS,
} from '@/lib/constants';
import type { LanguageCode, RewriteLevel, ToneOption, UserPreferences, WritingLevel } from '@/types';

const AI_PROVIDER_OPTIONS = [
  { value: 'groq', label: 'Groq API (openai/gpt-oss-120b)' },
  { value: 'modal', label: 'Modal.com Gateway (Groq proxy / vLLM)' },
  { value: 'openai', label: 'OpenAI (gpt-4.1-mini)' },
  { value: 'anthropic', label: 'Anthropic (Claude)' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'compatible', label: 'Custom OpenAI-Compatible (Ollama / etc.)' },
] as const;

export function SettingsPage() {
  const { user, isConfigured } = useAuth();
  const [searchParams] = useSearchParams();
  const isAdminMode = searchParams.get('admin') === '1';
  const queryClient = useQueryClient();

  const { data: localConfig } = useQuery({
    queryKey: ['provider-config'],
    queryFn: fetchProviderConfig,
    enabled: isAdminMode,
    retry: false,
  });

  const [aiProvider, setAiProvider] = useState('groq');
  const [aiModel, setAiModel] = useState('');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiApiKey, setAiApiKey] = useState('');
  const [modalBaseUrl, setModalBaseUrl] = useState('');
  const [modalToken, setModalToken] = useState('');
  const [gptzeroApiKey, setGptzeroApiKey] = useState('');
  const [originalityApiKey, setOriginalityApiKey] = useState('');
  const [copyleaksToken, setCopyleaksToken] = useState('');

  const [savingProviders, setSavingProviders] = useState(false);
  const [testing, setTesting] = useState(false);
  const [providerMsg, setProviderMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!localConfig) return;
    setAiProvider(localConfig.aiProvider || 'groq');
    setAiModel(localConfig.aiModel || '');
    setAiBaseUrl(localConfig.aiBaseUrl || '');
    setModalBaseUrl(localConfig.modalBaseUrl || '');
  }, [localConfig]);

  const handleSaveProviders = async () => {
    setProviderMsg(null);
    setSavingProviders(true);
    try {
      const payload: Record<string, string> = {
        aiProvider,
        aiModel,
        aiBaseUrl,
        modalBaseUrl,
      };
      // Only send secret inputs if user typed a new value
      if (aiApiKey.trim()) payload.aiApiKey = aiApiKey.trim();
      if (modalToken.trim()) payload.modalToken = modalToken.trim();
      if (gptzeroApiKey.trim()) payload.gptzeroApiKey = gptzeroApiKey.trim();
      if (originalityApiKey.trim()) payload.originalityApiKey = originalityApiKey.trim();
      if (copyleaksToken.trim()) payload.copyleaksToken = copyleaksToken.trim();

      const res = await saveProviderConfig(payload);
      setAiApiKey('');
      setModalToken('');
      setGptzeroApiKey('');
      setOriginalityApiKey('');
      setCopyleaksToken('');
      setProviderMsg({ ok: true, text: res.message });
      queryClient.invalidateQueries({ queryKey: ['provider-config'] });
      queryClient.invalidateQueries({ queryKey: ['local-health'] });
    } catch (err) {
      setProviderMsg({ ok: false, text: err instanceof Error ? err.message : 'Failed to save provider settings.' });
    } finally {
      setSavingProviders(false);
    }
  };

  const handleTestConnection = async () => {
    setProviderMsg(null);
    setTesting(true);
    try {
      const res = await testProviderConnection();
      setProviderMsg({ ok: res.ok, text: res.message });
    } catch (err) {
      setProviderMsg({ ok: false, text: err instanceof Error ? err.message : 'Connection test failed.' });
    } finally {
      setTesting(false);
    }
  };

  // Optional Supabase user preferences
  const { data: prefs } = useQuery({
    queryKey: ['prefs', user?.id],
    queryFn: () => fetchUserPreferences(user!.id),
    enabled: Boolean(isConfigured && user),
  });
  const [draft, setDraft] = useState<UserPreferences>({
    default_rewrite_level: 'balanced',
    default_writing_level: 'default',
    default_tone: 'natural',
    default_language: 'en',
    custom_style_enabled: false,
    custom_style_sample: '',
    auto_save_history: false,
    retention_days: 90,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedPrefs, setSavedPrefs] = useState(false);

  useEffect(() => {
    if (prefs) setDraft(prefs);
  }, [prefs]);

  const handleSavePrefs = async () => {
    if (!user) return;
    setSavingPrefs(true);
    setSavedPrefs(false);
    try {
      await updateUserPreferences(user.id, draft);
      setSavedPrefs(true);
      setTimeout(() => setSavedPrefs(false), 2000);
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isAdminMode
            ? 'Administrator engine configuration (hidden from regular users).'
            : 'Personalize your default writing experience. Model routing is handled automatically.'}
        </p>
      </div>

      {!isAdminMode && (
        <Card className="space-y-4 p-6">
          <h2 className="text-base font-bold">Automatic Engine Routing</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Humanize Workspace automatically selects the optimal rewriting and document-review engine for each task —
            balancing speed on long documents, formal accuracy on academic writing, and strict preservation of citations
            and numeric values. No manual model setup is needed.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Badge variant="success">Auto-routing enabled</Badge>
            <Badge variant="soft">Zero word cap</Badge>
            <Badge variant="outline">Citation &amp; figure guard active</Badge>
          </div>
        </Card>
      )}

      {/* Admin-only Provider & Detector Key Configuration (?admin=1) */}
      {isAdminMode && (
      <>
      <Card className="space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-primary" />
            <h2 className="text-lg font-bold">AI Rewriting Provider (Humanizer &amp; Paraphraser)</h2>
          </div>
          <Badge variant={localConfig?.hasAiApiKey || (aiProvider === 'modal' && localConfig?.modalBaseUrl) ? 'success' : 'outline'}>
            {localConfig?.hasAiApiKey || (aiProvider === 'modal' && localConfig?.modalBaseUrl) ? 'Configured' : 'Not configured'}
          </Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FloatingSelect
            label="AI Provider"
            value={aiProvider}
            options={AI_PROVIDER_OPTIONS}
            onChange={(v) => setAiProvider(v)}
            className="w-full"
          />
          <div className="space-y-1.5">
            <label htmlFor="ai-model" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Model ID (click a preset or type custom)
            </label>
            <Input
              id="ai-model"
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              placeholder={aiProvider === 'groq' || aiProvider === 'modal' ? 'openai/gpt-oss-120b' : 'gpt-4.1-mini'}
            />
            {(aiProvider === 'groq' || aiProvider === 'modal') && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' },
                  { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B (fast)' },
                  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAiModel(preset.id)}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      aiModel === preset.id
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200'
                        : 'border-border text-muted-foreground hover:border-emerald-300 hover:text-foreground'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {aiProvider === 'modal' ? (
          <div className="grid gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 sm:grid-cols-2 dark:border-emerald-800 dark:bg-emerald-950/30">
            <div className="space-y-1.5 sm:col-span-2">
              <p className="text-xs font-semibold text-foreground">
                Modal.com Gateway (e.g. Groq proxied via <code className="font-mono">modal_app.py</code>)
              </p>
              <p className="text-[11px] text-muted-foreground">
                Deploy <code className="font-mono">modal_app.py</code> from the project root with your Modal secret <code className="font-mono">GROQ_API_KEY</code>, then paste its deployed URL below.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="modal-url" className="text-[11px] font-semibold">Modal Endpoint URL</label>
              <Input
                id="modal-url"
                value={modalBaseUrl}
                onChange={(e) => setModalBaseUrl(e.target.value)}
                placeholder="https://you--humanize-workspace-api-fastapi-app.modal.run"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="modal-token" className="text-[11px] font-semibold">
                Modal Gateway Token {localConfig?.hasModalToken && '(saved)'}
              </label>
              <Input
                id="modal-token"
                type="password"
                value={modalToken}
                onChange={(e) => setModalToken(e.target.value)}
                placeholder={localConfig?.hasModalToken ? '•••••••• (leave blank to keep)' : 'Optional PROXY_TOKEN'}
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ai-key" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                API Key {localConfig?.hasAiApiKey && '(saved)'}
              </label>
              <Input
                id="ai-key"
                type="password"
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder={localConfig?.hasAiApiKey ? '•••••••• (leave blank to keep)' : aiProvider === 'groq' ? 'gsk_...' : 'Enter API key'}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ai-base" className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Base URL (optional)
              </label>
              <Input
                id="ai-base"
                value={aiBaseUrl}
                onChange={(e) => setAiBaseUrl(e.target.value)}
                placeholder={aiProvider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1'}
              />
            </div>
          </div>
        )}
      </Card>

      {/* AI Detector Provider Keys */}
      <Card className="space-y-5 p-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-bold">AI Detector Providers (Optional)</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Each detector is reported separately with its own confidence and model version. Leaving these blank keeps local
          readability, citation, proofreading, and style diagnostics active while showing &ldquo;Provider not configured&rdquo; on external cards.
        </p>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="gz-key" className="text-xs font-semibold">GPTZero API Key</label>
              {localConfig?.hasGptzeroKey && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
            </div>
            <Input
              id="gz-key"
              type="password"
              value={gptzeroApiKey}
              onChange={(e) => setGptzeroApiKey(e.target.value)}
              placeholder={localConfig?.hasGptzeroKey ? '••••••••' : 'Optional'}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="orig-key" className="text-xs font-semibold">Originality.ai Key</label>
              {localConfig?.hasOriginalityKey && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
            </div>
            <Input
              id="orig-key"
              type="password"
              value={originalityApiKey}
              onChange={(e) => setOriginalityApiKey(e.target.value)}
              placeholder={localConfig?.hasOriginalityKey ? '••••••••' : 'Optional'}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="cl-key" className="text-xs font-semibold">Copyleaks Token</label>
              {localConfig?.hasCopyleaksToken && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
            </div>
            <Input
              id="cl-key"
              type="password"
              value={copyleaksToken}
              onChange={(e) => setCopyleaksToken(e.target.value)}
              placeholder={localConfig?.hasCopyleaksToken ? '••••••••' : 'Optional'}
            />
          </div>
        </div>

        {providerMsg && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
              providerMsg.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            {providerMsg.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <Button type="button" variant="outline" size="sm" onClick={handleTestConnection} disabled={testing}>
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
            Test AI Connection
          </Button>
          <Button type="button" variant="brand" size="sm" onClick={handleSaveProviders} disabled={savingProviders}>
            {savingProviders ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Save Provider Settings
          </Button>
        </div>
      </Card>
      </>
      )}

      {/* Supabase Account Preferences (when signed in) */}
      {isConfigured && user && (
        <Card className="space-y-6 p-6">
          <h2 className="text-lg font-bold">Account Writing Defaults</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <FloatingSelect<RewriteLevel>
              label="Default rewrite level"
              value={draft.default_rewrite_level}
              options={REWRITE_LEVEL_OPTIONS}
              onChange={(v) => setDraft((d) => ({ ...d, default_rewrite_level: v }))}
            />
            <FloatingSelect<WritingLevel>
              label="Default writing level"
              value={draft.default_writing_level}
              options={WRITING_LEVEL_OPTIONS}
              onChange={(v) => setDraft((d) => ({ ...d, default_writing_level: v }))}
            />
            <FloatingSelect<ToneOption>
              label="Default tone"
              value={draft.default_tone}
              options={TONE_OPTIONS_META}
              onChange={(v) => setDraft((d) => ({ ...d, default_tone: v }))}
            />
            <FloatingSelect<LanguageCode>
              label="Default language"
              value={draft.default_language}
              options={LANGUAGE_OPTIONS.map((l) => ({ value: l.value, label: l.label }))}
              onChange={(v) => setDraft((d) => ({ ...d, default_language: v }))}
            />
          </div>
          <div className="flex items-center justify-between border-t pt-4">
            <span className="text-xs font-medium">Auto-save writing history</span>
            <Switch
              checked={draft.auto_save_history}
              onCheckedChange={(checked) => setDraft((d) => ({ ...d, auto_save_history: checked }))}
            />
          </div>
          <div className="flex items-center justify-between border-t pt-4">
            <Link to="/reset-password" className="text-xs font-medium text-primary hover:underline">
              Send password reset email
            </Link>
            <Button variant="brand" size="sm" onClick={handleSavePrefs} disabled={savingPrefs}>
              {savingPrefs ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : savedPrefs ? <Check className="h-3.5 w-3.5" /> : null}
              {savedPrefs ? 'Saved' : 'Save preferences'}
            </Button>
          </div>
        </Card>
      )}
    </section>
  );
}
