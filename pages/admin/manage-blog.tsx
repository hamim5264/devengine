import AdminOverlay from "@/components/admin/AdminOverlay";
import { AdminSelect } from "@/components/admin/AdminFormControls";
import { onAdminPageAccess } from "@/lib/services/staffAuth";
import React, { useEffect, useMemo, useState, useRef } from "react";
import Head from "next/head";
import AdminLayout from "@/components/AdminLayout";
import Link from "next/link";
import { useRouter } from "next/router";
import { auth } from "@/lib/firebase";
import HelixLoader from "@/components/HelixLoader";
import {
  BlogPost,
  BlogCategory,
  GridSpanType,
  GridSpanInfo,
  BLOG_CATEGORY_CONFIG,
  getBlogCategoryDetails,
  GRID_SPAN_CONFIG,
  BlogCategoryItem,
} from "@/types/blog";
import {
  getAllBlogs,
  createBlog,
  updateBlog,
  deleteBlog,
  seedInitialBlogs,
  sortBlogList,
  normalizeBlogTitle,
} from "@/lib/services/blogService";
import { moveToBin } from "@/lib/services/binService";
import {
  getSavedAuthors,
  uploadAuthorAvatar,
  type BlogAuthorProfile,
} from "@/lib/services/authorService";
import {
  getCustomBlogCategories,
  saveCustomBlogCategory,
  deleteCustomBlogCategory,
  getAllBlogCategories,
  CATEGORY_COLOR_PRESETS,
  DEFAULT_BLOG_CATEGORIES,
} from "@/lib/services/blogCategoryService";

const ADMIN_EMAIL =
  process.env.NEXT_PUBLIC_ADMIN_EMAIL || "hamim.leon@gmail.com";

const GRID_SPANS: { id: GridSpanType; label: string; tag: string; icon: string }[] = Object.values(GRID_SPAN_CONFIG).map((style) => ({ id: style.id, label: style.isNew ? `${style.label} · NEW` : style.label, tag: style.tag, icon: style.icon }));
const GRID_STYLE_COUNT = Object.keys(GRID_SPAN_CONFIG).length;
const NEW_GRID_STYLE_COUNT = Object.values(GRID_SPAN_CONFIG).filter((style) => style.isNew).length;
// Newest collection first so it is easy to discover in the picker.
const ORDERED_GRID_STYLES = [...Object.values(GRID_SPAN_CONFIG)].sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)));

const EMPTY_FORM: Omit<BlogPost, "id" | "createdAt" | "updatedAt"> = {
  slug: "",
  title: "",
  subtitle: "",
  excerpt: "",
  content: "",
  category: "SUCCESS_STORY",
  coverImage:
    "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?q=80&w=1200&auto=format&fit=crop",
  author: {
    name: "MD. ABDUL HAMIM LEON",
    role: "Founder & Lead Architect",
    avatarUrl: "/assets/DevEngine-emblem.png",
  },
  readTime: "5 min read",
  featured: false,
  pinned: false,
  gridSpan: "normal",
  tags: ["Architecture", "Engineering"],
  order: 1,
  isPublished: true,
  publishedAt: new Date().toISOString(),
};

function BlogCoverPreview({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(!src);

  useEffect(() => {
    setFailed(!src);
  }, [src]);

  return (
    <div className="relative aspect-[16/8.5] overflow-hidden bg-[var(--devengine-raised)]">
      {!failed ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.035]"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[linear-gradient(135deg,var(--devengine-raised),var(--devengine-soft))] px-5 text-center">
          <span className="material-symbols-outlined text-3xl text-[#2cecf7]" aria-hidden="true">image</span>
          <span className="line-clamp-2 text-xs font-medium text-[var(--devengine-muted)]">{title}</span>
        </div>
      )}
    </div>
  );
}

const getReadTimeMinutes = (readTime: string) =>
  Math.max(1, Number.parseInt(readTime, 10) || 5);

const formatReadTime = (minutes: number) => `${Math.max(1, minutes)} min read`;

