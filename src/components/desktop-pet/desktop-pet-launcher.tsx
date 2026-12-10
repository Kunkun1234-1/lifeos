"use client";

import Link from "next/link";
import { Monitor } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { desktopPetLink } from "@/lib/desktop-pet";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import styles from "./desktop-pet.module.css";

export function DesktopPetLauncher() {
  const [requested, setRequested] = useState(false);
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    const bridge = getDesktopBridge();
    if (bridge) {
      event.preventDefault();
      void bridge.togglePet().catch(() => {});
      return;
    }
    setRequested(true);
  }
  return (
    <div className={styles.launcher}>
      <a href={desktopPetLink()} onClick={handleClick} className={styles.launchButton} title="显示或隐藏桌面悬浮桌宠">
        <Monitor size={16} aria-hidden="true" /><span>桌宠</span>
      </a>
      {requested ? <div className={styles.launchHint} role="status">
        <span>已请求打开桌宠。首次使用需先安装桌面应用。</span>
        <Link href="/desktop-pet" onClick={() => setRequested(false)}>安装与配置</Link>
        <button aria-label="关闭桌宠提示" onClick={() => setRequested(false)}>×</button>
      </div> : null}
    </div>
  );
}
