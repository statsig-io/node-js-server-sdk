import { GlobalContext } from './StatsigContext';

// @ts-ignore
let nodeFetch: (...args) => Promise<Response> = null;
// @ts-ignore
if (!GlobalContext.isEdgeEnvironment && typeof fetch !== 'function') {
  try {
    nodeFetch = require('node-fetch');
    const nfDefault = (nodeFetch as any).default;
    if (nfDefault && typeof nfDefault === 'function') {
      nodeFetch = nfDefault;
    }
  } catch (err) {
    // Ignore
  }
}

// @ts-ignore
export default function safeFetch(...args): Promise<Response> {
  if (typeof fetch === 'function') {
    // @ts-ignore
    return fetch(...args);
  }
  if (nodeFetch) {
    return nodeFetch(...args);
  }
  // @ts-ignore
  return fetch(...args);
}
