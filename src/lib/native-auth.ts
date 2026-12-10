import { registerPlugin } from "@capacitor/core";

export interface NativeAuthPlugin {
  start(options: {
    url: string;
    callbackScheme?: string;
    callbackHost?: string;
    callbackPath?: string;
  }): Promise<{ url: string }>;
  supportsHttpsCallback(): Promise<{ supported: boolean }>;
}

export const NativeAuth = registerPlugin<NativeAuthPlugin>("NativeAuth");
