"use client";

import { EnergyDevices } from "@/components/energy/companion";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { Monitor, ExternalLink, Pin, Timer } from "lucide-react";
import { DEFAULT_DESKTOP_PET, desktopPetLink, loadDesktopPetConfig, saveDesktopPetConfig, type DesktopPetConfig } from "@/lib/desktop-pet";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import styles from "./desktop-pet.module.css";

export function DesktopPetSettings({ embedded = false }: { embedded?: boolean }) {
  const [config, setConfig] = useState<DesktopPetConfig>(DEFAULT_DESKTOP_PET);
  const [message, setMessage] = useState("");
  const [downloadReady, setDownloadReady] = useState(false);
  useEffect(() => {
    setConfig(loadDesktopPetConfig());
    const controller = new AbortController();
    fetch("/api/desktop-pet/download", { method: "HEAD", signal: controller.signal })
      .then(response => setDownloadReady(response.ok)).catch(() => {});
    return () => controller.abort();
  }, []);
  function update<K extends keyof DesktopPetConfig>(key: K, value: DesktopPetConfig[K]) {
    setConfig(current => ({ ...current, [key]: value }));
  }
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { saveDesktopPetConfig(config); }
    catch { setMessage("浏览器未能保存配置，请允许本地存储后重试。"); return; }
    const bridge = getDesktopBridge();
    if (bridge) {
      try {
        await bridge.configurePet(config);
        setMessage("配置已直接同步并应用到桌面桌宠。");
      } catch {
        setMessage("同步到桌宠失败，请重试。");
      }
      return;
    }
    window.location.href = desktopPetLink(config);
    setMessage("配置已保存在此浏览器，并已请求桌宠应用。若未打开，请先安装并运行一次应用。");
  }
  return (
    <section id="settings-desktop-pet" className={embedded ? styles.embedded : styles.card}>
      <header className={styles.heading}><Monitor size={18} /><h2>桌面陪伴</h2>{embedded ? null : <span>DESKTOP PET</span>}</header>
      <div className={styles.intro}>
        <div className={styles.art}><Image src="/art-packs/desktop-pet/preview.png" alt="男孩、小狗与电脑，搭配奶油木色倒计时" width={1000} height={780} sizes="260px" priority /></div>
        <div className={styles.introCopy}><h3>把陪伴，带到桌面上。</h3><p>工作时一起专注，休息时一起放松。关掉网页，小伙伴也会继续陪着你。</p><div className={styles.badges}><span><Pin size={12} />透明置顶</span><span><Timer size={12} />工作 · 休息</span></div>
          <a
            className={styles.primary}
            href={desktopPetLink()}
            onClick={(event) => {
              const bridge = getDesktopBridge();
              if (bridge) {
                event.preventDefault();
                void bridge.showPet().then(() => setMessage("已显示桌面桌宠。")).catch(() => {});
                return;
              }
              setMessage("已请求打开桌宠，请在浏览器提示中允许打开 LifeOS。");
            }}
          >打开桌宠 <ExternalLink size={14} /></a>
        </div>
      </div>
      {embedded && <EnergyDevices />}
      <form onSubmit={apply} className={styles.form}>
        <div className={styles.minutes}>
          <label>工作时长 <div><input aria-label="桌宠工作分钟数" type="number" min="1" max="180" required step="1" value={Number.isNaN(config.workMinutes) ? "" : config.workMinutes} onChange={event => update("workMinutes", event.target.valueAsNumber)} /><span>分钟</span></div></label>
          <label>休息时长 <div><input aria-label="桌宠休息分钟数" type="number" min="1" max="180" required step="1" value={Number.isNaN(config.restMinutes) ? "" : config.restMinutes} onChange={event => update("restMinutes", event.target.valueAsNumber)} /><span>分钟</span></div></label>
        </div>
        <label className={styles.size}>桌宠大小 <input aria-label="桌宠宽度" type="range" min="320" max="800" step="20" value={config.size} onChange={event => update("size", Number(event.target.value))} /><output>{config.size} px</output></label>
        <div className={styles.toggles}>
          <label><input type="checkbox" checked={config.alwaysOnTop} onChange={event => update("alwaysOnTop", event.target.checked)} />始终置顶</label>
          <label><input type="checkbox" checked={config.allWorkspaces} onChange={event => update("allWorkspaces", event.target.checked)} />所有桌面显示</label>
          <label><input type="checkbox" checked={config.clickThrough} onChange={event => update("clickThrough", event.target.checked)} />透明区域点击穿透</label>
        </div>
        <div className={styles.formFooter}><button className={styles.secondary} type="submit">保存并应用到桌宠</button><span>改变当前时长会重置该段计时。</span></div>
      </form>
      <p className={styles.message} role="status">{message}</p>
      <details className={styles.help}><summary>首次使用 / 没有打开桌宠？</summary><p>先打开一次 LifeOS 桌面应用，再点击「打开桌宠」。浏览器询问时，选择允许打开应用。</p>
        {downloadReady ? <a href="/api/desktop-pet/download" className={styles.download}>下载 macOS Apple 芯片版</a> : <p>当前站点尚未提供安装包。项目本机可运行 <code>npm run desktop:dev</code>；构建应用使用 <code>npm run desktop:package</code>。</p>}
        <p>下载后解压并打开应用。拖动人物移动位置；右键桌宠或点击菜单栏爪印可打开设置、找回位置、隐藏或退出。开机启动在桌宠自身的「陪伴设置」中开启。</p><p>网页与桌宠分别保存配置；点击「保存并应用」会把这里的设置发送给桌宠。仅打开桌宠不会覆盖已有计时。</p>
      </details>
    </section>
  );
}
