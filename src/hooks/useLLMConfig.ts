import { useCallback, useEffect, useState } from 'react';
import type { LLMConfig } from '../types';
import { DEFAULT_LLM_CONFIG } from '../types';

const STORAGE_KEY = 'brainstorm-llm-config-v1';

function loadConfig(): LLMConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LLM_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      baseURL: parsed.baseURL || DEFAULT_LLM_CONFIG.baseURL,
      apiKey: parsed.apiKey ?? '',
      model: parsed.model || DEFAULT_LLM_CONFIG.model,
    };
  } catch {
    return { ...DEFAULT_LLM_CONFIG };
  }
}

export function useLLMConfig() {
  const [config, setConfig] = useState<LLMConfig>(() => loadConfig());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      /* ignore */
    }
  }, [config]);

  const updateConfig = useCallback((next: LLMConfig) => {
    setConfig(next);
  }, []);

  const resetConfig = useCallback(() => {
    setConfig({ ...DEFAULT_LLM_CONFIG });
  }, []);

  return { config, updateConfig, resetConfig };
}
