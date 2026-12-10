import Link from "next/link";
import { DesktopPetSettings } from "@/components/desktop-pet/desktop-pet-settings";
import styles from "@/components/desktop-pet/desktop-pet.module.css";

export const metadata = { title: "桌面陪伴 · LifeOS" };
export default function DesktopPetPage() {
  return <div className={styles.pageBackground}><main className={styles.page}>
    <Link href="/" className={styles.back}>← 返回 LifeOS</Link>
    <h1 className={styles.pageTitle}>桌宠模式</h1>
    <DesktopPetSettings />
  </main></div>;
}