function PublicGridStylePreview({ info }: { info: GridSpanInfo }) {
  const palettes: Record<GridSpanType, string> = {
    normal: "linear-gradient(135deg, #2cecf7 0%, #1677d2 56%, #172554 100%)",
    wide: "linear-gradient(135deg, #14b8a6 0%, #0e7490 55%, #172554 100%)",
    tall: "linear-gradient(155deg, #f97316 0%, #db2777 52%, #4c1d95 100%)",
    hero: "linear-gradient(135deg, #2cecf7 0%, #2563eb 48%, #312e81 100%)",
    split: "linear-gradient(135deg, #22c55e 0%, #0891b2 50%, #1d4ed8 100%)",
    quad: "linear-gradient(145deg, #f59e0b 0%, #ea580c 44%, #be123c 100%)",
    spotlight: "linear-gradient(145deg, #2cecf7 0%, #0284c7 45%, #1e3a8a 100%)",
    compact: "linear-gradient(135deg, #a855f7 0%, #6366f1 52%, #0f766e 100%)",
    overlay: "linear-gradient(135deg, #0f766e 0%, #0f172a 50%, #7c3aed 100%)",
    strip: "linear-gradient(135deg, #fb7185 0%, #ec4899 45%, #7c3aed 100%)",
    mosaic: "linear-gradient(135deg, #06b6d4 0%, #2563eb 50%, #7c3aed 100%)",
    editorial: "linear-gradient(135deg, #38bdf8 0%, #0f766e 48%, #164e63 100%)",
    portrait: "linear-gradient(155deg, #f43f5e 0%, #c026d3 50%, #3730a3 100%)",
    duo: "linear-gradient(135deg, #eab308 0%, #ea580c 47%, #be123c 100%)",
    ticker: "linear-gradient(135deg, #2cecf7 0%, #0891b2 45%, #1e40af 100%)",
    aurora: "linear-gradient(135deg, #2cecf7 0%, #14b8a6 40%, #7c3aed 100%)",
    notebook: "linear-gradient(135deg, #facc15 0%, #fb923c 46%, #e11d48 100%)",
    casefile: "linear-gradient(135deg, #22d3ee 0%, #2563eb 45%, #4338ca 100%)",
    horizon: "linear-gradient(135deg, #14b8a6 0%, #0ea5e9 46%, #312e81 100%)",
    luxe: "linear-gradient(135deg, #f472b6 0%, #a855f7 48%, #2cecf7 100%)",
    glass: "linear-gradient(135deg, #67e8f9 0%, #3b82f6 50%, #9333ea 100%)",
    polaroid: "linear-gradient(135deg, #fde68a 0%, #fb923c 50%, #db2777 100%)",
    bento: "linear-gradient(135deg, #34d399 0%, #10b981 45%, #0f766e 100%)",
    neon: "linear-gradient(135deg, #1f2937 0%, #374151 50%, #111827 100%)",
    magazine: "linear-gradient(160deg, #f0abfc 0%, #c026d3 45%, #1e1b4b 100%)",
    timeline: "linear-gradient(135deg, #7dd3fc 0%, #0284c7 50%, #1e3a8a 100%)",
    stack: "linear-gradient(135deg, #c4b5fd 0%, #7c3aed 50%, #312e81 100%)",
    prism: "linear-gradient(135deg, #2cecf7 0%, #a5b4fc 50%, #f9a8d4 100%)",
    orbit: "linear-gradient(135deg, #5eead4 0%, #14b8a6 50%, #134e4a 100%)",
    billboard: "linear-gradient(135deg, #fb7185 0%, #be123c 45%, #1e1b4b 100%)",
  };
  const coverPalette = palettes[info.id];

  const Cover = ({ className = "" }: { className?: string }) => (
    <div
      className={`relative overflow-hidden rounded-md ${className}`}
      style={{ background: coverPalette }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_18%,rgba(255,255,255,.52),transparent_19%),radial-gradient(circle_at_12%_84%,rgba(255,255,255,.23),transparent_24%),linear-gradient(135deg,transparent_35%,rgba(2,6,23,.54))]" />
      <span className="absolute bottom-1.5 left-1.5 rounded bg-[#071020]/75 px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-[.12em] text-white">Cover</span>
    </div>
  );

  const Copy = ({ className = "", bright = false, title = "Building what matters" }: { className?: string; bright?: boolean; title?: string }) => (
    <div className={`min-w-0 ${className}`}>
      <div className={`mb-1 text-[7px] font-bold uppercase tracking-[.1em] ${bright ? "text-[#2cecf7]" : "text-[#2cecf7]"}`}>Studio Notes · 6 min</div>
      <div className={`line-clamp-2 text-[11px] font-bold leading-[1.15] ${bright ? "text-white" : "text-white"}`}>{title}</div>
      <div className={`mt-1.5 line-clamp-2 text-[8px] leading-snug ${bright ? "text-white/70" : "text-white/55"}`}>A short preview of the image, headline, story, and author details shown to visitors.</div>
      <div className={`mt-2 flex items-center gap-1.5 text-[7px] ${bright ? "text-white/80" : "text-white/65"}`}><span className="h-2.5 w-2.5 rounded-full bg-[#2cecf7]" />DevEngine · Read story</div>
    </div>
  );

  const previewShell = "rounded-xl border border-cyan-200/70 p-2.5 shadow-inner";
  let layout: React.ReactNode;

  switch (info.id) {
    case "wide":
      layout = <div className="overflow-hidden rounded-lg border border-white/10"><Cover className="h-16 rounded-none" /><div className="px-3 py-2"><Copy title="A wide story with room to breathe" /></div></div>;
      break;
    case "split":
      layout = <div className="grid h-28 grid-cols-2 overflow-hidden rounded-lg border border-white/10"><Cover className="h-full rounded-none" /><div className="flex items-center bg-[#101b2e] p-3"><Copy title="A balanced 50 / 50 feature" /></div></div>;
      break;
    case "duo":
      layout = <div className="grid h-28 grid-cols-[.9fr_1.1fr] overflow-hidden rounded-lg border border-[#2cecf7]/30"><div className="flex items-center bg-[#101b2e] p-3"><Copy title="A dual-panel visual story" /></div><Cover className="h-full rounded-none" /></div>;
      break;
    case "casefile":
      layout = <div className="grid h-28 grid-cols-[.8fr_1.2fr] gap-2 border-l-4 border-[#2cecf7] pl-2"><Cover className="h-full" /><div className="self-center"><div className="mb-2 w-fit rounded border border-[#2cecf7]/50 px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-[.12em] text-[#2cecf7]">Case file</div><Copy /></div></div>;
      break;
    case "tall":
      layout = <div className="mx-auto flex h-40 w-28 flex-col overflow-hidden rounded-lg border border-white/10"><Cover className="h-[58%] shrink-0 rounded-none" /><Copy className="p-2" title="A tall editorial note" /></div>;
      break;
    case "portrait":
      layout = <div className="mx-auto grid h-40 w-28 grid-rows-[1fr_auto] overflow-hidden rounded-[18px] border border-[#2cecf7]/35 bg-[#0e1a2c]"><Cover className="h-full rounded-none" /><Copy className="p-2" title="Portrait story" /></div>;
      break;
    case "hero":
      layout = <div className="grid min-h-32 grid-cols-[1.15fr_1fr] overflow-hidden rounded-lg border border-[#2cecf7]/30"><Cover className="min-h-32 rounded-none" /><div className="flex items-center bg-[#101b2e] p-4"><Copy title="A full-width hero story" /></div></div>;
      break;
    case "editorial":
      layout = <div className="grid min-h-32 grid-cols-[.78fr_1.22fr] overflow-hidden rounded-lg border border-white/10"><Cover className="min-h-32 rounded-none" /><div className="flex items-center bg-[#0d1729] p-4"><Copy title="Editorial headline with more copy" /></div></div>;
      break;
    case "quad":
      layout = <div className="flex h-40 flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0d1729]"><Cover className="h-[57%] shrink-0 rounded-none" /><Copy className="flex-1 p-3" title="A large 2 × 2 magazine feature" /></div>;
      break;
    case "mosaic":
      layout = <div className="grid h-40 grid-cols-[1.15fr_.85fr] grid-rows-[1fr_auto] overflow-hidden rounded-lg border border-[#2cecf7]/25"><Cover className="row-span-2 h-full rounded-none" /><Cover className="h-full rounded-none" /><Copy className="bg-[#0f1d33] p-2.5" title="Mosaic feature story" /></div>;
      break;
    case "luxe":
      layout = <div className="h-40 overflow-hidden rounded-xl border border-fuchsia-300/30 bg-[linear-gradient(135deg,rgba(44,236,247,.16),#12162b_48%,rgba(168,85,247,.2))] p-2.5 shadow-[0_12px_28px_-18px_rgba(44,236,247,.9)]"><Cover className="h-[55%]" /><div className="mt-2 border-t border-white/15 pt-2"><Copy title="A polished luxe showcase" /></div></div>;
      break;
    case "compact":
      layout = <div className="flex h-20 items-center gap-3"><Cover className="h-16 w-20 shrink-0" /><Copy className="flex-1" /><span className="material-symbols-outlined text-lg text-[#2cecf7]">arrow_forward</span></div>;
      break;
    case "overlay":
      layout = <div className="relative h-32 overflow-hidden rounded-md"><Cover className="h-full rounded-none" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#071020] via-[#071020]/90 to-transparent px-3 pb-2 pt-9"><Copy bright /></div></div>;
      break;
    case "horizon":
      layout = <div className="relative h-40 overflow-hidden rounded-lg border border-white/15"><Cover className="h-full rounded-none" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#071020] via-[#071020]/95 to-transparent px-4 pb-3 pt-14"><Copy bright title="A cinematic, full-width horizon" /></div></div>;
      break;
    case "strip":
      layout = <div className="flex h-20 items-center gap-3 rounded-md border border-[#2cecf7]/25 bg-[#0b1626] p-2"><Cover className="h-full w-24 shrink-0" /><Copy className="flex-1" /><span className="rounded-full bg-[#2cecf7] px-2 py-1 text-[8px] font-bold text-[#071020]">Read</span></div>;
      break;
    case "ticker":
      layout = <div className="grid h-20 grid-cols-[.65fr_1.35fr] overflow-hidden rounded-md border border-[#2cecf7]/25 bg-[#0b1626]"><Cover className="h-full rounded-none" /><div className="flex items-center p-2.5"><Copy title="A fast, compact ticker update" /></div></div>;
      break;
    case "spotlight":
      layout = <div className="rounded-lg border border-[#2cecf7]/40 bg-[radial-gradient(circle_at_72%_18%,rgba(44,236,247,.35),transparent_34%),#0a1120] p-3"><Cover className="h-16" /><Copy className="mt-2 px-1" /></div>;
      break;
    case "aurora":
      layout = <div className="rounded-lg bg-[linear-gradient(135deg,#10172e,#24426b_55%,#0c1829)] p-3 shadow-[inset_0_0_30px_rgba(44,236,247,.18)]"><div className="mb-2 h-1 w-16 rounded-full bg-[#2cecf7]" /><Cover className="h-14" /><Copy className="mt-2 px-1" /></div>;
      break;
    case "notebook":
      layout = <div className="rounded-md border-l-4 border-[#2cecf7] bg-[#f5f0dc] p-3 text-[#13213a]"><div className="mb-2 h-px w-full bg-[#a3bdd5]" /><div className="h-2.5 w-4/5 rounded bg-[#13213a]/80" /><div className="mt-2 space-y-1"><div className="h-1.5 w-full rounded bg-[#61738d]/45" /><div className="h-1.5 w-5/6 rounded bg-[#61738d]/45" /><div className="h-1.5 w-3/4 rounded bg-[#61738d]/45" /></div><span className="mt-3 inline-block rounded bg-[#2cecf7] px-2 py-1 text-[7px] font-bold">Journal</span></div>;
      break;
    case "glass":
      layout = <div className="relative mx-auto h-40 w-36 overflow-hidden rounded-lg"><Cover className="h-full rounded-none" /><div className="absolute inset-x-1.5 bottom-1.5 rounded-lg border border-white/30 bg-white/15 p-2 backdrop-blur-md"><Copy bright title="Frosted glass story" /></div></div>;
      break;
    case "polaroid":
      layout = <div className="mx-auto w-32 rotate-[-3deg] rounded-sm bg-white p-1.5 pb-2 shadow-[0_12px_24px_-10px_rgba(0,0,0,.7)]"><Cover className="aspect-square h-auto rounded-sm" /><div className="mt-1.5 px-0.5"><div className="text-[7px] font-bold uppercase tracking-[.1em] text-[#0891b2]">Studio · 6 min</div><div className="text-[10px] font-bold leading-tight text-[#14213d]">A snapshot moment</div></div></div>;
      break;
    case "bento":
      layout = <div className="grid h-28 grid-cols-[1.2fr_1fr] gap-1.5 rounded-xl bg-[#13233a] p-1.5"><Cover className="h-full rounded-lg" /><div className="flex flex-col gap-1.5"><div className="flex-1 rounded-lg border border-white/10 bg-[#0b1626] p-2"><Copy title="Bento update" /></div><div className="flex gap-1"><span className="flex-1 rounded-md bg-[#2cecf7]/25 py-1 text-center text-[7px] font-bold text-[#2cecf7]">#launch</span><span className="flex-1 rounded-md bg-emerald-400/20 py-1 text-center text-[7px] font-bold text-emerald-300">#ui</span></div></div></div>;
      break;
    case "neon":
      layout = <div className="mx-auto w-40 overflow-hidden rounded-lg border border-[#2cecf7] bg-[#050a14] shadow-[0_0_18px_-2px_rgba(44,236,247,.8),inset_0_0_16px_-8px_#2cecf7]"><Cover className="h-16 rounded-none grayscale" /><Copy className="p-2" title="Neon pulse story" /></div>;
      break;
    case "magazine":
      layout = <div className="relative mx-auto h-44 w-28 overflow-hidden rounded-lg"><Cover className="h-full rounded-none" /><div className="absolute inset-0 flex flex-col justify-between bg-[linear-gradient(180deg,rgba(2,4,10,.8),transparent_35%,transparent_55%,rgba(2,4,10,.95))] p-2"><div className="text-[13px] font-black uppercase leading-[.95] text-white">The Big Interview</div><div className="text-[7px] text-white/80"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#2cecf7] align-middle" />DevEngine · 8 min</div></div></div>;
      break;
    case "timeline":
      layout = <div className="grid h-20 grid-cols-[44px_80px_1fr] items-center gap-2 rounded-md border border-white/10 bg-[#0b1626] pr-2"><div className="relative flex h-full items-center justify-center"><span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[#2cecf7]/50" /><span className="relative grid h-7 w-7 place-items-center rounded-full border-2 border-[#2cecf7] bg-[#071526] text-[10px] font-black text-white shadow-[0_0_12px_#2cecf7]">12</span></div><Cover className="h-14" /><Copy title="Milestone shipped" /></div>;
      break;
    case "stack":
      layout = <div className="relative mx-auto w-36 pb-2 pr-2"><div className="absolute inset-0 translate-x-2 translate-y-2 rounded-lg border border-[#2cecf7]/50 bg-[#0e1a2c]" /><div className="absolute inset-0 translate-x-1 translate-y-1 rounded-lg border border-white/15 bg-[#0e1a2c]" /><div className="relative overflow-hidden rounded-lg border border-white/15 bg-[#0b1626]"><Cover className="h-14 rounded-none" /><Copy className="p-2" title="Part 3 of the series" /></div></div>;
      break;
    case "prism":
      layout = <div className="grid h-28 grid-cols-[1fr_70px] items-center gap-3 rounded-xl bg-[linear-gradient(120deg,#2cecf7,#a5b4fc,#f9a8d4)] p-3"><div><div className="text-[7px] font-bold uppercase tracking-[.1em] text-[#04121a]/70">Announcement</div><div className="text-[13px] font-black leading-tight text-[#04121a]">Big news, bold colors</div><div className="mt-1 text-[8px] text-[#04121a]/70">DevEngine · Read story</div></div><Cover className="aspect-square h-auto rotate-[4deg] rounded-xl border-4 border-white/85" /></div>;
      break;
    case "orbit":
      layout = <div className="mx-auto flex w-40 flex-col items-center rounded-lg border border-white/10 bg-[radial-gradient(circle_at_50%_0,rgba(44,236,247,.3),#0b1626_65%)] p-3 text-center"><Cover className="h-14 w-14 rounded-full shadow-[0_0_0_3px_#0b1626,0_0_0_4.5px_#2cecf7]" /><Copy className="mt-2" title="A voice from the community" /></div>;
      break;
    case "billboard":
      layout = <div className="relative h-44 overflow-hidden rounded-lg"><Cover className="h-full rounded-none" /><div className="absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(2,4,10,.5),rgba(2,4,10,.92))] px-6 text-center"><div className="text-[7px] font-bold uppercase tracking-[.14em] text-[#2cecf7]">Studio Notes · 6 min</div><div className="mt-1 text-[18px] font-black leading-none text-white">The headline everyone sees</div><div className="mt-2 text-[8px] text-white/75">DevEngine · Read story</div></div></div>;
      break;
    default:
      layout = <div className="mx-auto w-40 overflow-hidden rounded-lg border border-white/10 bg-[#0b1626]"><Cover className="h-16 rounded-none" /><Copy className="p-2" /></div>;
  }

  return (
    <div className={previewShell} style={{ backgroundColor: "#071526", color: "#ffffff" }}>
      <div className="mb-2 flex items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-[.12em] text-gray-400">
        <span>Public page preview</span>
        <span className="text-[#2cecf7]">{info.tag}</span>
      </div>
      {layout}
    </div>
  );
}

