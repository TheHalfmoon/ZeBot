// Minimal declarations for the Electron 44.10.1 APIs used by the disposable
// W02 launcher. The Electron runtime is supplied as a verified release archive,
// so its npm package and type declarations are not workspace dependencies.
declare module "electron" {
  export type WebContents = {
    once(event: string, listener: () => void): void;
    on(event: string, listener: (...args: any[]) => void): void;
    executeJavaScript(code: string): Promise<any>;
    focus(): void;
    send(channel: string, ...args: unknown[]): void;
    setWindowOpenHandler(handler: (details: { url: string }) => { action: "deny" | "allow" }): void;
    sendInputEvent(event: { type: string; keyCode: string }): void;
  };
  export class BrowserWindow {
    constructor(options: Record<string, unknown>);
    webContents: WebContents;
    static fromWebContents(contents: WebContents): BrowserWindow | null;
    loadFile(path: string, options?: { query?: Record<string, string> }): Promise<void>;
    on(event: string, listener: () => void): void;
    close(): void;
    isDestroyed(): boolean;
    focus(): void;
  }
  export const app: {
    getPath(name: string): string;
    setPath(name: string, path: string): void;
    whenReady(): Promise<void>;
    on(event: string, listener: (...args: any[]) => void): void;
    exit(code?: number): void;
  };
  export const ipcMain: {
    handle(channel: string, listener: (event: IpcMainInvokeEvent, ...args: any[]) => unknown): void;
  };
  export type IpcMainInvokeEvent = {
    sender: WebContents;
    senderFrame: { url: string } | null;
  };
  export const ipcRenderer: {
    invoke(channel: string, ...args: unknown[]): Promise<any>;
    on(channel: string, listener: (event: unknown, ...args: any[]) => void): void;
  };
  export const contextBridge: {
    exposeInMainWorld(key: string, api: unknown): void;
  };
  export const session: {
    defaultSession: {
      webRequest: {
        onBeforeRequest(
          listener: (details: { url: string }, callback: (response: { cancel: boolean }) => void) => void,
        ): void;
      };
      setPermissionRequestHandler(
        handler: (contents: WebContents, permission: string, callback: (granted: boolean) => void) => void,
      ): void;
    };
  };
}
