"use client";

import "@fontsource/fusion-pixel-12px-monospaced-sc";
import "@fontsource/silkscreen";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Sheet, SheetContent, SheetHeader } from "@/components/ui/sheet";
import { navigate } from "@/lib/view-transition";
import {
  Backpack,
  Banknote,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare2,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Flag,
  Home,
  LayoutGrid,
  Library,
  Hammer,
  MoreHorizontal,
  Music2,
  Settings,
  ChartNoAxesColumnIncreasing,
  Timer,
  Wallet,
  X,

} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  qk,
  type AssetsHeaderSnapshot,
  useAssetsHeader,
  useTasks,
  useUpdateUser,
  useUser,
} from "@/hooks/queries";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import type { UserSnapshot } from "@/lib/types";
import { ThemeBackdrop } from "@/components/theme-backdrop";
import { useThemeSync } from "@/stores/theme";
import { useCompanionSync, useCompanionStore } from "@/stores/companion";
import { CatChat } from "@/components/companion/cat-chat";
import { CompanionBubble } from "@/components/companion/companion-bubble";
import { useMusicPlayerStore } from "@/stores/music-player";
import { MusicPlayer } from "@/components/music-player";
import { useHome3DStore } from "@/stores/home-3d";
import { Providers } from "@/app/providers";
import styles from "./life-game-shell.module.css";
import { EnergyCapsule } from "./energy/controls";
import { EnergyProvider } from "./energy/provider";
import { DesktopPetLauncher } from "@/components/desktop-pet/desktop-pet-launcher";

const NAV_ITEMS = [
  { href: "/", label: "总览", icon: Home },
  { href: "/tasks", label: "任务计划", icon: CheckSquare2 },
  { href: "/routines", label: "日程规划", icon: CalendarDays },
  { href: "/goals", label: "人生目标", icon: Flag },
  { href: "/projects", label: "项目工坊", icon: Hammer },
  { href: "/review", label: "成长反思", icon: BookOpen },
  { href: "/notes", label: "知识库", icon: Library },
  { href: "/system", label: "全部功能", icon: LayoutGrid },
  { href: "/inventory", label: "物品背包", icon: Backpack },
  { href: "/assets", label: "财务资产", icon: CircleDollarSign },
  { href: "/settings", label: "系统设置", icon: Settings },
] as const;

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter(({ href }) =>
  href === "/" || href === "/tasks" || href === "/routines" || href === "/notes",
);

// Routes that render an iOS-style large title at the top of <main> on mobile.
// Routes that keep their own mobile heading treatment — no shell large title.
const NO_LARGE_TITLE_PREFIXES = ["/demo", "/notes", "/gacha"];

// Detail routes: iOS-style back row replaces the avatar in the compact bar.
const DETAIL_PARENTS: Record<string, { href: string; label: string }> = {
  "/goals": { href: "/goals", label: "目标" },
  "/projects": { href: "/projects", label: "项目" },
  "/areas": { href: "/strategy", label: "战略" },
  "/events": { href: "/events", label: "周期任务" },
  "/notes": { href: "/notes", label: "知识库" },
};