export default function ManageBlogPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [promotionFilter, setPromotionFilter] = useState<"ALL" | "FEATURED" | "PINNED">("ALL");
  const [layoutFilter, setLayoutFilter] = useState<string>("ALL");
  const [adminSort, setAdminSort] = useState<"ORDER" | "NEWEST" | "MOST_VIEWED" | "UPDATED">("ORDER");

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [tagsInput, setTagsInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const pinning = useRef(false);
  const [pinNotice, setPinNotice] = useState("");
  const [seeding, setSeeding] = useState(false);

  // Dynamic Custom Categories State
  const [customCategories, setCustomCategories] = useState<BlogCategoryItem[]>([]);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState("");
  const [newCatId, setNewCatId] = useState("");
  const [newCatIcon, setNewCatIcon] = useState("terminal");
  const [newCatColor, setNewCatColor] = useState("cyan");
  const [savingCategory, setSavingCategory] = useState(false);

  // Expanded Grid Visualizer / Guide Modal State
  const [gridModalOpen, setGridModalOpen] = useState(false);

  // Saved authors state for autocomplete and management
  const [savedAuthors, setSavedAuthors] = useState<BlogAuthorProfile[]>([]);
  const [authorDropdownOpen, setAuthorDropdownOpen] = useState(false);
  const [authorUploading, setAuthorUploading] = useState(false);
  const authorFileInputRef = useRef<HTMLInputElement | null>(null);

  const duplicateTitlePost = useMemo(() => {
    const normalizedTitle = normalizeBlogTitle(form.title);
    if (!normalizedTitle) return null;

    return posts.find(
      (post) =>
        post.id !== editingPost?.id &&
        normalizeBlogTitle(post.title || "") === normalizedTitle
    ) || null;
  }, [editingPost?.id, form.title, posts]);

  // Delete Target
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);

  // Auth gate
  useEffect(() => {
    const unsub = onAdminPageAccess(router, async (user) => {
      setIsAdmin(true);
      setAuthReady(true);
    }, () => {
      setIsAdmin(false);
      setAuthReady(false);
    });
    return () => unsub();
  }, [router]);

  // Load posts, saved authors, and custom categories
  const loadPosts = async () => {
    setLoading(true);
    try {
      const [data, authors, customs] = await Promise.all([
        getAllBlogs(),
        getSavedAuthors(),
        getCustomBlogCategories(),
      ]);
      setPosts(data);
      setSavedAuthors(authors);
      setCustomCategories(customs);
    } catch (err) {
      console.error("Failed to load blog posts:", err);
    } finally {
      setLoading(false);
    }
  };

  // Derive merged categories (defaults + customs + any distinct in posts)
  const allCategories = React.useMemo(() => {
    return getAllBlogCategories(customCategories, posts);
  }, [customCategories, posts]);

  // Handle saving new or edited custom category
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatLabel.trim()) return;
    setSavingCategory(true);
    try {
      const cleanLabel = newCatLabel.trim();
      const derivedId = newCatId.trim()
        ? newCatId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_")
        : cleanLabel
            .toUpperCase()
            .replace(/[^A-Z0-9\s]/g, "")
            .replace(/\s+/g, "_");

      const item: BlogCategoryItem = {
        id: derivedId,
        label: cleanLabel,
        icon: newCatIcon || "label",
        colorTheme: newCatColor,
        isCustom: true,
        createdAt: new Date().toISOString(),
      };

      await saveCustomBlogCategory(item);
      setCustomCategories((prev) => {
        const idx = prev.findIndex((c) => c.id === derivedId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = item;
          return next;
        }
        return [...prev, item];
      });

      // Auto-assign new category to active blog form
      setForm((prev) => ({
        ...prev,
        category: derivedId,
      }));

      setNewCatLabel("");
      setNewCatId("");
      setNewCatIcon("terminal");
      setNewCatColor("cyan");
      setCategoryModalOpen(false);
    } catch (err: any) {
      console.error("Failed to save custom category:", err);
      alert(`Failed to save category: ${err?.message || "Check console"}`);
    } finally {
      setSavingCategory(false);
    }
  };

  // Handle deleting custom category
  const handleDeleteCategory = async (catId: string, catLabel: string) => {
    const inUseCount = posts.filter(
      (p) => String(p.category).toLowerCase() === catId.toLowerCase()
    ).length;
    if (inUseCount > 0) {
      if (
        !confirm(
          `Category "${catLabel}" is currently assigned to ${inUseCount} post(s). Delete from custom categories list?`
        )
      ) {
        return;
      }
    } else {
      if (!confirm(`Delete custom category "${catLabel}"?`)) return;
    }

    try {
      await deleteCustomBlogCategory(catId);
      setCustomCategories((prev) => prev.filter((c) => c.id !== catId));
      if (form.category === catId) {
        setForm((prev) => ({ ...prev, category: "SUCCESS_STORY" }));
      }
    } catch (err) {
      console.error("Failed to delete category:", err);
      alert("Failed to delete category.");
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadPosts();
    }
  }, [isAdmin]);

  const handleSelectAuthor = (author: BlogAuthorProfile) => {
    setForm((prev) => ({
      ...prev,
      author: {
        name: author.name,
        role: author.role,
        avatarUrl: author.avatarUrl || "/assets/DevEngine-emblem.png",
      },
    }));
    setAuthorDropdownOpen(false);
  };

  const handleAuthorPicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAuthorUploading(true);
    try {
      const url = await uploadAuthorAvatar(file, form.author.name || "author");
      setForm((prev) => ({
        ...prev,
        author: {
          ...prev.author,
          avatarUrl: url,
        },
      }));
      setSavedAuthors((prev) => {
        const nameLower = (form.author.name || "").trim().toLowerCase();
        const exists = prev.find((a) => a.name.toLowerCase() === nameLower);
        if (exists) {
          return prev.map((a) =>
            a.name.toLowerCase() === nameLower ? { ...a, avatarUrl: url } : a
          );
        }
        return [...prev, { name: form.author.name || "Author", role: form.author.role || "Author", avatarUrl: url }];
      });
    } catch (err: any) {
      console.error("Author avatar upload failed:", err);
      alert("Failed to upload author picture: " + (err?.message || "Upload error"));
    } finally {
      setAuthorUploading(false);
      if (authorFileInputRef.current) {
        authorFileInputRef.current.value = "";
      }
    }
  };

  // Seed handler
  const handleSeedDefaults = async () => {
    if (!confirm("Seed initial sample chronicles into Firestore database?")) return;
    setSeeding(true);
    try {
      const count = await seedInitialBlogs();
      alert(`Successfully seeded ${count} new chronicles!`);
      await loadPosts();
    } catch (err) {
      console.error("Failed to seed initial blogs:", err);
      alert("Failed to seed blogs. Check console for details.");
    } finally {
      setSeeding(false);
    }
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingPost(null);
    setForm({
      ...EMPTY_FORM,
      order: posts.length + 1,
      publishedAt: new Date().toISOString(),
    });
    setTagsInput(EMPTY_FORM.tags.join(", "));
    setModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (post: BlogPost, index?: number) => {
    setEditingPost(post);
    setForm({
      slug: post.slug || "",
      title: post.title || "",
      subtitle: post.subtitle || "",
      excerpt: post.excerpt || "",
      content: post.content || "",
      category: post.category || "SUCCESS_STORY",
      coverImage: post.coverImage || "",
      author: {
        name: post.author?.name || "MD. ABDUL HAMIM LEON",
        role: post.author?.role || "Founder & Lead Architect",
        avatarUrl: post.author?.avatarUrl || "/assets/DevEngine-emblem.png",
      },
      readTime: post.readTime || "5 min read",
      featured: !!post.featured,
      pinned: post.pinned === true,
      gridSpan: post.gridSpan || "normal",
      tags: post.tags || [],
      order: typeof post.order === "number" ? post.order : (index !== undefined ? index + 1 : 1),
      isPublished: post.isPublished !== false,
      publishedAt: post.publishedAt || new Date().toISOString(),
      ...(post.stats ? { stats: post.stats } : {}),
    });
    setTagsInput((post.tags || []).join(", "));
    setModalOpen(true);
  };

  // Auto slug from title
  const handleTitleChange = (newTitle: string) => {
    const newSlug = newTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 70);

    setForm((prev) => ({
      ...prev,
      title: newTitle,
      slug: editingPost ? prev.slug : newSlug,
    }));
  };

  const adjustReadTime = (change: number) => {
    setForm((prev) => ({
      ...prev,
      readTime: formatReadTime(getReadTimeMinutes(prev.readTime) + change),
    }));
  };

  // Submit Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (duplicateTitlePost) {
      alert(`A blog post titled “${duplicateTitlePost.title}” already exists. Choose a different title or edit the existing post.`);
      return;
    }

    setSaving(true);
    try {
      const parsedTags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const payload: Omit<BlogPost, "id" | "createdAt" | "updatedAt"> = {
        slug: form.slug.trim(),
        title: form.title.trim(),
        subtitle: form.subtitle?.trim() || "",
        excerpt: form.excerpt.trim(),
        content: form.content,
        category: form.category,
        coverImage: form.coverImage.trim(),
        author: {
          name: form.author?.name?.trim() || "MD. ABDUL HAMIM LEON",
          role: form.author?.role?.trim() || "Founder & Lead Architect",
          ...(form.author?.avatarUrl ? { avatarUrl: form.author.avatarUrl } : {}),
        },
        readTime: form.readTime?.trim() || "5 min read",
        featured: !!form.featured,
        pinned: form.pinned === true,
        gridSpan: form.gridSpan,
        tags: parsedTags,
        order: Number(form.order) || 1,
        isPublished: !!form.isPublished,
        publishedAt: form.publishedAt || new Date().toISOString(),
        ...(form.stats ? { stats: form.stats } : {}),
      };

      if (editingPost) {
        await updateBlog(editingPost.id, payload);
      } else {
        await createBlog(payload);
      }

      setModalOpen(false);
      await loadPosts();
    } catch (err: any) {
      console.error("Failed to save post:", err);
      alert(`Failed to save chronicle: ${err?.message || "Check console."}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (post: BlogPost) => {
    if (pinning.current) return;
    pinning.current = true;
    setPinningId(post.id);
    setPinNotice("");
    try {
      const pinned = post.pinned !== true;
      await updateBlog(post.id, { pinned });
      setPosts(previous => sortBlogList(previous.map(item => item.id === post.id ? { ...item, pinned } : item)));
      setPinNotice(pinned ? `“${post.title}” pinned. Published pinned posts appear first.` : `“${post.title}” unpinned.`);
    } catch {
      setPinNotice("Could not update the pin. Please try again.");
    } finally {
      pinning.current = false;
      setPinningId(null);
    }
  };

  // Quick Toggle Publish
  const handleTogglePublish = async (post: BlogPost) => {
    try {
      await updateBlog(post.id, { isPublished: !post.isPublished });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, isPublished: !p.isPublished } : p
        )
      );
    } catch (err) {
      console.error("Failed to toggle publish status:", err);
      alert("Failed to update status.");
    }
  };

  // Move chronicle to Recycle Bin (Soft Delete)
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      await moveToBin({
        originalCollection: "blogs",
        originalId: deleteTarget.id,
        itemTitle: deleteTarget.title,
        itemType: "BlogPost",
        data: deleteTarget,
        metadata: {
          category: deleteTarget.category,
          slug: deleteTarget.slug,
          isPublished: deleteTarget.isPublished,
          author: deleteTarget.author?.name,
        },
      });
      setPosts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      console.error("Failed to move chronicle to bin:", err);
      alert("Failed to move chronicle to Recycle Bin.");
    } finally {
      setSaving(false);
    }
  };

  // Filtered posts
  const filteredPosts = posts.filter((post) => {
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "PUBLISHED" && post.isPublished) ||
      (statusFilter === "DRAFT" && !post.isPublished);

    const matchesCategory =
      categoryFilter === "ALL" ||
      post.category?.toLowerCase() === categoryFilter.toLowerCase();

    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      post.title.toLowerCase().includes(q) ||
      post.slug.toLowerCase().includes(q) ||
      post.tags.some((t) => t.toLowerCase().includes(q));

    const matchesPromotion = promotionFilter === "ALL" || (promotionFilter === "FEATURED" && post.featured) || (promotionFilter === "PINNED" && post.pinned);
    const matchesLayout = layoutFilter === "ALL" || post.gridSpan === layoutFilter;

    return matchesStatus && matchesCategory && matchesSearch && matchesPromotion && matchesLayout;
  }).sort((a, b) => {
    const date = (post: BlogPost, field: "publishedAt" | "updatedAt") => new Date(post[field] || post.createdAt || 0).getTime();
    const reads = (post: BlogPost) => post.readsCount ?? post.views ?? 0;
    if (adminSort === "NEWEST") return date(b, "publishedAt") - date(a, "publishedAt");
    if (adminSort === "MOST_VIEWED") return reads(b) - reads(a) || date(b, "publishedAt") - date(a, "publishedAt");
    if (adminSort === "UPDATED") return date(b, "updatedAt") - date(a, "updatedAt");
    return (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
  });

  if (!authReady || !isAdmin) {
    return (
      <main className="min-h-screen pt-44 pb-32 flex flex-col items-center justify-center bg-[#02040A] text-white">
        <HelixLoader size={48} color="#2cecf7" />
        <p className="mt-4 font-jetbrains text-xs text-gray-400">Verifying Admin Access…</p>
      </main>
    );
  }

  return (
    <AdminLayout>
      <Head>
        <title>Manage Blog & Chronicles | DevEngine Admin</title>
      </Head>
        <main className="px-6 md:px-8 py-8 min-h-[calc(100vh-56px)] text-white">
        {/* Header Bar */}
        <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-5 mb-8 pb-6 border-b border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2.5 text-xs text-gray-400 mb-2">
              <Link
                href="/admin/dashboard"
                className="hover:text-teal-400 transition-colors flex items-center gap-1.5"
              >
                <svg className="w-3.5 h-3.5 text-gray-500 hover:text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                Dashboard
              </Link>
              <span className="text-gray-600">/</span>
              <span className="text-gray-500">CMS Engine</span>
              <span className="text-gray-600">/</span>
              <Link
                href="/blog"
                target="_blank"
                className="text-gray-400 hover:text-white transition-colors flex items-center gap-1"
              >
                <span>Public Blog</span>
                <svg className="w-3 h-3 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </Link>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-3">
              <span>Blog &amp; Chronicles Management</span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-300 border border-teal-500/20 shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                Live Firestore
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">Publish stories, lessons, and engineering insights.</p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handleSeedDefaults}
              disabled={seeding}
              className="px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-gray-300 hover:text-white border border-white/[0.08] hover:border-teal-500/30 transition-all flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <svg className="w-3.5 h-3.5 text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              <span>{seeding ? "Seeding…" : "Seed Sample Chronicles"}</span>
            </button>

            <Link
              href="/blog"
              target="_blank"
              className="px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-gray-300 hover:text-white border border-white/[0.08] hover:border-teal-500/30 transition-all flex items-center gap-1.5 shadow-sm"
            >
              <span>View Live Blog</span>
              <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            </Link>

            <button
              type="button"
              onClick={() => setCategoryModalOpen(true)}
              className="px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-[#2cecf7]/10 hover:bg-[#2cecf7]/20 text-[#2cecf7] border border-[#2cecf7]/30 hover:border-[#2cecf7] transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shadow-[#2cecf7]/10"
              title="Add or manage blog categories"
            >
              <span className="material-symbols-outlined text-[15px]">category</span>
              <span>+ Add Category</span>
            </button>

            <button
              type="button"
              onClick={handleOpenCreate}
              className="px-4 py-2.5 text-xs font-bold rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-black shadow-lg shadow-teal-500/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <span>+ New Chronicle</span>
            </button>
          </div>
        </div>

        {/* Metrics Row */}
        {(() => {
          const totalReads = posts.reduce((sum, p) => sum + (p.readsCount || p.views || 0), 0);
          return (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0c0c16]/95 border border-white/[0.08] shadow-lg">
                <div className="text-xs font-medium text-gray-400">Total Chronicles</div>
                <div className="text-2xl font-bold text-white mt-1">{posts.length}</div>
              </div>
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0c0c16]/95 border border-emerald-500/20 shadow-lg">
                <div className="text-xs font-medium text-emerald-400">Published</div>
                <div className="text-2xl font-bold text-emerald-300 mt-1">
                  {posts.filter((p) => p.isPublished).length}
                </div>
              </div>
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0c0c16]/95 border border-amber-500/20 shadow-lg">
                <div className="text-xs font-medium text-amber-400">Drafts</div>
                <div className="text-2xl font-bold text-amber-300 mt-1">
                  {posts.filter((p) => !p.isPublished).length}
                </div>
              </div>
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0c0c16]/95 border border-teal-500/20 shadow-lg">
                <div className="text-xs font-medium text-teal-300">Featured Stories</div>
                <div className="text-2xl font-bold text-white mt-1">
                  {posts.filter((p) => p.featured).length}
                </div>
              </div>
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0c0c16]/95 border border-[#2cecf7]/30 shadow-lg col-span-2 sm:col-span-1">
                <div className="text-xs font-medium text-[#2cecf7] flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-xs">visibility</span>
                  <span>Total Reads</span>
                </div>
                <div className="text-2xl font-bold text-white mt-1">
                  {totalReads.toLocaleString()}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Filters & Search */}
        <div className="flex flex-col lg:flex-row items-center justify-between gap-4 mb-6 bg-[#0c0c16]/95 p-4 rounded-2xl border border-white/[0.08] shadow-xl">
          <div className="w-full lg:w-80 relative">
            <svg className="w-4 h-4 absolute left-3 top-3 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input data-admin-search
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chronicles by title or slug..."
              className="transparent-input bg-transparent w-full h-10 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl pl-9 pr-3 text-xs text-white placeholder-gray-500 outline-none transition"
            />
          </div>

          <div className="flex items-center gap-3 overflow-x-auto w-full lg:w-auto">
            {/* Status Tabs */}
            <div className="flex items-center bg-black/40 border border-white/[0.06] p-1 rounded-xl">
              {["ALL", "PUBLISHED", "DRAFT"].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-gradient-to-r from-teal-400 to-emerald-400 text-black font-bold shadow-sm"
                      : "text-gray-400 hover:text-white"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Category Select */}
            <div className="relative">
              <AdminSelect
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-10 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 text-gray-300 text-xs rounded-xl px-3.5 pr-8 appearance-none cursor-pointer outline-none transition"
              >
                <option value="ALL" className="bg-[#0c0c16] text-white">All Categories ({posts.length})</option>
                {allCategories.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#0c0c16] text-white">
                    {c.label} {c.isCustom ? "★" : ""}
                  </option>
                ))}
              </AdminSelect>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>

            <div className="flex items-center bg-black/40 border border-white/[0.06] p-1 rounded-xl">
              {(["ALL", "FEATURED", "PINNED"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPromotionFilter(item)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${promotionFilter === item ? "bg-[#2cecf7] text-black font-bold shadow-sm" : "text-gray-400 hover:text-white"}`}
                >
                  {item === "ALL" ? "Any priority" : item === "FEATURED" ? "Featured" : "Pinned"}
                </button>
              ))}
            </div>

            <div className="relative">
              <AdminSelect
                value={layoutFilter}
                onChange={(e) => setLayoutFilter(e.target.value)}
                className="h-10 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 text-gray-300 text-xs rounded-xl px-3.5 pr-8 appearance-none cursor-pointer outline-none transition"
                aria-label="Filter by grid presentation style"
              >
                <option value="ALL" className="bg-[#0c0c16] text-white">All layouts</option>
                {GRID_SPANS.map((style) => <option key={style.id} value={style.id} className="bg-[#0c0c16] text-white">{style.label}</option>)}
              </AdminSelect>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg></div>
            </div>

            <div className="relative">
              <AdminSelect
                value={adminSort}
                onChange={(e) => setAdminSort(e.target.value as typeof adminSort)}
                className="h-10 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 text-gray-300 text-xs rounded-xl px-3.5 pr-8 appearance-none cursor-pointer outline-none transition"
                aria-label="Sort chronicles"
              >
                <option value="ORDER" className="bg-[#0c0c16] text-white">Display order</option>
                <option value="NEWEST" className="bg-[#0c0c16] text-white">Newest first</option>
                <option value="MOST_VIEWED" className="bg-[#0c0c16] text-white">Most viewed</option>
                <option value="UPDATED" className="bg-[#0c0c16] text-white">Recently updated</option>
              </AdminSelect>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg></div>
            </div>
          </div>
        </div>

        {/* Table / List */}
        {pinNotice && <p role="status" className="my-4 rounded-xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)] p-3 text-sm text-[var(--devengine-text)]">{pinNotice}</p>}
        {loading ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] py-20">
            <HelixLoader size={45} color="#14b8a6" />
            <p className="mt-4 font-mono text-xs text-gray-400 tracking-wider uppercase">
              Loading Publications from Firestore...
            </p>
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="py-20 text-center bg-[#0c0c16]/95 rounded-3xl border border-white/[0.08] p-8 space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-500/10 border border-teal-500/20 text-teal-300 flex items-center justify-center">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
              </svg>
            </div>
            <h4 className="text-sm font-semibold text-white">No Chronicles Found</h4>
            <p className="text-gray-400 font-mono text-xs max-w-md mx-auto">
              No articles match your criteria. Click &ldquo;+ New Chronicle&rdquo; to draft one, or seed defaults.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredPosts.map((post, idx) => {
              const catConfig = getBlogCategoryDetails(post.category, customCategories);
              const spanInfo = GRID_SPAN_CONFIG[post.gridSpan] || GRID_SPAN_CONFIG.normal;
              const orderNum = typeof post.order === "number" ? post.order : idx + 1;
              const reads = post.readsCount || post.views || 0;
              return (
                <article key={post.id} className="group flex min-w-0 flex-col overflow-hidden rounded-3xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)] shadow-lg transition duration-200 hover:-translate-y-1 hover:border-[#2cecf7]/60 hover:shadow-[#2cecf7]/10">
                  <div className="relative border-b border-[var(--devengine-border)]">
                    <BlogCoverPreview src={post.coverImage} title={post.title} />
                    <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
                      <span className="rounded-lg border border-[#2cecf7]/40 bg-[#07131a]/85 px-2 py-1 font-mono text-[11px] font-bold text-[#2cecf7] backdrop-blur-sm">#{orderNum}</span>
                      <div className="flex gap-1.5">
                        {post.pinned && <span className="rounded-full border border-[#2cecf7]/45 bg-[#07131a]/85 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#2cecf7] backdrop-blur-sm">Pinned</span>}
                        {post.featured && <span className="rounded-full border border-amber-400/45 bg-[#07131a]/85 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-300 backdrop-blur-sm">Featured</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className={`inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${catConfig.badgeBg} ${catConfig.badgeText} ${catConfig.badgeBorder}`}><span className="material-symbols-outlined text-[14px]" aria-hidden="true">{catConfig.icon}</span><span className="truncate">{catConfig.label}</span></span>
                      <button type="button" onClick={() => handleTogglePublish(post)} className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide transition ${post.isPublished ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-400 hover:bg-emerald-400/20" : "border-amber-400/35 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20"}`}>{post.isPublished ? "Published" : "Draft"}</button>
                    </div>
                    <h2 className="line-clamp-2 text-lg font-bold leading-snug text-[var(--devengine-text)]">{post.title}</h2>
                    <p className="mt-2 line-clamp-2 text-sm leading-6 text-[var(--devengine-muted)]">{post.excerpt || post.subtitle || "No summary has been added yet."}</p>
                    <p className="mt-3 truncate font-mono text-[11px] text-[#2cecf7]">/{post.slug}</p>
                    <div className="mt-4 grid grid-cols-2 gap-2 border-y border-[var(--devengine-border)] py-3 text-xs">
                      <div className="min-w-0"><span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--devengine-muted)]">Layout</span><span className="mt-1 flex items-center gap-1 truncate text-[var(--devengine-text)]"><span className="material-symbols-outlined text-[15px] text-[#2cecf7]" aria-hidden="true">{spanInfo.icon}</span>{spanInfo.shortLabel}</span></div>
                      <div className="min-w-0 text-right"><span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--devengine-muted)]">Reads</span><span className="mt-1 inline-flex items-center gap-1 text-[var(--devengine-text)]"><span className="material-symbols-outlined text-[15px] text-[#2cecf7]" aria-hidden="true">visibility</span>{reads.toLocaleString()}</span></div>
                    </div>
                    <div className="mt-3 flex min-w-0 items-center gap-2">
                      <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[var(--devengine-text)]">{post.author?.name || "No author"}</p><p className="truncate text-[11px] text-[var(--devengine-muted)]">{post.author?.role || ""}</p></div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => void handleTogglePin(post)} disabled={pinningId !== null} aria-pressed={post.pinned === true} title={post.pinned ? "Unpin blog" : "Pin blog first"} aria-label={`${post.pinned ? "Unpin" : "Pin"} ${post.title}`} className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition disabled:opacity-50 ${post.pinned ? "border-[#2cecf7]/50 bg-[#2cecf7]/15 text-[#2cecf7]" : "border-[var(--devengine-border)] text-[var(--devengine-muted)] hover:bg-[#2cecf7]/10 hover:text-[#2cecf7]"}`}><span className={`material-symbols-outlined text-[19px] ${pinningId === post.id ? "animate-pulse" : ""}`} aria-hidden="true">{post.pinned ? "keep" : "keep_off"}</span></button>
                        <Link href={`/blog/${post.slug}`} target="_blank" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--devengine-border)] text-[var(--devengine-muted)] transition hover:bg-[#2cecf7]/10 hover:text-[#2cecf7]" title="View public post" aria-label={`View ${post.title}`}><span className="material-symbols-outlined text-[19px]" aria-hidden="true">visibility</span></Link>
                        <button type="button" onClick={() => handleOpenEdit(post, idx)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--devengine-border)] text-[var(--devengine-muted)] transition hover:bg-[#2cecf7]/10 hover:text-[#2cecf7]" title="Edit blog post" aria-label={`Edit ${post.title}`}><span className="material-symbols-outlined text-[19px]" aria-hidden="true">edit</span></button>
                        <button type="button" onClick={() => setDeleteTarget(post)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--devengine-border)] text-[var(--devengine-muted)] transition hover:border-rose-400/50 hover:bg-rose-400/10 hover:text-rose-400" title="Move to Recycle Bin" aria-label={`Move ${post.title} to Recycle Bin`}><span className="material-symbols-outlined text-[19px]" aria-hidden="true">delete</span></button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* ══════════════════════════════════════════════════════
          CREATE / EDIT CHRONICLE MODAL (BOUNDED)
      ══════════════════════════════════════════════════════ */}
      {modalOpen && (
        <AdminOverlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 animate-fade-in" onClose={() => setModalOpen(false)} label="Blog editor" >
          <div className="bg-[#0c0c16] border border-white/[0.12] rounded-3xl max-w-3xl w-full shadow-2xl relative max-h-[90vh] text-white flex flex-col overflow-hidden">
            {/* Pinned Header */}
            <div className="flex justify-between items-start px-6 sm:px-8 py-5 border-b border-white/[0.08] bg-[#0c0c16] shrink-0">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-teal-500/10 border border-teal-500/20 text-teal-300 text-[10px] font-mono uppercase tracking-wider mb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                  <span>Publication Editor</span>
                </div>
                <h3 className="font-bold text-xl sm:text-2xl text-white tracking-tight">
                  {editingPost ? "Edit blog post" : "Create blog post"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer shadow-sm"
                aria-label="Close dialog"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Scrollable Form Body */}
            <form
              id="chronicle-form"
              onSubmit={handleSave}
              className="overflow-y-auto px-6 sm:px-8 py-6 space-y-4 flex-1 pr-4 sm:pr-6 custom-scrollbar"
            >
              {/* Title & Slug */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                    <span>Title</span>
                    <span className={`text-[10px] font-mono ${duplicateTitlePost ? "text-rose-400" : "text-teal-400"}`}>
                      {duplicateTitlePost ? "Title already exists" : "*Required"}
                    </span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="e.g. The 48-Hour Outage"
                    aria-invalid={!!duplicateTitlePost}
                    aria-describedby={duplicateTitlePost ? "duplicate-title-error" : undefined}
                    className={`w-full h-11 bg-black/40 border rounded-xl px-3.5 text-xs text-white placeholder-gray-500 outline-none transition ${
                      duplicateTitlePost
                        ? "border-rose-400/80 focus:border-rose-400"
                        : "border-white/[0.08] focus:border-teal-500/50"
                    }`}
                  />
                  {duplicateTitlePost && (
                    <p id="duplicate-title-error" role="alert" className="mt-1.5 text-[11px] leading-4 text-rose-300">
                      “{duplicateTitlePost.title}” already exists. Use a different title or edit that post.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                    <span>URL Slug</span>
                    <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="e.g. the-48-hour-outage"
                    className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white font-mono placeholder-gray-500 outline-none transition"
                  />
                </div>
              </div>

              {/* Subtitle */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Subtitle
                </label>
                <input
                  type="text"
                  value={form.subtitle}
                  onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                  placeholder="One-line introduction"
                  className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white placeholder-gray-500 outline-none transition"
                />
              </div>

              {/* Category, Grid Style, Display Order & Read Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                    <span>Category</span>
                    <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                  </label>
                  <div className="relative">
                    <AdminSelect
                      value={form.category}
                      onChange={(e) => {
                        if (e.target.value === "__ADD_NEW__") {
                          setCategoryModalOpen(true);
                        } else {
                          setForm({ ...form, category: e.target.value as BlogCategory });
                        }
                      }}
                      className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 pr-8 text-xs text-white appearance-none cursor-pointer outline-none transition"
                    >
                      {allCategories.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#0c0c16] text-white">
                          {c.label} {c.isCustom ? "(Custom)" : ""}
                        </option>
                      ))}
                      <option value="__ADD_NEW__" className="bg-[#0c0c16] text-[#2cecf7] font-bold">
                        + Add New Category...
                      </option>
                    </AdminSelect>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                    <span>Grid Style</span>
                    <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                  </label>
                  <div className="relative">
                    <AdminSelect
                      value={form.gridSpan}
                      onChange={(e) => {
                        if (e.target.value === "__OPEN_GUIDE__") {
                          setGridModalOpen(true);
                        } else {
                          setForm({ ...form, gridSpan: e.target.value as GridSpanType });
                        }
                      }}
                      className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 pr-8 text-xs text-white appearance-none cursor-pointer outline-none transition"
                    >
                      {GRID_SPANS.map((g) => (
                        <option key={g.id} value={g.id} className="bg-[#0c0c16] text-white">
                          {g.label} [{g.tag}]
                        </option>
                      ))}
                      <option value="__OPEN_GUIDE__" className="bg-[#0c0c16] text-[#2cecf7] font-bold">
                        ⊞ Expanded Visual Guide (20 Styles)...
                      </option>
                    </AdminSelect>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGridModalOpen(true)}
                    className="mt-1.5 text-[11px] font-medium text-[#2cecf7] hover:text-[#53f2fb] hover:underline flex items-center gap-1 cursor-pointer transition"
                    title="Open visual matrix with previews for all 20 layout styles"
                  >
                    <span className="material-symbols-outlined text-[13px]">grid_view</span>
                    <span>Expanded view of styles ↗</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                    <span>Display Order</span>
                    <span className="text-[10px] text-teal-400 font-mono">1 = Top</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.order || 1}
                    onChange={(e) =>
                      setForm({ ...form, order: parseInt(e.target.value, 10) || 1 })
                    }
                    placeholder="1"
                    className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white font-mono placeholder-gray-500 outline-none transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                    <span>Read Time</span>
                    <span className="text-[10px] text-gray-500 font-mono">Tap to adjust minutes</span>
                  </label>
                  <div className="flex h-11 overflow-hidden rounded-xl border border-white/[0.08] bg-black/40 shadow-inner">
                    <button
                      type="button"
                      onClick={() => adjustReadTime(-1)}
                      disabled={getReadTimeMinutes(form.readTime) <= 1}
                      className="flex min-w-11 items-center justify-center border-r border-white/[0.08] text-[#2cecf7] transition hover:bg-[#2cecf7]/15 disabled:cursor-not-allowed disabled:text-gray-600"
                      aria-label="Decrease read time by one minute"
                      title="Decrease by 1 minute"
                    >
                      <span className="material-symbols-outlined text-[19px]" aria-hidden="true">remove</span>
                    </button>
                    <output
                      className="flex flex-1 items-center justify-center px-2 text-xs font-semibold text-white"
                      aria-live="polite"
                    >
                      {formatReadTime(getReadTimeMinutes(form.readTime))}
                    </output>
                    <button
                      type="button"
                      onClick={() => adjustReadTime(1)}
                      className="flex min-w-11 items-center justify-center border-l border-white/[0.08] text-[#2cecf7] transition hover:bg-[#2cecf7]/15"
                      aria-label="Increase read time by one minute"
                      title="Increase by 1 minute"
                    >
                      <span className="material-symbols-outlined text-[19px]" aria-hidden="true">add</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Cover Image URL */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                  <span>Cover Image URL</span>
                  <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                </label>
                <input
                  type="url"
                  required
                  value={form.coverImage}
                  onChange={(e) => setForm({ ...form, coverImage: e.target.value })}
                  placeholder="https://images.unsplash.com/photo-..."
                  className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white font-mono placeholder-gray-500 outline-none transition"
                />
              </div>

              {/* Excerpt */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                  <span>Short summary</span>
                  <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.excerpt}
                  onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                  placeholder="Short article summary"
                  className="w-full bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl p-3.5 text-xs text-white placeholder-gray-500 outline-none resize-none leading-relaxed transition"
                />
              </div>

              {/* Full Content */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                  <span>Article content (Markdown)</span>
                  <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                </label>
                <textarea
                  data-admin-code
                  rows={8}
                  required
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  placeholder="Markdown: ## heading, - list, ``` code"
                  className="w-full bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl p-3.5 text-xs font-mono text-gray-200 placeholder-gray-500 outline-none leading-relaxed transition"
                />
              </div>

              {/* ══════════════════════════════════════════════════════
                  AUTHOR & ATTRIBUTION STUDIO (Backend Synced)
              ══════════════════════════════════════════════════════ */}
              <div className="p-4 sm:p-5 rounded-2xl bg-black/40 border border-teal-500/20 shadow-md space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-teal-400 text-sm">badge</span>
                    <span className="text-xs font-bold text-white tracking-wide uppercase font-mono">
                      Author Attribution &amp; Profile
                    </span>
                  </div>
                  <span className="text-[10px] text-teal-300 bg-teal-500/10 border border-teal-500/20 px-2.5 py-0.5 rounded-full font-mono">
                    Auto-saved to Database
                  </span>
                </div>

                {/* Quick select from previously saved authors */}
                {savedAuthors.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-medium text-gray-400 mb-2">
                      Quick Select Saved Author:
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {savedAuthors.map((authProfile) => {
                        const isSelected =
                          form.author.name.trim().toLowerCase() === authProfile.name.trim().toLowerCase();
                        return (
                          <button
                            key={authProfile.name}
                            type="button"
                            onClick={() => handleSelectAuthor(authProfile)}
                            className={`px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-2 border transition cursor-pointer ${
                              isSelected
                                ? "bg-teal-500/20 border-teal-400 text-teal-200 font-semibold shadow-sm"
                                : "bg-white/[0.03] border-white/[0.08] text-gray-300 hover:border-teal-500/40 hover:text-white"
                            }`}
                          >
                            <span className="w-5 h-5 rounded-full overflow-hidden bg-black/60 flex items-center justify-center text-[9px] font-bold text-teal-300 border border-white/10 shrink-0">
                              {authProfile.avatarUrl ? (
                                <img
                                  src={authProfile.avatarUrl}
                                  alt=""
                                  className="w-full h-full object-cover"
                                  onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                                />
                              ) : (
                                authProfile.name.slice(0, 2).toUpperCase()
                              )}
                            </span>
                            <span>{authProfile.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Author Name with Live Auto-Suggest + Author Role */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="relative">
                    <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                      <span>Author Name</span>
                      <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={form.author.name}
                      onFocus={() => setAuthorDropdownOpen(true)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm({
                          ...form,
                          author: { ...form.author, name: val },
                        });
                        setAuthorDropdownOpen(true);
                      }}
                      placeholder="e.g. MD. ABDUL HAMIM LEON"
                      className="w-full h-11 bg-black/50 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white placeholder-gray-500 outline-none transition"
                    />

                    {/* Auto-suggest dropdown when typing */}
                    {authorDropdownOpen && form.author.name.trim() && (
                      <div
                        className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 bg-[#0c0c16] border border-teal-500/30 rounded-xl shadow-2xl p-1.5 max-h-48 overflow-y-auto custom-scrollbar"
                        onMouseLeave={() => setAuthorDropdownOpen(false)}
                      >
                        {savedAuthors
                          .filter((a) =>
                            a.name.toLowerCase().includes(form.author.name.toLowerCase())
                          )
                          .map((author) => (
                            <button
                              key={author.name}
                              type="button"
                              onClick={() => handleSelectAuthor(author)}
                              className="w-full text-left px-3 py-2 rounded-lg hover:bg-teal-500/10 flex items-center gap-2.5 transition text-xs text-gray-200 hover:text-white cursor-pointer"
                            >
                              <span className="w-6 h-6 rounded-full overflow-hidden bg-black/60 flex items-center justify-center text-[10px] font-bold text-teal-300 border border-white/10 shrink-0">
                                {author.avatarUrl ? (
                                  <img
                                    src={author.avatarUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  author.name.slice(0, 2).toUpperCase()
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-white truncate">{author.name}</div>
                                <div className="text-[10px] text-gray-400 truncate">{author.role}</div>
                              </div>
                            </button>
                          ))}
                        <div className="pt-1 px-2 border-t border-white/[0.06] text-[10px] text-gray-500 font-mono flex items-center justify-between">
                          <span>New name will be saved automatically</span>
                          <button
                            type="button"
                            onClick={() => setAuthorDropdownOpen(false)}
                            className="text-teal-400 hover:underline"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                      <span>Author Title / Role</span>
                      <span className="text-[10px] text-gray-400 font-mono">Visible on site</span>
                    </label>
                    <input
                      type="text"
                      value={form.author.role}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          author: { ...form.author, role: e.target.value },
                        })
                      }
                      placeholder="e.g. Founder & Lead Architect"
                      className="w-full h-11 bg-black/50 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white placeholder-gray-500 outline-none transition"
                    />
                  </div>
                </div>

                {/* Author Avatar Upload & Preview */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  {/* Avatar Preview */}
                  <div className="relative w-14 h-14 rounded-full overflow-hidden bg-[#0a101e] border-2 border-teal-400/50 shrink-0 shadow-lg shadow-teal-500/10 flex items-center justify-center">
                    {form.author.avatarUrl ? (
                      <img
                        src={form.author.avatarUrl}
                        alt="Author Preview"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <span className="font-bold text-teal-300 text-sm font-mono">
                        {(form.author.name || "DE").slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>

                  {/* Actions & URL Input */}
                  <div className="flex-1 min-w-0 space-y-2 w-full">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        disabled={authorUploading}
                        onClick={() => authorFileInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 border border-teal-500/30 text-xs font-semibold flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-xs">
                          {authorUploading ? "hourglass_top" : "cloud_upload"}
                        </span>
                        <span>{authorUploading ? "Uploading Picture…" : "Upload Author Picture"}</span>
                      </button>

                      <input
                        ref={authorFileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleAuthorPicUpload}
                      />

                      {form.author.avatarUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              author: { ...prev.author, avatarUrl: "" },
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-500/20 text-gray-400 hover:text-rose-300 border border-white/[0.08] text-xs transition"
                          title="Clear avatar"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <input
                      type="url"
                      value={form.author.avatarUrl || ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          author: { ...form.author, avatarUrl: e.target.value },
                        })
                      }
                      placeholder="Or paste direct image URL (Firebase, Cloudinary, etc.)"
                      className="w-full h-9 bg-black/40 border border-white/[0.06] focus:border-teal-500/40 rounded-lg px-3 text-[11px] font-mono text-gray-300 placeholder-gray-600 outline-none transition"
                    />
                  </div>
                </div>
              </div>

              {/* Tags */}
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Tags (Comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="e.g. Architecture, Outage, Scaling"
                  className="w-full h-11 bg-black/40 border border-white/[0.08] focus:border-teal-500/50 rounded-xl px-3.5 text-xs text-white font-mono placeholder-gray-500 outline-none transition"
                />
              </div>

              {/* Checkboxes: Featured & Published */}
              <div className="flex flex-wrap items-center gap-6 pt-2">
                <label className="flex items-center gap-2.5 cursor-pointer text-sm text-[var(--devengine-text)]">
                  <input type="checkbox" checked={form.pinned === true} onChange={event => setForm({ ...form, pinned: event.target.checked })} className="h-4 w-4 accent-[#2cecf7]" />
                  Pin first in public blog
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                    className="w-4 h-4 rounded border-white/20 bg-black/40 text-teal-400 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-gray-200">Featured post</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    checked={form.isPublished}
                    onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                    className="w-4 h-4 rounded border-white/20 bg-black/40 text-emerald-400 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-emerald-400 font-semibold">Publish now</span>
                </label>
              </div>
            </form>

            {/* Pinned Footer */}
            <div className="px-6 sm:px-8 py-4 border-t border-white/[0.08] bg-[#0c0c16]/95 backdrop-blur-md flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-gray-300 hover:text-white border border-white/[0.08] text-xs font-semibold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="chronicle-form"
                disabled={saving || !!duplicateTitlePost}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-black font-bold text-xs shadow-lg shadow-teal-500/20 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {saving && (
                  <span className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                )}
                <span>{saving ? "Saving…" : editingPost ? "Update Chronicle" : "Save blog post"}</span>
              </button>
            </div>
          </div>
        </AdminOverlay>
      )}

      {/* ══════════════════════════════════════════════════════
          DELETE CONFIRMATION MODAL (SOFT DELETE -> RECYCLE BIN)
      ══════════════════════════════════════════════════════ */}
      {deleteTarget && (
        <AdminOverlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in" onClose={() => setDeleteTarget(null)} label="Delete article" >
          <div className="bg-[#0e0e1a] border border-rose-500/30 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px]">delete_forever</span>
              </div>
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  Move Chronicle to Recycle Bin?
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Item is safely retained in the Recycle Bin.
                </p>
              </div>
            </div>

            <div className="bg-black/40 border border-white/[0.06] rounded-xl p-3.5 space-y-1">
              <span className="text-xs font-bold text-white block">
                {deleteTarget.title}
              </span>
              <span className="text-[11px] text-teal-400 font-mono block line-clamp-1">
                /{deleteTarget.slug}
              </span>
            </div>

            <p className="text-xs text-gray-400 leading-relaxed">
              This publication will be removed from the live blog and moved to your admin <strong>Recycle Bin</strong> where you can restore it anytime or permanently purge it.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-xs font-semibold text-gray-300 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-400 hover:to-red-500 text-white font-bold text-xs shadow-lg transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? "Moving..." : "Move to Bin"}
              </button>
            </div>
          </div>
        </AdminOverlay>
      )}

      {/* ══════════════════════════════════════════════════════
          CATEGORY STUDIO & MANAGEMENT MODAL
      ══════════════════════════════════════════════════════ */}
      {categoryModalOpen && (
        <AdminOverlay
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 animate-fade-in"
          onClose={() => setCategoryModalOpen(false)}
          label="Manage blog categories"
        >
          <div className="bg-[#0c0c16] border border-white/[0.12] rounded-3xl max-w-2xl w-full shadow-2xl relative max-h-[90vh] text-white flex flex-col overflow-hidden">
            {/* Pinned Header */}
            <div className="flex justify-between items-start px-6 sm:px-8 py-5 border-b border-white/[0.08] bg-[#0c0c16] shrink-0">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#2cecf7]/10 border border-[#2cecf7]/20 text-[#2cecf7] text-[10px] font-mono uppercase tracking-wider mb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2cecf7] animate-pulse" />
                  <span>Category Studio</span>
                </div>
                <h3 className="font-bold text-xl sm:text-2xl text-white tracking-tight">
                  Add &amp; Manage Categories
                </h3>
                <p className="text-xs text-gray-400 mt-1">
                  Create dynamic publication categories with custom icons and aesthetic badges.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="w-9 h-9 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer shadow-sm"
                aria-label="Close dialog"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="overflow-y-auto px-6 sm:px-8 py-6 space-y-6 flex-1 custom-scrollbar">
              {/* Add New Category Form */}
              <form onSubmit={handleSaveCategory} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                      <span>Category Name / Title</span>
                      <span className="text-[10px] text-teal-400 font-mono">*Required</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newCatLabel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewCatLabel(val);
                        if (!newCatId || newCatId === newCatLabel.toUpperCase().replace(/[^A-Z0-9\s]/g, "").replace(/\s+/g, "_")) {
                          setNewCatId(
                            val
                              .toUpperCase()
                              .replace(/[^A-Z0-9\s]/g, "")
                              .replace(/\s+/g, "_")
                          );
                        }
                      }}
                      placeholder="e.g. Cloud & DevOps"
                      className="w-full h-11 bg-black/50 border border-white/[0.08] focus:border-[#2cecf7]/50 rounded-xl px-3.5 text-xs text-white placeholder-gray-500 outline-none transition"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-300 mb-1.5 flex items-center justify-between">
                      <span>Unique Identifier (Key)</span>
                      <span className="text-[10px] text-gray-400 font-mono">Auto-generated</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newCatId}
                      onChange={(e) => setNewCatId(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "_"))}
                      placeholder="e.g. CLOUD_DEVOPS"
                      className="w-full h-11 bg-black/50 border border-white/[0.08] focus:border-[#2cecf7]/50 rounded-xl px-3.5 text-xs text-white font-mono placeholder-gray-500 outline-none transition"
                    />
                  </div>
                </div>

                {/* Icon Selection */}
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    Select Badge Icon
                  </label>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {[
                      { icon: "terminal", label: "Code" },
                      { icon: "smart_toy", label: "AI / Bot" },
                      { icon: "neurology", label: "Brain" },
                      { icon: "cloud", label: "Cloud" },
                      { icon: "security", label: "Security" },
                      { icon: "database", label: "Database" },
                      { icon: "rocket_launch", label: "Launch" },
                      { icon: "palette", label: "Design" },
                      { icon: "bolt", label: "Performance" },
                      { icon: "hub", label: "Network" },
                      { icon: "science", label: "Research" },
                      { icon: "psychology", label: "Philosophy" },
                      { icon: "trending_up", label: "Growth" },
                      { icon: "military_tech", label: "Milestone" },
                    ].map((item) => {
                      const isSelected = newCatIcon === item.icon;
                      return (
                        <button
                          key={item.icon}
                          type="button"
                          onClick={() => setNewCatIcon(item.icon)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 border transition cursor-pointer ${
                            isSelected
                              ? "bg-[#2cecf7]/20 border-[#2cecf7] text-[#2cecf7] font-bold shadow-sm"
                              : "bg-white/[0.03] border-white/[0.08] text-gray-300 hover:border-white/20 hover:text-white"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]">{item.icon}</span>
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={newCatIcon}
                    onChange={(e) => setNewCatIcon(e.target.value.trim().toLowerCase())}
                    placeholder="Or type custom Material Symbol icon name (e.g. layers, lan, speed)"
                    className="w-full h-9 bg-black/40 border border-white/[0.06] focus:border-[#2cecf7]/40 rounded-lg px-3 text-[11px] font-mono text-gray-300 placeholder-gray-600 outline-none transition"
                  />
                </div>

                {/* Color Palette */}
                <div>
                  <label className="block text-xs font-medium text-gray-300 mb-1.5">
                    Accent Color Theme
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {Object.entries(CATEGORY_COLOR_PRESETS).map(([key, preset]) => {
                      const isSelected = newCatColor === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setNewCatColor(key)}
                          className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
                            isSelected
                              ? "border-[#2cecf7] bg-[#2cecf7]/10 shadow-[0_0_12px_rgba(44,236,247,0.25)]"
                              : "border-white/[0.08] bg-white/[0.02] hover:border-white/20"
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full shrink-0 shadow-sm"
                            style={{ backgroundColor: preset.colorCode }}
                          />
                          <span className={`text-[11px] truncate ${isSelected ? "text-white font-bold" : "text-gray-300"}`}>
                            {preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Badge Preview */}
                <div className="p-4 rounded-2xl bg-black/60 border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-gray-400 block mb-1">
                      Live Badge Preview
                    </span>
                    {(() => {
                      const preset = CATEGORY_COLOR_PRESETS[newCatColor] || CATEGORY_COLOR_PRESETS.cyan;
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold uppercase border ${preset.bg} ${preset.text} ${preset.border} shadow-sm`}
                        >
                          <span className="material-symbols-outlined text-sm">{newCatIcon || "label"}</span>
                          <span>{newCatLabel.trim() || "New Category"}</span>
                        </span>
                      );
                    })()}
                  </div>

                  <button
                    type="submit"
                    disabled={savingCategory || !newCatLabel.trim()}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-black font-bold text-xs shadow-lg shadow-teal-500/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
                  >
                    {savingCategory && (
                      <span className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{savingCategory ? "Saving..." : "+ Save Category"}</span>
                  </button>
                </div>
              </form>

              {/* Custom Categories List */}
              <div className="pt-4 border-t border-white/[0.08] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider font-mono text-gray-300 flex items-center gap-2">
                    <span>Saved Custom Categories</span>
                    <span className="px-2 py-0.2 rounded-full bg-white/10 text-[10px] font-mono text-white">
                      {customCategories.length}
                    </span>
                  </h4>
                  <span className="text-[10px] text-gray-400 font-mono">
                    Synced with Firestore
                  </span>
                </div>

                {customCategories.length === 0 ? (
                  <p className="text-xs text-gray-500 italic py-2">
                    No custom categories saved yet. Use the form above to add your first custom category!
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.04] bg-black/40 rounded-2xl border border-white/[0.08] overflow-hidden">
                    {customCategories.map((cat) => {
                      const count = posts.filter(
                        (p) => String(p.category).toLowerCase() === cat.id.toLowerCase()
                      ).length;
                      const catConfig = getBlogCategoryDetails(cat.id, customCategories);

                      return (
                        <div
                          key={cat.id}
                          className="p-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase font-bold border shrink-0 ${catConfig.badgeBg} ${catConfig.badgeText} ${catConfig.badgeBorder}`}
                            >
                              <span className="material-symbols-outlined text-xs">{catConfig.icon}</span>
                              <span>{catConfig.label}</span>
                            </span>
                            <span className="text-[11px] font-mono text-gray-400 truncate hidden sm:inline">
                              ID: {cat.id}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[11px] font-mono text-gray-400">
                              {count} {count === 1 ? "post" : "posts"}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat.id, cat.label)}
                              className="p-1.5 rounded-lg hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 transition cursor-pointer"
                              title="Delete category"
                            >
                              <span className="material-symbols-outlined text-[16px]">delete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Footer */}
            <div className="px-6 sm:px-8 py-3.5 border-t border-white/[0.08] bg-[#0c0c16]/95 backdrop-blur-md flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-gray-200 hover:text-white border border-white/[0.08] transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </AdminOverlay>
      )}

      {/* ══════════════════════════════════════════════════════
          EXPANDED GRID PRESENTATION VISUAL GUIDE (20 STYLES)
      ══════════════════════════════════════════════════════ */}
      {gridModalOpen && (
        <AdminOverlay
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 animate-fade-in"
          onClose={() => setGridModalOpen(false)}
          label="Expanded grid styles visualizer"
        >
          <div className="bg-[#0c0c16] border border-white/[0.14] rounded-3xl max-w-6xl w-full shadow-2xl relative max-h-[92vh] text-white flex flex-col overflow-hidden">
            {/* Pinned Header */}
            <div className="flex justify-between items-start px-6 sm:px-8 py-5 border-b border-white/[0.08] bg-[#0c0c16] shrink-0">
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#2cecf7]/10 border border-[#2cecf7]/20 text-[#2cecf7] text-[10px] font-mono uppercase tracking-wider mb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2cecf7] animate-pulse" />
                  <span>Visual Layout Architecture</span>
                </div>
                <h3 className="font-bold text-xl sm:text-2xl text-white tracking-tight flex items-center gap-3">
                  <span>Grid Presentation Styles</span>
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-white/10 text-[#2cecf7] border border-[#2cecf7]/30">
                    {GRID_STYLE_COUNT} Architectural Styles
                  </span>
                </h3>
                <p className="text-xs text-gray-400 mt-1 max-w-2xl">
                  Choose from {GRID_STYLE_COUNT} premium publication frames, including {NEW_GRID_STYLE_COUNT} new modern styles marked NEW. Every tile mirrors the public blog feed—image placement, text hierarchy, card size, and full-width behavior—so the final result is clear before you publish.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGridModalOpen(false)}
                className="w-9 h-9 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer shadow-sm"
                aria-label="Close dialog"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Scrollable Grid Gallery */}
            <div className="overflow-y-auto p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 custom-scrollbar">
              {ORDERED_GRID_STYLES.map((info) => {
                const isSelected = form.gridSpan === info.id;

                return (
                  <div
                    key={info.id}
                    onClick={() => {
                      setForm((prev) => ({ ...prev, gridSpan: info.id }));
                      setGridModalOpen(false);
                    }}
                    className={`rounded-2xl p-5 border transition-all cursor-pointer flex flex-col justify-between gap-4 group ${
                      isSelected
                        ? "bg-[#2cecf7]/[0.08] border-[#2cecf7] shadow-[0_0_28px_rgba(44,236,247,0.25)] ring-1 ring-[#2cecf7]/50"
                        : "bg-white/[0.02] border-white/[0.08] hover:border-[#2cecf7]/40 hover:bg-white/[0.04]"
                    }`}
                  >
                    {/* Top Row: Title + Tag */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 transition ${
                            isSelected
                              ? "bg-[#2cecf7] text-black border-[#2cecf7]"
                              : "bg-white/[0.05] text-[#2cecf7] border-white/[0.1] group-hover:border-[#2cecf7]/40"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            {info.icon}
                          </span>
                        </div>
                        <div>
                          <div className="font-bold text-sm text-white group-hover:text-[#2cecf7] transition flex flex-wrap items-center gap-2">
                            <span>{info.label}</span>
                            {info.isNew && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-black tracking-wide text-[#04121a] bg-[#2cecf7] px-2 py-0.5 rounded-full shadow-[0_0_12px_rgba(44,236,247,0.55)]">
                                <span className="material-symbols-outlined text-[12px]">auto_awesome</span>
                                NEW
                              </span>
                            )}
                            {isSelected && (
                              <span className="text-[10px] font-mono font-bold text-[#2cecf7] bg-[#2cecf7]/15 px-2 py-0.2 rounded-full border border-[#2cecf7]/30">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-gray-400 mt-0.5">
                            {info.cols} Column{info.cols > 1 ? "s" : ""} × {info.rows} Row{info.rows > 1 ? "s" : ""}
                          </div>
                        </div>
                      </div>

                      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border shrink-0 ${info.badgeColor}`}>
                        {info.tag}
                      </span>
                    </div>

                    {/* The full-card preview mirrors the geometry visitors see in the public 3-column feed. */}
                    <PublicGridStylePreview info={info} />

                    {/* Bottom: Description & Recommendation */}
                    <div className="space-y-1">
                      <p className="text-xs text-gray-300 leading-relaxed">
                        {info.description}
                      </p>
                      <p className="text-[11px] text-teal-300/90 font-sans">
                        <strong className="text-white">Best for:</strong> {info.recommended}
                      </p>
                    </div>

                    {/* Action Button */}
                    <button
                      type="button"
                      className={`w-full py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        isSelected
                          ? "bg-[#2cecf7] text-black shadow-md shadow-[#2cecf7]/20"
                          : "bg-white/[0.05] hover:bg-[#2cecf7]/20 text-gray-200 hover:text-white border border-white/[0.08] hover:border-[#2cecf7]/40"
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <span className="material-symbols-outlined text-[15px]">check_circle</span>
                          <span>Selected Active Style</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-[15px]">touch_app</span>
                          <span>Apply This Style</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Pinned Footer */}
            <div className="px-6 sm:px-8 py-3.5 border-t border-white/[0.08] bg-[#0c0c16]/95 backdrop-blur-md flex items-center justify-between shrink-0">
              <span className="text-xs text-gray-400 font-mono">
                Active Selection: <strong className="text-[#2cecf7]">{GRID_SPAN_CONFIG[form.gridSpan]?.label || form.gridSpan}</strong>
              </span>
              <button
                type="button"
                onClick={() => setGridModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-gray-200 hover:text-white border border-white/[0.08] transition cursor-pointer"
              >
                Close Visual Guide
              </button>
            </div>
          </div>
        </AdminOverlay>
      )}
    </AdminLayout>
  );
}
