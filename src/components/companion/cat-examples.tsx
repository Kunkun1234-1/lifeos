import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { assistantExamples, assistantPage } from "@/lib/assistant-pages";
import { useCompanionStore } from "@/stores/companion";
import styles from "./cat-chat.module.css";

export function CatExamples({ linked, select }: { linked: boolean; select: (text: string) => void }) {
  const close = () => useCompanionStore.getState().setChatOpen(false);
  return <section className={styles.examples} aria-label="功能示例">
    <h3>想让猫猫做什么？</h3>
    <p>点示例填入输入框，改好后再发送。点模块名称可以直接打开页面。</p>
    {!linked && <p>当前显示本地功能。<Link href="/settings#settings-ai" onClick={close}>连接模型</Link>后还能总结、规划和跨模块操作。</p>}
    {assistantExamples.map(({ group, items }) => {
      const visible = items.filter(item => linked || item.local);
      if (!visible.length) return null;
      return <div key={group}>
        <h4>{group}</h4>
        {visible.map(({ key, local, model }) => {
          const page = assistantPage(key)!;
          return <div className={styles.example} key={key}>
            <Link href={page.href} prefetch={false} onClick={close}>{page.name}<ArrowUpRight /></Link>
            <div>
              {[local, linked && model].map(text => text &&
                <button type="button" key={text} onClick={() => select(text)}>{text}<ChevronRight /></button>)}
            </div>
          </div>;
        })}
      </div>;
    })}
  </section>;
}