const ROUTE_META = [
  { prefix: "/tasks", title: "任务计划", description: "整理今日任务，把每一步转化为成长进度。" },
  { prefix: "/routines", title: "日程规划", description: "集中安排课程、会议、考试与重要事项。" },
  { prefix: "/goals", title: "人生目标", description: "确认前进方向，追踪每个阶段的里程碑。" },
  { prefix: "/review", title: "成长反思", description: "写下今日所得，沉淀成长与下一步。" },
  { prefix: "/inventory", title: "物品背包", description: "管理旅途中获得的物品与资源。" },
  { prefix: "/achievements", title: "成就系统", description: "回顾已经解锁的成长印记。" },
  { prefix: "/assets", title: "财务资产", description: "查看资产分布与近期变化。" },
  { prefix: "/settings", title: "系统设置", description: "调整属于你的冒险体验。" },
  { prefix: "/analytics", title: "成长分析", description: "从数据中观察长期成长趋势。" },
  { prefix: "/projects", title: "项目工坊", description: "推进重要项目，串联任务与阶段成果。" },
  { prefix: "/rewards", title: "奖励商店", description: "用积累的成果兑换旅途奖励。" },
  { prefix: "/gacha", title: "祈愿", description: "开启一次属于你的旅途邂逅。" },
  { prefix: "/system", title: "全部功能", description: "在这里找到任务、知识、成长和奖励等全部模块。" },
  { prefix: "/notes", title: "知识库", description: "整理笔记、收藏与重要线索。" },
  { prefix: "/habits", title: "习惯养成", description: "稳定重复小行动，积累长期改变。" },
  { prefix: "/principles", title: "人生原则", description: "整理帮助你做出选择的准则。" },
  { prefix: "/decisions", title: "决策记录", description: "记录关键选择与背后的思考。" },
  { prefix: "/events/archive", title: "历史活动", description: "查看原有活动和奖励记录。" },
  { prefix: "/events", title: "周期任务", description: "按每日、每周、每月打卡，积累成长奖励。" },
  { prefix: "/titles", title: "称号图鉴", description: "查看已获得与待解锁的称号。" },
  { prefix: "/equipment", title: "角色装备", description: "管理影响角色状态的装备配置。" },
  { prefix: "/battle-pass", title: "旅程通行证", description: "查看阶段进度与旅程奖励。" },
  { prefix: "/strategy", title: "人生战略", description: "将长期方向拆解为可执行的路径。" },
  { prefix: "/areas", title: "成长领域", description: "深入查看不同生活领域的成长状态。" },
] as const;

const STANDALONE_ROUTES = ["/login", "/onboarding", "/desktop-pet", "/demo/home/sky"];
const SYSTEM_CHILD_ROUTES = [
  "/habits",
  "/achievements",
  "/strategy",
  "/analytics",
  "/rewards",
  "/gacha",
  "/titles",
  "/battle-pass",
  "/events",
  "/equipment",
  "/principles",
  "/decisions",
  "/areas",
];

const SIDEBAR_COLLAPSED_KEY = "life-game-sidebar-collapsed";
const USER_MOTTO_KEY = "life-game-user-motto";
const LEGACY_GREETING_MOTTO_KEY = "life-game-greeting-motto";
const DEFAULT_USER_MOTTO = "今天也要为了更好的未来而努力哦！";

function compactYuan(yuan: number) {
  if (Math.abs(yuan) >= 10000) return `${(yuan / 10000).toFixed(1)}万`;
  return Math.round(yuan).toLocaleString("en-US");
}

function isNavItemActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  if (href === "/system") {
    return (
      pathname.startsWith("/system") ||
      (SYSTEM_CHILD_ROUTES.some((route) => pathname.startsWith(route)) &&
        !NAV_ITEMS.some((item) => item.href !== "/" && item.href !== "/system" && pathname.startsWith(item.href)))
    );
  }
  return pathname.startsWith(href);
}

function readStoredBoolean(key: string) {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeStoredBoolean(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // ignore storage failures
  }
}

function normalizeMotto(value: string) {
  return value.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function readStoredMotto() {
  try {
    const value =
      window.localStorage.getItem(USER_MOTTO_KEY) ??
      window.localStorage.getItem(LEGACY_GREETING_MOTTO_KEY);
    if (value == null) return DEFAULT_USER_MOTTO;
    const trimmed = normalizeMotto(value);
    return trimmed || DEFAULT_USER_MOTTO;
  } catch {
    return DEFAULT_USER_MOTTO;
  }
}

function writeStoredMotto(value: string) {
  try {
    window.localStorage.setItem(USER_MOTTO_KEY, value);
  } catch {
    // ignore storage failures
  }
}

/** Prefer explicit newlines; otherwise keep a short bold first line when possible. */
function splitMottoLines(motto: string): { first: string; rest: string | null } {
  const lines = normalizeMotto(motto)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    return { first: lines[0], rest: lines.slice(1).join(" ") };
  }

  const single = lines[0] || DEFAULT_USER_MOTTO;
  const match = single.match(/^(.{2,14}?[，。！？!?、；;])\s*(.+)$/u);
  if (match?.[2]) {
    return { first: match[1], rest: match[2] };
  }

  return { first: single, rest: null };
}

