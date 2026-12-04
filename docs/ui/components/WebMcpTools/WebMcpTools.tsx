import { useEffect } from 'react';

import { registerWebMcpTools, type ModelContext } from './tools';

export function WebMcpTools() {
  useEffect(() => {
    const modelContext = (document as Document & { modelContext?: ModelContext }).modelContext;
    if (!modelContext) {
      return;
    }

    const controller = new AbortController();
    registerWebMcpTools(modelContext, controller.signal);
    return () => {
      controller.abort();
    };
  }, []);

  return null;
}
