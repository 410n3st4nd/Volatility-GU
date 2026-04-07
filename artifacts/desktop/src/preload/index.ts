import { contextBridge, ipcRenderer } from "electron";
import { electronAPI } from "@electron-toolkit/preload";

const api = {
  getServerUrl: (): Promise<string> => ipcRenderer.invoke("get-server-url"),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke("get-app-version"),
  selectFile: (): Promise<string | null> => ipcRenderer.invoke("select-file"),
  openPath: (filePath: string): Promise<void> => ipcRenderer.invoke("open-path", filePath),
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld("electron", electronAPI);
    contextBridge.exposeInMainWorld("api", api);
  } catch (error) {
    console.error(error);
  }
} else {
  (window as unknown as Record<string, unknown>)["electron"] = electronAPI;
  (window as unknown as Record<string, unknown>)["api"] = api;
}
