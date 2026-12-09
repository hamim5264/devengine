import React, { useState, useEffect, useMemo } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import AdminLayout from "@/components/AdminLayout";
import HelixLoader from "@/components/HelixLoader";
import { onAdminPageAccess } from "@/lib/services/staffAuth";
import { uploadStorageAsset } from "@/lib/services/storageAssetService";
import {
  adminFetchAllMarketplace,
  adminSaveDesign,
  adminDeleteDesign,
  adminSaveCategory,
  adminDeleteCategory,
  adminUpdateOrder,
  adminUpdateReviewStatus,
  adminAddManualReview,
  adminSeedDefaults,
  adminSaveSettings,
} from "@/lib/services/marketplaceService";
import type {
  LandingDesign,
  DesignCategory,
  MarketplaceOrder,
  DesignReview,
  MarketplaceSettings,
} from "@/types/marketplace";
import { DEFAULT_MARKETPLACE_SETTINGS } from "@/types/marketplace";

type ActiveTab = "designs" | "categories" | "orders" | "reviews" | "analytics" | "settings";
type FileUploadField = "thumbnailUrl" | "desktopScreenshot" | "laptopScreenshot" | "tabletScreenshot" | "mobileScreenshot" | "gallery" | "videoUrl" | "howItWorksVideo";
type UploadProgress = { isUploading: boolean; percentage: number };
type DesignBadgeKey = "isFeatured" | "isPopular" | "isTrending" | "isNew" | "isBestSeller" | "isEditorsPick" | "isLimitedOffer";

const DESIGN_BADGES: Array<{ key: DesignBadgeKey; label: string; description: string; icon: string; accent: string }> = [
  { key: "isFeatured", label: "Featured", description: "Highlight this design in curated collections.", icon: "auto_awesome", accent: "text-[#2cecf7]" },
  { key: "isPopular", label: "Popular", description: "Signals a customer favourite.", icon: "star", accent: "text-amber-500" },
  { key: "isTrending", label: "Trending", description: "Marks a design gaining attention.", icon: "trending_up", accent: "text-violet-500" },
  { key: "isNew", label: "New", description: "Calls out a fresh marketplace release.", icon: "fiber_new", accent: "text-sky-500" },
  { key: "isBestSeller", label: "Best seller", description: "Use for proven, high-performing designs.", icon: "workspace_premium", accent: "text-orange-500" },
  { key: "isEditorsPick", label: "Editor's pick", description: "A hand-selected team recommendation.", icon: "verified", accent: "text-emerald-500" },
  { key: "isLimitedOffer", label: "Limited offer", description: "Adds urgency for a limited promotion.", icon: "local_fire_department", accent: "text-rose-500" },
];

const normalizeCategoryIdentity = (value: string | undefined) =>
  String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");

