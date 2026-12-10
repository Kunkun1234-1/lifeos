"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  PenLine,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./page.module.css";
import { Label } from "@/components/ui/input";
import {
  useCreateNote,
  useCreateReview,
  useNotes,
  useNotesTree,
  useReviews,
  useUser,
} from "@/hooks/queries";
import type { NoteDTO, ReviewDTO } from "@/lib/types";
import { api } from "@/lib/fetcher";
import {
  appendImagesAsMarkdown,
  extractReflectionImages,
  normalizeReflectionMarkdown,
  renderTemplate,
  templateQuestions,
  type ReflectionImage,
} from "@/lib/reflection-markdown";

const PageEditor = dynamic(
  () => import("@/components/notes/page-editor").then((module) => module.PageEditor),
  { ssr: false },
);
import {
  canChangeReviewContext,
  hasUnsavedReview,
  reviewDraftStorageKey,
  savedStateAfterRequest,
  type ReviewSaveState,
} from "./review-draft-state";

type Tab = "daily" | "weekly" | "monthly" | "quarterly";

type ReflectionDraft = {
  title: string;
  body: string;
  images: ReflectionImage[];
};


type ReflectionTemplate = {
  name: string;
  questions: string[];
};

type ParsedContent = {
  title?: string;
  body?: string;
  images?: ReflectionImage[];
  templateName?: string;
  templateQuestions?: string[];
  top3Done?: string;
  oneLiner?: string;
  notes?: string;
  okrProgress?: string;
  biggestWin?: string;
  biggestRegret?: string;
  principlesUsed?: string;
  decisionsToReview?: string;
  nextWeekTop3?: string;
  keep?: string;
  more?: string;
  less?: string;
  stop?: string;
  identityShift?: string;
  nextQuarterTop3?: string;
};

const TABS: Array<{
  value: Tab;
  cn: string;
  en: string;
  icon: typeof BookOpen;
}> = [
  { value: "daily", cn: "每日", en: "Daily", icon: BookOpen },
  { value: "weekly", cn: "每周", en: "Weekly", icon: CalendarDays },
  { value: "monthly", cn: "每月", en: "Monthly", icon: CalendarRange },
  { value: "quarterly", cn: "每季", en: "Quarterly", icon: CalendarClock },
];

const DEFAULT_TEMPLATES: Record<Tab, ReflectionTemplate> = {
  daily: {
    name: "Daily Mirror",
    questions: [
      "今天真正推进了什么？",
      "哪一个瞬间最值得被记住？",
      "明天最小但关键的一步是什么？",
    ],
  },
  weekly: {
    name: "Weekly Review",
    questions: [
      "本周最重要的进展是什么？",
      "哪些承诺被拖延了，真实原因是什么？",
      "下周只保留 3 件事，会是哪 3 件？",
    ],
  },
  monthly: {
    name: "Monthly Synthesis",
    questions: [
      "这个月的主线是什么？",
      "哪些事情应该 Keep / More / Less / Stop？",
      "这个月的行为更靠近还是更偏离我的身份认同？",
    ],
  },
  quarterly: {
    name: "Quarterly Strategy",
    questions: [
      "这个季度的关键弧线是什么？",
      "OKR 评分是多少，为什么？",
      "下季度最值得押注的 3 个方向是什么？",
    ],
  },
};

// Reflection templates live in the knowledge base: one note per period under a
// root "模板" folder, found by tag (not title, so users may rename freely).
const TEMPLATE_TAGS: Record<Tab, string> = {
  daily: "反思模板:每日",
  weekly: "反思模板:每周",
  monthly: "反思模板:每月",
  quarterly: "反思模板:每季",
};
const TEMPLATE_FOLDER_TITLE = "模板";
const TEMPLATE_STORAGE_KEY = "lifeos.review.templates.v1";
const SIDEBAR_COLLAPSED_KEY = "life-game-review-sidebar-collapsed";

