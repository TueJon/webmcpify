import { registerTools } from '../skills/webmcpify/templates/webmcpify';

registerTools([{
  name: 'search',
  naturalLanguageProperties: { description: 'Searches.', inputSchema: { type: 'object', properties: { query: { type: 'string' } } }, outputSchema: {} },
  execute({ query }: { query: string }, { signal }) { return signal.aborted ? null : query.trim(); },
}]).ready.then((ok: boolean) => ok);
