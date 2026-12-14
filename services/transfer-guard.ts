export function shouldBlockTransfer(args: { expectedTabId?: number; actualTabId?: number; expectedUrl?: string; actualUrl?: string }) {
  if (args.expectedTabId && args.actualTabId && args.expectedTabId !== args.actualTabId) {
    return 'Active tab changed before transfer. Refresh destination and try again.';
  }
  if (args.expectedUrl && args.actualUrl) {
    try {
      const a = new URL(args.expectedUrl);
      const b = new URL(args.actualUrl);
      if (a.origin !== b.origin) return 'Destination site changed before transfer. Refresh destination and try again.';
      if (a.pathname !== b.pathname || a.search !== b.search) return 'Destination conversation changed before transfer. Refresh destination and try again.';
    } catch {
      // ignore parse errors
    }
  }
  return null;
}
