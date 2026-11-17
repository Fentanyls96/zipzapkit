/** The common subset of a browser Worker / MessagePort and Node MessagePort. */
export interface MessagePortLike {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: any) => void): void;
  removeEventListener(type: 'message', listener: (event: any) => void): void;
  start?(): void;
}
export function listen(port: MessagePortLike, handler: (data: any) => void): () => void {
  const listener = (event: { data: unknown }) => handler(event.data);
  port.addEventListener('message', listener);
  port.start?.();
  return () => port.removeEventListener('message', listener);
}
