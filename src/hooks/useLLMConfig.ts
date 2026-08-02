import { useCallback, useEffect, useState } from 'react';
import type { LLMConfig } from '../types';
import { DEFAULT_LLM_CONFIG } from '../types';
import { api } from '../lib/api';

function normalizeConfig(raw: Partial<LLMConfig> | null | undefined): LLMConfig {
  return {
    baseURL: (raw?.baseURL || DEFAULT_LLM_CONFIG.baseURL).trim(),
    apiKey: raw?.apiKey ?? '',
    model: (raw?.model || DEFAULT_LLM_CONFIG.model).trim(),
  };
}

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
        setConfig(normalizeConfig(data.config));
      })
      .catch((error) => {
        console.error('Failed to load LLM config', error);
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
    const normalized = normalizeConfig(next);
    // Optimistic local update
    setConfig(normalized);

    const data = await api<{ config: LLMConfig }>('/api/auth/llm-config', {
      method: 'PUT',
      body: JSON.stringify(normalized),
    });
    setConfig(normalizeConfig(data.config));
  }, []);

  const resetConfig = useCallback(async () => {
    await updateConfig({ ...DEFAULT_LLM_CONFIG });
  }, [updateConfig]);

  return { config, updateConfig, resetConfig, loading };
}
