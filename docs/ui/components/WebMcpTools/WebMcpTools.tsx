import { useEffect } from 'react';

import { registerWebMcpTools } from './tools';

export function WebMcpTools() {
  useEffect(() => registerWebMcpTools(), []);

  return null;
}