export function LifeGameShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const viewMode = useHome3DStore((s) => s.viewMode);
  const hydrateViewMode = useHome3DStore((s) => s.hydrateViewMode);
  const hydrated = useHome3DStore(s=>s.viewModeHydrated);
  const timing = useHome3DStore(s => s.pomodoroRunning);
  useEffect(() => {
    if (!timing) return;
    // Keep one clock across the dashboard, both homes and background tabs.
    let last = Date.now();
    const update = () => {
      const elapsed = Math.floor((Date.now() - last) / 1000);
      if (elapsed <= 0) return;
      last += elapsed * 1000;
      useHome3DStore.getState().tickPomodoro(elapsed);
    };
    const interval = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [timing]);

  useEffect(() => {
    hydrateViewMode();
  }, [hydrateViewMode]);

  if (
    STANDALONE_ROUTES.some((route) => pathname.startsWith(route)) ||
    /^\/(goals|projects)\/[^/]+$/.test(pathname)
  ) {
    return <>{children}</>;
  }

  const demo = pathname.startsWith("/demo/home");
  if (pathname === "/" || demo) {
    if (!hydrated) return <div role="status" className="grid h-dvh place-items-center">正在载入家园…</div>;
    // The public sandbox seeds dashboard queries. Keep those snapshots out
    // of the signed-in user's cache, even across client-side navigation.
    if (demo) {
      return (
        <Providers>
          {viewMode === "3d" ? <HomesteadShellFrame>{children}</HomesteadShellFrame> :
            <DemoAppShell pathname={pathname}>{children}</DemoAppShell>}
        </Providers>
      );
    }
    if(viewMode === "3d") return <EnergyProvider><HomesteadShellFrame>{children}</HomesteadShellFrame></EnergyProvider>;
  }

  return <EnergyProvider><LiveAppShell pathname={pathname}>{children}</LiveAppShell></EnergyProvider>;
}

function HomesteadShellFrame({ children }: { children: ReactNode }) {
  useThemeSync();
  return (
    <div style={{ "--sidebar-width": "0px" } as CSSProperties}>
      <ThemeBackdrop vivid />
      <div style={{ position: "relative", zIndex: 1 }}>{children}</div>
      <MusicPlayer hideLauncher />
    </div>
  );
}

function DemoAppShell({
  children,
  pathname,
}: {
  children: ReactNode;
  pathname: string;
}) {
  const { data: user } = useQuery<UserSnapshot | undefined>({
    queryKey: qk.user,
    queryFn: async () => undefined,
    enabled: false,
  });
  return (
    <AppShellFrame
      pathname={pathname}
      user={user}
      onPersistMotto={() => {}}
    >
      {children}
    </AppShellFrame>
  );
}

function LiveAppShell({
  children,
  pathname,
}: {
  children: ReactNode;
  pathname: string;
}) {
  const { data: user } = useUser();
  const { data: assets } = useAssetsHeader();
  const updateUser = useUpdateUser();

  return (
    <AppShellFrame
      pathname={pathname}
      user={user}
      assets={assets}
      onPersistMotto={(next) => {
        void updateUser.mutateAsync({ motto: next }).catch(() => {
          // keep local motto; API failure is non-blocking for UX
        });
      }}
    >
      {children}
    </AppShellFrame>
  );
}

