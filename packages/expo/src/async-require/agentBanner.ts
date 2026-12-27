export function getAgentBannerMessage(agent?: string): string {
  return `${agent || 'Agent'} is making changes…`;
}
