import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Api } from '../shared/api';

const listen = <T>(channel: string) => (listener: (value: T) => void) => {
  const handler = (_: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => void ipcRenderer.off(channel, handler);
};

const api: Api = {
  snapshot: () => ipcRenderer.invoke('snapshot'),
  onSnapshot: listen('snapshot'),
  onEvent: listen('event'),
  run: (command) => ipcRenderer.invoke('run', command),
  open: (view) => ipcRenderer.send('open', view),
  close: () => ipcRenderer.send('close'),
  anchor: () => ipcRenderer.invoke('anchor'),
  onAnchor: listen('anchor'),
  setInteractive: (on) => ipcRenderer.send('interactive', on),
  glideTo: (card) => ipcRenderer.send('glide-to', card),
  glideStep: (part) => ipcRenderer.send('glide-step', part),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: () => ipcRenderer.send('drag-move'),
  dragEnd: (card) => ipcRenderer.send('drag-end', card),
};

contextBridge.exposeInMainWorld('api', api);