function SearchableCategorySelect({
  categories,
  value,
  onChange,
  includeAll = false,
  allLabel = "All categories",
  placeholder = "Choose a category",
}: {
  categories: DesignCategory[];
  value: string;
  onChange: (slug: string) => void;
  includeAll?: boolean;
  allLabel?: string;
  placeholder?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = value === "all" && includeAll ? { name: allLabel, slug: "all" } : categories.find((category) => category.slug === value);
  const visibleCategories = categories.filter((category) => category.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  const choose = (slug: string) => {
    onChange(slug);
    setIsOpen(false);
    setQuery("");
  };

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="flex w-full min-w-[13rem] items-center justify-between gap-3 rounded-xl border border-[var(--devengine-border)] bg-[var(--devengine-raised)] px-3 py-2.5 text-left text-xs text-[var(--devengine-text)] transition-colors hover:border-[#2cecf7]/60 focus:outline-none focus:border-[#2cecf7]"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span className="truncate">{selected?.name || placeholder}</span>
        <span className="material-symbols-outlined shrink-0 text-base text-[#2cecf7]">expand_more</span>
      </button>
      {isOpen && (
        <div className="absolute left-0 z-[75] mt-2 w-full min-w-[17rem] overflow-hidden rounded-2xl border border-[#2cecf7]/35 bg-[var(--devengine-surface)] p-2 shadow-2xl">
          <div className="relative mb-2">
            <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-[#2cecf7]">search</span>
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search categories..."
              className="w-full rounded-xl border border-[var(--devengine-border)] bg-[var(--devengine-raised)] py-2 pl-8 pr-3 text-xs text-[var(--devengine-text)] outline-none focus:border-[#2cecf7]"
            />
          </div>
          <div className="max-h-56 space-y-0.5 overflow-y-auto pr-1" role="listbox">
            {includeAll && !query.trim() && (
              <button
                type="button"
                onClick={() => choose("all")}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${value === "all" ? "bg-[#2cecf7] font-bold text-[#02040a]" : "hover:bg-[#2cecf7]/10"}`}
              >
                {allLabel}
                {value === "all" && <span className="material-symbols-outlined text-sm">check</span>}
              </button>
            )}
            {visibleCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => choose(category.slug)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${value === category.slug ? "bg-[#2cecf7] font-bold text-[#02040a]" : "hover:bg-[#2cecf7]/10"}`}
              >
                <span className="truncate">{category.name}</span>
                {value === category.slug && <span className="material-symbols-outlined text-sm">check</span>}
              </button>
            ))}
            {visibleCategories.length === 0 && (
              <p className="px-3 py-4 text-center text-xs text-[var(--devengine-muted)]">No matching categories.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const INITIAL_DESIGN: Partial<LandingDesign> = {
  title: "",
  slug: "",
  shortDescription: "",
  fullDescription: "",
  category: "saas",
  categoryName: "SaaS",
  tags: [],
  price: 4900,
  originalPrice: 6900,
  discountPercent: 29,
  currency: "BDT",
  isFree: false,
  thumbnailUrl: "",
  previewImages: [],
  desktopScreenshot: "",
  laptopScreenshot: "",
  tabletScreenshot: "",
  mobileScreenshot: "",
  videoUrl: "",
  liveDemoUrl: "",
  isLivePreviewLocked: false,
  deliveryType: "download_link",
  deliveryFileUrl: "",
  whatsIncluded: [
    "Full Responsive Code (Next.js & React)",
    "Framer Motion Smooth Animations",
    "Figma Design System & Components",
    "Commercial Lifetime License",
    "Free Updates & Documentation",
  ],
  technologies: ["Next.js", "React", "Tailwind CSS", "Framer Motion", "TypeScript"],
  license: "Commercial Lifetime License · Single/Unlimited End Products",
  isFeatured: false,
  isPopular: false,
  isTrending: false,
  isNew: false,
  isBestSeller: false,
  isEditorsPick: false,
  isLimitedOffer: false,
  isPinned: false,
  displayOrder: 0,
  status: "published",
  salesCount: 0,
  favoritesCount: 0,
  rating: 5.0,
  reviewCount: 0,
  viewsCount: 0,
  seoTitle: "",
  seoDescription: "",
};

export default function LandingPageDesignsAdmin() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ActiveTab>("designs");

  // Data states
  const [designs, setDesigns] = useState<LandingDesign[]>([]);
  const [categories, setCategories] = useState<DesignCategory[]>([]);
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);
  const [reviews, setReviews] = useState<DesignReview[]>([]);
  const [settings, setSettings] = useState<MarketplaceSettings>(DEFAULT_MARKETPLACE_SETTINGS);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCatFilter, setSelectedCatFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft" | "archived">("all");

  // Modal / Form states
  const [isDesignModalOpen, setIsDesignModalOpen] = useState(false);
  const [editingDesign, setEditingDesign] = useState<Partial<LandingDesign>>(INITIAL_DESIGN);
  const [newTagInput, setNewTagInput] = useState("");
  const [newIncludedInput, setNewIncludedInput] = useState("");
  const [newTechInput, setNewTechInput] = useState("");
  // Keep a count because several responsive captures can upload concurrently.
  // A single boolean can otherwise allow saving after the first upload finishes.
  const [pendingImageUploads, setPendingImageUploads] = useState(0);
  const [uploadProgress, setUploadProgress] = useState<Partial<Record<FileUploadField, UploadProgress>>>({});
  const uploadingImage = pendingImageUploads > 0;

  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isCreatingCategoryFromDesign, setIsCreatingCategoryFromDesign] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Partial<DesignCategory>>({
    name: "",
    slug: "",
    description: "",
    icon: "dashboard",
    displayOrder: 0,
    isActive: true,
  });

  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [saving, setSaving] = useState(false);

  // Manual Review Form State
  const [isManualReviewModalOpen, setIsManualReviewModalOpen] = useState(false);
  const [manualReviewDesignId, setManualReviewDesignId] = useState("");
  const [manualReviewName, setManualReviewName] = useState("");
  const [manualReviewEmail, setManualReviewEmail] = useState("");
  const [manualReviewRating, setManualReviewRating] = useState(5);
  const [manualReviewComment, setManualReviewComment] = useState("");
  const [manualReviewVerified, setManualReviewVerified] = useState(true);
  const [manualReviewDate, setManualReviewDate] = useState(new Date().toISOString().split("T")[0]);
  const [submittingManualReview, setSubmittingManualReview] = useState(false);

  const showNotification = (message: string, type: "success" | "error" = "success") => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4500);
  };

  const normalizeDelimitedItems = (items: string[] = [], lowerCase = false) => {
    const seen = new Set<string>();
    return items
      .flatMap((item) => String(item || "").split(","))
      .map((item) => item.trim())
      .map((item) => (lowerCase ? item.toLowerCase() : item))
      .filter((item) => {
        const key = item.toLowerCase();
        if (!item || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  };

  const addDelimitedDesignItems = (
    field: "tags" | "whatsIncluded" | "technologies",
    value: string,
  ) => {
    if (!value.trim()) return;
    setEditingDesign((current) => ({
      ...current,
      [field]: normalizeDelimitedItems(
        [...(current[field] || []), value],
        field === "tags",
      ),
    }));
  };

  const openManualReviewForDesign = (design: Partial<LandingDesign>) => {
    if (!design.id) {
      showNotification("Save this design first, then you can add optional manual reviews.", "error");
      return;
    }
    setManualReviewDesignId(design.id);
    setManualReviewName("");
    setManualReviewEmail("");
    setManualReviewRating(5);
    setManualReviewComment("");
    setManualReviewVerified(true);
    setManualReviewDate(new Date().toISOString().split("T")[0]);
    setIsManualReviewModalOpen(true);
  };

  const handleSeedDefaults = async () => {
    setLoading(true);
    try {
      await adminSeedDefaults();
      await loadData();
      showNotification("Showcase designs seeded and stored in Firestore database!");
    } catch (err: any) {
      showNotification(err.message || "Failed to seed default designs.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveManualReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualReviewDesignId) {
      showNotification("Please select a design to review.", "error");
      return;
    }
    if (!manualReviewName.trim() || !manualReviewComment.trim()) {
      showNotification("Reviewer name and comment are required.", "error");
      return;
    }
    const targetDesign = designs.find((d) => d.id === manualReviewDesignId);
    setSubmittingManualReview(true);
    try {
      const res = await adminAddManualReview({
        designId: manualReviewDesignId,
        designTitle: targetDesign?.title || "Landing Page Design",
        customerName: manualReviewName.trim(),
        customerEmail: manualReviewEmail.trim() || "customer@verified.io",
        rating: manualReviewRating,
        comment: manualReviewComment.trim(),
        isVerifiedPurchase: manualReviewVerified,
        createdAt: new Date(manualReviewDate).toISOString(),
        status: "approved",
      });
      setReviews((prev) => [res.review, ...prev]);
      setIsManualReviewModalOpen(false);
      setManualReviewName("");
      setManualReviewEmail("");
      setManualReviewComment("");
      showNotification("Manual review added successfully!");
    } catch (err: any) {
      showNotification(err.message || "Failed to add review.", "error");
    } finally {
      setSubmittingManualReview(false);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await adminFetchAllMarketplace();
      setDesigns(res.designs || []);
      setCategories(res.categories || []);
      setOrders(res.orders || []);
      setReviews(res.reviews || []);
      if (res.settings) {
        setSettings({ ...DEFAULT_MARKETPLACE_SETTINGS, ...res.settings });
      }
    } catch (err: any) {
      showNotification(err.message || "Failed to load marketplace data.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    onAdminPageAccess(
      router,
      () => setReady(true),
      () => setReady(false)
    );
  }, [router]);

  useEffect(() => {
    if (ready) {
      void loadData();
    }
  }, [ready]);

  // Existing duplicate documents are kept intact so no design data is lost, but admin
  // choices are de-duplicated by name and presented alphabetically from now on.
  const selectableCategories = useMemo(() => {
    const seen = new Set<string>();
    return categories
      .filter((category) => {
        if (category.slug === "all") return false;
        const identity = normalizeCategoryIdentity(category.name);
        if (!identity || seen.has(identity)) return false;
        seen.add(identity);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [categories]);

  const nextDesignDisplayOrder = useMemo(
    () => Math.max(0, ...designs.map((design) => Number(design.displayOrder) || 0)) + 1,
    [designs],
  );

  const nextCategoryDisplayOrder = useMemo(
    () => Math.max(0, ...categories.map((category) => Number(category.displayOrder) || 0)) + 1,
    [categories],
  );

  const openNewDesign = () => {
    setEditingDesign({ ...INITIAL_DESIGN, displayOrder: nextDesignDisplayOrder });
    setUploadProgress({});
    setIsDesignModalOpen(true);
  };

  // Filtered designs
  const filteredDesigns = useMemo(() => {
    return designs.filter((d) => {
      const matchSearch =
        !searchQuery ||
        d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchCat = selectedCatFilter === "all" || d.category === selectedCatFilter;
      const matchStatus = statusFilter === "all" || d.status === statusFilter;
      return matchSearch && matchCat && matchStatus;
    });
  }, [designs, searchQuery, selectedCatFilter, statusFilter]);

  // Analytics calculated from real data
  const realAnalytics = useMemo(() => {
    const published = designs.filter((d) => d.status === "published");
    const drafts = designs.filter((d) => d.status === "draft");
    const verifiedOrders = orders.filter((o) => o.status === "Verified");
    const grossSales = verifiedOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    const avgOrderVal = verifiedOrders.length ? Math.round(grossSales / verifiedOrders.length) : 0;
    const uniqueCustomers = new Set(orders.map((o) => o.customerEmail).filter(Boolean)).size;

    const approvedReviews = reviews.filter((r) => r.status === "approved");
    const avgRating = approvedReviews.length
      ? (approvedReviews.reduce((sum, r) => sum + (r.rating || 5), 0) / approvedReviews.length).toFixed(1)
      : "5.0";

    const topSelling = [...designs]
      .sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0))
      .slice(0, 5);

    return {
      totalDesigns: designs.length,
      publishedCount: published.length,
      draftCount: drafts.length,
      totalOrders: orders.length,
      verifiedCount: verifiedOrders.length,
      grossSales,
      avgOrderVal,
      uniqueCustomers,
      avgRating,
      reviewsCount: approvedReviews.length,
      topSelling,
    };
  }, [designs, orders, reviews]);

  // ── SAVE DESIGN ──
  const handleSaveDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingImage) {
      showNotification("Please wait for every image upload to finish before saving.", "error");
      return;
    }
    if (!editingDesign.title || !editingDesign.slug) {
      showNotification("Title and Slug are required.", "error");
      return;
    }
    setSaving(true);
    try {
      const catObj = selectableCategories.find((c) => c.slug === editingDesign.category);
      const payload: Partial<LandingDesign> = {
        ...editingDesign,
        categoryName: catObj ? catObj.name : editingDesign.categoryName || "SaaS",
        price: Number(editingDesign.price) || 0,
        originalPrice: Number(editingDesign.originalPrice) || Number(editingDesign.price) || 0,
        displayOrder: Number(editingDesign.displayOrder) || 0,
        tags: normalizeDelimitedItems(editingDesign.tags || [], true),
        whatsIncluded: normalizeDelimitedItems(editingDesign.whatsIncluded || []),
        technologies: normalizeDelimitedItems(editingDesign.technologies || []),
      };

      await adminSaveDesign(payload);
      showNotification(`Design "${payload.title}" saved successfully!`);
      setIsDesignModalOpen(false);
      setUploadProgress({});
      void loadData();
    } catch (err: any) {
      showNotification(err.message || "Failed to save design.", "error");
    } finally {
      setSaving(false);
    }
  };

  // ── DUPLICATE DESIGN ──
  const handleDuplicate = async (design: LandingDesign) => {
    try {
      const copy: Partial<LandingDesign> = {
        ...design,
        id: undefined,
        title: `${design.title} (Copy)`,
        slug: `${design.slug}-copy-${Math.floor(1000 + Math.random() * 9000)}`,
        status: "draft",
        isPinned: false,
        displayOrder: nextDesignDisplayOrder,
        salesCount: 0,
        viewsCount: 0,
        favoritesCount: 0,
        rating: 5.0,
        reviewCount: 0,
      };
      await adminSaveDesign(copy);
      showNotification(`Duplicated design as draft.`);
      void loadData();
    } catch (err: any) {
      showNotification(err.message || "Failed to duplicate design.", "error");
    }
  };

  // ── DELETE DESIGN ──
  const handleDeleteDesign = async (id: string, title: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete "${title}"?`)) return;
    try {
      await adminDeleteDesign(id);
      showNotification(`Deleted "${title}".`);
      void loadData();
    } catch (err: any) {
      showNotification(err.message || "Failed to delete design.", "error");
    }
  };

  // ── SAVE CATEGORY ──
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory.name || !editingCategory.slug) {
      showNotification("Name and slug are required for category.", "error");
      return;
    }
    const normalizedName = normalizeCategoryIdentity(editingCategory.name);
    const normalizedSlug = String(editingCategory.slug).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const localDuplicate = categories.find(
      (category) =>
        category.id !== editingCategory.id &&
        (normalizeCategoryIdentity(category.name) === normalizedName || category.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") === normalizedSlug),
    );
    if (localDuplicate) {
      showNotification(`Category "${localDuplicate.name}" already exists. Choose a different name and slug.`, "error");
      return;
    }
    setSaving(true);
    try {
      const result = await adminSaveCategory({
        ...editingCategory,
        displayOrder: Number(editingCategory.displayOrder) || 0,
      });
      const savedCategory = result.category;
      setCategories((current) =>
        [...current.filter((category) => category.id !== savedCategory.id && category.slug !== savedCategory.slug), savedCategory]
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      if (isCreatingCategoryFromDesign) {
        setEditingDesign((current) => ({
          ...current,
          category: savedCategory.slug,
          categoryName: savedCategory.name,
        }));
        setIsCreatingCategoryFromDesign(false);
      }
      showNotification(`Category "${editingCategory.name}" saved!`);
      setIsCategoryModalOpen(false);
    } catch (err: any) {
      showNotification(err.message || "Failed to save category.", "error");
    } finally {
      setSaving(false);
    }
  };

  // ── DELETE CATEGORY ──
  const handleDeleteCategory = async (id: string, slug: string, name: string) => {
    if (!window.confirm(`Delete category "${name}"? This cannot be undone.`)) return;
    try {
      await adminDeleteCategory(id, slug);
      showNotification(`Category "${name}" deleted.`);
      void loadData();
    } catch (err: any) {
      showNotification(err.message || "Failed to delete category.", "error");
    }
  };

  // ── UPDATE ORDER STATUS ──
  const handleUpdateOrderStatus = async (
    orderId: string,
    status: "Verified" | "Rejected" | "Pending Verification"
  ) => {
    try {
      await adminUpdateOrder(orderId, status, status === "Verified" ? "Delivered" : "Pending");
      showNotification(`Order ${orderId} marked as ${status}.`);
      void loadData();
    } catch (err: any) {
      showNotification(err.message || "Failed to update order status.", "error");
    }
  };

  // ── UPDATE REVIEW STATUS ──
  const handleUpdateReviewStatus = async (id: string, status: "approved" | "hidden" | "deleted") => {
    try {
      await adminUpdateReviewStatus(id, status);
      showNotification(`Review ${status}.`);
      void loadData();
    } catch (err: any) {
      showNotification(err.message || "Failed to update review.", "error");
    }
  };

  // ── SAVE SETTINGS ──
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminSaveSettings({
        ...settings,
        itemsPerPage: Number(settings.itemsPerPage) || 12,
      });
      showNotification("Marketplace settings updated successfully!");
    } catch (err: any) {
      showNotification(err.message || "Failed to update settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  // ── IMAGE & VIDEO UPLOAD HELPER ──
  const clearUploadProgress = (field: FileUploadField) => {
    setUploadProgress((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const renderCaptureUploadStatus = (
    field: "desktopScreenshot" | "laptopScreenshot" | "tabletScreenshot" | "mobileScreenshot",
    label: string,
    hasCapture: boolean,
  ) => {
    const status = uploadProgress[field];
    if (status?.isUploading) {
      return (
        <div className="space-y-1.5 rounded-lg border border-[#2cecf7]/35 bg-[#2cecf7]/[0.08] px-2.5 py-2" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[var(--devengine-text)]">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="material-symbols-outlined animate-spin text-xs text-[#2cecf7]">progress_activity</span>
              <span className="truncate">Uploading {label} capture</span>
            </span>
            <span className="shrink-0 font-mono text-[#2cecf7]">{status.percentage}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--devengine-border)]" aria-hidden="true">
            <div className="h-full rounded-full bg-[#2cecf7] transition-[width] duration-200" style={{ width: `${status.percentage}%` }} />
          </div>
        </div>
      );
    }

    const completed = status?.percentage === 100;
    return (
      <p className={`flex items-center gap-1 text-[10px] ${hasCapture ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--devengine-muted)]"}`}>
        <span className="material-symbols-outlined text-xs">{hasCapture ? "check_circle" : "info"}</span>
        {completed ? `${label} capture uploaded · 100% ready to save` : hasCapture ? `${label} capture ready to save` : `Optional ${label.toLowerCase()} capture`}
      </p>
    );
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: FileUploadField,
  ) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    setUploadProgress((current) => ({ ...current, [field]: { isUploading: true, percentage: 0 } }));
    setPendingImageUploads((count) => count + 1);
    try {
      const upload = (file: File, folder: string, prefix: string, maxBytes?: number) =>
        uploadStorageAsset(file, folder, prefix, maxBytes, (percentage) => {
          setUploadProgress((current) => ({
            ...current,
            [field]: { isUploading: true, percentage: Math.min(100, Math.max(0, percentage)) },
          }));
        });

      if (field === "howItWorksVideo") {
        const url = await upload(files[0], "marketplace/walkthrough", "how_it_works", 100 * 1024 * 1024);
        setSettings((prev) => ({ ...prev, howItWorksVideoUrl: url }));
        showNotification("How It Works video uploaded to Firebase Storage!");
      } else if (field === "gallery") {
        const uploadedUrls: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const url = await upload(files[i], "marketplace/designs", `gallery_${i}`);
          uploadedUrls.push(url);
        }
        setEditingDesign((prev) => ({
          ...prev,
          previewImages: [...(prev.previewImages || []), ...uploadedUrls],
        }));
        showNotification(`${uploadedUrls.length} screenshot(s) uploaded!`);
      } else if (field === "videoUrl") {
        const url = await upload(files[0], "marketplace/videos", "motion_preview", 50 * 1024 * 1024);
        setEditingDesign((prev) => ({ ...prev, videoUrl: url }));
        showNotification("Motion video uploaded to Firebase Storage!");
      } else {
        const url = await upload(files[0], "marketplace/designs", field);
        setEditingDesign((prev) => ({ ...prev, [field]: url }));
        showNotification("Image uploaded to Firebase Storage!");
      }
      setUploadProgress((current) => ({ ...current, [field]: { isUploading: false, percentage: 100 } }));
    } catch (err: any) {
      clearUploadProgress(field);
      showNotification(err.message || "Upload failed.", "error");
    } finally {
      setPendingImageUploads((count) => Math.max(0, count - 1));
      e.target.value = "";
    }
  };

  if (!ready || loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#02040a]">
        <div className="flex flex-col items-center gap-3">
          <HelixLoader size={48} color="#2cecf7" />
          <p className="text-xs uppercase tracking-widest text-[#2cecf7]">Loading Marketplace Studio...</p>
        </div>
      </div>
    );
  }

  return (
    <AdminLayout title="Landing Page Marketplace | DevEngine Admin">
      <Head>
        <title>Landing Page Marketplace | DevEngine Admin</title>
      </Head>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-[var(--devengine-text)]">
        {/* TOP HEADER */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[var(--devengine-border)]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="material-symbols-outlined text-[#2cecf7] text-lg">storefront</span>
              <span className="text-xs font-mono uppercase tracking-wider text-[#2cecf7]">
                Commerce & Digital Designs
              </span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight">Landing Page Marketplace</h1>
            <p className="text-sm text-[var(--devengine-muted)] mt-1">
              Full control over published landing page designs, orders, category taxonomies, reviews, and analytics.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href="/landing-page-designs"
              target="_blank"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-[#2cecf7]/30 text-[#2cecf7] hover:bg-[#2cecf7]/10 transition-colors"
            >
              <span>View Public Marketplace</span>
              <span className="material-symbols-outlined text-sm">open_in_new</span>
            </Link>

            <button
              type="button"
              onClick={handleSeedDefaults}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-purple-500/30 text-purple-400 hover:bg-purple-500/10 transition-colors cursor-pointer"
              title="Populate/restore 4 showcase templates in Firestore database"
            >
              <span className="material-symbols-outlined text-sm">database</span>
              <span>Seed Showcase Data</span>
            </button>

            <button
              onClick={openNewDesign}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#2cecf7] text-[#02040a] hover:bg-[#2cecf7]/90 transition-all shadow-[0_0_20px_rgba(44,236,247,0.25)]"
            >
              <span className="material-symbols-outlined text-base">add_circle</span>
              <span>Create New Design</span>
            </button>
          </div>
        </div>

        {/* NOTIFICATION TOAST */}
        {notification && (
          <div
            className={`mt-4 p-4 rounded-xl border text-sm flex items-center justify-between animate-fadeIn ${
              notification.type === "success"
                ? "bg-[#2cecf7]/10 border-[#2cecf7]/40 text-[#2cecf7]"
                : "bg-rose-500/10 border-rose-500/40 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">
                {notification.type === "success" ? "check_circle" : "error"}
              </span>
              <span>{notification.message}</span>
            </div>
            <button onClick={() => setNotification(null)} className="opacity-70 hover:opacity-100">
              ✕
            </button>
          </div>
        )}

        {/* TAB NAVIGATION */}
        <div className="flex items-center gap-2 overflow-x-auto py-5 border-b border-[var(--devengine-border)] no-scrollbar">
          {(
            [
              { key: "designs", label: "Designs Catalog", icon: "grid_view", count: designs.length },
              { key: "categories", label: "Categories", icon: "category", count: categories.length },
              { key: "orders", label: "Orders & Sales", icon: "shopping_bag", count: orders.length },
              { key: "reviews", label: "Reviews", icon: "rate_review", count: reviews.length },
              { key: "analytics", label: "Real Analytics", icon: "query_stats" },
              { key: "settings", label: "Marketplace Settings", icon: "tune" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
                tab === item.key
                  ? "bg-[#2cecf7] text-[#02040a] border-[#2cecf7] shadow-[0_0_15px_rgba(44,236,247,0.2)]"
                  : "border-[var(--devengine-border)] text-[var(--devengine-muted)] hover:text-[var(--devengine-text)] hover:border-[#2cecf7]/30"
              }`}
            >
              <span className="material-symbols-outlined text-base">{item.icon}</span>
              <span>{item.label}</span>
              {"count" in item && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    tab === item.key ? "bg-[#02040a]/20 text-[#02040a]" : "bg-[var(--devengine-raised)] text-[var(--devengine-text)]"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ════════════════════ TAB 1: DESIGNS CATALOG ════════════════════ */}
        {tab === "designs" && (
          <div className="py-6 space-y-6">
            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-4 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
              <div className="relative flex-1">
                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[var(--devengine-muted)]">
                  search
                </span>
                <input
                  type="text"
                  placeholder="Search design title, slug, or tags..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <SearchableCategorySelect
                  categories={selectableCategories}
                  value={selectedCatFilter}
                  onChange={setSelectedCatFilter}
                  includeAll
                  allLabel={`All categories (${selectableCategories.length})`}
                />

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="px-3 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            {/* Designs Table / Grid */}
            {filteredDesigns.length === 0 ? (
              <div className="py-16 text-center rounded-2xl border border-dashed border-[var(--devengine-border)]">
                <span className="material-symbols-outlined text-4xl text-[var(--devengine-muted)] mb-2">
                  folder_off
                </span>
                <h3 className="text-base font-semibold">No Landing Page Designs Found</h3>
                <p className="text-xs text-[var(--devengine-muted)] mt-1 max-w-sm mx-auto">
                  {searchQuery || selectedCatFilter !== "all"
                    ? "Try adjusting your filters or search keywords."
                    : "Create your first landing page design to start selling in the marketplace."}
                </p>
                <button
                  onClick={openNewDesign}
                  className="mt-4 px-4 py-2 bg-[#2cecf7] text-[#02040a] font-bold text-xs rounded-xl"
                >
                  + Add First Design
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--devengine-border)] bg-[var(--devengine-raised)] text-[var(--devengine-muted)] font-mono uppercase tracking-wider">
                      <th className="py-3.5 px-4">Design</th>
                      <th className="py-3.5 px-4">Category</th>
                      <th className="py-3.5 px-4">Price</th>
                      <th className="py-3.5 px-4">Badges</th>
                      <th className="py-3.5 px-4">Sales & Rating</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--devengine-border)]">
                    {filteredDesigns.map((design) => (
                      <tr key={design.id} className="hover:bg-[var(--devengine-raised)]/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-14 h-10 rounded-lg bg-[#040a12] border border-[var(--devengine-border)] overflow-hidden shrink-0">
                              {design.thumbnailUrl ? (
                                <img
                                  src={design.thumbnailUrl}
                                  alt={design.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[var(--devengine-muted)]">
                                  <span className="material-symbols-outlined text-base">image</span>
                                </div>
                              )}
                            </div>
                            <div>
                              <Link
                                href={`/landing-page-designs/${design.slug}`}
                                target="_blank"
                                className="font-semibold text-sm hover:text-[#2cecf7] transition-colors block"
                              >
                                {design.title}
                              </Link>
                              <span className="text-[11px] font-mono text-[var(--devengine-muted)]">
                                /{design.slug}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-1 rounded-md bg-[var(--devengine-raised)] border border-[var(--devengine-border)] font-medium text-[11px]">
                            {design.categoryName || design.category}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          {design.isFree ? (
                            <span className="text-emerald-400 font-bold">FREE</span>
                          ) : (
                            <div>
                              <span className="font-bold text-sm text-[#2cecf7]">
                                {design.currency === "BDT" ? "৳" : "$"}
                                {design.price}
                              </span>
                              {design.originalPrice && design.originalPrice > design.price && (
                                <span className="ml-1.5 text-[11px] line-through text-[var(--devengine-muted)]">
                                  {design.currency === "BDT" ? "৳" : "$"}
                                  {design.originalPrice}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1 flex-wrap">
                            {design.isPinned && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
                                Pinned
                              </span>
                            )}
                            {design.isFeatured && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#2cecf7]/15 text-[#2cecf7] border border-[#2cecf7]/30">
                                Featured
                              </span>
                            )}
                            {design.isPopular && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                                Popular
                              </span>
                            )}
                            {design.isTrending && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/15 text-purple-400 border border-purple-500/30">
                                Trending
                              </span>
                            )}
                            {design.isNew && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-500 border border-sky-500/30">New</span>}
                            {design.isBestSeller && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/15 text-orange-500 border border-orange-500/30">Best seller</span>}
                            {design.isEditorsPick && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">Editor's pick</span>}
                            {design.isLimitedOffer && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">Limited</span>}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <span className="flex items-center gap-1 text-[var(--devengine-text)]">
                              <span className="material-symbols-outlined text-amber-400 text-sm">star</span>
                              <span className="font-semibold">{design.rating || 5.0}</span>
                              <span className="text-[var(--devengine-muted)]">({design.reviewCount || 0})</span>
                            </span>
                            <span className="text-[var(--devengine-muted)]">·</span>
                            <span className="font-semibold">{design.salesCount || 0} sales</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold capitalize ${
                              design.status === "published"
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                : design.status === "draft"
                                ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                                : "bg-neutral-500/15 text-neutral-400 border border-neutral-500/30"
                            }`}
                          >
                            {design.status}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setEditingDesign(design);
                                setUploadProgress({});
                                setIsDesignModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg border border-[var(--devengine-border)] hover:border-[#2cecf7] text-[var(--devengine-muted)] hover:text-[#2cecf7] transition-colors"
                              title="Edit design"
                            >
                              <span className="material-symbols-outlined text-base">edit</span>
                            </button>

                            <button
                              onClick={() => void handleDuplicate(design)}
                              className="p-1.5 rounded-lg border border-[var(--devengine-border)] hover:border-[#2cecf7] text-[var(--devengine-muted)] hover:text-[#2cecf7] transition-colors"
                              title="Duplicate design"
                            >
                              <span className="material-symbols-outlined text-base">content_copy</span>
                            </button>

                            <button
                              onClick={() => void handleDeleteDesign(design.id, design.title)}
                              className="p-1.5 rounded-lg border border-[var(--devengine-border)] hover:border-rose-500 text-[var(--devengine-muted)] hover:text-rose-400 transition-colors"
                              title="Delete design"
                            >
                              <span className="material-symbols-outlined text-base">delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ════════════════════ TAB 2: CATEGORIES ════════════════════ */}
        {tab === "categories" && (
          <div className="py-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">Design Categories</h2>
                <p className="text-xs text-[var(--devengine-muted)]">
                  Categories dynamically categorize designs across public marketplace filters.
                </p>
              </div>

              <button
                onClick={() => {
                  setIsCreatingCategoryFromDesign(false);
                  setEditingCategory({
                    name: "",
                    slug: "",
                    description: "",
                    icon: "category",
                    displayOrder: nextCategoryDisplayOrder,
                    isActive: true,
                  });
                  setIsCategoryModalOpen(true);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#2cecf7] text-[#02040a]"
              >
                + Add Category
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {selectableCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-5 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)] flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-10 h-10 rounded-xl bg-[#2cecf7]/10 border border-[#2cecf7]/30 flex items-center justify-center text-[#2cecf7]">
                        <span className="material-symbols-outlined">{cat.icon || "category"}</span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          cat.isActive
                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                            : "bg-neutral-500/15 text-neutral-400"
                        }`}
                      >
                        {cat.isActive ? "Active" : "Hidden"}
                      </span>
                    </div>

                    <h3 className="font-bold text-base">{cat.name}</h3>
                    <p className="text-xs font-mono text-[var(--devengine-muted)]">slug: {cat.slug}</p>
                    {cat.description && (
                      <p className="text-xs text-[var(--devengine-muted)] mt-2 line-clamp-2">
                        {cat.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 pt-3 border-t border-[var(--devengine-border)] flex items-center justify-between text-xs">
                    <span className="text-[var(--devengine-muted)]">Order: {cat.displayOrder || 0}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setIsCreatingCategoryFromDesign(false);
                          setEditingCategory(cat);
                          setIsCategoryModalOpen(true);
                        }}
                        className="text-[#2cecf7] hover:underline font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => void handleDeleteCategory(cat.id, cat.slug, cat.name)}
                        className="text-rose-400 hover:underline font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ════════════════════ TAB 3: ORDERS & SALES ════════════════════ */}
        {tab === "orders" && (
          <div className="py-6 space-y-6">
            <div>
              <h2 className="text-xl font-bold">Orders & Payment Verification</h2>
              <p className="text-xs text-[var(--devengine-muted)]">
                Verify customer transactions (bKash, Nagad, Bank, etc.). Verifying an order unlocks the digital download for the customer.
              </p>
            </div>

            {orders.length === 0 ? (
              <div className="py-16 text-center rounded-2xl border border-dashed border-[var(--devengine-border)]">
                <span className="material-symbols-outlined text-4xl text-[var(--devengine-muted)] mb-2">
                  receipt_long
                </span>
                <h3 className="text-base font-semibold">No Orders Yet</h3>
                <p className="text-xs text-[var(--devengine-muted)] mt-1">
                  Customer orders will automatically appear here once initiated.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--devengine-border)] bg-[var(--devengine-raised)] text-[var(--devengine-muted)] font-mono uppercase tracking-wider">
                      <th className="py-3.5 px-4">Order ID & Date</th>
                      <th className="py-3.5 px-4">Customer</th>
                      <th className="py-3.5 px-4">Design</th>
                      <th className="py-3.5 px-4">Payment</th>
                      <th className="py-3.5 px-4">Trx ID / Account</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--devengine-border)]">
                    {orders.map((order) => (
                      <tr key={order.id} className="hover:bg-[var(--devengine-raised)]/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-mono font-bold text-[#2cecf7] block">{order.id}</span>
                          <span className="text-[11px] text-[var(--devengine-muted)]">
                            {new Date(order.createdAt).toLocaleDateString()}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <strong className="block">{order.customerName}</strong>
                          <span className="text-[11px] text-[var(--devengine-muted)] block">{order.customerEmail}</span>
                          <span className="text-[11px] font-mono text-[var(--devengine-muted)]">{order.customerPhone}</span>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="font-medium block">{order.designTitle}</span>
                          <span className="font-bold text-[#2cecf7]">
                            {order.currency === "BDT" ? "৳" : "$"}
                            {order.amount}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded bg-[var(--devengine-raised)] border border-[var(--devengine-border)] font-medium">
                            {order.paymentMethod}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className="font-mono font-semibold block text-[var(--devengine-text)]">
                            {order.transactionId || "—"}
                          </span>
                          {order.senderNumberOrAccount && (
                            <span className="text-[11px] text-[var(--devengine-muted)]">
                              From: {order.senderNumberOrAccount}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                              order.status === "Verified"
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                : order.status === "Rejected"
                                ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                                : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                            }`}
                          >
                            {order.status}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {order.status !== "Verified" && (
                              <button
                                onClick={() => void handleUpdateOrderStatus(order.id, "Verified")}
                                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30 font-semibold transition-colors"
                              >
                                Verify & Deliver
                              </button>
                            )}

                            {order.status !== "Rejected" && (
                              <button
                                onClick={() => void handleUpdateOrderStatus(order.id, "Rejected")}
                                className="px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 font-semibold transition-colors"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ════════════════════ TAB 4: REVIEWS ════════════════════ */}
        {tab === "reviews" && (
          <div className="py-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">Review Moderation & Social Proof</h2>
                <p className="text-xs text-[var(--devengine-muted)]">
                  Approve, hide, or manually add authentic customer reviews and ratings for templates.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (designs.length > 0 && !manualReviewDesignId) {
                    setManualReviewDesignId(designs[0].id);
                  }
                  setIsManualReviewModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-[#2cecf7] text-[#02040a] font-bold text-xs flex items-center gap-1.5 shadow-[0_0_15px_rgba(44,236,247,0.3)] hover:bg-[#2cecf7]/90 transition-all self-start sm:self-auto cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm font-black">rate_review</span>
                <span>Add Manual Review</span>
              </button>
            </div>

            {reviews.length === 0 ? (
              <div className="py-16 text-center rounded-2xl border border-dashed border-[var(--devengine-border)]">
                <span className="material-symbols-outlined text-4xl text-[var(--devengine-muted)] mb-2">
                  rate_review
                </span>
                <h3 className="text-base font-semibold">No Reviews Submitted</h3>
                <p className="text-xs text-[var(--devengine-muted)] mt-1">
                  Reviews from verified purchasers will appear here for moderation.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-5 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <strong className="text-sm">{rev.customerName}</strong>
                        <span className="text-xs text-[var(--devengine-muted)]">
                          on <em>{rev.designTitle}</em>
                        </span>
                        <div className="flex text-amber-400 text-xs ml-2">
                          {"★".repeat(rev.rating)}
                          {"☆".repeat(5 - rev.rating)}
                        </div>
                      </div>
                      <p className="text-xs text-[var(--devengine-text)] mt-1">{rev.comment}</p>
                      <span className="text-[10px] text-[var(--devengine-muted)] mt-1 block">
                        {new Date(rev.createdAt).toLocaleString()} · status:{" "}
                        <span className="font-semibold text-[#2cecf7]">{rev.status}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-auto">
                      {rev.status !== "approved" && (
                        <button
                          onClick={() => void handleUpdateReviewStatus(rev.id, "approved")}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-semibold"
                        >
                          Approve
                        </button>
                      )}
                      {rev.status !== "hidden" && (
                        <button
                          onClick={() => void handleUpdateReviewStatus(rev.id, "hidden")}
                          className="px-3 py-1.5 rounded-lg border border-[var(--devengine-border)] text-xs font-semibold"
                        >
                          Hide
                        </button>
                      )}
                      <button
                        onClick={() => void handleUpdateReviewStatus(rev.id, "deleted")}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-rose-400 text-xs font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ════════════════════ TAB 5: REAL ANALYTICS ════════════════════ */}
        {tab === "analytics" && (
          <div className="py-6 space-y-8">
            <div>
              <h2 className="text-xl font-bold">Marketplace Analytics</h2>
              <p className="text-xs text-[var(--devengine-muted)]">
                Calculated strictly from live Firebase orders, designs, and reviews. No synthetic or simulated metrics.
              </p>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
                <span className="text-xs text-[var(--devengine-muted)] font-mono uppercase">Total Designs</span>
                <div className="text-3xl font-extrabold text-[var(--devengine-text)] mt-2">
                  {realAnalytics.totalDesigns}
                </div>
                <div className="text-[11px] text-[var(--devengine-muted)] mt-1">
                  {realAnalytics.publishedCount} published · {realAnalytics.draftCount} drafts
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
                <span className="text-xs text-[var(--devengine-muted)] font-mono uppercase">Completed Sales</span>
                <div className="text-3xl font-extrabold text-[#2cecf7] mt-2">
                  {realAnalytics.verifiedCount}
                </div>
                <div className="text-[11px] text-[var(--devengine-muted)] mt-1">
                  from {realAnalytics.totalOrders} total orders
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
                <span className="text-xs text-[var(--devengine-muted)] font-mono uppercase">Gross Revenue</span>
                <div className="text-3xl font-extrabold text-[var(--devengine-text)] mt-2">
                  ${realAnalytics.grossSales}
                </div>
                <div className="text-[11px] text-[var(--devengine-muted)] mt-1">
                  Avg order value: ${realAnalytics.avgOrderVal}
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
                <span className="text-xs text-[var(--devengine-muted)] font-mono uppercase">Avg Customer Rating</span>
                <div className="text-3xl font-extrabold text-amber-400 mt-2">
                  ★ {realAnalytics.avgRating}
                </div>
                <div className="text-[11px] text-[var(--devengine-muted)] mt-1">
                  Across {realAnalytics.reviewsCount} approved reviews
                </div>
              </div>
            </div>

            {/* Best Selling Designs */}
            <div className="p-6 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)]">
              <h3 className="text-base font-bold mb-4">Best-Selling Designs</h3>
              {realAnalytics.topSelling.length === 0 ? (
                <p className="text-xs text-[var(--devengine-muted)]">No sales recorded yet.</p>
              ) : (
                <div className="divide-y divide-[var(--devengine-border)]">
                  {realAnalytics.topSelling.map((d, index) => (
                    <div key={d.id} className="py-3 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-full bg-[#2cecf7]/15 text-[#2cecf7] font-bold flex items-center justify-center text-xs">
                          {index + 1}
                        </span>
                        <div>
                          <strong className="text-sm block">{d.title}</strong>
                          <span className="text-[var(--devengine-muted)]">
                            ${d.price} · {d.categoryName}
                          </span>
                        </div>
                      </div>
                      <span className="font-bold text-[#2cecf7] text-sm">{d.salesCount || 0} sales</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ════════════════════ TAB 6: SETTINGS ════════════════════ */}
        {tab === "settings" && (
          <div className="py-6 max-w-2xl space-y-6">
            <div>
              <h2 className="text-xl font-bold">Marketplace Global Settings</h2>
              <p className="text-xs text-[var(--devengine-muted)]">
                Configure default currency, license defaults, and public display preferences.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Marketplace Title</label>
                <input
                  type="text"
                  value={settings.marketplaceTitle}
                  onChange={(e) => setSettings({ ...settings, marketplaceTitle: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Marketplace Subtitle</label>
                <textarea
                  rows={2}
                  value={settings.marketplaceSubtitle}
                  onChange={(e) => setSettings({ ...settings, marketplaceSubtitle: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Default Currency</label>
                  <select
                    value={settings.defaultCurrency}
                    onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="BDT">BDT (৳)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Designs Per Page</label>
                  <input
                    type="number"
                    min={4}
                    max={48}
                    value={settings.itemsPerPage}
                    onChange={(e) => setSettings({ ...settings, itemsPerPage: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Default Commercial License Text</label>
                <textarea
                  rows={3}
                  value={settings.defaultLicense}
                  onChange={(e) => setSettings({ ...settings, defaultLicense: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              {/* 🎬 HOW IT WORKS VIDEO WALKTHROUGH SETTINGS */}
              <div className="pt-4 border-t border-[var(--devengine-border)] space-y-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[#2cecf7] text-lg">play_circle</span>
                  <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">
                    "How It Works" Pop-Up Video Configuration
                  </h3>
                </div>
                <p className="text-xs text-[var(--devengine-muted)]">
                  When visitors tap &ldquo;How It Works&rdquo; on the public landing page, a wide sheet will pop up playing this video. You can upload an MP4/WebM video or paste a YouTube URL.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Pop-up Sheet Title</label>
                    <input
                      type="text"
                      placeholder="e.g. How DevEngine Designs Works"
                      value={settings.howItWorksTitle || ""}
                      onChange={(e) => setSettings({ ...settings, howItWorksTitle: e.target.value })}
                      className="w-full px-4 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Walkthrough Video Source (Upload or YouTube URL)</label>
                    <div className="space-y-1.5">
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/ogg"
                        onChange={(e) => void handleFileUpload(e, "howItWorksVideo")}
                        className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                      />
                      <input
                        type="url"
                        placeholder="Or paste YouTube link (e.g. https://www.youtube.com/watch?v=...)"
                        value={settings.howItWorksVideoUrl || ""}
                        onChange={(e) => setSettings({ ...settings, howItWorksVideoUrl: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Pop-up Sheet Subtitle / Description</label>
                  <textarea
                    rows={2}
                    placeholder="Short description under the video"
                    value={settings.howItWorksDescription || ""}
                    onChange={(e) => setSettings({ ...settings, howItWorksDescription: e.target.value })}
                    className="w-full px-4 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>

                {settings.howItWorksVideoUrl && (
                  <div className="p-3 rounded-2xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)]">
                    <span className="text-[11px] font-mono text-[var(--devengine-muted)] uppercase block mb-2">Live Video Preview:</span>
                    <div className="aspect-video w-full max-w-md rounded-xl overflow-hidden bg-black flex items-center justify-center">
                      {settings.howItWorksVideoUrl.includes("youtube.com") || settings.howItWorksVideoUrl.includes("youtu.be") ? (
                        <iframe
                          src={
                            settings.howItWorksVideoUrl.includes("embed/")
                              ? settings.howItWorksVideoUrl
                              : settings.howItWorksVideoUrl.includes("youtu.be/")
                              ? `https://www.youtube.com/embed/${settings.howItWorksVideoUrl.split("youtu.be/")[1]?.split("?")[0]}`
                              : `https://www.youtube.com/embed/${new URLSearchParams(settings.howItWorksVideoUrl.split("?")[1] || "").get("v") || ""}`
                          }
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <video src={settings.howItWorksVideoUrl} controls className="w-full h-full object-cover" />
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="allowFreeListings"
                  checked={settings.allowFreeListings}
                  onChange={(e) => setSettings({ ...settings, allowFreeListings: e.target.checked })}
                  className="rounded border-[var(--devengine-border)] text-[#2cecf7] focus:ring-0"
                />
                <label htmlFor="allowFreeListings" className="text-xs">
                  Allow Free Landing Page Listings
                </label>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-xl text-xs font-bold bg-[#2cecf7] text-[#02040a] hover:bg-[#2cecf7]/90 disabled:opacity-50"
              >
                {saving ? "Saving Settings..." : "Save Settings"}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* ════════════════════ MODAL: CREATE / EDIT DESIGN ════════════════════ */}
      {isDesignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6">
          <div className="my-auto w-full max-w-5xl space-y-6 rounded-3xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)] p-5 shadow-2xl sm:p-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 rounded-2xl border border-[#2cecf7]/20 bg-[#2cecf7]/[0.055] p-4 sm:p-5">
              <div>
                <h2 className="text-xl font-bold">
                  {editingDesign.id ? "Edit Landing Page Design" : "Create New Landing Page Design"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[var(--devengine-muted)]">
                  Work through the sections below at your own pace. Responsive captures, video, reviews, and extra badges are optional and can be added later.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold">
                  <span className="rounded-full bg-[#2cecf7]/15 px-2.5 py-1 text-[#2cecf7]">Auto order #{editingDesign.displayOrder ?? nextDesignDisplayOrder}</span>
                  <span className="rounded-full border border-[var(--devengine-border)] px-2.5 py-1 text-[var(--devengine-muted)]">Images can be added later</span>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsDesignModalOpen(false);
                  setUploadProgress({});
                }}
                className="p-2 rounded-xl text-[var(--devengine-muted)] hover:text-[var(--devengine-text)]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveDesign} className="space-y-6 text-xs">
              {/* SECTION: BASIC INFO */}
              <div className="space-y-4 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-raised)]/35 p-4 sm:p-5">
                <div>
                  <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">1. Basic Information</h3>
                  <p className="mt-1 text-[11px] text-[var(--devengine-muted)]">Start with the customer-facing identity and publish status.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold mb-1">Design Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Liquid Brokers - Trading Landing Page"
                      value={editingDesign.title || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditingDesign({
                          ...editingDesign,
                          title: val,
                          slug: editingDesign.slug || val.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                        });
                      }}
                      className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">URL Slug *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. trading-landing-page-motion"
                      value={editingDesign.slug || ""}
                      onChange={(e) => setEditingDesign({ ...editingDesign, slug: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Short Description (Card Subtitle) *</label>
                  <input
                    type="text"
                    required
                    placeholder="Brief 1-2 sentence hook for the marketplace grid card"
                    value={editingDesign.shortDescription || ""}
                    onChange={(e) => setEditingDesign({ ...editingDesign, shortDescription: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Full Description (Detail Page Overview)</label>
                  <textarea
                    rows={4}
                    placeholder="Comprehensive overview of design inspiration, features, sections, and animations..."
                    value={editingDesign.fullDescription || ""}
                    onChange={(e) => setEditingDesign({ ...editingDesign, fullDescription: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="block font-semibold">Category</label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingCategoryFromDesign(true);
                          setEditingCategory({
                            name: "",
                            slug: "",
                            description: "",
                            icon: "category",
                            displayOrder: nextCategoryDisplayOrder,
                            isActive: true,
                          });
                          setIsCategoryModalOpen(true);
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[#2cecf7]/35 bg-[#2cecf7]/10 px-2 text-[11px] font-bold text-[#2cecf7] transition-colors hover:bg-[#2cecf7]/20"
                      >
                        <span className="material-symbols-outlined text-sm">add</span>
                        Add category
                      </button>
                    </div>
                    <SearchableCategorySelect
                      categories={selectableCategories}
                      value={editingDesign.category || ""}
                      placeholder="Select a category"
                      onChange={(slug) => {
                        const match = selectableCategories.find((c) => c.slug === slug);
                        setEditingDesign({
                          ...editingDesign,
                          category: slug,
                          categoryName: match ? match.name : slug,
                        });
                      }}
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Status</label>
                    <select
                      value={editingDesign.status || "published"}
                      onChange={(e) => setEditingDesign({ ...editingDesign, status: e.target.value as any })}
                      className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    >
                      <option value="published">Published (Visible in marketplace)</option>
                      <option value="draft">Draft (Admin preview only)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>

                {/* Tags input */}
                <div>
                  <label className="block font-semibold mb-1">Tags</label>
                  <p className="mb-2 text-[11px] text-[var(--devengine-muted)]">Separate multiple tags with commas. Each tag will be saved on its own.</p>
                  <div className="flex gap-2 mb-2 flex-wrap">
                    {(editingDesign.tags || []).map((tag, i) => (
                      <span
                        key={i}
                        className="px-2 py-1 rounded-md bg-[#2cecf7]/15 text-[#2cecf7] border border-[#2cecf7]/30 flex items-center gap-1 text-[11px]"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDesign({
                              ...editingDesign,
                              tags: editingDesign.tags?.filter((_, idx) => idx !== i),
                            })
                          }
                          className="hover:text-rose-400"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Add tags separated by commas"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addDelimitedDesignItems("tags", newTagInput);
                          setNewTagInput("");
                        }
                      }}
                      className="flex-1 px-4 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addDelimitedDesignItems("tags", newTagInput);
                        setNewTagInput("");
                      }}
                      className="px-4 py-2 bg-[var(--devengine-raised)] border border-[var(--devengine-border)] hover:border-[#2cecf7] rounded-xl text-xs font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              {/* SECTION: PRICING */}
              <div className="space-y-4 pt-4 border-t border-[var(--devengine-border)]">
                <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">
                  2. Pricing & Commercials
                </h3>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="isFreeDesign"
                    checked={editingDesign.isFree || false}
                    onChange={(e) => setEditingDesign({ ...editingDesign, isFree: e.target.checked })}
                    className="rounded border-[var(--devengine-border)] text-[#2cecf7]"
                  />
                  <label htmlFor="isFreeDesign" className="font-semibold text-xs">
                    Free Design Download (No payment required)
                  </label>
                </div>

                {!editingDesign.isFree && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-semibold mb-1">Selling Price *</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        required
                        value={editingDesign.price ?? 29}
                        onChange={(e) => setEditingDesign({ ...editingDesign, price: Number(e.target.value) })}
                        className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-bold text-[#2cecf7] focus:outline-none focus:border-[#2cecf7]"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold mb-1">Original Price (for discount badge)</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={editingDesign.originalPrice ?? ""}
                        onChange={(e) =>
                          setEditingDesign({
                            ...editingDesign,
                            originalPrice: e.target.value ? Number(e.target.value) : undefined,
                          })
                        }
                        className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold mb-1">Currency</label>
                      <select
                        value={editingDesign.currency || "USD"}
                        onChange={(e) => setEditingDesign({ ...editingDesign, currency: e.target.value })}
                        className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="BDT">BDT (৳)</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION: VISUAL ASSETS & DRIBBLE SHOT SCREENSHOTS */}
              <div className="space-y-4 pt-4 border-t border-[var(--devengine-border)]">
                <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">
                  3. Visual Assets (Dribbble Showcase)
                </h3>

                {/* Main Thumbnail */}
                <div>
                  <label className="block font-semibold mb-1">Main Card Thumbnail Image *</label>
                  <div className="flex items-center gap-4">
                    <div className="w-24 h-16 rounded-xl bg-[#040a12] border border-[var(--devengine-border)] overflow-hidden shrink-0">
                      {editingDesign.thumbnailUrl ? (
                        <img
                          src={editingDesign.thumbnailUrl}
                          alt="Thumbnail preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[var(--devengine-muted)]">
                          <span className="material-symbols-outlined text-base">image</span>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 space-y-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleFileUpload(e, "thumbnailUrl")}
                        className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                      />
                      <input
                        type="url"
                        placeholder="Or paste external image URL directly"
                        value={editingDesign.thumbnailUrl || ""}
                        onChange={(e) => setEditingDesign({ ...editingDesign, thumbnailUrl: e.target.value })}
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                      />
                    </div>
                  </div>
                </div>

                {/* Optional responsive design captures */}
                <div>
                  <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-semibold">Responsive design captures <span className="font-normal text-[var(--devengine-muted)]">(all optional)</span></p>
                    <p className="text-[11px] text-[var(--devengine-muted)]">Upload or paste any combination. The public gallery preserves each image's natural proportions.</p>
                  </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 pt-2">
                  <div>
                    <label className="block font-semibold mb-1">Desktop Device Mockup <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span></label>
                    <div className="space-y-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleFileUpload(e, "desktopScreenshot")}
                        className="text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                      />
                      <input
                        type="url"
                        placeholder="Or desktop image URL"
                        value={editingDesign.desktopScreenshot || ""}
                        onChange={(e) => {
                          const desktopScreenshot = e.target.value;
                          clearUploadProgress("desktopScreenshot");
                          setEditingDesign((current) => ({ ...current, desktopScreenshot }));
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                      />
                      {renderCaptureUploadStatus("desktopScreenshot", "Desktop", Boolean(editingDesign.desktopScreenshot))}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Laptop Device Mockup <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span></label>
                    <div className="space-y-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleFileUpload(e, "laptopScreenshot")}
                        className="text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                      />
                      <input
                        type="url"
                        placeholder="Or laptop image URL"
                        value={editingDesign.laptopScreenshot || ""}
                        onChange={(e) => {
                          const laptopScreenshot = e.target.value;
                          clearUploadProgress("laptopScreenshot");
                          setEditingDesign((current) => ({ ...current, laptopScreenshot }));
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                      />
                      {renderCaptureUploadStatus("laptopScreenshot", "Laptop", Boolean(editingDesign.laptopScreenshot))}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Tablet Device Mockup <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span></label>
                    <div className="space-y-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleFileUpload(e, "tabletScreenshot")}
                        className="text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                      />
                      <input
                        type="url"
                        placeholder="Or tablet image URL"
                        value={editingDesign.tabletScreenshot || ""}
                        onChange={(e) => {
                          const tabletScreenshot = e.target.value;
                          clearUploadProgress("tabletScreenshot");
                          setEditingDesign((current) => ({ ...current, tabletScreenshot }));
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                      />
                      {renderCaptureUploadStatus("tabletScreenshot", "Tablet", Boolean(editingDesign.tabletScreenshot))}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Mobile Device Mockup <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span></label>
                    <div className="space-y-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleFileUpload(e, "mobileScreenshot")}
                        className="text-[11px] file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                      />
                      <input
                        type="url"
                        placeholder="Or mobile image URL"
                        value={editingDesign.mobileScreenshot || ""}
                        onChange={(e) => {
                          const mobileScreenshot = e.target.value;
                          clearUploadProgress("mobileScreenshot");
                          setEditingDesign((current) => ({ ...current, mobileScreenshot }));
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                      />
                      {renderCaptureUploadStatus("mobileScreenshot", "Mobile", Boolean(editingDesign.mobileScreenshot))}
                    </div>
                  </div>
                </div>
                </div>

                {/* Video / Motion Showcase */}
                <div>
                  <label className="block font-semibold mb-1">
                    🎬 Motion Video / Interactive Demo <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span>
                  </label>
                  <p className="text-[11px] text-[var(--devengine-muted)] mb-1.5">
                    Leave this blank to use the saved design images as the main public preview. When provided, the video autoplays muted on the detail page while every uploaded image remains available in the gallery.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/ogg"
                      onChange={(e) => void handleFileUpload(e, "videoUrl")}
                      className="text-xs file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#2cecf7] file:text-[#02040a]"
                    />
                    <input
                      type="url"
                      placeholder="Or paste a YouTube, Vimeo, or direct video URL"
                      value={editingDesign.videoUrl || ""}
                      onChange={(e) => setEditingDesign({ ...editingDesign, videoUrl: e.target.value })}
                      className="flex-1 px-4 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>
                </div>

                {/* Long-Form Screenshots Gallery */}
                <div>
                  <label className="block font-semibold mb-1">
                    Long-Form Section Screenshots (Stacked Scroll on Details Page)
                  </label>
                  <p className="text-[11px] text-[var(--devengine-muted)] mb-2">
                    Upload full high-res screenshots of each section (Hero, Features, Motion highlights, Footer).
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                    {(editingDesign.previewImages || []).map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className="relative rounded-xl border border-[var(--devengine-border)] overflow-hidden group aspect-[16/10] bg-[#040a12]"
                      >
                        <img src={imgUrl} alt={`Preview ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDesign({
                              ...editingDesign,
                              previewImages: editingDesign.previewImages?.filter((_, i) => i !== idx),
                            })
                          }
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => void handleFileUpload(e, "gallery")}
                      className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[var(--devengine-raised)] file:text-[var(--devengine-text)] file:border file:border-[var(--devengine-border)]"
                    />
                    <div className="flex gap-2">
                      <input
                        type="url"
                        placeholder="Or paste screenshot image URL directly and click Add"
                        id="newScreenshotUrlInput"
                        className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const input = document.getElementById("newScreenshotUrlInput") as HTMLInputElement;
                          if (input && input.value.trim()) {
                            setEditingDesign((prev) => ({
                              ...prev,
                              previewImages: [...(prev.previewImages || []), input.value.trim()],
                            }));
                            input.value = "";
                            showNotification("Screenshot added to gallery!");
                          }
                        }}
                        className="px-3 py-1.5 bg-[var(--devengine-raised)] border border-[var(--devengine-border)] hover:border-[#2cecf7] text-[#2cecf7] rounded-lg text-xs font-semibold"
                      >
                        Add URL
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION: DEMO & DELIVERABLES */}
              <div className="space-y-4 pt-4 border-t border-[var(--devengine-border)]">
                <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">
                  4. Demo & Protected Delivery
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold mb-1">Live Preview Demo URL <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span></label>
                    <input
                      type="url"
                      placeholder="https://preview.devenginehq.com/landing/demo-1"
                      value={editingDesign.liveDemoUrl || ""}
                      onChange={(e) => setEditingDesign({ ...editingDesign, liveDemoUrl: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Delivery Type</label>
                    <select
                      value={editingDesign.deliveryType || "download_link"}
                      onChange={(e) => setEditingDesign({ ...editingDesign, deliveryType: e.target.value as any })}
                      className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                    >
                      <option value="download_link">Download Link (Protected URL / Cloud Storage)</option>
                      <option value="figma_link">Figma File Access Link</option>
                      <option value="zip_file">Direct Source Code ZIP</option>
                      <option value="github_repo">Private GitHub Repository Invite</option>
                    </select>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-raised)] p-3 transition-colors hover:border-[#2cecf7]/55">
                  <input
                    type="checkbox"
                    checked={Boolean(editingDesign.isLivePreviewLocked)}
                    onChange={(e) => setEditingDesign({ ...editingDesign, isLivePreviewLocked: e.target.checked })}
                    className="mt-0.5 rounded border-[var(--devengine-border)] text-[#2cecf7]"
                  />
                  <span>
                    <span className="block text-xs font-bold">Lock the full live preview</span>
                    <span className="mt-0.5 block text-[11px] text-[var(--devengine-muted)]">Visitors will see “Please purchase to see the full preview” before the demo opens. Leave unchecked for a public preview.</span>
                  </span>
                </label>

                <div>
                  <label className="block font-semibold mb-1">Deliverable Asset / Secret Access URL</label>
                  <input
                    type="text"
                    placeholder="https://storage.googleapis.com/... or Figma invitation URL (protected to verified buyers)"
                    value={editingDesign.deliveryFileUrl || ""}
                    onChange={(e) => setEditingDesign({ ...editingDesign, deliveryFileUrl: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>

                {/* What's Included */}
                <div>
                  <label className="block font-semibold mb-1">What's Included List</label>
                  <p className="mb-2 text-[11px] text-[var(--devengine-muted)]">Separate multiple items with commas to add each one as a separate package item.</p>
                  <div className="space-y-1.5 mb-2">
                    {(editingDesign.whatsIncluded || []).map((item, i) => (
                      <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-[var(--devengine-raised)]">
                        <span className="flex items-center gap-2">
                          <span className="material-symbols-outlined text-xs text-[#2cecf7]">check_circle</span>
                          {item}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDesign({
                              ...editingDesign,
                              whatsIncluded: editingDesign.whatsIncluded?.filter((_, idx) => idx !== i),
                            })
                          }
                          className="text-rose-400 text-xs hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Add one or more items separated by commas"
                      value={newIncludedInput}
                      onChange={(e) => setNewIncludedInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addDelimitedDesignItems("whatsIncluded", newIncludedInput);
                          setNewIncludedInput("");
                        }
                      }}
                      className="flex-1 px-4 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addDelimitedDesignItems("whatsIncluded", newIncludedInput);
                        setNewIncludedInput("");
                      }}
                      className="px-4 py-2 bg-[var(--devengine-raised)] border border-[var(--devengine-border)] rounded-xl text-xs font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Technologies */}
                <div>
                  <label className="block font-semibold mb-1">Technologies Used</label>
                  <p className="mb-2 text-[11px] text-[var(--devengine-muted)]">Separate technologies with commas to create individual technology labels.</p>
                  <div className="flex gap-2 mb-2 flex-wrap">
                    {(editingDesign.technologies || []).map((tech, i) => (
                      <span
                        key={i}
                        className="px-2.5 py-1 rounded-md bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs flex items-center gap-1.5"
                      >
                        {tech}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingDesign({
                              ...editingDesign,
                              technologies: editingDesign.technologies?.filter((_, idx) => idx !== i),
                            })
                          }
                          className="hover:text-rose-400"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g. Tailwind CSS, Framer Motion"
                      value={newTechInput}
                      onChange={(e) => setNewTechInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addDelimitedDesignItems("technologies", newTechInput);
                          setNewTechInput("");
                        }
                      }}
                      className="flex-1 px-4 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        addDelimitedDesignItems("technologies", newTechInput);
                        setNewTechInput("");
                      }}
                      className="px-4 py-2 bg-[var(--devengine-raised)] border border-[var(--devengine-border)] rounded-xl text-xs font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-raised)] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="flex items-center gap-2 text-xs font-bold">
                        <span className="material-symbols-outlined text-[#2cecf7]">rate_review</span>
                        Manual customer reviews <span className="font-normal text-[var(--devengine-muted)]">(Optional)</span>
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--devengine-muted)]">Add as many verified reviews as you want for this design.</p>
                    </div>
                    <button
                      type="button"
                      disabled={!editingDesign.id}
                      onClick={() => openManualReviewForDesign(editingDesign)}
                      className="inline-flex min-h-9 items-center justify-center gap-1 rounded-xl bg-[#2cecf7] px-3 text-xs font-bold text-[#02040a] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-base">add</span>
                      Add manual review
                    </button>
                  </div>
                  {editingDesign.id ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {reviews.filter((review) => review.designId === editingDesign.id).length ? (
                        reviews.filter((review) => review.designId === editingDesign.id).slice(0, 5).map((review) => (
                          <span key={review.id} className="inline-flex items-center gap-1.5 rounded-full border border-[#2cecf7]/25 bg-[#2cecf7]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--devengine-text)]">
                            <span className="material-symbols-outlined text-sm text-amber-400">star</span>
                            {review.rating}.0 · {review.customerName}
                          </span>
                        ))
                      ) : (
                        <p className="text-[11px] text-[var(--devengine-muted)]">No manual reviews have been added yet.</p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-[11px] text-[var(--devengine-muted)]">Save this new design first, then add optional customer reviews.</p>
                  )}
                </div>
              </div>

              {/* SECTION: BADGES & CONTROLS */}
              <div className="space-y-5 border-t border-[var(--devengine-border)] pt-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">5. Badges & Display Priority</h3>
                    <p className="mt-1 text-[11px] text-[var(--devengine-muted)]">Choose only the labels that should appear on the public card. Pinning always takes priority over every public sort.</p>
                  </div>
                  <span className="inline-flex w-fit items-center gap-1 rounded-full border border-[var(--devengine-border)] px-2.5 py-1 text-[10px] text-[var(--devengine-muted)]">
                    <span className="material-symbols-outlined text-xs text-[#2cecf7]">tune</span>
                    Lower display order appears earlier
                  </span>
                </div>

                <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${editingDesign.isPinned ? "border-rose-500/60 bg-rose-500/10" : "border-[var(--devengine-border)] bg-[var(--devengine-raised)] hover:border-rose-500/40"}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(editingDesign.isPinned)}
                    onChange={(event) => setEditingDesign({ ...editingDesign, isPinned: event.target.checked })}
                    className="mt-0.5 rounded border-[var(--devengine-border)] text-rose-500 focus:ring-rose-500"
                  />
                  <span className="flex min-w-0 gap-2">
                    <span className="material-symbols-outlined text-lg text-rose-500">keep</span>
                    <span>
                      <span className="block text-xs font-bold">Pin this design to the top</span>
                      <span className="mt-0.5 block text-[11px] text-[var(--devengine-muted)]">This listing remains first on the public marketplace, even when visitors choose a different sort.</span>
                    </span>
                  </span>
                </label>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {DESIGN_BADGES.map((badge) => (
                    <label
                      key={badge.key}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${editingDesign[badge.key] ? "border-[#2cecf7]/55 bg-[#2cecf7]/[0.08]" : "border-[var(--devengine-border)] bg-[var(--devengine-raised)] hover:border-[#2cecf7]/35"}`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(editingDesign[badge.key])}
                        onChange={(event) => setEditingDesign({ ...editingDesign, [badge.key]: event.target.checked })}
                        className="mt-0.5 rounded border-[var(--devengine-border)] text-[#2cecf7] focus:ring-[#2cecf7]"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          <span className={`material-symbols-outlined text-base ${badge.accent}`}>{badge.icon}</span>
                          {badge.label}
                        </span>
                        <span className="mt-1 block text-[10px] leading-relaxed text-[var(--devengine-muted)]">{badge.description}</span>
                      </span>
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--devengine-border)] bg-[var(--devengine-raised)] p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <div>
                    <label className="block text-xs font-bold">Display order</label>
                    <p className="mt-1 text-[11px] text-[var(--devengine-muted)]">New designs are assigned the next available order automatically. Change it if you want a specific manual position.</p>
                    <input
                      type="number"
                      min={0}
                      value={editingDesign.displayOrder ?? nextDesignDisplayOrder}
                      onChange={(event) => setEditingDesign({ ...editingDesign, displayOrder: Math.max(0, Number(event.target.value)) })}
                      className="mt-3 w-full rounded-xl border border-[var(--devengine-border)] bg-[var(--devengine-surface)] px-3 py-2.5 text-xs text-[var(--devengine-text)] outline-none focus:border-[#2cecf7]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingDesign({ ...editingDesign, displayOrder: nextDesignDisplayOrder })}
                    className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-[#2cecf7]/35 bg-[#2cecf7]/10 px-3 text-xs font-bold text-[#2cecf7] transition-colors hover:bg-[#2cecf7]/20"
                  >
                    <span className="material-symbols-outlined text-sm">auto_awesome</span>
                    Use auto #{nextDesignDisplayOrder}
                  </button>
                </div>
              </div>

              {/* SECTION: MANUAL ENGAGEMENT METRICS & SOCIAL PROOF OVERRIDES */}
              <div className="space-y-4 pt-4 border-t border-[var(--devengine-border)]">
                <div>
                  <h3 className="text-sm font-bold text-[#2cecf7] uppercase tracking-wider font-mono">
                    6. Manual Engagement Metrics & Social Proof Overrides
                  </h3>
                  <p className="text-[11px] text-[var(--devengine-muted)] mt-1">
                    Override metrics manually so new templates do not start at 0 and discourage customer engagement. User favorites, purchases, and verified reviews dynamically increment on top of these base numbers.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Sales Count</label>
                    <input
                      type="number"
                      min={0}
                      value={editingDesign.salesCount ?? 0}
                      onChange={(e) => setEditingDesign({ ...editingDesign, salesCount: Number(e.target.value) })}
                      placeholder="e.g. 3200"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Favorites Count</label>
                    <input
                      type="number"
                      min={0}
                      value={editingDesign.favoritesCount ?? 0}
                      onChange={(e) => setEditingDesign({ ...editingDesign, favoritesCount: Number(e.target.value) })}
                      placeholder="e.g. 14"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Star Rating</label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      step={0.1}
                      value={editingDesign.rating ?? 5.0}
                      onChange={(e) => setEditingDesign({ ...editingDesign, rating: Number(e.target.value) })}
                      placeholder="e.g. 4.9"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono font-bold text-amber-400 focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Review Count</label>
                    <input
                      type="number"
                      min={0}
                      value={editingDesign.reviewCount ?? 0}
                      onChange={(e) => setEditingDesign({ ...editingDesign, reviewCount: Number(e.target.value) })}
                      placeholder="e.g. 142"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Views Count</label>
                    <input
                      type="number"
                      min={0}
                      value={editingDesign.viewsCount ?? 0}
                      onChange={(e) => setEditingDesign({ ...editingDesign, viewsCount: Number(e.target.value) })}
                      placeholder="e.g. 1420"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>
                </div>
              </div>

              {/* MODAL ACTIONS */}
              <div className="pt-6 border-t border-[var(--devengine-border)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsDesignModalOpen(false);
                    setUploadProgress({});
                  }}
                  className="px-5 py-2.5 rounded-xl border border-[var(--devengine-border)] text-xs font-semibold hover:bg-[var(--devengine-raised)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold bg-[#2cecf7] text-[#02040a] hover:bg-[#2cecf7]/90 disabled:opacity-50 shadow-[0_0_20px_rgba(44,236,247,0.3)]"
                >
                  {uploadingImage ? "Uploading captures..." : saving ? "Saving Design..." : "Save & Publish Design"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ════════════════════ MODAL: CREATE / EDIT CATEGORY ════════════════════ */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[var(--devengine-surface)] border border-[var(--devengine-border)] rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--devengine-border)]">
              <div>
                <h2 className="text-lg font-bold">{editingCategory.id ? "Edit Category" : "Create New Category"}</h2>
                <p className="mt-1 text-[11px] text-[var(--devengine-muted)]">Names and slugs are checked against the database before they are saved.</p>
              </div>
              <button
                onClick={() => {
                  setIsCategoryModalOpen(false);
                  setIsCreatingCategoryFromDesign(false);
                }}
                className="text-[var(--devengine-muted)] hover:text-[var(--devengine-text)]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Healthcare & Medical"
                  value={editingCategory.name || ""}
                  onChange={(e) => {
                    const name = e.target.value;
                    setEditingCategory({
                      ...editingCategory,
                      name,
                      slug: editingCategory.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                    });
                  }}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Slug *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. healthcare"
                  value={editingCategory.slug || ""}
                  onChange={(e) => setEditingCategory({ ...editingCategory, slug: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs font-mono text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Material Symbol Icon Name</label>
                <input
                  type="text"
                  placeholder="e.g. medical_services, storefront, rocket_launch"
                  value={editingCategory.icon || "category"}
                  onChange={(e) => setEditingCategory({ ...editingCategory, icon: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Short Description</label>
                <textarea
                  rows={2}
                  placeholder="What designs belong here..."
                  value={editingCategory.description || ""}
                  onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold mb-1">Display Order</label>
                  <input
                    type="number"
                    value={editingCategory.displayOrder || 0}
                    onChange={(e) => setEditingCategory({ ...editingCategory, displayOrder: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)]"
                  />
                  {!editingCategory.id && <p className="mt-1 text-[10px] text-[var(--devengine-muted)]">Suggested next order: {nextCategoryDisplayOrder}</p>}
                </div>

                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="isCatActive"
                    checked={editingCategory.isActive !== false}
                    onChange={(e) => setEditingCategory({ ...editingCategory, isActive: e.target.checked })}
                    className="rounded border-[var(--devengine-border)] text-[#2cecf7]"
                  />
                  <label htmlFor="isCatActive" className="font-semibold text-xs">
                    Active in Public
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--devengine-border)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsCategoryModalOpen(false);
                    setIsCreatingCategoryFromDesign(false);
                  }}
                  className="px-4 py-2 rounded-xl border border-[var(--devengine-border)] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#2cecf7] text-[#02040a]"
                >
                  {saving ? "Saving..." : "Save Category"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ════════════════════ MODAL: ADD MANUAL REVIEW ════════════════════ */}
      {isManualReviewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[var(--devengine-surface)] border border-[var(--devengine-border)] rounded-3xl p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--devengine-border)]">
              <div>
                <h2 className="text-lg font-bold">Add Manual Customer Review</h2>
                <p className="text-xs text-[var(--devengine-muted)]">
                  Add social proof and verified ratings directly to any template.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsManualReviewModalOpen(false)}
                className="text-[var(--devengine-muted)] hover:text-[var(--devengine-text)]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveManualReview} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Select Target Design *</label>
                <select
                  required
                  value={manualReviewDesignId}
                  onChange={(e) => setManualReviewDesignId(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                >
                  <option value="">-- Choose Landing Page Design --</option>
                  {designs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.categoryName || d.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Customer / Reviewer Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Liam Vance"
                    value={manualReviewName}
                    onChange={(e) => setManualReviewName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Customer Email</label>
                  <input
                    type="email"
                    placeholder="e.g. liam@vance.design"
                    value={manualReviewEmail}
                    onChange={(e) => setManualReviewEmail(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Star Rating (1 to 5) *</label>
                  <div className="flex items-center gap-1.5 pt-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setManualReviewRating(star)}
                        className={`text-xl transition-transform cursor-pointer ${
                          star <= manualReviewRating ? "text-amber-400 scale-110" : "text-slate-600"
                        }`}
                      >
                        ★
                      </button>
                    ))}
                    <span className="ml-2 font-mono font-bold text-amber-400">{manualReviewRating}.0 / 5.0</span>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Review Date</label>
                  <input
                    type="date"
                    value={manualReviewDate}
                    onChange={(e) => setManualReviewDate(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Review Comment / Testimonial *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Share realistic, high-converting feedback about the code quality, Framer animations, and design system..."
                  value={manualReviewComment}
                  onChange={(e) => setManualReviewComment(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--devengine-raised)] border border-[var(--devengine-border)] text-xs text-[var(--devengine-text)] focus:outline-none focus:border-[#2cecf7]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="manualVerified"
                  checked={manualReviewVerified}
                  onChange={(e) => setManualReviewVerified(e.target.checked)}
                  className="rounded border-[var(--devengine-border)] text-[#2cecf7]"
                />
                <label htmlFor="manualVerified" className="font-semibold text-xs cursor-pointer">
                  Display "Verified Purchase" green badge
                </label>
              </div>

              <div className="pt-4 border-t border-[var(--devengine-border)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsManualReviewModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--devengine-border)] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingManualReview}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#2cecf7] text-[#02040a] hover:bg-[#2cecf7]/90 disabled:opacity-50 shadow-[0_0_15px_rgba(44,236,247,0.3)] cursor-pointer"
                >
                  {submittingManualReview ? "Adding Review..." : "Publish Review"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
