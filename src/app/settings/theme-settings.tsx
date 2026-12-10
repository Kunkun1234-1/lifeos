"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Palette, Play, Upload, Video } from "lucide-react";
import { THEME_COLORS, saveSettingsPrefs, loadSettingsPrefs, type ThemeColorKey } from "@/lib/settings-prefs";
import { useThemeStore } from "@/stores/theme";
import {
  DEFAULT_PORTRAIT_URL,
  defaultThemeConfig,
  resolveTokens,
  type ThemeTokens,
} from "@/lib/theme";
import { paletteFromFile, paletteFromImageUrl, posterFromVideoFile } from "@/lib/theme-media";
import { uploadImage, uploadVideo } from "@/lib/upload";
import { FocalPicker } from "@/components/focal-picker";
import styles from "./page.module.css";

type WallpaperPreset = {
  id: string;
  name: string;
  kind: "image" | "video";
  src: string;
  poster: string | null;
};

export function ThemeSettings() {
  const config = useThemeStore((s) => s.config);
  const updateTheme = useThemeStore((s) => s.updateTheme);
  const [presets, setPresets] = useState<WallpaperPreset[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [focalTab, setFocalTab] = useState<"desktop" | "mobile">("desktop");
  const videoInputRef = useRef<HTMLInputElement>(null);
  const portraitInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/themes/test/manifest.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: WallpaperPreset[]) => setPresets(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  const selectPreset = async (preset: WallpaperPreset) => {
    setError(null);
    setBusy(preset.id);
    try {
      const src = preset.kind === "video" ? preset.poster : preset.src;
      let auto: ThemeTokens | null = null;
      try {
        auto = src ? await paletteFromImageUrl(src) : null;
      } catch {
        auto = null;
      }
      updateTheme({
        wallpaper: {
          kind: preset.kind,
          src: preset.src,
          poster: preset.poster,
          presetId: preset.id,
        },
        ...(auto ? { palette: { mode: "auto", auto } } : {}),
      });
    } finally {
      setBusy(null);
    }
  };

  const uploadWallpaper = async (rawFile: File, kind: "image" | "video") => {
    setError(null);
    setBusy("upload");
    try {
      const buf = await rawFile.arrayBuffer();
      const file = new File([buf], rawFile.name || (kind === "video" ? "wallpaper.mp4" : "wallpaper.jpg"), {
        type: rawFile.type || (kind === "video" ? "video/mp4" : "image/jpeg"),
      });
      let auto: ThemeTokens | null = null;
      try {
        auto = await paletteFromFile(file);
      } catch {
        auto = null;
      }
      let src: string;
      let poster: string | null = null;
      if (kind === "video") {
        try {
          const posterBlob = await posterFromVideoFile(file);
          const posterFile = new File([posterBlob], "poster.webp", {
            type: posterBlob.type || "image/webp",
          });
          poster = (await uploadImage(posterFile)).url;
        } catch {
          poster = null;
        }
        src = (await uploadVideo(file)).url;
      } else {
        src = (await uploadImage(file)).url;
      }
      updateTheme({
        wallpaper: { kind, src, poster, presetId: null },
        ...(auto ? { palette: { mode: "auto", auto } } : {}),
      });
    } catch (e) {
      setError((e as Error).message || "上传失败");
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = "";
      if (videoInputRef.current) videoInputRef.current.value = "";
      setBusy(null);
    }
  };

  const uploadPortrait = async (rawFile: File) => {
    setError(null);
    setBusy("portrait");
    try {
      const buf = await rawFile.arrayBuffer();
      const file = new File([buf], rawFile.name || "portrait.jpg", {
        type: rawFile.type || "image/jpeg",
      });
      const { url } = await uploadImage(file);
      updateTheme({ portraitUrl: url });
    } catch (e) {
      setError((e as Error).message || "上传失败");
    } finally {
      if (portraitInputRef.current) portraitInputRef.current.value = "";
      setBusy(null);
    }
  };

  const setPaletteMode = (mode: "auto" | ThemeColorKey) => {
    if (mode !== "auto") {
      const prefs = loadSettingsPrefs();
      prefs.appearance.color = mode;
      saveSettingsPrefs(prefs);
    }
    updateTheme({ palette: { mode } });
  };

  const wp = config.wallpaper;
  const tokens = resolveTokens(config);
  const wallpaperOn = wp.kind !== "none" && !!wp.src;
  const previewImage = wp.kind === "video" ? wp.poster : wp.src;

  return (
    <section id="settings-appearance" className={styles.card}>
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <Palette size={15} strokeWidth={1.75} />
          主题与壁纸
        </h2>
      </div>

      <div className={styles.themeCols}>
      <div className={styles.themeColLeft}>
      <div className={styles.themePreview}>
        {wallpaperOn && previewImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewImage}
            alt=""
            className={styles.themePreviewImage}
            style={{ objectPosition: `${wp.focalX}% ${wp.focalY}%` }}
          />
        ) : null}
        <div className={styles.themePreviewWash} />
        <div className={styles.themePreviewCard}>
          <span className={styles.themePreviewText}>玻璃卡片预览</span>
          <span
            className={styles.themePreviewBtn}
            style={{ background: tokens.accent }}
          >
            主题按钮
          </span>
        </div>
      </div>
      {wallpaperOn && previewImage ? (
        <div className={`${styles.focalBlock} ${styles.focalBlockWall}`}>
          <div className={styles.focalTabs} role="tablist" aria-label="裁剪位置">
            <button
              type="button"
              role="tab"
              aria-selected={focalTab === "desktop"}
              className={focalTab === "desktop" ? styles.focalTabActive : styles.focalTab}
              onClick={() => setFocalTab("desktop")}
            >
              电脑
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={focalTab === "mobile"}
              className={focalTab === "mobile" ? styles.focalTabActive : styles.focalTab}
              onClick={() => setFocalTab("mobile")}
            >
              手机
            </button>
          </div>
          <div className={styles.focalLayout}>
            <FocalPicker
              className={styles.focalPicker}
              src={previewImage}
              aspect={focalTab === "desktop" ? 16 / 10 : 390 / 844}
              value={
                focalTab === "desktop"
                  ? { x: wp.focalX, y: wp.focalY }
                  : { x: wp.mobileFocalX ?? wp.focalX, y: wp.mobileFocalY ?? wp.focalY }
              }
              onChange={(f) =>
                updateTheme({
                  wallpaper:
                    focalTab === "desktop"
                      ? { focalX: Math.round(f.x), focalY: Math.round(f.y) }
                      : { mobileFocalX: Math.round(f.x), mobileFocalY: Math.round(f.y) },
                })
              }
            />
            {focalTab === "mobile" ? (
              <div className={styles.phonePreview}>
                <div className={styles.phoneFrame}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewImage}
                    alt="手机端预览"
                    style={{
                      objectFit: "cover",
                      objectPosition: `${wp.mobileFocalX ?? wp.focalX}% ${wp.mobileFocalY ?? wp.focalY}%`,
                    }}
                  />
                  <div className={styles.phoneWash} />
                </div>
              </div>
            ) : null}
          </div>
          <p className={styles.hint}>
            拖动高亮区域，选择{focalTab === "desktop" ? "电脑端" : "手机端"}实际显示的范围。
          </p>
        </div>
      ) : null}
      </div>
      <div className={styles.themeColRight}>
      <p className={styles.sectionLabel}>壁纸</p>
      <div className={styles.wallGrid}>
        <button
          type="button"
          className={`${styles.wallTile} ${!wallpaperOn ? styles.wallTileActive : ""}`}
          onClick={() =>
            updateTheme({
              wallpaper: { kind: "none", src: null, poster: null, presetId: null },
              palette: { mode: loadSettingsPrefs().appearance.color },
            })
          }
        >
          <span className={styles.wallTileEmpty}>无壁纸</span>
        </button>
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.name}
            className={`${styles.wallTile} ${wp.presetId === p.id ? styles.wallTileActive : ""}`}
            disabled={busy === p.id}
            onClick={() => void selectPreset(p)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.kind === "video" ? (p.poster ?? p.src) : p.src} alt={p.name} className={styles.wallTileImg} />
            {p.kind === "video" ? (
              <span className={styles.wallTileBadge}><Play size={10} /></span>
            ) : null}
            <span className={styles.wallTileName}>{p.name}</span>
          </button>
        ))}
        <button
          type="button"
          className={styles.wallTile}
          disabled={busy === "upload"}
          onClick={() => imageInputRef.current?.click()}
        >
          <span className={styles.wallTileAction}><ImagePlus size={16} />上传图片</span>
        </button>
        <button
          type="button"
          className={styles.wallTile}
          disabled={busy === "upload"}
          onClick={() => videoInputRef.current?.click()}
        >
          <span className={styles.wallTileAction}><Video size={16} />上传视频</span>
        </button>
      </div>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className={styles.fileInput}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadWallpaper(f, "image");
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm"
        className={styles.fileInput}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadWallpaper(f, "video");
        }}
      />

      <div className={styles.sliderBlock}>
        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <span>壁纸可见度</span>
            <span>{Math.round(wp.visibility * 100)}%</span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            value={Math.round(wp.visibility * 100)}
            className={styles.slider}
            onChange={(e) =>
              updateTheme({ wallpaper: { visibility: Number(e.target.value) / 100 } })
            }
          />
        </div>
        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <span>背景模糊</span>
            <span>{wp.blur}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            value={wp.blur}
            className={styles.slider}
            onChange={(e) => updateTheme({ wallpaper: { blur: Number(e.target.value) } })}
          />
        </div>
        <div className={styles.sliderRow}>
          <div className={styles.sliderHead}>
            <span>卡片不透明度</span>
            <span>{Math.round(config.surface.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={55}
            max={98}
            value={Math.round(config.surface.opacity * 100)}
            className={styles.slider}
            onChange={(e) =>
              updateTheme({ surface: { opacity: Number(e.target.value) / 100 } })
            }
          />
        </div>
      </div>

      <div className={styles.toggleRow}>
        <span className={styles.toggleLabel}>手机端播放动态壁纸</span>
        <button
          type="button"
          role="switch"
          aria-checked={wp.videoOnMobile}
          className={`${styles.switch} ${wp.videoOnMobile ? styles.switchOn : ""}`}
          onClick={() => updateTheme({ wallpaper: { videoOnMobile: !wp.videoOnMobile } })}
        >
          <span className={styles.switchThumb} />
        </button>
      </div>

      <p className={styles.sectionLabel}>配色</p>
      <div className={styles.swatchRow}>
        <button
          type="button"
          title="跟随壁纸"
          aria-label="跟随壁纸"
          className={`${styles.swatch} ${styles.swatchAuto} ${config.palette.mode === "auto" ? styles.swatchActive : ""}`}
          style={{
            background: config.palette.auto
              ? `linear-gradient(135deg, ${config.palette.auto.accent} 0%, ${config.palette.auto.gold} 100%)`
              : undefined,
          }}
          onClick={() => setPaletteMode("auto")}
        >
          {config.palette.mode === "auto" ? (
            <span className={styles.swatchCheck}><Check size={14} strokeWidth={3} /></span>
          ) : null}
        </button>
        {THEME_COLORS.map((c) => (
          <button
            key={c.key}
            type="button"
            title={c.label}
            aria-label={c.label}
            className={`${styles.swatch} ${config.palette.mode === c.key ? styles.swatchActive : ""}`}
            style={{ background: c.color }}
            onClick={() => setPaletteMode(c.key)}
          >
            {config.palette.mode === c.key ? (
              <span className={styles.swatchCheck}><Check size={14} strokeWidth={3} /></span>
            ) : null}
          </button>
        ))}
      </div>
      {config.palette.mode === "auto" && config.palette.auto ? (
        <p className={styles.hint}>
          跟随壁纸：
          {(["accent", "accentStrong", "gold", "goldBright"] as const).map((k) => (
            <span
              key={k}
              className={styles.autoSwatch}
              style={{ background: config.palette.auto![k] }}
            />
          ))}
        </p>
      ) : null}
      </div>
      </div>

      <p className={styles.sectionLabel}>立绘</p>
      <div className={styles.portraitRow}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={config.portraitUrl || DEFAULT_PORTRAIT_URL}
          alt="当前立绘"
          className={styles.portraitThumb}
        />
        <div className={styles.portraitActions}>
          <button
            type="button"
            className={styles.btnGhost}
            disabled={busy === "portrait"}
            onClick={() => portraitInputRef.current?.click()}
          >
            <Upload size={14} /> 上传立绘
          </button>
          <button
            type="button"
            className={styles.btnGhost}
            disabled={!config.portraitUrl}
            onClick={() => updateTheme({ portraitUrl: null })}
          >
            恢复默认
          </button>
        </div>
      </div>
      <input
        ref={portraitInputRef}
        type="file"
        accept="image/*"
        className={styles.fileInput}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadPortrait(f);
        }}
      />
      <div
        className={`${styles.focalBlock} ${styles.portraitFocal} ${
          config.portraitUrl ? "" : styles.portraitFocalDefault
        }`}
      >
        <FocalPicker
          src={config.portraitUrl || DEFAULT_PORTRAIT_URL}
          aspect={3 / 4}
          value={{
            x: config.portraitFocalX ?? 50,
            y: config.portraitFocalY ?? 50,
          }}
          onChange={(f) =>
            updateTheme({
              portraitFocalX: Math.round(f.x),
              portraitFocalY: Math.round(f.y),
            })
          }
        />
        <p className={styles.hint}>拖动调整立绘在卡片中的显示位置。</p>
      </div>

      {error ? <p className={styles.error}>{error}</p> : null}

      <div className={styles.cardActions}>
        <button
          type="button"
          className={styles.btnGhost}
          onClick={() =>
            updateTheme(
              defaultThemeConfig(loadSettingsPrefs().appearance.color),
            )
          }
        >
          恢复默认主题
        </button>
      </div>
    </section>
  );
}
