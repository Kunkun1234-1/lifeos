import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { libraryScopes, type CatSearch, type CatTurn, type LibraryQuery } from "@/lib/ai-types";
import { assistantPage } from "@/lib/assistant-pages";
import { useCompanionStore } from "@/stores/companion";
import styles from "./cat-chat.module.css";

type Ask = (request: string | LibraryQuery) => void;

function LibrarySearch({ search, ask }: { search: CatSearch; ask: Ask }) {
  const initial = search.trash ? "trash" : search.archived ? "archive" : search.kind === "folder" ? "folders" : "library";
  return <form className={styles.librarySearch} role="search" aria-label="知识库搜索" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const scope = libraryScopes.find(s => s === data.get("scope")) ?? "library";
    ask({ scope, q: String(data.get("q") ?? "").trim() });
  }}>
    <select name="scope" aria-label="搜索范围" defaultValue={initial}>
      <option value="library">知识库</option>
      <option value="folders">文件夹</option>
      <option value="archive">归档</option>
      <option value="trash">垃圾桶</option>
    </select>
    <input type="search" name="q" aria-label="知识库关键词" defaultValue={search.q} maxLength={200}
      placeholder="标题、正文、标签…" enterKeyHint="search" autoComplete="off" />
    <button type="submit" aria-label="搜索笔记" title="搜索，留空查看全部"><Search /></button>
  </form>;
}

export function RecordList({ turn, ask, linked }: { turn: CatTurn; ask?: Ask; linked: boolean }) {
  const { records, destination, reading } = turn;
  const search = turn.search ?? turn.listing;
  const page = destination && assistantPage(destination);
  const close = () => useCompanionStore.getState().setChatOpen(false);
  if (!page && !records?.length) return null;
  return <div className={styles.results}>
    {ask && turn.search && <LibrarySearch search={turn.search} ask={ask} />}
    {!!records?.length && <ol>
      {records.map((record, index) => {
        const target = assistantPage(record.module, record);
        if (!target) return null;
        const note = record.module === "notes" && !record.trash;
        return <li key={record.id}>
          <Link href={target.href} prefetch={false} onClick={close} title={"打开" + target.name + " · " + record.title}>
            <span className={styles.index}>{index + 1}</span>
            <span><b>{record.title}</b>{record.detail && <small>{record.detail}</small>}</span>
            <ArrowUpRight />
          </Link>
          {ask && record.quickAction === "complete" && <button onClick={() => ask("完成第" + (index + 1) + "项任务")}>完成</button>}
          {ask && record.quickAction === "tick" && <button onClick={() => ask("给第" + (index + 1) + "个习惯打卡")}>打卡</button>}
          {ask && turn.chooseTarget && <button onClick={() => ask("选择第" + (index + 1) + "项")}>选择</button>}
          {ask && !turn.chooseTarget && record.trash && <button onClick={() => ask("恢复第" + (index + 1) + "篇笔记")}>恢复</button>}
          {note && ask && !turn.chooseTarget && record.folder && <button onClick={() => ask("打开第" + (index + 1) + "个文件夹")}>展开</button>}
          {note && ask && !turn.chooseTarget && !record.folder && !reading && <>
            <button onClick={() => ask("阅读第" + (index + 1) + "篇的正文")}>阅读</button>
            {linked && <button onClick={() => ask("总结第" + (index + 1) + "篇笔记")}>总结</button>}
          </>}
        </li>;
      })}
    </ol>}
    <div className={styles.pageLinks}>
      {page && <Link href={page.href} prefetch={false} onClick={close}>打开{page.name}<ArrowUpRight /></Link>}
      {ask && search && <div>
        {search.offset > 0 && <button onClick={() => ask("上一页")}><ChevronLeft />上一页</button>}
        {search.offset + (records?.length ?? 0) < search.total && <button onClick={() => ask("下一页")}>下一页<ChevronRight /></button>}
      </div>}
      {ask && reading && <div>
        {reading.offset > 0 && <button onClick={() => ask("上一段")}><ChevronLeft />上一段</button>}
        {reading.more && <button onClick={() => ask("继续阅读")}>继续阅读<ChevronRight /></button>}
      </div>}
    </div>
  </div>;
}
