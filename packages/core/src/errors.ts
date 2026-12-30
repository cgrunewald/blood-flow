/** What can be wrong with what an app passes, under the numbers that React Flow gives to `onError`. */
export const MESSAGES = {
  '002': () => "It looks like you've created a new nodeTypes or edgeTypes object. If this wasn't on purpose please define the nodeTypes/edgeTypes outside of the component or memoize them.",
  '003': (type: string) => `Node type "${type}" not found. Using fallback type "default".`,
  '004': () => 'The parent container needs a width and a height to render the graph.',
  '005': () => 'Only child nodes can use a parent extent.',
  '006': () => "Can't create edge. An edge needs a source and a target.",
  '007': (id: string) => `The old edge with id=${id} does not exist.`,
  '008': (side: 'source' | 'target', handle: string | null, id: string) => `Couldn't create edge for ${side} handle id: "${handle}", edge id: ${id}.`,
  '009': (type: string) => `Marker type "${type}" doesn't exist.`,
  '010': () => 'Handle: No node id found. Make sure to only use a Handle inside a custom Node.',
  '011': (type: string) => `Edge type "${type}" not found. Using fallback type "default".`,
  '013': () => "It seems that you haven't loaded the styles. Please import '@grunewaldlabs/blood-flow/style.css' to make sure everything is working properly.",
};
export type ErrorId = keyof typeof MESSAGES;
export type OnError = (id: string, message: string) => void;

declare const process: { env: { NODE_ENV?: string } };
/** Whether this is a development build. A bundler fills this in, and a browser without one has no `process`. */
export const DEVELOPMENT = (() => { try { return process.env.NODE_ENV === 'development'; } catch { return false; } })();
/** What happens to an error when nobody asked for it. */
export const warn: OnError = (id, message) => { if (DEVELOPMENT) console.warn(`[blood-flow]: ${message} (${id})`); };
