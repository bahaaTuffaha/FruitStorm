import { useCallback, useEffect, useState } from 'react';
import type { LLMConfig } from '../types';
import { DEFAULT_LLM_CONFIG } from '../types';
import { api } from '../lib/api';

export function useLLMConfig(enabled: boolean) {
  const [config, setConfig] = useState<LLMConfig>({ ...DEFAULT_LLM_CONFIG });
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setConfig({ ...DEFAULT_LLM_CONFIG });
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api<{ config: LLMConfig }>('/api/auth/llm-config')
      .then((data) => {
        if (cancelled) return;
        setConfig({
          baseURL: data.config.baseURL || DEFAULT_LLM_CONFIG.baseURL,
          apiKey: data.config.apiKey ?? '',
          model: data.config.model || DEFAULT_LLM_CONFIG.model,
        });
      })
      .catch(() => {
        if (!cancelled) setConfig({ ...DEFAULT_LLM_CONFIG });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const updateConfig = useCallback(async (next: LLMConfig) => {
    setConfig(next);
    try {
      const data = await api<{ config: LLMConfig }>('/api/auth/llm-config', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      setConfig(data.config);
    } catch (e) {
      console.error('Failed to save LLM config', e);
    }
  }, []);

  const resetConfig = useCallback(async () => {
    await updateConfig({ ...DEFAULT_LLM_CONFIG });
  }, [updateConfig]);

  return { config, updateConfig, resetConfig, loading };
}
