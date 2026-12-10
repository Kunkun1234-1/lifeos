import type { CapacitorConfig } from "@capacitor/cli";

const devServerUrl = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: "com.kunkun1234.lifeos",
  appName: "LifeOS",
  webDir: "www",
  server: devServerUrl
    ? { url: devServerUrl, cleartext: true, errorPath: "offline.html" }
    : {
        url: "https://lifeos-topaz-chi.vercel.app",
        cleartext: false,
        errorPath: "offline.html",
      },
  ios: {
    contentInset: "never",
    backgroundColor: "#f5f6ee",
  },
};

export default config;
