"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  ChevronRight,
  Copy,
  Crop,
  Globe,
  Info,
  Languages,
  LogOut,
  Palette,
  RotateCcw,
  Smartphone,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  UserRound,
  Wallet,
} from "lucide-react";
import {
  useAssets,
  useResetWallet,
  useUpdateUser,
  useUpdateWalletSettings,
  useUser,
} from "@/hooks/queries";
import { signOutAction } from "@/app/login/actions";
import { api } from "@/lib/fetcher";
import { clearFinanceGoals } from "@/lib/finance-goals-storage";
import { navigate } from "@/lib/view-transition";
import { useThemeStore } from "@/stores/theme";
import { useCompanionStore, formatMMSS } from "@/stores/companion";
import {
  DEFAULT_SETTINGS_PREFS,
  loadSettingsPrefs,
  saveSettingsPrefs,
  type SettingsPrefs,
  type TaskPriorityKey,
} from "@/lib/settings-prefs";
import { Sheet, SheetContent, SheetHeader } from "@/components/ui/sheet";
import { ActionSheet } from "@/components/ios/action-sheet";
import { AiSettingsPanel } from "./ai-settings";
import { ThemeSettings } from "./theme-settings";
import { AvatarCropDialog } from "@/components/avatar-crop-dialog";
import styles from "./page.module.css";
import { DesktopPetSettings } from "@/components/desktop-pet/desktop-pet-settings";

const APP_VERSION = "0.1.0";

const CLASSES = ["Scholar", "Athlete", "Artist", "Engineer", "Connector"] as const;

const PRIORITY_OPTIONS: { key: TaskPriorityKey; label: string }[] = [
  { key: "low", label: "低" },
  { key: "medium", label: "中" },
  { key: "high", label: "高" },
];

const SECTION_NAV = [
  { id: "settings-account", label: "账户", icon: UserRound },
  { id: "settings-ai", label: "AI 模型", icon: Sparkles },
  { id: "settings-appearance", label: "外观", icon: Palette },
  { id: "settings-preferences", label: "偏好", icon: Bell },
  { id: "settings-finance", label: "财务", icon: Wallet },
  { id: "settings-devices", label: "设备与应用", icon: Smartphone },
  { id: "settings-about", label: "关于", icon: Info },
  { id: "settings-danger", label: "账户操作", icon: LogOut },
] as const;

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function journeyDay(iso: string | null | undefined) {
  if (!iso) return 1;
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return 1;
  return Math.max(1, Math.floor((Date.now() - start) / 86_400_000) + 1);
}

