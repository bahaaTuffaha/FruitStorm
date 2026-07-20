import { useState } from 'react';
import type { LLMConfig } from '../types';
import { DEFAULT_LLM_CONFIG } from '../types';
import { Modal } from './Modal';
import { testLLMConnection } from '../services/llm';

interface LLMSettingsProps {
  open: boolean;
  onClose: () => void;
  config: LLMConfig;
  onSave: (config: LLMConfig) => void;
}

const PRESETS = [
  { label: 'Ollama (local)', baseURL: 'http://localhost:11434/v1', model: 'llama3.2', apiKey: '' },
  { label: 'LM Studio', baseURL: 'http://localhost:1234/v1', model: 'local-model', apiKey: '' },
  { label: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '' },
  { label: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', apiKey: '' },
  { label: 'Groq (fast)', baseURL: 'https://api.groq.com/openai/v1', model: 'llama-3.1-8b-instant', apiKey: '' },
];

export function LLMSettings({ open, onClose, config, onSave }: LLMSettingsProps) {
  const [form, setForm] = useState<LLMConfig>({ ...config });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const update = (patch: Partial<LLMConfig>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setTestResult(null);
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    update({
      baseURL: preset.baseURL,
      model: preset.model,
      apiKey: preset.apiKey,
    });
  };

  const handleSave = () => {
    onSave(form);
    onClose();
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testLLMConnection(form);
    setTestResult(result);
    setTesting(false);
  };

  const resetDefaults = () => {
    setForm({ ...DEFAULT_LLM_CONFIG });
    setTestResult(null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="LLM Settings"
      footer={
        <>
          <button type="button" onClick={resetDefaults} className="ghost-btn">
            Reset to defaults
          </button>
          <button type="button" onClick={onClose} className="ghost-btn">
            Cancel
          </button>
          <button type="button" onClick={handleSave} className="primary-btn">
            Save
          </button>
        </>
      }
    >
      <div className="llm-settings">
        <div className="presets">
          <div className="section-label">Quick presets (local + cloud)</div>
          <div className="preset-buttons">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="preset-btn"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>Base URL</span>
          <input
            type="text"
            value={form.baseURL}
            onChange={(e) => update({ baseURL: e.target.value })}
            placeholder="http://localhost:11434/v1"
          />
          <small>
            Local: Ollama → <code>http://localhost:11434/v1</code> • LM Studio → <code>http://localhost:1234/v1</code><br />
            Cloud: OpenRouter → <code>https://openrouter.ai/api/v1</code>
          </small>
        </label>

        {form.baseURL.includes('openrouter.ai') && (
          <div className="openrouter-note">
            <strong>OpenRouter tip:</strong> Use models in the format <code>provider/model</code> (e.g. <code>openai/gpt-4o-mini</code>, <code>anthropic/claude-3.5-sonnet</code>).
            Your usage will be attributed to Fruitstorm.
          </div>
        )}

        <label className="field">
          <span>API Key (optional for local)</span>
          <input
            type="password"
            value={form.apiKey}
            onChange={(e) => update({ apiKey: e.target.value })}
            placeholder="Leave empty for most local servers"
          />
        </label>

        <label className="field">
          <span>Model name</span>
          <input
            type="text"
            value={form.model}
            onChange={(e) => update({ model: e.target.value })}
            placeholder="llama3.2 or gpt-4o-mini"
          />
          <small>
            Examples: <code>llama3.2</code>, <code>gpt-4o-mini</code>, <code>openai/gpt-4o-mini</code>, <code>anthropic/claude-3.5-sonnet</code>
          </small>
        </label>

        <div className="test-row">
          <button type="button" onClick={handleTest} disabled={testing} className="secondary-btn">
            {testing ? 'Testing…' : 'Test Connection'}
          </button>
          {testResult && (
            <span className={`test-result ${testResult.ok ? 'ok' : 'fail'}`}>
              {testResult.ok ? '✓' : '✕'} {testResult.message}
            </span>
          )}
        </div>

        <div className="note">
          All calls go directly from your browser. For local models make sure the server is running and CORS is enabled if needed.
        </div>
      </div>
    </Modal>
  );
}