export default function ReviewPage() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("daily");
  const [drafts, setDrafts] = useState<Record<Tab, ReflectionDraft>>(() => makeInitialDrafts());
  const [modelOpen, setModelOpen] = useState(false);
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);
  const [openYears, setOpenYears] = useState<Record<string, boolean>>({});
  const [openMonths, setOpenMonths] = useState<Record<string, boolean>>({});
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveStates, setSaveStates] = useState<Record<Tab, ReviewSaveState>>({
    daily: "clean",
    weekly: "clean",
    monthly: "clean",
    quarterly: "clean",
  });
  const [draftStoreReady, setDraftStoreReady] = useState<string | null>(null);
  const [draftStorageStatus, setDraftStorageStatus] = useState<"pending" | "stored" | "unavailable">("pending");
  const editVersions = useRef<Record<Tab, number>>({ daily: 0, weekly: 0, monthly: 0, quarterly: 0 });
  const saveInFlight = useRef(false);
  const uploadInFlight = useRef(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [editorRevisions, setEditorRevisions] = useState<Record<Tab, number>>({
    daily: 0,
    weekly: 0,
    monthly: 0,
    quarterly: 0,
  });
  const templateRequests = useRef<Partial<Record<Tab, Promise<NoteDTO | null>>>>({});

  const create = useCreateReview();
  const createNote = useCreateNote();
  const { data: reviews = [] } = useReviews();
  const { data: user, error: userError } = useUser();
  const { data: notesTree } = useNotesTree("0");
  const { data: templateNotes } = useNotes({ tag: TEMPLATE_TAGS[tab] });
  const flatNodes = notesTree?.nodes ?? [];
  const templateNote = templateNotes?.find((note) => note.kind !== "folder") ?? templateNotes?.[0] ?? null;
  const userId = user?.id ?? null;
  const draft = drafts[tab];

  const sortedReviews = useMemo(
    () =>
      [...reviews].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [reviews],
  );
  const heatmapCells = useMemo(() => buildHeatmap(sortedReviews), [sortedReviews]);
  const reviewTree = useMemo(() => buildReviewTree(sortedReviews), [sortedReviews]);
  const selectedReview = useMemo(
    () => sortedReviews.find((review) => review.id === selectedReviewId) ?? null,
    [selectedReviewId, sortedReviews],
  );

  useEffect(() => {
    try {
      setSidebarCollapsed(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
      setSidebarCollapsed(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const { drafts: restored, storageAvailable } = readStoredDrafts(userId);
    setDraftStorageStatus(storageAvailable ? "stored" : "unavailable");
    setDrafts({ ...makeInitialDrafts(), ...restored });
    setSaveStates({
      daily: restored.daily ? "dirty" : "clean",
      weekly: restored.weekly ? "dirty" : "clean",
      monthly: restored.monthly ? "dirty" : "clean",
      quarterly: restored.quarterly ? "dirty" : "clean",
    });
    setDraftStoreReady(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId || draftStoreReady !== userId) return;
    const pending = Object.fromEntries(
      TABS.filter(({ value }) => ["dirty", "saving", "failed"].includes(saveStates[value]))
        .map(({ value }) => [value, drafts[value]]),
    );
    try {
      const key = reviewDraftStorageKey(userId);
      if (Object.keys(pending).length) {
        window.localStorage.setItem(key, JSON.stringify(pending));
      } else {
        window.localStorage.removeItem(key);
      }
      setDraftStorageStatus("stored");
    } catch {
      setDraftStorageStatus("unavailable");
    }
  }, [drafts, saveStates, userId, draftStoreReady]);

  useEffect(() => {
    if (!hasUnsavedReview(saveStates)) return;
    const warnBeforeLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeLeave);
    return () => window.removeEventListener("beforeunload", warnBeforeLeave);
  }, [saveStates]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  };

  const updateDraft = (patch: Partial<ReflectionDraft>) => {
    setSaveMessage(null);
    setDraftStorageStatus("pending");
    editVersions.current[tab] += 1;
    setSaveStates((prev) => ({ ...prev, [tab]: "dirty" }));
    setDrafts((prev) => ({
      ...prev,
      [tab]: { ...prev[tab], ...patch },
    }));
  };

  const bumpEditorRevision = (target: Tab) =>
    setEditorRevisions((prev) => ({ ...prev, [target]: prev[target] + 1 }));

  // Finds (or lazily creates) the template note for a period: tagged
  // `反思模板:XX` inside a root "模板" folder. Seed body comes from the legacy
  // localStorage template if present, else the built-in default.
  const ensureTemplateNote = (target: Tab): Promise<NoteDTO | null> => {
    const inFlight = templateRequests.current[target];
    if (inFlight) return inFlight;
    const request = (async () => {
      try {
        const tag = TEMPLATE_TAGS[target];
        const matches = await api<NoteDTO[]>(`/api/notes?tag=${encodeURIComponent(tag)}`);
        const hit = matches.find((note) => note.kind !== "folder") ?? matches[0];
        if (hit) return hit;
        const tree = await api<{ nodes: Array<{ id: string; parentId: string | null; kind: string; title: string }> }>("/api/notes/tree");
        let folder = tree.nodes.find(
          (node) => node.kind === "folder" && node.parentId === null && node.title === TEMPLATE_FOLDER_TITLE,
        );
        if (!folder) {
          const created = await createNote.mutateAsync({ kind: "folder", title: TEMPLATE_FOLDER_TITLE });
          folder = { id: created.note.id, parentId: null, kind: "folder", title: TEMPLATE_FOLDER_TITLE };
        }
        const cn = TABS.find((item) => item.value === target)?.cn ?? "每日";
        const seeded = readTemplateBody(target);
        const created = await createNote.mutateAsync({
          kind: "note",
          parentId: folder.id,
          title: `${cn}反思模板`,
          tags: [tag],
          body: seeded,
        });
        return created.note;
      } catch {
        templateRequests.current[target] = undefined;
        return null;
      }
    })();
    templateRequests.current[target] = request;
    return request;
  };

  useEffect(() => {
    if (modelOpen && !templateNote) void ensureTemplateNote(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelOpen, tab, templateNote]);

  const newDraft = () => {
    if (!canChangeReviewContext(saveInFlight.current, uploadInFlight.current)) return;
    if (saveStates[tab] === "saving") return;
    if (["dirty", "failed"].includes(saveStates[tab]) && !window.confirm("当前反思尚未保存，确定放弃这份草稿吗？")) return;
    editVersions.current[tab] += 1;
    bumpEditorRevision(tab);
    setSelectedReviewId(null);
    setSaveMessage(null);
    setSaveStates((prev) => ({ ...prev, [tab]: "clean" }));
    setDrafts((prev) => ({
      ...prev,
      [tab]: makeDraft(tab),
    }));
  };

  const selectReview = (review: ReviewDTO) => {
    if (!canChangeReviewContext(saveInFlight.current, uploadInFlight.current)) return;
    const nextTab = toTab(review.kind);
    if (saveStates[nextTab] === "saving") return;
    if (["dirty", "failed"].includes(saveStates[nextTab]) && !window.confirm("此周期有未保存的草稿，确定改为查看历史记录吗？")) return;
    editVersions.current[nextTab] += 1;
    bumpEditorRevision(nextTab);
    const content = parseContent(review.content);
    const hydratedBody = normalizeReflectionMarkdown(
      appendImagesAsMarkdown(
        content.body || legacyBody(content),
        normalizeImages(content.images),
      ),
    );
    setTab(nextTab);
    setSelectedReviewId(review.id);
    setSaveMessage("正在查看历史反思；再次保存会创建一条新的记录。");
    setSaveStates((prev) => ({ ...prev, [nextTab]: "clean" }));
    setDrafts((prev) => ({
      ...prev,
      [nextTab]: {
        title: content.title || fallbackTitle(nextTab, review.createdAt, content),
        body: hydratedBody,
        images: extractReflectionImages(hydratedBody).map((image) => ({
          id: image.id,
          url: image.url,
          name: image.name,
        })),
      },
    }));
  };

  const applyTemplate = async () => {
    const note = templateNote ?? (await ensureTemplateNote(tab));
    const body = note?.body?.trim() ?? "";
    setModelOpen(false);
    if (!body) return;
    const block = renderTemplate(body, new Date());
    bumpEditorRevision(tab);
    updateDraft({
      body: draft.body.trim() ? `${draft.body.trim()}\n\n${block}` : block,
    });
  };

  const saveReflection = async () => {
    if (saveInFlight.current || uploadInFlight.current) return;
    saveInFlight.current = true;
    const savingTab = tab;
    const version = editVersions.current[savingTab];
    setSaveStates((prev) => ({ ...prev, [savingTab]: "saving" }));
    setSaveMessage(null);
    const questions = templateQuestions(templateNote?.body ?? "");
    const inlineImages = extractReflectionImages(draft.body);
    try {
      await create.mutateAsync({
        kind: tab,
        content: {
          mode: "essay",
          title: draft.title,
          body: draft.body,
          images: inlineImages,
          templateName: templateNote?.title ?? "",
          templateQuestions: questions,
          oneLiner: firstLine(draft.body),
          notes: draft.body,
          biggestWin: tab === "weekly" || tab === "monthly" ? draft.title : undefined,
          nextWeekTop3: tab === "weekly" ? questions.join("\n") : undefined,
          nextQuarterTop3: tab === "quarterly" ? questions.join("\n") : undefined,
        },
      });
      if (savedStateAfterRequest(version, editVersions.current[savingTab]) === "saved") {
        setSaveStates((prev) => ({ ...prev, [savingTab]: "saved" }));
        setSelectedReviewId(null);
        setSaveMessage("已保存为新的反思记录。");
      } else {
        setSaveStates((prev) => ({ ...prev, [savingTab]: "dirty" }));
        setSaveMessage("保存期间有新修改，请再次保存。");
      }
    } catch (error) {
      setSaveStates((prev) => ({ ...prev, [savingTab]: "failed" }));
      setSaveMessage(error instanceof Error ? error.message : "保存失败，请重试。");
    } finally {
      saveInFlight.current = false;
    }
  };

  if (userError) {
    return <div className="mx-auto max-w-xl p-6 text-sm text-[var(--danger)]">无法读取账户，反思草稿暂不可编辑。请刷新后重试。</div>;
  }
  if (!userId || draftStoreReady !== userId) {
    return <div className="mx-auto max-w-xl p-6 text-sm text-[var(--fg-muted)]">正在读取你的反思草稿…</div>;
  }

  return (
    <div className="mx-auto max-w-[1500px] px-3 py-4 md:px-5 lg:px-6">
      <div
        className={`grid gap-3 transition-[grid-template-columns] duration-200 lg:min-h-[calc(100vh-112px)] ${
          sidebarCollapsed ? "md:grid-cols-1" : "md:grid-cols-[280px_1fr]"
        }`}
      >
        {!sidebarCollapsed ? (
        <aside className="panel-ink ornate order-last flex flex-col overflow-hidden rounded-sm md:order-none lg:min-h-[360px]">
          <div className="border-b border-[var(--gold)]/25 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display text-lg tracking-[0.14em] text-[var(--fg-on-ink)]">
                  反思
                  <span className="ml-2 font-display-en text-[11px] text-[var(--gold-pale)]">
                    Recent
                  </span>
                </div>
                <p className="mt-1.5 text-[12px] text-[var(--fg-on-ink)]/68">
                  最近 7 周写作热力
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  title="收起目录"
                  aria-label="收起反思目录"
                  aria-expanded={true}
                  onClick={toggleSidebar}
                  className="grid h-9 w-9 place-items-center rounded-sm border border-[var(--gold)]/50 bg-white/5 text-[var(--gold-pale)] transition hover:bg-[var(--gold)]/15"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  title="新建反思"
                  onClick={newDraft}
                  disabled={create.isPending}
                  className="grid h-9 w-9 place-items-center rounded-sm border border-[var(--gold)]/70 bg-white/5 text-[var(--gold-pale)] transition hover:bg-[var(--gold)]/15"
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>

            <div
              className="mt-4 grid justify-start gap-1.5"
              style={{ gridTemplateColumns: "repeat(7, 14px)" }}
            >
              {heatmapCells.map((cell) => (
                <span
                  key={cell.ymd}
                  title={`${cell.ymd} · ${cell.count} 条反思`}
                  className={`h-3.5 w-3.5 rounded-[3px] border ${heatTone(cell.count)}`}
                />
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--fg-on-ink)]/62">
              <span>少</span>
              <div className="flex gap-1.5">
                {[0, 1, 2, 3].map((count) => (
                  <span key={count} className={`h-3.5 w-3.5 rounded-[2px] border ${heatTone(count)}`} />
                ))}
              </div>
              <span>多</span>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="font-display text-base tracking-[0.11em] text-[var(--fg-on-ink)]">
                反思目录
              </div>
              <span className="rounded-sm border border-[var(--gold)]/35 px-2 py-0.5 font-mono text-[11px] text-[var(--gold-pale)]">
                {sortedReviews.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto pr-1 lg:min-h-[280px]">
              {reviewTree.length === 0 ? (
                <div className="grid min-h-[112px] place-items-center rounded-sm border border-dashed border-[var(--gold)]/32 bg-white/[0.04] px-4 text-center text-sm text-[var(--fg-on-ink)]/62">
                  还没有反思记录
                </div>
              ) : (
                <div className="space-y-3">
                  {reviewTree.map((year) => {
                    const yearOpen = openYears[year.year] ?? true;
                    return (
                      <div key={year.year}>
                        <button
                          type="button"
                          onClick={() => setOpenYears((prev) => ({ ...prev, [year.year]: !yearOpen }))}
                          className="flex w-full items-center gap-1.5 font-display text-sm tracking-[0.08em] text-[var(--fg-on-ink)]"
                        >
                          {yearOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {year.year}
                        </button>
                        {yearOpen && (
                          <div className="mt-2 space-y-2 border-l border-[var(--gold)]/24 pl-3">
                            {year.months.map((month) => {
                              const monthKey = `${year.year}-${month.month}`;
                              const monthOpen = openMonths[monthKey] ?? true;
                              return (
                                <div key={monthKey}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenMonths((prev) => ({ ...prev, [monthKey]: !monthOpen }))
                                    }
                                    className="flex w-full items-center gap-1.5 text-[12px] font-semibold text-[var(--gold-pale)]"
                                  >
                                    {monthOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                    {month.label}
                                  </button>
                                  {monthOpen && (
                                    <div className="mt-1 space-y-1">
                                      {month.days.map((day) => (
                                        <div key={day.key} className="space-y-1">
                                          <div className="px-2 pt-1 text-[max(var(--min-font,0px),10px)] text-[var(--fg-on-ink)]/48">
                                            {day.label}
                                          </div>
                                          {day.entries.map((entry) => (
                                            <button
                                              key={entry.review.id}
                                              type="button"
                      onClick={() => selectReview(entry.review)}
                      disabled={create.isPending}
                                              className={`w-full rounded-sm border px-2.5 py-2 text-left transition ${
                                                selectedReviewId === entry.review.id
                                                  ? "border-[var(--gold)] bg-[var(--gold)]/16"
                                                  : "border-transparent hover:border-[var(--gold)]/30 hover:bg-white/[0.06]"
                                              }`}
                                            >
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="truncate text-[12px] font-semibold text-[var(--fg-on-ink)]">
                                                  {entry.title}
                                                </span>
                                                <span className="shrink-0 rounded-sm bg-white/8 px-1.5 py-0.5 text-[max(var(--min-font,0px),9px)] uppercase tracking-[0.14em] text-[var(--gold-pale)]">
                                                  {entry.kindLabel}
                                                </span>
                                              </div>
                                              {entry.preview && (
                                                <div className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--fg-on-ink)]/55">
                                                  {entry.preview}
                                                </div>
                                              )}
                                            </button>
                                          ))}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
        ) : null}

        <article className={`${styles.iosCard} panel-cream framed flex min-w-0 flex-col overflow-hidden rounded-sm`}>
          <header className="border-b border-[var(--border)] px-4 py-4 md:px-6">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    title={sidebarCollapsed ? "展开目录" : "收起目录"}
                    aria-label={sidebarCollapsed ? "展开反思目录" : "收起反思目录"}
                    aria-expanded={!sidebarCollapsed}
                    onClick={toggleSidebar}
                    className="ios-hide-mobile grid h-9 w-9 place-items-center rounded-sm border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_70%,transparent)] text-[var(--fg-muted)] transition hover:border-[var(--gold-deep)]/40 hover:text-[var(--fg-strong)]"
                  >
                    {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                  </button>
                  <h1 className="ios-hide-mobile font-display text-3xl tracking-[0.12em] text-[var(--fg-strong)] md:text-4xl">
                    反思
                  </h1>
                  <PenLine size={22} className="ios-hide-mobile text-[var(--gold-deep)]" />
                </div>
                <p className="ios-hide-mobile mt-1.5 max-w-2xl text-[13px] leading-relaxed text-[var(--fg-muted)]">
                  像写随笔一样记录：左侧回看时间线，右侧切换反思周期，中间保持一张完整纸面。
                </p>
              </div>

              <div className="flex flex-col items-stretch gap-2 sm:items-end">
                <div className="ios-segmented grid grid-cols-2 rounded-sm border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_54%,transparent)] p-1 sm:flex">
                  {TABS.map(({ value, cn, en, icon: Icon }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        if (!canChangeReviewContext(saveInFlight.current, uploadInFlight.current)) return;
                        setTab(value);
                        setSelectedReviewId(null);
                        setSaveMessage(null);
                      }}
                      disabled={create.isPending}
                      data-selected={tab === value}
                      className={`flex h-9 min-w-[84px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[13px] transition ${
                        tab === value
                          ? "bg-[var(--bg-panel-ink)] text-[var(--fg-on-ink)] shadow-sm"
                          : "text-[var(--fg-muted)] hover:bg-[var(--gold-tint)] hover:text-[var(--fg-strong)]"
                      }`}
                    >
                      <Icon size={15} className="shrink-0" />
                      <span className="font-display whitespace-nowrap">{cn}</span>
                      <span className="hidden font-display-en whitespace-nowrap text-[max(var(--min-font,0px),9px)] min-[1400px]:inline">{en}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant={modelOpen ? "primary" : "secondary"}
                    onClick={() => setModelOpen((value) => !value)}
                    className="h-9 min-w-[108px]"
                  >
                    <SlidersHorizontal size={15} />
                    Model
                  </Button>
                  <div className="text-[13px] text-[var(--fg-muted)]">
                    选择模板
                    <span className="mx-2 text-[var(--border-strong)]">·</span>
                    <span className="font-semibold text-[var(--gold-deep)]">{templateNote?.title ?? "自由书写"}</span>
                  </div>
                </div>
              </div>
            </div>

            <AnimatePresence initial={false}>
              {modelOpen && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 grid gap-3 rounded-sm border border-[var(--border)] bg-[var(--bg-page)]/75 p-3 lg:grid-cols-[1fr_auto]">
                    <div className="min-w-0">
                      <Label>{templateNote?.title ?? `${tabLabel(tab)}反思模板`}</Label>
                      <div className="mt-1 max-h-[168px] overflow-y-auto whitespace-pre-wrap rounded-sm border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_60%,transparent)] px-3 py-2 font-mono text-[12px] leading-relaxed text-[var(--fg-strong)]">
                        {templateNote
                          ? templateNote.body?.trim() || "（空白模板 — 在知识库中编辑内容）"
                          : "正在加载模板笔记…"}
                      </div>
                    </div>
                    <div className="flex flex-col justify-end gap-2">
                      {templateNote ? (
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full"
                          onClick={() => router.push(`/notes/${templateNote.id}`)}
                        >
                          <ExternalLink size={15} />
                          在知识库中编辑
                        </Button>
                      ) : null}
                      <Button type="button" className="w-full" onClick={() => void applyTemplate()}>
                        <Sparkles size={15} />
                        套用
                      </Button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </header>

          <section className="flex flex-1 flex-col px-4 py-4 md:px-6 md:py-5">
            <div className={`${styles.iosInner} flex flex-1 flex-col overflow-hidden rounded-sm border border-[var(--border)] bg-[rgba(255,252,242,0.76)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.48)]`}>
              <div className={`${styles.iosEditor} flex min-h-[420px] flex-1 flex-col bg-[linear-gradient(180deg,rgba(255,252,242,0.98),rgba(247,239,218,0.96))]`}>
                <PageEditor
                  key={`${tab}-${editorRevisions[tab]}`}
                  noteId={`review-${tab}`}
                  notes={flatNodes}
                  onSelectNote={(id) => router.push(`/notes/${id}`)}
                  showTitle={false}
                  outline={false}
                  placeholder="开始书写今天的反思…"
                  title={draft.title}
                  body={draft.body}
                  onTitleChange={() => undefined}
                  onBodyChange={(body) => updateDraft({ body, images: extractReflectionImages(body) })}
                />
              </div>

              <div className="flex flex-col gap-3 border-t border-[var(--border)] bg-white/32 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-6">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-[var(--fg-muted)]">
                  <span role="status" aria-live="polite">
                    {saveStates[tab] === "dirty" ? (draftStorageStatus === "stored" ? "未保存 · 草稿已暂存本机" : draftStorageStatus === "pending" ? "未保存 · 正在暂存本机" : "未保存 · 本机暂存不可用，请保存后离开")
                      : saveStates[tab] === "saving" ? "保存中…"
                      : saveStates[tab] === "saved" ? "已保存到反思记录"
                      : saveStates[tab] === "failed" ? (draftStorageStatus === "stored" ? "保存失败 · 草稿仍在本机" : draftStorageStatus === "pending" ? "保存失败 · 正在暂存草稿" : "保存失败 · 本机暂存不可用")
                      : selectedReview ? "历史反思已载入，保存会创建新记录。" : "手动保存"}
                  </span>
                  {saveMessage && <span>{saveMessage}</span>}
                  <span className="hidden md:inline">{templateNote?.title ?? "模板"} · {templateQuestions(templateNote?.body ?? "").length} 个问题</span>
                  <span>字数：{countCjkAwareWords(draft.body)}</span>
                  <span>图片：{draft.images.length}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="ios-btn-tinted"
                    onClick={newDraft}
                    disabled={create.isPending}
                  >
                    <Plus size={15} />
                    新建
                  </Button>
                  <Button
                    type="button"
                    className="ios-btn-filled"
                    onClick={saveReflection}
                    disabled={create.isPending || !draft.body.trim() || saveStates[tab] === "saved"}
                  >
                    <Save size={15} />
                    {create.isPending ? "保存中…" : "保存反思"}
                  </Button>
                </div>
              </div>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
}

function makeInitialDrafts(): Record<Tab, ReflectionDraft> {
  return {
    daily: makeDraft("daily"),
    weekly: makeDraft("weekly"),
    monthly: makeDraft("monthly"),
    quarterly: makeDraft("quarterly"),
  };
}

function readStoredDrafts(userId: string): {
  drafts: Partial<Record<Tab, ReflectionDraft>>;
  storageAvailable: boolean;
} {
  try {
    const raw = window.localStorage.getItem(reviewDraftStorageKey(userId));
    if (!raw) return { drafts: {}, storageAvailable: true };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return { drafts: {}, storageAvailable: false };
    const restored: Partial<Record<Tab, ReflectionDraft>> = {};
    for (const { value } of TABS) {
      const entry = parsed[value] as Partial<ReflectionDraft> | undefined;
      if (!entry || typeof entry.title !== "string" || typeof entry.body !== "string") continue;
      const body = normalizeReflectionMarkdown(entry.body);
      restored[value] = {
        title: entry.title,
        body,
        images: extractReflectionImages(body).map(({ id, url, name }) => ({ id, url, name })),
      };
    }
    return { drafts: restored, storageAvailable: true };
  } catch {
    return { drafts: {}, storageAvailable: false };
  }
}

// One-time seed for a newly created template note: the user's saved
// localStorage template for the tab if present, else the built-in default.
function readTemplateBody(tab: Tab): string {
  let template = DEFAULT_TEMPLATES[tab];
  try {
    const stored = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<Record<Tab, ReflectionTemplate>>;
      const entry = parsed?.[tab];
      if (
        entry &&
        typeof entry.name === "string" &&
        entry.name.trim() &&
        Array.isArray(entry.questions)
      ) {
        template = entry;
      }
    }
  } catch {
    // Defaults are fine when storage is unavailable.
  }
  return [`## ${template.name}`, ...template.questions.filter(Boolean).map((q) => `### ${q}`)].join(
    "\n\n",
  );
}

function makeDraft(tab: Tab): ReflectionDraft {
  return {
    title: `${tabLabel(tab)}反思 · ${new Date().toLocaleDateString("zh-CN")}`,
    body: "",
    images: [],
  };
}

function tabLabel(tab: Tab): string {
  return TABS.find((item) => item.value === tab)?.cn ?? "每日";
}

function toTab(kind: string): Tab {
  return kind === "weekly" || kind === "monthly" || kind === "quarterly" ? kind : "daily";
}

function parseContent(raw: string): ParsedContent {
  try {
    const parsed = JSON.parse(raw) as ParsedContent;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeImages(images: ParsedContent["images"]): ReflectionImage[] {
  if (!Array.isArray(images)) return [];
  return images
    .filter((image) => image && typeof image.url === "string")
    .map((image, index) => ({
      id: image.id || `${image.url}-${index}`,
      url: image.url,
      name: image.name || `image-${index + 1}`,
    }));
}

function legacyBody(content: ParsedContent): string {
  const parts = [
    content.oneLiner ? `# ${content.oneLiner}` : "",
    content.top3Done ? `## Top 3\n${content.top3Done}` : "",
    content.okrProgress ? `## OKR\n${content.okrProgress}` : "",
    content.biggestWin ? `## 最大收获\n${content.biggestWin}` : "",
    content.biggestRegret ? `## 最大遗憾\n${content.biggestRegret}` : "",
    content.principlesUsed ? `## Principles\n${content.principlesUsed}` : "",
    content.decisionsToReview ? `## 决策复看\n${content.decisionsToReview}` : "",
    content.nextWeekTop3 ? `## 下周 Top 3\n${content.nextWeekTop3}` : "",
    content.keep ? `## Keep\n${content.keep}` : "",
    content.more ? `## More\n${content.more}` : "",
    content.less ? `## Less\n${content.less}` : "",
    content.stop ? `## Stop\n${content.stop}` : "",
    content.identityShift ? `## 身份演变\n${content.identityShift}` : "",
    content.nextQuarterTop3 ? `## 下季度 Top 3\n${content.nextQuarterTop3}` : "",
    content.notes ?? "",
  ];
  return parts.filter(Boolean).join("\n\n");
}

function fallbackTitle(tab: Tab, date: string, content: ParsedContent): string {
  if (content.oneLiner) return content.oneLiner;
  if (content.biggestWin) return content.biggestWin;
  return `${tabLabel(tab)}反思 · ${new Date(date).toLocaleDateString("zh-CN")}`;
}

function firstLine(body: string): string {
  return body
    .replace(/!\[[^\]]*\]\([^)]+\)(?:\{width=\d+\})?/g, " ")
    .split("\n")
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .find(Boolean)
    ?.slice(0, 120) ?? "";
}

function countCjkAwareWords(value: string): number {
  const compact = value.trim();
  if (!compact) return 0;
  const cjk = compact.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const latin = compact
    .replace(/[\u4e00-\u9fff]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return cjk + latin;
}

function buildHeatmap(reviews: ReviewDTO[]) {
  const counts = new Map<string, number>();
  for (const review of reviews) {
    const key = ymd(new Date(review.createdAt));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const today = startOfDay(new Date());
  return Array.from({ length: 49 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (48 - index));
    const key = ymd(date);
    return { ymd: key, count: counts.get(key) ?? 0 };
  });
}

function heatTone(count: number): string {
  if (count >= 3) return "border-[var(--gold-pale)]/80 bg-[var(--gold-bright)]";
  if (count === 2) return "border-[var(--gold)]/70 bg-[var(--gold)]/70";
  if (count === 1) return "border-[var(--gold)]/50 bg-[var(--gold)]/35";
  return "border-white/10 bg-white/10";
}

function buildReviewTree(reviews: ReviewDTO[]) {
  const years = new Map<
    string,
    Map<
      string,
      Map<
        string,
        Array<{
          review: ReviewDTO;
          title: string;
          preview: string;
          kindLabel: string;
        }>
      >
    >
  >();

  for (const review of reviews) {
    const date = new Date(review.createdAt);
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const content = parseContent(review.content);
    const kind = toTab(review.kind);
    const title = content.title || fallbackTitle(kind, review.createdAt, content);
    const preview = (content.body || legacyBody(content)).replace(/\s+/g, " ").slice(0, 90);

    if (!years.has(year)) years.set(year, new Map());
    const months = years.get(year)!;
    if (!months.has(month)) months.set(month, new Map());
    const days = months.get(month)!;
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push({
      review,
      title,
      preview,
      kindLabel: tabLabel(kind),
    });
  }

  return [...years.entries()].map(([year, months]) => ({
    year,
    months: [...months.entries()].map(([month, days]) => ({
      month,
      label: `${Number(month)}月`,
      days: [...days.entries()].map(([day, entries]) => ({
        key: `${year}-${month}-${day}`,
        label: `${Number(day)}日`,
        entries,
      })),
    })),
  }));
}

function ymd(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