function clampPct(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function redistributeFinance(
  current: { savings: number; freedom: number },
  key: "savings" | "freedom",
  next: number,
) {
  const value = clampPct(next);
  const other = key === "savings" ? "freedom" : "savings";
  return { [key]: value, [other]: 100 - value } as {
    savings: number;
    freedom: number;
  };
}

function truncateId(id: string) {
  if (id.length <= 10) return id;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

export default function SettingsPage() {
  const router = useRouter();
  const { data: user } = useUser();
  const { data: assets } = useAssets();
  const updateUser = useUpdateUser();
  const updateWallet = useUpdateWalletSettings();
  const resetWallet = useResetWallet();
  const themeConfig = useThemeStore((s) => s.config);
  const companionTimer = useCompanionStore((s) => s.timer);
  const companionStatus = companionTimer.status;

  const [prefs, setPrefs] = useState<SettingsPrefs>(DEFAULT_SETTINGS_PREFS);
  const [prefsReady, setPrefsReady] = useState(false);

  const [name, setName] = useState("");
  const [klass, setKlass] = useState<(typeof CLASSES)[number]>("Scholar");
  const [vision, setVision] = useState("");
  const [values, setValues] = useState("");
  const [identities, setIdentities] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [gender, setGender] = useState("");
  const [birthday, setBirthday] = useState("");
  const [region, setRegion] = useState("");
  const [motto, setMotto] = useState("");
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarSaveError, setAvatarSaveError] = useState<string | null>(null);
  const [finance, setFinance] = useState({ savings: 50, freedom: 50 });
  const [financeSaved, setFinanceSaved] = useState({ savings: 50, freedom: 50 });
  const [financeMsg, setFinanceMsg] = useState<string | null>(null);
  const [financeError, setFinanceError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [prefMsg, setPrefMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [activeSection, setActiveSection] = useState<string>(SECTION_NAV[0].id);
  const [sheet, setSheet] = useState<
    "profile" | "vision" | "theme" | "install" | null
  >(null);
  const [sheetMsg, setSheetMsg] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetSheetOpen, setResetSheetOpen] = useState(false);

  const hydratedUserId = useRef<string | null>(null);
  const financeHydrated = useRef(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [cropSource, setCropSource] = useState<{ file?: File; url?: string } | null>(null);
  const [cropOpen, setCropOpen] = useState(false);

  useEffect(() => {
    const loaded = loadSettingsPrefs();
    setPrefs(loaded);
    setPrefsReady(true);
    const mq = window.matchMedia("(display-mode: standalone)");
    setStandalone(mq.matches || (navigator as { standalone?: boolean }).standalone === true);
  }, []);

  useEffect(() => {
    if (!user || hydratedUserId.current === user.id) return;
    hydratedUserId.current = user.id;
    setName(user.name);
    setKlass((user.class as (typeof CLASSES)[number]) ?? "Scholar");
    setVision(user.visionStatement ?? "");
    setValues(user.coreValues.join("\n"));
    setIdentities(user.identityStatements.join("\n"));
    setAvatarUrl(user.avatarUrl ?? null);
    setGender(user.gender ?? "");
    setBirthday(user.birthday ? user.birthday.slice(0, 10) : "");
    setRegion(user.region ?? "");
    setMotto(user.motto ?? "");
  }, [user]);

  useEffect(() => {
    if (!prefsReady || !assets?.plan || financeHydrated.current) return;
    financeHydrated.current = true;
    const savings = clampPct(assets.plan.savingsRateBps / 100);
    setFinance({ savings, freedom: 100 - savings });
    setFinanceSaved({ savings, freedom: 100 - savings });
  }, [assets, prefsReady]);

  // Deep-link: /settings#settings-vision opens the vision sheet.
  useEffect(() => {
    if (window.location.hash === "#settings-ai") {
      document.getElementById("settings-ai")?.scrollIntoView({ block: "start" });
    }
    if (window.location.hash === "#settings-vision") {
      setSheet("vision");
    }
  }, []);

  // Desktop side-nav highlight follows the section in view.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        }
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    for (const { id } of SECTION_NAV) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const persistAvatar = async (nextUrl: string | null) => {
    const previous = avatarUrl;
    setAvatarUrl(nextUrl);
    setAvatarSaveError(null);
    setAvatarSaving(true);
    try {
      await updateUser.mutateAsync({ avatarUrl: nextUrl });
    } catch (e) {
      setAvatarUrl(previous);
      setAvatarSaveError((e as Error).message || "头像保存失败");
    } finally {
      setAvatarSaving(false);
    }
  };

  const uploadAvatar = (file: File) => {
    setAvatarSaveError(null);
    setCropSource({ file });
    setCropOpen(true);
  };

  const confirmAvatarCrop = async (blob: Blob) => {
    setAvatarSaveError(null);
    setAvatarSaving(true);
    try {
      const form = new FormData();
      const name = blob.type === "image/jpeg" ? "avatar.jpg" : "avatar.webp";
      form.append("file", new File([blob], name, { type: blob.type }));
      const { url } = await api<{ url: string }>("/api/upload", {
        method: "POST",
        body: form,
        backend: true,
      });
      await persistAvatar(url);
      setCropOpen(false);
      setCropSource(null);
    } catch (e) {
      setAvatarSaveError((e as Error).message || "上传失败");
    } finally {
      setAvatarSaving(false);
    }
  };

  const avatarSameOrigin = (() => {
    if (!avatarUrl || typeof window === "undefined") return false;
    try {
      const parsed = new URL(avatarUrl, window.location.href);
      return (
        parsed.origin === window.location.origin ||
        parsed.hostname.endsWith(".public.blob.vercel-storage.com")
      );
    } catch {
      return false;
    }
  })();

  const setDefaultPriority = (defaultPriority: TaskPriorityKey) => {
    setPrefs((prev) => {
      const next = { ...prev, tasks: { defaultPriority } };
      saveSettingsPrefs(next);
      return next;
    });
  };

  const handleRestore = () => {
    const next = structuredClone(DEFAULT_SETTINGS_PREFS);
    setPrefs(next);
    saveSettingsPrefs(next);
    setPrefMsg("已恢复本机默认偏好");
  };

  const saveSheet = async (which: "profile" | "vision") => {
    setSaving(true);
    setSheetMsg(null);
    setSheetError(null);
    try {
      if (which === "profile") {
        await updateUser.mutateAsync({
          name,
          class: klass,
          gender: gender || null,
          birthday: birthday || null,
          region: region || null,
          motto: motto || null,
        });
      } else {
        await updateUser.mutateAsync({
          visionStatement: vision || null,
          coreValues: values
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean),
          identityStatements: identities
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean),
        });
      }
      setSheet(null);
    } catch (e) {
      setSheetError((e as Error).message || "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const financeDirty =
    finance.savings !== financeSaved.savings ||
    finance.freedom !== financeSaved.freedom;

  const saveFinance = async () => {
    if (!assets?.plan) return;
    setFinanceMsg(null);
    setFinanceError(null);
    try {
      await updateWallet.mutateAsync({
        livingTargetCents: assets.plan.livingTargetCents,
        savingsRateBps: Math.round(finance.savings * 100),
        carryLivingTarget: assets.plan.carryLivingTarget,
      });
      setFinanceSaved(finance);
      setFinanceMsg("比例已保存");
    } catch (e) {
      setFinanceError((e as Error).message || "保存失败");
    }
  };

  const handleResetWallet = async () => {
    setResetMessage(null);
    setResetError(null);
    try {
      await resetWallet.mutateAsync();
      const localGoalsCleared = clearFinanceGoals();
      setFinance({ savings: 50, freedom: 50 });
      setFinanceSaved({ savings: 50, freedom: 50 });
      setResetMessage(localGoalsCleared
        ? "财务数据已重置。前往财务资产页可重新初始化。"
        : "钱包数据已重置，但本机财务目标未能清除。请检查浏览器存储权限。"
      );
    } catch (error) {
      setResetError((error as Error).message || "财务数据重置失败");
    }
  };

  const copyId = useCallback(async () => {
    if (!user?.id) return;
    try {
      await navigator.clipboard.writeText(user.id);
    } catch {
      // clipboard may be unavailable; still show feedback briefly
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }, [user?.id]);

  const avatarSrc =
    avatarUrl || "/art-packs/legacy-lifeos/lifeos/profile_avatar.png";
  const dayCount = journeyDay(user?.onboardedAt ?? user?.createdAt);
  const timezone = user?.timezone ?? "Asia/Shanghai";
  const livingLabel =
    assets?.plan != null
      ? `¥${(assets.plan.livingTargetCents / 100).toLocaleString("zh-CN", {
          maximumFractionDigits: 0,
        })} / 月`
      : "未设置";
  const visionPreview =
    (vision || values || identities).split("\n").find((l) => l.trim()) || "未填写";
  const wpSrc = themeConfig.wallpaper.poster ?? themeConfig.wallpaper.src;
  const wallpaperOn = themeConfig.wallpaper.kind !== "none" && !!wpSrc;

  const sheetOpen = (which: typeof sheet) => (open: boolean) => {
    setSheet(open ? which : null);
    if (open) {
      setSheetMsg(null);
      setSheetError(null);
    }
  };

  return (
    <div className={styles.page}>
      <header className={`${styles.header} wallpaper-chip ios-hide-mobile`}>
        <h1 className={styles.title}>设置</h1>
      </header>

      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="设置分组">
          {SECTION_NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`${styles.navItem} ${activeSection === id ? styles.navActive : ""}`}
              onClick={() => scrollToSection(id)}
            >
              <Icon size={15} strokeWidth={1.75} />
              {label}
            </button>
          ))}
        </nav>

        <div className={styles.main}>
          {/* 1. 账户 */}
          <section id="settings-account" className={styles.grp}>
            <div className={styles.grpBody}>
              <div className={styles.profileHead}>
                <div className={styles.avatarWrap}>
                  <Image
                    src={avatarSrc}
                    alt=""
                    fill
                    sizes="64px"
                    className={styles.avatarImg}
                    unoptimized
                  />
                  <button
                    type="button"
                    className={styles.avatarBtn}
                    title="上传头像"
                    disabled={avatarSaving}
                    onClick={() => avatarInputRef.current?.click()}
                  >
                    <Upload size={12} />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className={styles.fileInput}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadAvatar(f);
                      e.target.value = "";
                    }}
                  />
                  {avatarSameOrigin ? (
                    <button
                      type="button"
                      className={styles.avatarAdjust}
                      title="调整当前头像"
                      disabled={avatarSaving}
                      onClick={() => {
                        setAvatarSaveError(null);
                        setCropSource({ url: avatarUrl! });
                        setCropOpen(true);
                      }}
                    >
                      <Crop size={12} />
                    </button>
                  ) : null}
                </div>
                <div className={styles.profileMain}>
                  <h3 className={styles.name}>{user?.name ?? "旅人"}</h3>
                  <p className={styles.profileSub}>
                    Lv.{user?.level ?? 1} · {user?.class ?? "Scholar"} · 探索期第{" "}
                    {dayCount} 天
                  </p>
                  <p className={styles.profileSub}>{user?.email ?? "—"}</p>
                </div>
                <ChevronRight className={styles.schev} aria-hidden />
              </div>
              <button type="button" className={styles.srow} onClick={() => sheetOpen("profile")(true)}>
                <span className={`${styles.sicon} ${styles.siconAccent}`}><UserRound size={16} /></span>
                <span className={styles.smain}>
                  <span className={styles.stitle}>编辑资料</span>
                </span>
                <ChevronRight className={styles.schev} aria-hidden />
              </button>
              <button
                type="button"
                id="settings-vision"
                className={styles.srow}
                onClick={() => sheetOpen("vision")(true)}
              >
                <span className={`${styles.sicon} ${styles.siconPurple}`}><Sparkles size={16} /></span>
                <span className={styles.smain}>
                  <span className={styles.stitle}>愿景与身份</span>
                  <span className={styles.ssub}>{visionPreview}</span>
                </span>
                <ChevronRight className={styles.schev} aria-hidden />
              </button>
            </div>
            {avatarSaveError ? (
              <p className={styles.sfoot}>{avatarSaveError}</p>
            ) : null}
            <AvatarCropDialog
              open={cropOpen}
              onOpenChange={setCropOpen}
              source={cropSource}
              busy={avatarSaving}
              onConfirm={(blob) => void confirmAvatarCrop(blob)}
            />
          </section>

          <section id="settings-ai" className={styles.grp}>
            <h2 className={styles.grpTitle}>AI 模型</h2>
            <AiSettingsPanel key={user?.id} />
          </section>

          {/* 2. 外观 */}
          <section id="settings-appearance" className={styles.grp}>
            <h2 className={styles.grpTitle}>外观</h2>
            <button
              type="button"
              className={`${styles.srow} ${styles.themeMobileRow}`}
              onClick={() => sheetOpen("theme")(true)}
            >
              <span className={styles.themeThumb}>
                {wallpaperOn ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={wpSrc} alt="" className={styles.themeThumbImg} />
                ) : (
                  <Palette size={16} />
                )}
              </span>
              <span className={styles.smain}>
                <span className={styles.stitle}>主题与壁纸</span>
              </span>
              <span className={styles.themeDots}>
                <i style={{ background: "var(--accent)" }} />
                <i style={{ background: "var(--bg-card)" }} />
                <i style={{ background: "var(--fg)" }} />
              </span>
              <ChevronRight className={styles.schev} aria-hidden />
            </button>
            <div className={`${styles.grpBody} ${styles.themeDesktop}`}>
              <ThemeSettings />
            </div>
          </section>

          {/* 3. 偏好 */}
          <section id="settings-preferences" className={styles.grp}>
            <h2 className={styles.grpTitle}>偏好</h2>
            <div className={styles.grpBody}>
              <div className={`${styles.srow} ${styles.srowStatic}`}>
                <span className={`${styles.sicon} ${styles.siconAccent}`}><Bell size={16} /></span>
                <span className={styles.smain}>
                  <span className={styles.stitle}>新建任务默认优先级</span>
                </span>
                <span className={styles.seg} role="group" aria-label="默认优先级">
                  {PRIORITY_OPTIONS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      className={styles.segBtn}
                      data-selected={prefs.tasks.defaultPriority === key || undefined}
                      onClick={() => setDefaultPriority(key)}
                    >
                      {label}
                    </button>
                  ))}
                </span>
              </div>
              <div className={`${styles.srow} ${styles.srowStatic}`}>
                <span className={`${styles.sicon} ${styles.siconBlue}`}><Globe size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>时区</span></span>
                <span className={styles.sval}>{timezone}</span>
              </div>
              <div className={`${styles.srow} ${styles.srowStatic}`}>
                <span className={`${styles.sicon} ${styles.siconGray}`}><Languages size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>语言</span></span>
                <span className={styles.sval}>简体中文</span>
              </div>
              <button
                type="button"
                className={`${styles.srow} ${styles.srowPlain}`}
                onClick={handleRestore}
              >
                <span className={`${styles.sicon} ${styles.siconGray}`}><RotateCcw size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>恢复默认偏好</span></span>
              </button>
            </div>
            <p className={styles.sfoot}>仅重置本机偏好，不影响资料、主题和财务。</p>
            {prefMsg ? <p className={styles.sfoot}>{prefMsg}</p> : null}
          </section>

          {/* 4. 财务 */}
          <section id="settings-finance" className={styles.grp}>
            <h2 className={styles.grpTitle}>财务</h2>
            <div className={styles.grpBody}>
              <div className={`${styles.srow} ${styles.srowStatic} ${styles.srowTall}`}>
                <span className={`${styles.sicon} ${styles.siconGold}`}><Wallet size={16} /></span>
                <div className={styles.smain}>
                  <div className={styles.sliderHead}>
                    <span>储蓄池</span>
                    <span className={styles.sval}>{finance.savings}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={finance.savings}
                    className={`${styles.slider} ${styles.sliderTrackSavings}`}
                    style={{ "--fill": `${finance.savings}%` } as CSSProperties}
                    onChange={(e) =>
                      setFinance((prev) =>
                        redistributeFinance(prev, "savings", Number(e.target.value)),
                      )
                    }
                  />
                  <div className={styles.sliderHead}>
                    <span>自由池</span>
                    <span className={styles.sval}>{finance.freedom}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={finance.freedom}
                    className={`${styles.slider} ${styles.sliderTrackFreedom}`}
                    style={{ "--fill": `${finance.freedom}%` } as CSSProperties}
                    onChange={(e) =>
                      setFinance((prev) =>
                        redistributeFinance(prev, "freedom", Number(e.target.value)),
                      )
                    }
                  />
                </div>
              </div>
              {financeDirty ? (
                <button
                  type="button"
                  className={`${styles.srow} ${styles.srowPlain}`}
                  disabled={updateWallet.isPending}
                  onClick={() => void saveFinance()}
                >
                  <span className={styles.smain}>
                    <span className={styles.stitle}>
                      {updateWallet.isPending ? "保存中…" : "保存比例"}
                    </span>
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                className={styles.srow}
                onClick={() => navigate(router, "/assets")}
              >
                <span className={`${styles.sicon} ${styles.siconBlue}`}><Wallet size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>生活费目标</span></span>
                <span className={styles.sval}>{livingLabel}</span>
                <ChevronRight className={styles.schev} aria-hidden />
              </button>
            </div>
            <p className={styles.sfoot}>生活费按金额在资产页管理；储蓄与自由比例合计 100%。</p>
            {financeMsg ? <p className={styles.sfoot}>{financeMsg}</p> : null}
            {financeError ? <p className={`${styles.sfoot} ${styles.sfootErr}`}>{financeError}</p> : null}
          </section>

          {/* 5. 设备与应用 */}
          <section id="settings-devices" className={styles.grp}>
            <h2 className={styles.grpTitle}>设备与应用</h2>
            <div className={styles.grpBody}>
              {standalone ? (
                <div className={`${styles.srow} ${styles.srowStatic}`}>
                  <span className={`${styles.sicon} ${styles.siconAccent}`}><Smartphone size={16} /></span>
                  <span className={styles.smain}><span className={styles.stitle}>添加到主屏幕</span></span>
                  <span className={styles.sval}>已安装 ✓</span>
                </div>
              ) : (
                <button
                  type="button"
                  className={styles.srow}
                  onClick={() => sheetOpen("install")(true)}
                >
                  <span className={`${styles.sicon} ${styles.siconAccent}`}><Smartphone size={16} /></span>
                  <span className={styles.smain}><span className={styles.stitle}>添加到主屏幕</span></span>
                  <ChevronRight className={styles.schev} aria-hidden />
                </button>
              )}
              <button
                type="button"
                className={`${styles.srow} ${styles.companionRow}`}
                onClick={() => useCompanionStore.getState().setSheetOpen(true)}
              >
                <span className={`${styles.sicon} ${styles.siconGold}`}><Timer size={16} /></span>
                <span className={styles.smain}>
                  <span className={styles.stitle}>陪伴计时</span>
                </span>
                <span className={styles.sval}>
                  {companionStatus === "running"
                    ? `${companionTimer.phase === "work" ? "专注中" : "休息中"} · ${formatMMSS(companionTimer.remainingMs)}`
                    : companionStatus === "paused"
                      ? `已暂停 · ${formatMMSS(companionTimer.remainingMs)}`
                      : companionStatus === "finished"
                        ? "已完成一段"
                        : "未开始"}
                </span>
                <ChevronRight className={styles.schev} aria-hidden />
              </button>
              <div className={styles.petEmbed}>
                <DesktopPetSettings embedded />
              </div>
            </div>
          </section>

          {/* 6. 关于 */}
          <section id="settings-about" className={styles.grp}>
            <h2 className={styles.grpTitle}>关于</h2>
            <div className={styles.grpBody}>
              <div className={`${styles.srow} ${styles.srowStatic}`}>
                <span className={`${styles.sicon} ${styles.siconGray}`}><Info size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>账号 ID</span></span>
                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={() => void copyId()}
                >
                  <span className={styles.sval}>{user?.id ? truncateId(user.id) : "—"}</span>
                  <Copy size={14} />
                  {copied ? <span className={styles.copied}>已复制</span> : null}
                </button>
              </div>
              <div className={`${styles.srow} ${styles.srowStatic}`}>
                <span className={`${styles.sicon} ${styles.siconGray}`}><CalendarDays size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>注册日</span></span>
                <span className={styles.sval}>{formatDate(user?.createdAt)}</span>
              </div>
              <div className={`${styles.srow} ${styles.srowStatic}`}>
                <span className={`${styles.sicon} ${styles.siconGray}`}><Sparkles size={16} /></span>
                <span className={styles.smain}><span className={styles.stitle}>版本</span></span>
                <span className={styles.sval}>{APP_VERSION}</span>
              </div>
            </div>
          </section>

          {/* 7. 账户操作 */}
          <section id="settings-danger" className={styles.grp}>
            <div className={styles.grpBody}>
              <button
                type="button"
                className={`${styles.srow} ${styles.srowDanger}`}
                disabled={resetWallet.isPending}
                onClick={() => setResetSheetOpen(true)}
              >
                <span className={styles.stitle}>
                  {resetWallet.isPending ? "重置中…" : "重置财务数据"}
                </span>
              </button>
              <form action={signOutAction} className={styles.signOutForm}>
                <button type="submit" className={`${styles.srow} ${styles.srowDanger}`}>
                  <span className={`${styles.sicon} ${styles.siconDanger}`}><Trash2 size={16} /></span>
                  <span className={styles.stitle}>退出登录</span>
                </button>
              </form>
            </div>
            {resetMessage ? <p className={styles.sfoot}>{resetMessage}</p> : null}
            {resetError ? <p className={`${styles.sfoot} ${styles.sfootErr}`}>{resetError}</p> : null}
          </section>
        </div>
      </div>

      {/* 编辑资料 sheet */}
      <Sheet open={sheet === "profile"} onOpenChange={sheetOpen("profile")}>
        <SheetContent
          className={styles.sheetDialog}
          header={
            <SheetHeader
              title="编辑资料"
              left={<button type="button" className={styles.sheetNavBtn} onClick={() => setSheet(null)}>取消</button>}
              right={<button type="button" className={styles.sheetNavBtn} disabled={saving} onClick={() => void saveSheet("profile")}>{saving ? "保存中…" : "保存"}</button>}
            />
          }
        >
          <div className={styles.sheetForm}>
            <div className={styles.sheetGroup}>
              <p className={styles.sheetGroupTitle}>基本资料</p>
              <label className={styles.sheetField}>
                <span className={styles.sheetLabel}>昵称</span>
                <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className={styles.sheetField}>
                <span className={styles.sheetLabel}>职业</span>
                <select
                  className={styles.select}
                  value={klass}
                  onChange={(e) => setKlass(e.target.value as (typeof CLASSES)[number])}
                >
                  {CLASSES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className={styles.sheetField}>
                <span className={styles.sheetLabel}>性别</span>
                <input className={styles.input} value={gender} onChange={(e) => setGender(e.target.value)} placeholder="男 / 女 / 其他" maxLength={20} />
              </label>
              <label className={styles.sheetField}>
                <span className={styles.sheetLabel}>生日</span>
                <input className={styles.input} type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
              </label>
              <label className={styles.sheetField}>
                <span className={styles.sheetLabel}>地区</span>
                <input className={styles.input} value={region} onChange={(e) => setRegion(e.target.value)} maxLength={60} />
              </label>
            </div>
            <div className={styles.sheetGroup}>
              <p className={styles.sheetGroupTitle}>人生信条</p>
              <label className={styles.sheetField}>
                <textarea className={styles.textarea} value={motto} onChange={(e) => setMotto(e.target.value)} rows={2} maxLength={280} />
              </label>
            </div>
            {sheetError ? <p className={styles.error}>{sheetError}</p> : null}
            {sheetMsg ? <p className={styles.saveMsg}>{sheetMsg}</p> : null}
            <button
              type="button"
              className={styles.sheetSave}
              disabled={saving}
              onClick={() => void saveSheet("profile")}
            >
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* 愿景与身份 sheet */}
      <Sheet open={sheet === "vision"} onOpenChange={sheetOpen("vision")}>
        <SheetContent
          className={styles.sheetDialog}
          header={
            <SheetHeader
              title="愿景与身份"
              left={<button type="button" className={styles.sheetNavBtn} onClick={() => setSheet(null)}>取消</button>}
              right={<button type="button" className={styles.sheetNavBtn} disabled={saving} onClick={() => void saveSheet("vision")}>{saving ? "保存中…" : "保存"}</button>}
            />
          }
        >
          <div className={styles.sheetForm}>
            <div className={styles.sheetGroup}>
              <p className={styles.sheetGroupTitle}>十年愿景</p>
              <label className={styles.sheetField}>
                <textarea className={styles.textarea} value={vision} onChange={(e) => setVision(e.target.value)} rows={3} />
              </label>
            </div>
            <div className={styles.sheetGroup}>
              <p className={styles.sheetGroupTitle}>核心价值观（每行一条）</p>
              <label className={styles.sheetField}>
                <textarea className={styles.textarea} value={values} onChange={(e) => setValues(e.target.value)} rows={4} />
              </label>
            </div>
            <div className={styles.sheetGroup}>
              <p className={styles.sheetGroupTitle}>身份声明（每行一条）</p>
              <label className={styles.sheetField}>
                <textarea className={styles.textarea} value={identities} onChange={(e) => setIdentities(e.target.value)} rows={4} />
              </label>
            </div>
            {sheetError ? <p className={styles.error}>{sheetError}</p> : null}
            <button
              type="button"
              className={styles.sheetSave}
              disabled={saving}
              onClick={() => void saveSheet("vision")}
            >
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* 主题 sheet（移动端） */}
      <Sheet open={sheet === "theme"} onOpenChange={sheetOpen("theme")}>
        <SheetContent
          className={styles.sheetTheme}
          header={
            <SheetHeader
              title="外观"
              left={<button type="button" className={styles.sheetNavBtn} onClick={() => setSheet(null)}>完成</button>}
            />
          }
        >
          <div className={styles.sheetThemeWrap}>
            <ThemeSettings mobile />
          </div>
        </SheetContent>
      </Sheet>

      {/* 安装步骤 sheet */}
      <Sheet open={sheet === "install"} onOpenChange={sheetOpen("install")}>
        <SheetContent
          className={styles.sheetDialog}
          header={
            <SheetHeader
              title="添加到主屏幕"
              left={<button type="button" className={styles.sheetNavBtn} onClick={() => setSheet(null)}>完成</button>}
            />
          }
        >
          <div className={styles.sheetForm}>
            <ol className={styles.installList}>
              <li>iPhone / iPad：在 Safari 打开 LifeOS。</li>
              <li>点分享，选择「添加到主屏幕」，开启「作为网页 App 打开」（如有）。</li>
              <li>确认添加。以后点击主屏幕的 LifeOS 图标即可。</li>
            </ol>
            <p className={styles.sfoot}>
              Android 或电脑端也可在浏览器菜单中寻找安装选项。数据仍通过原账户同步，首次独立打开可能需要登录。
            </p>
          </div>
        </SheetContent>
      </Sheet>

      <ActionSheet
        open={resetSheetOpen}
        onOpenChange={setResetSheetOpen}
        title="确定重置财务数据吗？所有资金池余额、财务流水和月度预算将永久删除，之后需重新初始化。"
        actions={[
          {
            label: "重置财务数据",
            destructive: true,
            onSelect: () => void handleResetWallet(),
          },
        ]}
      />
    </div>
  );
}
