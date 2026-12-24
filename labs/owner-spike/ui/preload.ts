// Minimal current-user view port for the disposable W02 comparison.
// The renderer receives committed state and sends intents. It has no store,
// scheduler, filesystem access or write credential.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("zebotView", {
  state: () => ipcRenderer.invoke("zebot:view", { action: "state" }),
  submit: (text: string) => ipcRenderer.invoke("zebot:view", { action: "submit", text: String(text) }),
  approve: (text: string) => ipcRenderer.invoke("zebot:view", { action: "approve", text: String(text) }),
  cancel: () => ipcRenderer.invoke("zebot:view", { action: "cancel" }),
  run: () => ipcRenderer.invoke("zebot:view", { action: "run" }),
  input: (event: { kind: string; at: number }) => ipcRenderer.invoke("zebot:input", event),
  onChange: (listener: (state: unknown) => void) => {
    ipcRenderer.on("zebot:changed", (_event, state) => listener(state));
  },
});