function AppShellFrame({
  children,
  pathname,
  user,
  assets,
  onPersistMotto,
}: {
  children: ReactNode;
  pathname: string;
  user?: UserSnapshot;
  assets?: AssetsHeaderSnapshot;
  onPersistMotto: (motto: string) => void;
}) {
  const setViewMode = useHome3DStore((s) => s.setViewMode);
  const routeMeta = ROUTE_META.find(({ prefix }) => pathname.startsWith(prefix));
  const isOverview = pathname === "/" || pathname.startsWith("/demo/home");
  const avatarSrc = user?.avatarUrl || "/art-packs/legacy-lifeos/lifeos/profile_avatar.png";
  const livingChip = (() => {
    if (!assets) return { text: "—", max: "", negative: false, full: "本月生活费" };
    if (assets.initialized === false) {
      return { text: "未设置", max: "", negative: false, full: "本月生活费 未设置" };
    }
    const balance = assets.livingBalanceCents;
    const budget = assets.livingTargetCents;
    return {
      text: compactYuan(balance / 100),
      max: compactYuan(budget / 100),
      negative: balance < 0,
      full: `本月生活费 剩余 ¥${(balance / 100).toFixed(2)} / 预算 ¥${(budget / 100).toFixed(2)}`,
    };
  })();

  const router = useRouter();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [ltVisible, setLtVisible] = useState(false);
  const ltRef = useRef<HTMLDivElement>(null);
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  const navStack = useRef<string[]>([]);
  const segments = pathname.split("/").filter(Boolean);
  const isDetail = segments.length > 1;
  const detailParent = isDetail
    ? DETAIL_PARENTS[
        pathname === "/events/archive"
          ? "/events"
          : `/${segments[0]}`
      ]
    : undefined;
  const showLargeTitle =
    !isOverview &&
    !isDetail &&
    !NO_LARGE_TITLE_PREFIXES.some((r) => pathname === r || pathname.startsWith(`${r}/`));
  const [userMotto, setUserMotto] = useState(DEFAULT_USER_MOTTO);
  const [editingMottoSource, setEditingMottoSource] = useState<"side" | null>(null);
  const [mottoDraft, setMottoDraft] = useState(DEFAULT_USER_MOTTO);
  const sideEditorRef = useRef<HTMLTextAreaElement>(null);
  const skipMottoBlurSaveRef = useRef(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const mottoLines = splitMottoLines(userMotto);

  useEffect(() => {
    setSidebarCollapsed(readStoredBoolean(SIDEBAR_COLLAPSED_KEY));
    setUserMotto(readStoredMotto());
  }, []);

  useThemeSync();
  useCompanionSync();

  const [isDesktopApp, setIsDesktopApp] = useState(false);
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setIsDesktopApp(true);
    return bridge.onNavigate((targetPath) => {
      if (targetPath && targetPath.startsWith("/")) {
        router.push(targetPath);
      }
    });
  }, [router]);

  const { data: pendingTasks } = useTasks("TODO", { enabled: isDesktopApp && !!user });
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge || !pendingTasks) return;
    bridge.updateTodaySummary({
      pendingCount: pendingTasks.length,
      topTasks: pendingTasks.slice(0, 5).map((task) => ({ id: task.id, title: task.title })),
    });
  }, [pendingTasks]);

  useEffect(() => {
    setMobileMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const desktop = window.matchMedia("(min-width: 1051px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileMoreOpen(false);
    };
    closeOnDesktop();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [mobileMoreOpen]);

  useEffect(() => {
    if (editingMottoSource) return;
    const fromApi = user?.motto ? normalizeMotto(user.motto) : "";
    if (fromApi) {
      setUserMotto(fromApi);
      writeStoredMotto(fromApi);
      return;
    }
    setUserMotto(readStoredMotto());
  }, [user?.motto, editingMottoSource]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const el = ltRef.current;
    if (!el) {
      setLtVisible(false);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setLtVisible(entry.isIntersecting),
      { rootMargin: "-70px 0px 0px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [showLargeTitle, pathname]);

  // Track in-app navigation so detail back buttons can use router.back()
  // when the parent route is actually the previous history entry.
  useEffect(() => {
    const stack = navStack.current;
    if (stack[stack.length - 1] !== pathname) stack.push(pathname);
    if (stack.length > 30) stack.splice(0, stack.length - 30);
  }, [pathname]);

  // Detail routes may expose an entity title via [data-page-title].
  useEffect(() => {
    if (!isDetail) {
      setPageTitle(null);
      return;
    }
    const read = () =>
      setPageTitle(
        document.querySelector("[data-page-title]")?.getAttribute("data-page-title") || null,
      );
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-page-title"], childList: true });
    return () => mo.disconnect();
  }, [isDetail, pathname]);

  const goBack = () => {
    const stack = navStack.current;
    if (detailParent && stack.length >= 2 && stack[stack.length - 2] === detailParent.href) {
      stack.pop();
      router.back();
      return;
    }
    if (detailParent) navigate(router, detailParent.href, { kind: "back" });
  };

  // iOS-style view transitions for in-app navigation on phones.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      const href = a.getAttribute("href") || "";
      if (!href.startsWith("/") || a.target === "_blank" || a.hasAttribute("download")) return;
      if (href === pathname || href.startsWith("/api") || href.startsWith("/login")) return;
      e.preventDefault();
      navigate(router, href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router, pathname]);

  useEffect(() => {
    if (editingMottoSource === "side") {
      sideEditorRef.current?.focus();
      const el = sideEditorRef.current;
      if (el) {
        const end = el.value.length;
        el.setSelectionRange(end, end);
      }
    }
  }, [editingMottoSource]);

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      writeStoredBoolean(SIDEBAR_COLLAPSED_KEY, next);
      return next;
    });
  }

  function beginMottoEdit(source: "side") {
    setMottoDraft(userMotto);
    setEditingMottoSource(source);
  }

  function saveMottoDraft() {
    if (skipMottoBlurSaveRef.current) {
      skipMottoBlurSaveRef.current = false;
      return;
    }
    const next = normalizeMotto(mottoDraft) || DEFAULT_USER_MOTTO;
    setUserMotto(next);
    writeStoredMotto(next);
    setMottoDraft(next);
    setEditingMottoSource(null);
    onPersistMotto(next);
  }

  function cancelMottoEdit() {
    skipMottoBlurSaveRef.current = true;
    setMottoDraft(userMotto);
    setEditingMottoSource(null);
  }

  function handleSideEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelMottoEdit();
    }
  }

  return (
    <div
      ref={shellRef}
      className={`${styles.homeShell} ${sidebarCollapsed ? styles.sidebarCollapsed : ""}`}
      data-life-game-shell
      data-sidebar-collapsed={sidebarCollapsed ? "true" : "false"}
    >
      <ThemeBackdrop />
      <aside className={styles.sidebar}>
        <Link href="/" className={styles.brand} aria-label="Game Life Home">
          <span className={styles.brandMark}>
            <Image
              src="/pwa/icon-192.png"
              alt="Game Life"
              width={44}
              height={44}
              className={styles.brandLogo}
              priority
              unoptimized
            />
          </span>
          <span className={styles.brandTitle}>
            <strong>GAME LIFE</strong>
          </span>
        </Link>

        <nav className={styles.nav} aria-label="主要导航">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isNavItemActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}
                title={label}
                aria-current={active ? "page" : undefined}
                aria-label={label}
              >
                <span className={styles.navIcon}>
                  <Icon size={20} strokeWidth={1.75} />
                </span>
                <span className={styles.navLabel}>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className={styles.sideQuest}>
          <button
            type="button" className={styles.guide} aria-label="和猫猫聊天" title="和猫猫聊天"
            onClick={() => useCompanionStore.getState().setChatOpen(true)}
          >
            <Image src="/art-packs/desktop-pet/cat-sleep.webp" alt="" width={126} height={63} unoptimized />
          </button>
          {editingMottoSource === "side" ? (
            <textarea
              ref={sideEditorRef}
              className={`${styles.sideQuote} ${styles.sideQuoteEditing}`}
              value={mottoDraft}
              rows={3}
              aria-label="编辑旅途寄语"
              title="编辑旅途寄语，失焦保存"
              onChange={(event) => setMottoDraft(event.target.value)}
              onBlur={saveMottoDraft}
              onKeyDown={handleSideEditorKeyDown}
            />
          ) : (
            <div
              className={styles.sideQuote}
              role="textbox"
              tabIndex={0}
              aria-label="编辑旅途寄语"
              title="点击编辑旅途寄语"
              onClick={() => beginMottoEdit("side")}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  beginMottoEdit("side");
                }
              }}
            >
              <b>{mottoLines.first}</b>
              {mottoLines.rest ? (
                <>
                  <br />
                  {mottoLines.rest}
                </>
              ) : null}
            </div>
          )}
        </div>

        <div className={styles.sidebarDock} aria-hidden="true" />

        <button
          type="button"
          className={styles.sidebarToggle}
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
        >
          {sidebarCollapsed ? <ChevronRight size={16} strokeWidth={2.6} /> : <ChevronLeft size={16} strokeWidth={2.6} />}
        </button>
      </aside>

      <header
        className={styles.topbar}
        data-scrolled={scrolled ? "true" : undefined}
        data-lt-visible={ltVisible ? "true" : undefined}
      >
        {detailParent ? (
          <button
            type="button"
            className={styles.mobileBack}
            onClick={goBack}
            aria-label={`返回${detailParent.label}`}
          >
            <ChevronLeft size={22} strokeWidth={2.4} aria-hidden />
            <span>{detailParent.label}</span>
          </button>
        ) : (
          <button
            type="button"
            className={styles.mobileAvatar}
            aria-label={`账户 · ${user?.name ?? "个人资料"}`}
            onClick={() => setAccountOpen(true)}
          >
            <Image src={avatarSrc} alt="" width={32} height={32} unoptimized />
          </button>
        )}
        <div className={styles.greeting} data-overview={isOverview || undefined}>
          <h1 title={isOverview ? "总览" : pageTitle || routeMeta?.title || "人生冒险"}>
            {isOverview ? "总览" : pageTitle || routeMeta?.title || "人生冒险"}
          </h1>
        </div>

        <div className={styles.topbarTrail}>
          {isOverview ? (
            <button
              type="button"
              data-testid="topbar-enter-3d-home"
              onClick={() => setViewMode("3d")}
              className="inline-flex items-center gap-1.5 rounded-full border border-transparent bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[var(--accent-strong)] active:translate-y-[1px]"
            >
              <Home size={14} aria-hidden="true" className="shrink-0" />
              <span><span className="hidden sm:inline">进入 </span>3D 家园</span>
            </button>
          ) : null}

          <div className={styles.statusArea}>
            <EnergyCapsule className={styles.statusCompact} />
            <Link
              href="/assets"
              className={styles.statusCompact}
              data-testid="header-living"
              data-configured={!!assets?.initialized}
              aria-label={livingChip.full}
              title={livingChip.full}
            >
              <Banknote size={17} color="var(--accent)" aria-hidden="true" />
              <span>
                <span className={livingChip.negative ? styles.statusNegative : undefined}>{livingChip.text}</span>
                {livingChip.max ? <span className={styles.statusMaximum}> / {livingChip.max}</span> : null}
              </span>
            </Link>
            <div className={styles.statusCompact} role="group" data-testid="header-xp"
              aria-label={`经验值 ${user?.xpIntoLevel ?? 0} / ${user?.xpForNext ?? 1000}，等级 ${user?.level ?? 1}`}
              title={`经验值 ${user?.xpIntoLevel ?? 0} / ${user?.xpForNext ?? 1000} · Lv.${user?.level ?? 1}`}>
              <ChartNoAxesColumnIncreasing size={17} color="var(--accent)" aria-hidden="true" />
              <span className={styles.statusLevel}>Lv.{user?.level ?? 1}</span>
              <span>{user?.xpIntoLevel ?? "—"}<span className={styles.statusMaximum}> / {user?.xpForNext ?? 1000}</span></span>
            </div>
          </div>

          <div className={styles.utility}>
            <button type="button" className={styles.compactCat} aria-label="和猫猫聊天"
              onClick={() => useCompanionStore.getState().setChatOpen(true)}>
              <Image src="/art-packs/desktop-pet/cat-awake.webp" alt="" width={38} height={28} unoptimized />
            </button>
            <span className={styles.petLauncher}>
              <DesktopPetLauncher />
            </span>
            <Link href="/routines" className={styles.utilityLink} aria-label="日程" title="日程">
              <CalendarDays size={21} />
            </Link>
            <Link href="/events" className={styles.utilityLink} aria-label="周期任务" title="周期任务">
              <Bell size={21} />
            </Link>
            <Link href="/assets" className={styles.utilityLink} aria-label="财务" title="财务">
              <Wallet size={21} />
            </Link>
            <Link
              href="/settings"
              className={styles.avatarLink}
              aria-label={`账户设置 · 等级 ${user?.level ?? 1}`}
              title={user?.name || "账户设置"}
            >
              <span className={styles.avatarWrap}>
                <span className={styles.avatar}>
                  <Image src={avatarSrc} alt="" width={30} height={30} unoptimized />
                </span>
                <span className={styles.avatarLevel}>Lv.{user?.level ?? 1}</span>
              </span>
            </Link>
          </div>
        </div>
      </header>

      <main
        className={styles.main}
        data-route={routeMeta?.prefix.replace("/", "") || "overview"}
      >
        {showLargeTitle ? (
          <div className={styles.largeTitle} ref={ltRef}>
            <h1>{routeMeta?.title}</h1>
            <div id="lifeos-large-title-actions" className={styles.largeTitleActions} />
          </div>
        ) : null}
        {children}
      </main>

      <Sheet open={accountOpen} onOpenChange={setAccountOpen}>
        <SheetContent
          className={styles.accountDialog}
          header={<SheetHeader title="账户" />}
        >
          <div className={styles.acctHeader}>
            <span className={styles.acctAvatar}>
              <Image src={avatarSrc} alt="" width={56} height={56} unoptimized />
            </span>
            <span className={styles.acctMeta}>
              <strong>{user?.name ?? "旅人"}</strong>
              <span className={styles.acctLevel}>Lv.{user?.level ?? 1}</span>
              <span className={styles.acctXpBar}>
                <span
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        ((user?.xpIntoLevel ?? 0) / Math.max(1, user?.xpForNext ?? 1000)) * 100,
                      ),
                    )}%`,
                  }}
                />
              </span>
              <span className={styles.acctXpText}>
                经验 {user?.xpIntoLevel ?? 0} / {user?.xpForNext ?? 1000}
              </span>
            </span>
          </div>
          <div className={styles.acctGroup}>
            <Link href="/assets" onClick={() => setAccountOpen(false)}>
              <span className={styles.acctIcon}><Banknote size={16} /></span>
              <span className={styles.acctLabel}>资金</span>
              <span className={styles.acctValue}>{livingChip.text}</span>
              <ChevronRight size={16} className={styles.acctChevron} />
            </Link>
            <Link href="/events" onClick={() => setAccountOpen(false)}>
              <span className={styles.acctIcon}><Bell size={16} /></span>
              <span className={styles.acctLabel}>周期任务</span>
              <ChevronRight size={16} className={styles.acctChevron} />
            </Link>
            <Link href="/routines" onClick={() => setAccountOpen(false)}>
              <span className={styles.acctIcon}><CalendarDays size={16} /></span>
              <span className={styles.acctLabel}>日程</span>
              <ChevronRight size={16} className={styles.acctChevron} />
            </Link>
            <Link href="/settings" onClick={() => setAccountOpen(false)}>
              <span className={styles.acctIcon}><Settings size={16} /></span>
              <span className={styles.acctLabel}>系统设置</span>
              <ChevronRight size={16} className={styles.acctChevron} />
            </Link>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog.Root open={mobileMoreOpen} onOpenChange={setMobileMoreOpen}>
      <nav className={styles.mobileNav} aria-label="移动端主要导航">
        {MOBILE_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || (href !== "/" && pathname.startsWith(href));
          return (
            <Link key={href} href={href} className={active ? styles.mobileActive : ""} aria-current={active ? "page" : undefined}>
              <Icon size={19} />
              <span>{label}</span>
            </Link>
          );
        })}
        <Dialog.Trigger
          type="button"
          className={!MOBILE_NAV_ITEMS.some(({ href }) => pathname === href || (href !== "/" && pathname.startsWith(href))) ? styles.mobileActive : ""}
        >
          <MoreHorizontal size={19} />
          <span>更多</span>
        </Dialog.Trigger>
      </nav>

        <SheetContent
          className={styles.morePanel}
          onOpenChange={(open) => { if (!open) setMobileMoreOpen(false); }}
          header={
            <div className={styles.moreHeader}>
              <Dialog.Title>全部功能</Dialog.Title>
              <Dialog.Close type="button" aria-label="关闭全部功能"><X size={16} /></Dialog.Close>
            </div>
          }
        >
            <div className={styles.moreLinks}>
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} onClick={() => setMobileMoreOpen(false)}>
                  <span className={styles.moreIconTile}><Icon size={20} /></span>
                  <span>{label}</span>
                </Link>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  useCompanionStore.getState().setSheetOpen(true);
                }}
              >
                <span className={styles.moreIconTile}><Timer size={20} /></span>
                <span>陪伴计时</span>
              </button>
              <button type="button" onClick={() => {
                setMobileMoreOpen(false);
                useMusicPlayerStore.getState().setPanelOpen(true);
              }}>
                <span className={styles.moreIconTile}><Music2 size={20} /></span>
                <span>音乐播放器</span>
              </button>
            </div>
            <Link className={styles.moreAllLink} href="/system" onClick={() => setMobileMoreOpen(false)}>打开全部模块 →</Link>
        </SheetContent>
      </Dialog.Root>

      <CatChat key={user?.id} />
      <CompanionBubble dockIdle={!detailParent} />
      <MusicPlayer />
    </div>
  );
}
