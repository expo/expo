const ASK_AI_VISIBLE_STORAGE_KEY = 'expo-docs-ask-ai-visible';

const listeners = new Set<() => void>();

export function subscribeAskAIVisibility(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getAskAIVisibilitySnapshot = () =>
  window.sessionStorage.getItem(ASK_AI_VISIBLE_STORAGE_KEY) === 'true';

export const getAskAIVisibilityServerSnapshot = () => false;

export function setAskAIVisibility(visible: boolean) {
  window.sessionStorage.setItem(ASK_AI_VISIBLE_STORAGE_KEY, String(visible));
  listeners.forEach(listener => {
    listener();
  });
}
