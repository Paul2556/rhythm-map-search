export {};

declare global {
  interface Window {
    electronAPI?: {
      isElectron: true;
      toIcon: () => Promise<void>;
      toMini: () => Promise<void>;
      toFull: () => Promise<void>;
      isDev: () => Promise<boolean>;
      restartDevServer: () => Promise<void>;
      onHoverChange: (cb: (hovering: boolean) => void) => () => void;
      onOpen: (cb: () => void) => () => void;
    };
  }
}
