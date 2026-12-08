import React, { useState, useEffect, useMemo } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import LandingNavbar from "@/components/landing/LandingNavbar";
import LandingFooter from "@/components/landing/LandingFooter";
import HelixLoader from "@/components/HelixLoader";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  getDesignBySlug,
  getPublishedDesigns,
  getDesignReviews,
  submitDesignReview,
  checkIsFavorite,
  toggleFavoriteDesign,
  createMarketplaceOrder,
  getGuestUser,
  DEFAULT_SHOWCASE_DESIGNS,
} from "@/lib/services/marketplaceService";
import type { LandingDesign, DesignReview } from "@/types/marketplace";
import PurchaseRequestSheet from "@/components/marketplace/PurchaseRequestSheet";
import GuestAuthSheet from "@/components/marketplace/GuestAuthSheet";
import fx from "@/components/marketplace/ExploreMotion.module.css";
import dd from "@/components/marketplace/DesignDetail.module.css";

const AVATAR_GRADIENTS = [
  "linear-gradient(135deg,#2cecf7,#a5f3fc)",
  "linear-gradient(135deg,#a78bfa,#f0abfc)",
  "linear-gradient(135deg,#34d399,#bef264)",
  "linear-gradient(135deg,#fbbf24,#fb7185)",
];
const motionDelay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

// Converts supported hosted video links to a muted autoplay embed. Browsers only
// allow automatic playback when sound is muted, so visitors can opt into sound.
function getEmbeddableVideoUrl(url?: string): string | null {
  if (!url || !url.trim()) return null;
  const match = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/
  );
  if (match && match[1]) {
    return `https://www.youtube-nocookie.com/embed/${match[1]}?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1`;
  }

  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1&muted=1&loop=1&autopause=0&title=0&byline=0&portrait=0`;
  }

  return null;
}

function isDirectVideoUrl(url?: string): boolean {
  return Boolean(url && /\.(?:mp4|webm|ogg|ogv|mov)(?:[?#].*)?$/i.test(url));
}

function renderMarkdownInline(value: string) {
  return value.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-extrabold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index} className="rounded bg-slate-950/8 px-1.5 py-0.5 font-mono text-[.88em] dark:bg-white/10">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function DesignMarkdown({ content }: { content: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = content.replace(/\r/g, "").split("\n");
  let listItems: string[] = [];

  const flushList = () => {
    if (!listItems.length) return;
    const items = [...listItems];
    listItems = [];
    blocks.push(
      <ul key={`list-${blocks.length}`} className="my-3 space-y-2 pl-5">
        {items.map((item, index) => (
          <li key={index} className="relative before:absolute before:-left-4 before:top-[.55em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-[#2cecf7]">
            {renderMarkdownInline(item)}
          </li>
        ))}
      </ul>,
    );
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      const className = level === 1
        ? "mt-5 text-xl font-black tracking-tight"
        : level === 2
          ? "mt-4 text-lg font-extrabold"
          : "mt-3 text-base font-bold";
      blocks.push(<p key={`heading-${blocks.length}`} className={className}>{renderMarkdownInline(heading[2])}</p>);
      return;
    }
    const listItem = line.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (listItem) {
      listItems.push(listItem[1]);
      return;
    }
    flushList();
    blocks.push(<p key={`paragraph-${blocks.length}`} className="leading-relaxed">{renderMarkdownInline(line)}</p>);
  });
  flushList();

  return <div className="space-y-3 text-sm leading-relaxed">{blocks}</div>;
}

export default function DesignDetail() {
  const router = useRouter();
  const { slug } = router.query;

  const [loading, setLoading] = useState(true);
  const [design, setDesign] = useState<LandingDesign | null>(null);
  const [relatedDesigns, setRelatedDesigns] = useState<LandingDesign[]>([]);
  const [reviews, setReviews] = useState<DesignReview[]>([]);

  // Active view tab in hero showcase: "preview" | "desktop" | "laptop" | "tablet" | "mobile" | "components"
  const [activeView, setActiveView] = useState<"preview" | "desktop" | "laptop" | "tablet" | "mobile" | "components">("preview");
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [lightboxImageIsTall, setLightboxImageIsTall] = useState(false);
  const [isLivePreviewLockOpen, setIsLivePreviewLockOpen] = useState(false);

  // User state & favorites
  const [userUid, setUserUid] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [isHeartBouncing, setIsHeartBouncing] = useState(false);

  // Review form
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Build Together Sheet, Checkout Modal & Guest Auth Sheet
  const [isBuildTogetherOpen, setIsBuildTogetherOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isAuthSheetOpen, setIsAuthSheetOpen] = useState(false);
  const [authSheetAction, setAuthSheetAction] = useState<"favorite" | "review" | "general">("general");
  const [checkoutName, setCheckoutName] = useState("");
  const [checkoutEmail, setCheckoutEmail] = useState("");
  const [checkoutPhone, setCheckoutPhone] = useState("");
  const [checkoutMethod, setCheckoutMethod] = useState<
    "bKash" | "Nagad" | "Rocket" | "Dutch-Bangla Bank" | "BRAC Bank" | "Card"
  >("bKash");
  const [transactionId, setTransactionId] = useState("");
  const [senderAccount, setSenderAccount] = useState("");
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<{
    orderId: string;
    amount: number;
    currency: string;
  } | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [favSuccessPopup, setFavSuccessPopup] = useState<{
    isOpen: boolean;
    designTitle: string;
    designSlug: string;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        setUserUid(firebaseUser.uid);
        setUserEmail(firebaseUser.email || null);
        setUserName(firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split("@")[0] : null));
        setCheckoutEmail(firebaseUser.email || "");
        setCheckoutName(firebaseUser.displayName || "");
        const guestDoc = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || "",
          fullName: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Guest",
          role: "guest",
          isGuest: true,
          loggedIn: true,
        };
        try {
          localStorage.setItem("devengine_guest", JSON.stringify(guestDoc));
        } catch {}
      } else {
        const guest = getGuestUser();
        if (guest && guest.uid) {
          setUserUid(guest.uid);
          setUserEmail(guest.email || null);
          setUserName(guest.fullName || null);
          setCheckoutEmail(guest.email || "");
          setCheckoutName(guest.fullName || "");
          if (guest.phone) setCheckoutPhone(guest.phone);
        } else {
          setUserUid(null);
          setUserEmail(null);
          setUserName(null);
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!slug || typeof slug !== "string") return;

    async function loadDesignData() {
      try {
        setLoading(true);
        const item = await getDesignBySlug(slug as string);
        if (!item) {
          setDesign(null);
          return;
        }
        setDesign(item);
        setLikesCount(item.favoritesCount || 14);

        const currentGuest = getGuestUser();
        // Fetch reviews, favorite status, and related designs in parallel
        const [revs, isFav, related] = await Promise.all([
          getDesignReviews(item.id),
          checkIsFavorite(item.id, currentGuest?.uid),
          getPublishedDesigns({ limitCount: 6 }),
        ]);

        setReviews(revs);
        setIsFavorite(isFav);
        const filteredRelated = related.filter((d) => d.id !== item.id && d.slug !== item.slug);
        if (filteredRelated.length > 0) {
          setRelatedDesigns(filteredRelated.slice(0, 3));
        } else {
          setRelatedDesigns(DEFAULT_SHOWCASE_DESIGNS.filter((d) => d.slug !== item.slug).slice(0, 3));
        }
      } catch (err) {
        console.error("Error loading design details:", err);
      } finally {
        setLoading(false);
      }
    }

    void loadDesignData();
  }, [slug]);

  // Pre-calculated multiple presentation views
  const multiViews = useMemo(() => {
    if (!design) return [];
    const views = [
      {
        key: "video" as const,
        title: "Motion Video Showcase",
        badge: "4K Motion",
        icon: "play_circle",
        desc: "Watch the engaging interactive motion and micro-interactions in action.",
      },
      {
        key: "desktop" as const,
        title: "Full Desktop Experience",
        badge: "Desktop View",
        icon: "desktop_windows",
        desc: "High-resolution desktop landing page layout and hero structure.",
        imageUrl: design.thumbnailUrl,
      },
      {
        key: "laptop" as const,
        title: "Laptop Experience",
        badge: "Laptop View",
        icon: "laptop_mac",
        desc: "A laptop-focused responsive composition with its own screen capture when supplied.",
        imageUrl: design.laptopScreenshot || design.desktopScreenshot || design.thumbnailUrl,
      },
      {
        key: "mobile" as const,
        title: "Mobile Responsive View",
        badge: "Mobile View",
        icon: "smartphone",
        desc: "Adaptive touch navigation, fluid typography, and stacked mobile cards.",
        imageUrl: design.mobileScreenshot || design.thumbnailUrl,
      },
      {
        key: "components" as const,
        title: "Design System & Components",
        badge: "UI Assets",
        icon: "widgets",
        desc: "Reusable component tokens, dark/light color palettes, and typography hierarchy.",
        imageUrl: design.tabletScreenshot || (design.previewImages && design.previewImages[0]) || design.thumbnailUrl,
      },
    ];

    return views;
  }, [design]);

  // The gallery only contains the assets saved for this specific design. This
  // keeps the product page truthful instead of filling empty slots with stock art.
  const designGallery = useMemo(() => {
    if (!design) return [] as Array<{ id: string; src: string; label: string }>;

    const candidates = [
      { src: design.thumbnailUrl, label: "Main design preview" },
      { src: design.desktopScreenshot, label: "Desktop layout" },
      { src: design.laptopScreenshot, label: "Laptop layout" },
      { src: design.tabletScreenshot, label: "Tablet layout" },
      { src: design.mobileScreenshot, label: "Mobile layout" },
      ...(design.previewImages || []).map((src, index) => ({
        src,
        label: `Design detail ${index + 1}`,
      })),
    ];

    const seen = new Set<string>();
    return candidates.reduce<Array<{ id: string; src: string; label: string }>>((assets, asset) => {
      const src = asset.src?.trim();
      if (!src || seen.has(src)) return assets;
      seen.add(src);
      assets.push({ id: `design-asset-${assets.length}`, src, label: asset.label });
      return assets;
    }, []);
  }, [design]);

  // Device captures are intentionally separate from the general asset rail.
  // The public gallery should show only the responsive views an admin supplied,
  // rather than repeating the main thumbnail or unrelated long-form imagery.
  const deviceGallery = useMemo(() => {
    if (!design) return [] as Array<{ id: string; src: string; label: string }>;

    const candidates = [
      { src: design.desktopScreenshot, label: "Desktop view" },
      { src: design.laptopScreenshot, label: "Laptop view" },
      { src: design.tabletScreenshot, label: "Tablet view" },
      { src: design.mobileScreenshot, label: "Mobile view" },
    ];

    const seen = new Set<string>();
    return candidates.reduce<Array<{ id: string; src: string; label: string }>>((assets, asset) => {
      const src = asset.src?.trim();
      if (!src || seen.has(src)) return assets;
      seen.add(src);
      assets.push({ id: `device-view-${assets.length}`, src, label: asset.label });
      return assets;
    }, []);
  }, [design]);

  // 3D Hero Mockup Auto-Swipe State & Deck Slides
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [isHeroSwipePaused, setIsHeroSwipePaused] = useState(false);
  const [swipeDirection, setSwipeDirection] = useState<"next" | "prev">("next");
  const [isSwipingTurn, setIsSwipingTurn] = useState(false);

  const heroDeckSlides = useMemo(() => {
    if (!design) return [];
    const list: Array<{ id: string; url: string; title: string; badge: string }> = [
      {
        id: "main",
        url: design.thumbnailUrl,
        title: `${design.slug}.devenginehq.com`,
        badge: "Main Experience",
      },
    ];

    if (design.mobileScreenshot && design.mobileScreenshot !== design.thumbnailUrl) {
      list.push({
        id: "mobile",
        url: design.mobileScreenshot,
        title: `${design.slug}-mobile.deven...`,
        badge: "Mobile Responsive",
      });
    }

    if (design.laptopScreenshot && design.laptopScreenshot !== design.thumbnailUrl) {
      list.push({
        id: "laptop",
        url: design.laptopScreenshot,
        title: `${design.slug}-laptop.deven...`,
        badge: "Laptop Experience",
      });
    }

    if (design.tabletScreenshot && design.tabletScreenshot !== design.thumbnailUrl) {
      list.push({
        id: "tablet",
        url: design.tabletScreenshot,
        title: `${design.slug}-system.deven...`,
        badge: "Design Tokens",
      });
    }

    if (design.previewImages && design.previewImages.length > 0) {
      design.previewImages.forEach((p, idx) => {
        if (!list.some((item) => item.url === p) && list.length < 5) {
          list.push({
            id: `preview_${idx}`,
            url: p,
            title: `${design.slug}-section-0${idx + 1}.deven...`,
            badge: `Showcase Section 0${idx + 1}`,
          });
        }
      });
    }

    return list;
  }, [design]);

  useEffect(() => {
    if (heroDeckSlides.length <= 1 || isHeroSwipePaused) return;

    const timer = setInterval(() => {
      setSwipeDirection("next");
      setIsSwipingTurn(true);
      setTimeout(() => {
        setHeroSlideIndex((prev) => (prev + 1) % heroDeckSlides.length);
        setIsSwipingTurn(false);
      }, 420);
    }, 3400);

    return () => clearInterval(timer);
  }, [heroDeckSlides.length, isHeroSwipePaused]);

  useEffect(() => {
    if (!lightboxImage) return;

    setLightboxImageIsTall(false);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxImage(null);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [lightboxImage]);

  const handlePrevHeroSlide = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isSwipingTurn || heroDeckSlides.length <= 1) return;
    setSwipeDirection("prev");
    setIsSwipingTurn(true);
    setTimeout(() => {
      setHeroSlideIndex((prev) => (prev - 1 + heroDeckSlides.length) % heroDeckSlides.length);
      setIsSwipingTurn(false);
    }, 380);
  };

  const handleNextHeroSlide = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isSwipingTurn || heroDeckSlides.length <= 1) return;
    setSwipeDirection("next");
    setIsSwipingTurn(true);
    setTimeout(() => {
      setHeroSlideIndex((prev) => (prev + 1) % heroDeckSlides.length);
      setIsSwipingTurn(false);
    }, 380);
  };

  const handleToggleFavorite = async () => {
    if (!design) return;
    const activeUid = userUid || auth.currentUser?.uid || getGuestUser()?.uid;
    if (!activeUid) {
      setAuthSheetAction("favorite");
      setIsAuthSheetOpen(true);
      return;
    }

    setIsHeartBouncing(true);
    setTimeout(() => setIsHeartBouncing(false), 800);

    try {
      const nextFav = await toggleFavoriteDesign(design.id, activeUid);
      setIsFavorite(nextFav);
      setLikesCount((prev) => Math.max(0, prev + (nextFav ? 1 : -1)));
      if (nextFav) {
        setFavSuccessPopup({
          isOpen: true,
          designTitle: design.title,
          designSlug: design.slug,
        });
      } else {
        showToast("Removed from favorites.");
      }
    } catch {
      showToast("Could not update favorites.");
    }
  };

  const handleShare = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      showToast("Link copied to clipboard!");
    }
  };

  // Auth Success Callback from GuestAuthSheet
  const handleAuthSuccess = async (user: any) => {
    setUserUid(user.uid);
    setUserEmail(user.email || null);
    setUserName(user.displayName || user.email?.split("@")[0] || "Guest");
    setCheckoutEmail(user.email || "");
    setCheckoutName(user.displayName || "");

    showToast("Signed in successfully!");

    if (authSheetAction === "favorite" && design) {
      try {
        const nextFav = await toggleFavoriteDesign(design.id, user.uid);
        setIsFavorite(nextFav);
        setLikesCount((prev) => Math.max(0, prev + (nextFav ? 1 : -1)));
        if (nextFav) {
          setFavSuccessPopup({
            isOpen: true,
            designTitle: design.title,
            designSlug: design.slug,
          });
        }
      } catch {}
    }
  };

  // Submit Review
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!design) return;
    const activeUid = userUid || auth.currentUser?.uid || getGuestUser()?.uid;
    if (!activeUid) {
      setAuthSheetAction("review");
      setIsAuthSheetOpen(true);
      return;
    }
    if (!reviewComment.trim()) {
      showToast("Please write a short review comment.");
      return;
    }

    setSubmittingReview(true);
    try {
      await submitDesignReview({
        designId: design.id,
        designTitle: design.title,
        customerUid: userUid || undefined,
        customerName: userName || "Verified Customer",
        customerEmail: userEmail || "",
        rating: reviewRating,
        comment: reviewComment.trim(),
      });

      showToast("Thank you! Your review was submitted.");
      setReviewComment("");
      const updatedRevs = await getDesignReviews(design.id);
      setReviews(updatedRevs);
    } catch {
      showToast("Failed to submit review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  // Submit Order
  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!design) return;

    if (!checkoutName || !checkoutEmail || !checkoutPhone) {
      showToast("Name, Email, and Phone number are required.");
      return;
    }

    if (!design.isFree && !transactionId) {
      showToast("Transaction ID is required to verify your payment.");
      return;
    }

    setOrderSubmitting(true);
    try {
      const res = await createMarketplaceOrder({
        designId: design.id,
        customerName: checkoutName,
        customerEmail: checkoutEmail,
        customerPhone: checkoutPhone,
        paymentMethod: design.isFree ? "Free" : checkoutMethod,
        transactionId: design.isFree ? "FREE_DOWNLOAD" : transactionId.trim(),
        senderNumberOrAccount: senderAccount.trim() || undefined,
      });

      setCompletedOrder({
        orderId: res.orderId,
        amount: res.amount,
        currency: res.currency,
      });
      setDesign((prev) => (prev ? { ...prev, salesCount: (prev.salesCount || 0) + 1 } : prev));
      showToast("Order placed successfully!");
    } catch (err: any) {
      showToast(err.message || "Failed to place order.");
    } finally {
      setOrderSubmitting(false);
    }
  };

  // ── UI-only motion: scroll reveal + mobile purchase bar ──
  const [showMobileBar, setShowMobileBar] = useState(false);
  useEffect(() => {
    if (loading || !design) return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!("IntersectionObserver" in window)) {
      nodes.forEach((n) => n.setAttribute("data-visible", "true"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.setAttribute("data-visible", "true");
          io.unobserve(entry.target);
        }
      }),
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [loading, design?.id, reviews.length, relatedDesigns.length]);

  useEffect(() => {
    const onScroll = () => setShowMobileBar(window.scrollY > 520);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--devengine-page)] flex flex-col justify-between">
        {/* The full-size image view is an immersive inspection mode, so the
            navigation is intentionally removed until the viewer is closed. */}
        {!lightboxImage && <LandingNavbar />}
        <div className="py-32 flex flex-col items-center justify-center gap-3">
          <HelixLoader size={50} color="#2cecf7" />
          <p className="text-xs uppercase font-mono tracking-widest text-[#2cecf7]">
            Loading Design Showcase...
          </p>
        </div>
        <LandingFooter />
      </div>
    );
  }

  if (!design) {
    return (
      <div className="min-h-screen bg-[var(--devengine-page)] flex flex-col justify-between text-slate-900 dark:text-white">
        <LandingNavbar />
        <div className="max-w-md mx-auto text-center py-32 px-4">
          <span className="material-symbols-outlined text-6xl text-slate-400 mb-3">
            sentiment_dissatisfied
          </span>
          <h1 className="text-2xl font-bold">Design Not Found</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-2">
            The requested landing page design may have been unlisted or moved.
          </p>
          <Link
            href="/landing-page-designs"
            className="inline-block mt-6 px-6 py-2.5 rounded-xl bg-[#2cecf7] text-[#02040a] font-black text-xs"
          >
            ← Explore All Designs
          </Link>
        </div>
        <LandingFooter />
      </div>
    );
  }

  const directVideo = isDirectVideoUrl(design.videoUrl);
  const embedVideoUrl = directVideo ? null : getEmbeddableVideoUrl(design.videoUrl);
  const hasVideo = directVideo || Boolean(embedVideoUrl);
  const thumbnailPreview = design.thumbnailUrl?.trim() || designGallery[0]?.src || "";
  const isNaturalThumbnailPreview = activeView === "preview" && !hasVideo && Boolean(thumbnailPreview);

  // Display-only helpers (formatting existing values, no data changes)
  const currencySymbol = design.currency === "BDT" ? "৳" : "$";
  const priceLabel = design.price?.toLocaleString() || "3,900";
  const savingsAmount = design.originalPrice && design.price ? Math.max(0, design.originalPrice - design.price) : 0;
  const salesLabel = (design.salesCount || 3200) >= 1000
    ? `${((design.salesCount || 3200) / 1000).toFixed(1)}k+`
    : String(design.salesCount);
  const ratedReviews = reviews.filter((r) => typeof r.rating === "number" && r.rating > 0);
  const averageRating = ratedReviews.length
    ? (ratedReviews.reduce((sum, r) => sum + (r.rating || 0), 0) / ratedReviews.length).toFixed(1)
    : "5.0";
  const ratingBreakdown = [5, 4, 3, 2, 1].map((star) => {
    const count = ratedReviews.filter((r) => Math.round(r.rating || 0) === star).length;
    const total = ratedReviews.length;
    return { star, count: total ? count : star === 5 ? reviews.length || 5 : 0, percent: total ? Math.round((count / total) * 100) : star === 5 ? 100 : 0 };
  });
  const activeViewLabel = { preview: hasVideo ? "Motion video" : "Design preview", desktop: "Desktop", laptop: "Laptop", tablet: "Tablet", mobile: "Mobile", components: "Components" }[activeView];
  const watchPreview = () => {
    setActiveView("preview");
    document.getElementById("design-showcase")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const openLivePreview = () => {
    if (!design?.liveDemoUrl) {
      watchPreview();
      return;
    }
    if (design.isLivePreviewLocked) {
      setIsLivePreviewLockOpen(true);
      return;
    }
    window.open(design.liveDemoUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <Head>
        <title>{design.seoTitle || `${design.title} | Landing Page Design`}</title>
        <meta
          name="description"
          content={design.seoDescription || design.shortDescription || design.title}
        />
        <meta property="og:title" content={`${design.title} | DevEngine Marketplace`} />
        <meta property="og:description" content={design.shortDescription} />
        {design.thumbnailUrl && <meta property="og:image" content={design.thumbnailUrl} />}
        <link rel="canonical" href={`https://www.devenginehq.com/landing-page-designs/${design.slug}`} />
      </Head>

      <div className="min-h-screen bg-[var(--devengine-page)] text-slate-900 dark:text-white flex flex-col font-sans transition-colors duration-200">
        {/* The full-size image view is an immersive inspection mode, so the
            navigation is intentionally removed until the viewer is closed. */}
        {!lightboxImage && <LandingNavbar />}

        {/* TOAST NOTIFICATION */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl bg-slate-900 text-white dark:bg-[#040a12]/95 border border-[#2cecf7]/50 text-xs font-semibold shadow-2xl flex items-center gap-2 animate-bounce">
            <span className="material-symbols-outlined text-sm text-[#2cecf7]">info</span>
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Favorite Success Profile Popup with Navigation Button */}
        {favSuccessPopup && favSuccessPopup.isOpen && (
          <div
            role="dialog"
            aria-label="Favorite added to profile"
            className="fixed bottom-6 right-6 z-50 max-w-sm w-[calc(100vw-3rem)] p-4 sm:p-5 rounded-3xl bg-white/95 dark:bg-[#0c1424]/95 border border-cyan-400/50 dark:border-cyan-500/40 shadow-[0_12px_45px_rgba(44,236,247,0.3)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-3 duration-300 flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 flex items-center justify-center flex-none shadow-sm">
                  <span className="material-symbols-outlined text-rose-500 text-2xl font-fill animate-bounce">
                    favorite
                  </span>
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white leading-tight">
                    Added to Your Profile!
                  </h4>
                  <p className="text-xs text-[#0284c7] dark:text-[#2cecf7] font-semibold line-clamp-1 mt-0.5">
                    {favSuccessPopup.designTitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFavSuccessPopup(null)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Dismiss notification"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This design has been saved to your guest profile favorites. You can view all saved items and track updates anytime.
            </p>

            <div className="flex items-center gap-2 pt-1">
              <Link
                href="/guest-profile"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#2cecf7] hover:bg-[#20d8e2] text-[#02040a] font-black text-xs shadow-md shadow-[#2cecf7]/30 transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">person</span>
                <span>Go to Profile</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </Link>
              <button
                type="button"
                onClick={() => setFavSuccessPopup(null)}
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="relative isolate flex-1 pt-24 sm:pt-28 pb-28 lg:pb-24 overflow-x-clip">
          {/* Ambient animated backdrop */}
          <div className={fx.backdrop} aria-hidden="true">
            <div className={fx.gridGlow} />
            <div className={`${fx.blob} ${fx.blobA}`} />
            <div className={`${fx.blob} ${fx.blobB}`} />
            <div className={`${fx.blob} ${fx.blobC}`} />
          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            {/* ════════════════════ 1. HERO ════════════════════ */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center pt-4 pb-6">
              <div className="lg:col-span-6 space-y-6 min-w-0">
                <nav aria-label="Breadcrumb" className={`${fx.rise} ${dd.crumbs} ${dd.glass}`} style={motionDelay(0)}>
                  <Link href="/" className="flex items-center"><span className="material-symbols-outlined text-base">home</span></Link>
                  <span className={`material-symbols-outlined ${dd.crumbSep}`}>chevron_right</span>
                  <Link href="/landing-page-designs">Designs</Link>
                  <span className={`material-symbols-outlined ${dd.crumbSep}`}>chevron_right</span>
                  <Link href={`/landing-page-designs?category=${design.category}`} className="capitalize">{design.categoryName || design.category}</Link>
                  <span className={`material-symbols-outlined ${dd.crumbSep}`}>chevron_right</span>
                  <span className="font-bold truncate max-w-[140px] sm:max-w-[220px]" style={{ color: "var(--devengine-text)" }}>{design.title}</span>
                </nav>

                <div className={`${fx.rise} flex flex-wrap gap-2`} style={motionDelay(80)}>
                  <span className={`${dd.chip} ${dd.chipBrand}`}>
                    <span className="material-symbols-outlined">category</span>
                    {design.categoryName || "Portfolio"}
                  </span>
                  <span className={`${dd.chip} ${dd.chipGold}`}>
                    <span className="material-symbols-outlined">workspace_premium</span>
                    Premium design
                  </span>
                  <span className={dd.chip}>
                    <span className="material-symbols-outlined" style={{ color: "#10b981" }}>devices</span>
                    Fully responsive
                  </span>
                </div>

                <h1 className={`${fx.rise} ${dd.title} text-5xl sm:text-6xl lg:text-7xl`} style={motionDelay(160)}>
                  {design.title}
                </h1>

                <p className={`${fx.rise} text-base sm:text-lg leading-relaxed max-w-xl`} style={{ ...motionDelay(240), color: "var(--devengine-muted)" }}>
                  {design.shortDescription || design.fullDescription}
                </p>

                <div className={`${fx.rise} ${dd.statGrid}`} style={motionDelay(320)}>
                  <div className={`${dd.stat} ${dd.glass}`} style={{ "--stat-color": "#f59e0b" } as React.CSSProperties}>
                    <span className={dd.statIcon}><span className="material-symbols-outlined">star</span></span>
                    <span className={dd.statValue}>{averageRating}</span>
                    <span className={dd.statLabel}>{reviews.length || 5} reviews</span>
                  </div>
                  <div className={`${dd.stat} ${dd.glass}`} style={{ "--stat-color": "#2cecf7" } as React.CSSProperties}>
                    <span className={dd.statIcon}><span className="material-symbols-outlined">bolt</span></span>
                    <span className={dd.statValue}>{salesLabel}</span>
                    <span className={dd.statLabel}>Sales</span>
                  </div>
                  <div className={`${dd.stat} ${dd.glass}`} style={{ "--stat-color": "#f43f5e" } as React.CSSProperties}>
                    <span className={dd.statIcon}><span className="material-symbols-outlined">favorite</span></span>
                    <span className={dd.statValue}>{likesCount > 0 ? likesCount : 14}</span>
                    <span className={dd.statLabel}>Saved by buyers</span>
                  </div>
                </div>

                <div className={`${fx.rise} flex flex-col sm:flex-row gap-3`} style={motionDelay(400)}>
                  <button type="button" onClick={() => setIsCheckoutOpen(true)} className={`${dd.buy} h-14 px-7 text-base`}>
                    <span className="material-symbols-outlined">shopping_cart</span>
                    <span>{design.isFree ? "Download Free" : `Buy now · ${currencySymbol}${priceLabel}`}</span>
                    <span className={`material-symbols-outlined ${dd.buyArrow}`}>arrow_forward</span>
                  </button>
                  <button type="button" onClick={openLivePreview} className={`${dd.ghostBtn} ${dd.glass} h-14 px-6 text-base`}>
                    <span className={dd.playDot}><span className="material-symbols-outlined">{design.liveDemoUrl ? (design.isLivePreviewLocked ? "lock" : "open_in_new") : "play_arrow"}</span></span>
                    {design.liveDemoUrl ? (design.isLivePreviewLocked ? "Unlock live preview" : "Open live preview") : "Watch design preview"}
                  </button>
                </div>

                <div className={`${fx.rise} flex flex-col gap-4`} style={motionDelay(480)}>
                  <div className={dd.trustRow}>
                    <span><span className="material-symbols-outlined">bolt</span>Instant delivery</span>
                    <span><span className="material-symbols-outlined">autorenew</span>Lifetime updates</span>
                    <span><span className="material-symbols-outlined">verified_user</span>Commercial license</span>
                  </div>
                  <div className={`${dd.author} ${dd.glass}`}>
                    <span className={dd.authorAvatar}>DE</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <strong className="text-sm font-extrabold" style={{ color: "var(--devengine-text)" }}>DevEngine HQ</strong>
                        <span className="material-symbols-outlined text-[18px] text-[#0ea5e9] dark:text-[#2cecf7]" title="Verified Studio">verified</span>
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">D-PRO</span>
                      </div>
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Available for custom work</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: 3D mockup deck */}
              <div
                className={`${fx.fanRight} ${dd.stage} lg:col-span-6 flex items-center justify-center min-h-[320px] sm:min-h-[460px] select-none group/deck`}
                onMouseEnter={() => setIsHeroSwipePaused(true)}
                onMouseLeave={() => setIsHeroSwipePaused(false)}
              >
                <div className={dd.halo} aria-hidden="true" />
                <div className={dd.orbit} aria-hidden="true" />

                <span className={`${dd.floatBadge} ${dd.glass} hidden sm:inline-flex`} style={{ left: "2%", top: "10%" }}>
                  <span className={dd.floatIcon} style={{ background: "rgba(44,236,247,.18)", color: "#0891b2" }}><span className="material-symbols-outlined">speed</span></span>
                  60 FPS motion
                </span>
                <span className={`${dd.floatBadge} ${dd.glass} hidden sm:inline-flex`} style={{ right: "0%", top: "44%", animationDelay: "-1.6s" }}>
                  <span className={dd.floatIcon} style={{ background: "rgba(16,185,129,.18)", color: "#10b981" }}><span className="material-symbols-outlined">devices</span></span>
                  Pixel-perfect on every screen
                </span>
                <span className={`${dd.floatBadge} ${dd.glass} hidden sm:inline-flex`} style={{ left: "6%", bottom: "6%", animationDelay: "-3.2s" }}>
                  <span className={dd.floatIcon} style={{ background: "rgba(245,158,11,.18)", color: "#f59e0b" }}><span className="material-symbols-outlined">star</span></span>
                  {averageRating} buyer rating
                </span>

                <div
                  className="relative w-full max-w-lg aspect-[16/11] flex items-center justify-center cursor-pointer"
                  style={{ perspective: "1200px" }}
                  onClick={() => handleNextHeroSlide()}
                  title="Click to swipe next mockup (auto-plays every 3.4s)"
                >
                  {heroDeckSlides.map((slide, idx) => {
                    const offset = (idx - heroSlideIndex + heroDeckSlides.length) % heroDeckSlides.length;
                    const isFront = offset === 0;
                    let transformStyle = "";
                    let zIndex = 10;
                    let opacity = 0;
                    let pointerEvents: "auto" | "none" = "none";

                    if (isFront) {
                      zIndex = 30;
                      opacity = isSwipingTurn ? 0.35 : 1;
                      pointerEvents = "auto";
                      if (isSwipingTurn) {
                        transformStyle =
                          swipeDirection === "next"
                            ? "perspective(1200px) rotateY(-20deg) rotateX(6deg) translateX(-40px) scale(0.97)"
                            : "perspective(1200px) rotateY(20deg) rotateX(6deg) translateX(40px) scale(0.97)";
                      } else {
                        transformStyle = "perspective(1200px) rotateY(-6deg) rotateX(4deg) translateZ(0px) scale(1)";
                      }
                    } else {
                      transformStyle = "perspective(1200px) rotateY(0deg) translateZ(-50px) scale(0.95)";
                    }

                    return (
                      <div
                        key={slide.id}
                        className={`absolute w-72 sm:w-96 md:w-[440px] aspect-[16/10] rounded-2xl sm:rounded-3xl bg-slate-950 border overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isFront
                            ? "border-white/60 dark:border-[#2cecf7]/40 shadow-[0_40px_80px_-25px_rgba(2,4,10,0.55),0_0_0_1px_rgba(44,236,247,0.25)]"
                            : "border-transparent opacity-0 pointer-events-none"
                        }`}
                        style={{ transform: transformStyle, zIndex, opacity, pointerEvents }}
                      >
                        <div className="h-6 sm:h-7 bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700/70 px-3 flex items-center justify-between">
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="w-2 h-2 rounded-full bg-rose-400" />
                            <span className="w-2 h-2 rounded-full bg-amber-400" />
                            <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          </div>
                          <span className="text-[9px] sm:text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate max-w-[160px] sm:max-w-[200px] text-center">{slide.title}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#2cecf7] animate-ping" />
                            <span className="text-[8px] font-mono font-bold text-[#008f9b] dark:text-[#2cecf7]">AUTO</span>
                          </div>
                        </div>
                        <div className="relative w-full h-[calc(100%-24px)] sm:h-[calc(100%-28px)] bg-slate-950 overflow-hidden">
                          <img src={slide.url} alt={slide.badge} className="w-full h-full object-cover transition-transform duration-700 hover:scale-105" />
                          {isFront && <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 to-transparent pointer-events-none" />}
                          {isFront && (
                            <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-white pointer-events-auto">
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#02040a]/85 backdrop-blur-md text-[#2cecf7] border border-[#2cecf7]/30 shadow">{slide.badge}</span>
                              <div className="flex items-center gap-1.5 bg-black/70 backdrop-blur-md px-2 py-1 rounded-full border border-white/15">
                                {heroDeckSlides.map((_, pIdx) => (
                                  <button
                                    key={pIdx}
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setHeroSlideIndex(pIdx); }}
                                    className={`h-1.5 rounded-full transition-all cursor-pointer ${heroSlideIndex === pIdx ? "w-4 bg-[#2cecf7] shadow-[0_0_8px_rgba(44,236,247,0.8)]" : "w-1.5 bg-white/40 hover:bg-white/80"}`}
                                    title={`Slide ${pIdx + 1}`}
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <button type="button" onClick={(e) => handlePrevHeroSlide(e)} className="absolute -left-2 sm:-left-5 top-1/2 -translate-y-1/2 z-40 w-10 h-10 rounded-full bg-white/95 dark:bg-[#070e1a]/95 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 shadow-xl flex items-center justify-center opacity-100 lg:opacity-0 group-hover/deck:opacity-100 transition-all hover:scale-110 hover:border-[#2cecf7] cursor-pointer" title="Previous preview">
                    <span className="material-symbols-outlined text-base">chevron_left</span>
                  </button>
                  <button type="button" onClick={(e) => handleNextHeroSlide(e)} className="absolute -right-2 sm:-right-5 top-1/2 -translate-y-1/2 z-40 w-10 h-10 rounded-full bg-white/95 dark:bg-[#070e1a]/95 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 shadow-xl flex items-center justify-center opacity-100 lg:opacity-0 group-hover/deck:opacity-100 transition-all hover:scale-110 hover:border-[#2cecf7] cursor-pointer" title="Next preview">
                    <span className="material-symbols-outlined text-base">chevron_right</span>
                  </button>
                </div>
              </div>
            </section>

            {/* ════════════════════ 2. VIEW SWITCHER & ACTIONS ════════════════════ */}
            <section data-reveal className={`${dd.reveal} ${dd.toolbar} ${dd.glass} mt-8 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-3`}>
              <div className={dd.tabs} role="tablist" aria-label="Preview mode">
                {[
                  { key: "preview" as const, label: hasVideo ? "Motion video" : "Design preview", icon: hasVideo ? "play_circle" : "image" },
                  ...(design.desktopScreenshot?.trim() ? [{ key: "desktop" as const, label: "Desktop", icon: "desktop_windows" }] : []),
                  ...(design.laptopScreenshot?.trim() ? [{ key: "laptop" as const, label: "Laptop", icon: "laptop_mac" }] : []),
                  ...(design.tabletScreenshot?.trim() ? [{ key: "tablet" as const, label: "Tablet", icon: "tablet_mac" }] : []),
                  ...(design.mobileScreenshot?.trim() ? [{ key: "mobile" as const, label: "Mobile", icon: "smartphone" }] : []),
                  { key: "components" as const, label: "Components", icon: "widgets" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={activeView === tab.key}
                    onClick={() => setActiveView(tab.key)}
                    className={`${dd.tab} ${activeView === tab.key ? dd.tabActive : ""}`}
                  >
                    <span className="material-symbols-outlined">{tab.icon}</span>
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={handleToggleFavorite}
                  className={`relative h-[42px] px-4 rounded-[14px] border text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    isFavorite
                      ? "border-rose-500/50 bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400 shadow-[0_0_18px_rgba(244,63,94,0.35)]"
                      : "border-[var(--devengine-border)] bg-[var(--devengine-surface)] text-[var(--devengine-text)] hover:border-rose-400 hover:text-rose-500"
                  } ${isHeartBouncing ? "scale-110 border-rose-400" : ""}`}
                  title={isFavorite ? "Saved" : "Save design"}
                >
                  {isHeartBouncing && <span className="absolute inset-0 rounded-[14px] border-2 border-rose-500 animate-ping pointer-events-none" />}
                  <span className={`material-symbols-outlined text-lg transition-transform duration-300 ${isFavorite ? "text-rose-500 font-fill" : ""} ${isHeartBouncing ? "-rotate-12 animate-bounce" : ""}`}>
                    {isFavorite ? "favorite" : "favorite_border"}
                  </span>
                  <span>{likesCount > 0 ? likesCount : 14}</span>
                </button>
                <button type="button" onClick={handleShare} className={dd.iconBtn} title="Share link" aria-label="Share link">
                  <span className="material-symbols-outlined text-lg">share</span>
                </button>
                <button type="button" onClick={() => setIsCheckoutOpen(true)} className={`${dd.buy} h-[42px] px-5 text-sm !rounded-[14px]`}>
                  <span className="material-symbols-outlined text-lg">shopping_cart</span>
                  <span>{design.isFree ? "Download Free" : `Purchase for ${currencySymbol}${priceLabel}`}</span>
                </button>
              </div>
            </section>

            {/* ════════════════════ 3. SHOWCASE + LICENSE ════════════════════ */}
            <section id="design-showcase" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start scroll-mt-32">
              <div data-reveal className={`${dd.reveal} lg:col-span-8 min-w-0`}>
                <div className={`${dd.frame} ${isNaturalThumbnailPreview ? dd.frameNatural : ""}`}>
                  <div className={dd.frameInner}>
                    <div className={dd.browserBar}>
                      <div className={dd.dots} aria-hidden="true">
                        <i style={{ background: "#fb7185" }} />
                        <i style={{ background: "#fbbf24" }} />
                        <i style={{ background: "#34d399" }} />
                      </div>
                      <div className={dd.urlPill}>
                        <span className="material-symbols-outlined text-sm" style={{ color: "#10b981" }}>lock</span>
                        <span className="truncate">{design.slug}.devenginehq.com · {activeViewLabel}</span>
                      </div>
                      <span className={`${dd.liveTag} hidden sm:inline-flex`}>LIVE</span>
                    </div>

                    <div key={activeView} className={`${dd.screen} ${isNaturalThumbnailPreview ? dd.screenNatural : "aspect-[16/10] sm:aspect-[16/9] w-full"}`}>
                      {activeView === "preview" ? (
                        directVideo ? (
                          <video
                            src={design.videoUrl}
                            poster={design.thumbnailUrl || undefined}
                            className="w-full h-full object-cover"
                            autoPlay
                            muted
                            loop
                            playsInline
                            controls
                            preload="metadata"
                          >
                            Your browser does not support this video preview.
                          </video>
                        ) : embedVideoUrl ? (
                          <iframe
                            src={embedVideoUrl}
                            title={`${design.title} motion video showcase`}
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                          />
                        ) : thumbnailPreview ? (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(thumbnailPreview)}
                            className={`${dd.naturalPreviewButton} group relative cursor-zoom-in bg-[#02040a]`}
                            title="Open the full-size design image"
                          >
                            <img src={thumbnailPreview} alt={`${design.title} main design preview`} className={`${dd.naturalPreviewImage} transition-transform duration-500 group-hover:scale-[1.01]`} />
                            <span className={dd.openFullSizeButton}>
                              <span className="material-symbols-outlined text-base text-[#2cecf7]">zoom_in</span>
                              Open full size
                            </span>
                          </button>
                        ) : (
                          <div className="w-full h-full grid place-items-center bg-[#02040a] text-center p-8">
                            <div>
                              <span className="material-symbols-outlined text-4xl text-[#2cecf7]">image</span>
                              <p className="mt-3 text-sm font-bold text-white">Design media will appear here.</p>
                            </div>
                          </div>
                        )
                      ) : activeView === "desktop" ? (
                        <div onClick={() => setLightboxImage(design.desktopScreenshot || design.thumbnailUrl)} className="w-full h-full cursor-zoom-in bg-slate-950 flex items-center justify-center" title="Click to inspect full resolution">
                          <img src={design.desktopScreenshot || design.thumbnailUrl} alt={`${design.title} desktop layout`} className="w-full h-full object-contain" />
                        </div>
                      ) : activeView === "laptop" ? (
                        <div onClick={() => setLightboxImage(design.laptopScreenshot || design.desktopScreenshot || design.thumbnailUrl)} className="w-full h-full cursor-zoom-in bg-gradient-to-br from-slate-900 to-slate-950 flex items-center justify-center p-3 sm:p-6" title="Click to inspect laptop layout">
                          <div className="w-[94%] h-[88%] rounded-xl border-4 border-slate-700 bg-black overflow-hidden shadow-2xl">
                            <img src={design.laptopScreenshot || design.desktopScreenshot || design.thumbnailUrl} alt={`${design.title} laptop layout`} className="w-full h-full object-contain" />
                          </div>
                        </div>
                      ) : activeView === "tablet" ? (
                        <div onClick={() => setLightboxImage(design.tabletScreenshot || design.thumbnailUrl)} className="w-full h-full cursor-zoom-in bg-gradient-to-br from-slate-900 to-slate-950 flex items-center justify-center p-3 sm:p-6" title="Click to inspect tablet layout">
                          <div className="w-[88%] h-full rounded-2xl border-4 border-slate-700 bg-black overflow-hidden shadow-2xl">
                            <img src={design.tabletScreenshot || design.thumbnailUrl} alt={`${design.title} tablet layout`} className="w-full h-full object-contain" />
                          </div>
                        </div>
                      ) : activeView === "mobile" ? (
                        <div onClick={() => setLightboxImage(design.mobileScreenshot || design.thumbnailUrl)} className="w-full h-full cursor-zoom-in bg-gradient-to-br from-slate-900 to-slate-950 flex items-center justify-center p-3 sm:p-6" title="Click to inspect mobile responsive layout">
                          <div className="w-40 sm:w-56 h-full rounded-[28px] border-4 border-slate-700 bg-black overflow-hidden shadow-2xl">
                            <img src={design.mobileScreenshot || design.thumbnailUrl} alt={`${design.title} mobile layout`} className="w-full h-full object-contain" />
                          </div>
                        </div>
                      ) : (
                        <div
                          onClick={() => setLightboxImage(design.tabletScreenshot || (design.previewImages && design.previewImages[0]) || design.thumbnailUrl)}
                          className="w-full h-full cursor-zoom-in bg-gradient-to-br from-slate-900 to-[#03121c] p-4 sm:p-6 flex flex-col justify-between"
                          title="Click to inspect design system tokens"
                        >
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {[
                              { t: "Typography", v: "Space Grotesk", i: "text_fields" },
                              { t: "Color Tokens", v: "#2cecf7 Exact Brand", i: "palette" },
                              { t: "Motion", v: "Framer Springs", i: "animation" },
                              { t: "Format", v: "Next.js 14 + Figma", i: "deployed_code" },
                            ].map((tok) => (
                              <div key={tok.t} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-white text-xs">
                                <span className="material-symbols-outlined text-[#2cecf7] text-xl block mb-1">{tok.i}</span>
                                <strong className="block text-[#2cecf7]">{tok.t}</strong>
                                <span className="text-[11px] text-slate-400">{tok.v}</span>
                              </div>
                            ))}
                          </div>
                          <div className="text-center text-xs text-slate-400">Click visual to open high-resolution design system tokens sheet</div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs px-1 pt-4 flex-wrap gap-2" style={{ color: "var(--devengine-muted)" }}>
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span className="font-bold" style={{ color: "var(--devengine-text)" }}>
                          {hasVideo ? "Autoplay motion preview • sound off by default" : `${designGallery.length} high-resolution design visual${designGallery.length === 1 ? "" : "s"}`}
                        </span>
                      </div>
                      <span className="font-mono text-[11px]">Tap an image to inspect it full size</span>
                    </div>

                    <div className={dd.mediaRail} aria-label="Design media gallery">
                      {hasVideo && (
                        <button type="button" onClick={() => setActiveView("preview")} className={`${dd.thumb} ${activeView === "preview" ? dd.thumbActive : ""}`} title="Watch the motion preview">
                          {designGallery[0] ? <img src={designGallery[0].src} alt="Motion video preview cover" /> : <span className={dd.videoThumbFallback} />}
                          <span className={dd.playThumb}><span className="material-symbols-outlined">play_arrow</span></span>
                          <span className={dd.thumbLabel}>Motion video</span>
                        </button>
                      )}
                      {designGallery.map((asset) => (
                        <button key={asset.id} type="button" onClick={() => setLightboxImage(asset.src)} className={dd.thumb} title={`Open ${asset.label}`}>
                          <img src={asset.src} alt={asset.label} loading="lazy" />
                          <span className={dd.thumbLabel}>{asset.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {deviceGallery.length > 0 && (
                  <section className={dd.galleryPanel} aria-label={`${design.title} image gallery`}>
                    <div className={dd.galleryHeading}>
                      <div>
                        <span className={dd.galleryEyebrow}>Project gallery</span>
                        <h2>Explore every design view.</h2>
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: "var(--devengine-muted)" }}>
                          Browse the responsive device captures supplied for this design. Open any image for a full-size, scrollable inspection.
                        </p>
                      </div>
                      <span>{deviceGallery.length} {deviceGallery.length === 1 ? "view" : "views"}</span>
                    </div>
                    <div className={dd.galleryGrid}>
                      {deviceGallery.map((asset, index) => (
                        <button
                          key={asset.id}
                          type="button"
                          onClick={() => setLightboxImage(asset.src)}
                          className={dd.galleryItem}
                          title={`Open ${asset.label} full size`}
                        >
                          <span className={dd.galleryItemOverlay}>
                            <span>{asset.label}</span>
                            <span className="material-symbols-outlined">open_in_full</span>
                          </span>
                          <img src={asset.src} alt={asset.label} loading={index > 1 ? "lazy" : undefined} />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* License card */}
              <aside data-reveal className={`${dd.reveal} lg:col-span-4 lg:sticky lg:top-28`} style={motionDelay(120)}>
                <div className={dd.license}>
                  <div className={dd.licenseInner}>
                    {!design.isFree && savingsAmount > 0 && (
                      <div className={dd.ribbon}>
                        <span className="material-symbols-outlined">local_offer</span>
                        Save {currencySymbol}{savingsAmount.toLocaleString()} today
                      </div>
                    )}
                    <div className="relative p-6 sm:p-7 space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-extrabold text-sm" style={{ color: "var(--devengine-text)" }}>
                          <span className="material-symbols-outlined text-[#0891b2] dark:text-[#2cecf7] text-xl">verified_user</span>
                          Commercial License
                        </div>
                        <span className="material-symbols-outlined text-base cursor-help" style={{ color: "var(--devengine-muted)" }} title="Includes unlimited client & commercial production usage">info</span>
                      </div>

                      <div>
                        <div className="flex items-end gap-3 flex-wrap">
                          <span className={dd.price}>{design.isFree ? "Free" : `${currencySymbol}${priceLabel}`}</span>
                          {!design.isFree && design.originalPrice && (
                            <span className="text-lg line-through font-semibold mb-1" style={{ color: "var(--devengine-muted)" }}>
                              {currencySymbol}{design.originalPrice?.toLocaleString() || "4,900"}
                            </span>
                          )}
                        </div>
                        {!design.isFree && (
                          <div className="mt-3 flex items-center gap-2 flex-wrap">
                            <span className={dd.saveTag}>-{design.discountPercent || 20}% OFF</span>
                            <span className="text-xs font-semibold" style={{ color: "var(--devengine-muted)" }}>One-time payment · no subscription</span>
                          </div>
                        )}
                      </div>

                      <ul className="space-y-3.5">
                        {[
                          "Instant delivery after purchase",
                          "Use in client & commercial projects",
                          "Lifetime updates",
                          "Free improvements & fixes",
                          "Full documentation",
                        ].map((item) => (
                          <li key={item} className={dd.checkItem}>
                            <span className={dd.checkIcon}><span className="material-symbols-outlined">check</span></span>
                            {item}
                          </li>
                        ))}
                      </ul>

                      <div className="space-y-3">
                        <button type="button" onClick={() => setIsCheckoutOpen(true)} className={`${dd.buy} w-full h-14 text-base`}>
                          <span className="material-symbols-outlined">shopping_cart</span>
                          <span>{design.isFree ? "Download Free" : "Purchase & Instant Delivery"}</span>
                          <span className={`material-symbols-outlined ${dd.buyArrow}`}>arrow_forward</span>
                        </button>
                        <button type="button" onClick={() => setIsBuildTogetherOpen(true)} className={`${dd.ghostBtn} w-full h-12 text-sm border`} style={{ borderColor: "var(--devengine-border)" }}>
                          <span className="material-symbols-outlined text-lg">chat</span>
                          Get in touch
                        </button>
                      </div>

                      <div className={dd.trustGrid}>
                        <div className={dd.trustCell}><span className="material-symbols-outlined">shield_lock</span>Secure payment</div>
                        <div className={dd.trustCell}><span className="material-symbols-outlined">bolt</span>Instant access</div>
                        <div className={dd.trustCell}><span className="material-symbols-outlined">support_agent</span>Direct support</div>
                      </div>

                      <div className={dd.payRow}>
                        {["bKash", "Nagad", "Rocket", "Bank", "Card"].map((m) => (
                          <span key={m} className={dd.payChip}>{m}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </aside>
            </section>

            {/* ════════════════════ 4. OVERVIEW / INCLUDED / TECH ════════════════════ */}
            <section className="mt-16 space-y-6">
              <div data-reveal className={`${dd.reveal} ${dd.sectionHead}`}>
                <div>
                  <span className={dd.eyebrow}><span className="material-symbols-outlined text-base">inventory_2</span>Inside the package</span>
                  <h2 className={`${dd.sectionTitle} mt-1`}>Everything you need to launch</h2>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div data-reveal className={`${dd.reveal} ${dd.featureCard} ${dd.surface} lg:col-span-12`} style={{ "--accent": "#2cecf7" } as React.CSSProperties}>
                  <span className={dd.featureIcon}><span className="material-symbols-outlined">architecture</span></span>
                  <h3 className="text-lg font-extrabold mb-2" style={{ color: "var(--devengine-text)" }}>Overview &amp; Architecture</h3>
                  <div style={{ color: "var(--devengine-muted)" }}>
                    <DesignMarkdown content={design.fullDescription || "A refined portfolio page for designers, photographers, and independent makers, with a clean layout, smooth interactions, and a modern, professional look."} />
                  </div>
                </div>

                <div data-reveal className={`${dd.reveal} ${dd.featureCard} ${dd.surface} lg:col-span-7`} style={{ ...motionDelay(100), "--accent": "#10b981" } as React.CSSProperties}>
                  <span className={dd.featureIcon}><span className="material-symbols-outlined">redeem</span></span>
                  <h3 className="text-lg font-extrabold mb-3" style={{ color: "var(--devengine-text)" }}>What&apos;s Included</h3>
                  <ul className="space-y-2.5">
                    {(design.whatsIncluded || [
                      "Full Responsive Code (Next.js & React)",
                      "Framer Motion Smooth Animations",
                      "Figma Design System & Components",
                      "Commercial Lifetime License",
                      "Free Updates & Documentation",
                    ]).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm font-semibold" style={{ color: "var(--devengine-text)" }}>
                        <span className="material-symbols-outlined text-lg shrink-0 text-emerald-500">check_circle</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div data-reveal className={`${dd.reveal} ${dd.featureCard} ${dd.surface} lg:col-span-5`} style={{ ...motionDelay(200), "--accent": "#818cf8" } as React.CSSProperties}>
                  <span className={dd.featureIcon}><span className="material-symbols-outlined">code</span></span>
                  <h3 className="text-lg font-extrabold mb-3" style={{ color: "var(--devengine-text)" }}>Technologies</h3>
                  <div className="flex items-center gap-2 flex-wrap">
                    {(design.technologies?.length ? design.technologies : ["Next.js", "React", "TypeScript", "CSS"]).map((technology) => (
                      <span key={technology} className={dd.techPill}>
                        <span className="text-[#0891b2] dark:text-[#2cecf7] font-mono text-[11px]">{technology.slice(0, 2).toUpperCase()}</span>
                        {technology}
                      </span>
                    ))}
                  </div>
                  <dl className="mt-5 space-y-2.5 text-sm">
                    {[
                      { k: "License", v: "Commercial Lifetime", c: "var(--devengine-text)" },
                      { k: "Delivery", v: "Protected Digital Delivery", c: "var(--devengine-text)" },
                      { k: "Support", v: "Included Direct", c: "#10b981" },
                    ].map((row) => (
                      <div key={row.k} className="flex justify-between gap-3 pb-2 border-b last:border-0" style={{ borderColor: "var(--devengine-border)" }}>
                        <dt style={{ color: "var(--devengine-muted)" }}>{row.k}</dt>
                        <dd className="font-bold text-right" style={{ color: row.c }}>{row.v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </section>

            {/* ════════════════════ 5. CUSTOMIZATION BANNER ════════════════════ */}
            <section data-reveal className={`${dd.reveal} ${dd.banner} mt-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-6`}>
              <div className="flex items-start sm:items-center gap-5 flex-col sm:flex-row">
                <div className={dd.bannerCode}>&lt;/&gt;</div>
                <div>
                  <span className={`${dd.bannerKicker} text-xs font-extrabold tracking-[0.14em] uppercase`}>DevEngine Studio</span>
                  <h3 className="text-xl sm:text-3xl font-black mt-1 leading-tight">Need customization or full-stack takeover?</h3>
                  <p className="text-sm mt-2 max-w-xl">DevEngine engineers custom brand identities, high-conversion landing pages, and backend integrations.</p>
                </div>
              </div>
              <Link href="/services" className={dd.bannerBtn}>
                Hire DevEngine Studio
                <span className="material-symbols-outlined text-lg">arrow_outward</span>
              </Link>
            </section>

            {/* ════════════════════ 6. REVIEWS ════════════════════ */}
            <section className="mt-16 space-y-6">
              <div data-reveal className={`${dd.reveal} ${dd.sectionHead}`}>
                <div>
                  <span className={dd.eyebrow}><span className="material-symbols-outlined text-base">forum</span>Customer love</span>
                  <h2 className={`${dd.sectionTitle} mt-1`}>Reviews &amp; ratings</h2>
                  <p className="text-sm mt-1" style={{ color: "var(--devengine-muted)" }}>Real feedback from verified purchasers</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div data-reveal className={`${dd.reveal} lg:col-span-4 ${dd.ratingCard} ${dd.surface} lg:sticky lg:top-28`}>
                  <div className="flex items-end gap-3">
                    <span className={dd.bigRating}>{averageRating}</span>
                    <div className="pb-1.5">
                      <div className={`${dd.stars} text-lg`}>★★★★★</div>
                      <span className="text-xs font-semibold" style={{ color: "var(--devengine-muted)" }}>{reviews.length || 5} reviews</span>
                    </div>
                  </div>
                  <div className="mt-5 space-y-2.5">
                    {ratingBreakdown.map((row, i) => (
                      <div key={row.star} className={dd.barRow}>
                        <span>{row.star}★</span>
                        <div className={dd.bar}><div className={dd.barFill} style={{ width: `${row.percent}%`, animationDelay: `${i * 90}ms` }} /></div>
                        <span className="text-right">{row.count}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-8 space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(reviews.length > 0
                      ? reviews
                      : [
                          {
                            id: "rev_demo",
                            customerName: "Liam Vance",
                            rating: 5,
                            comment:
                              "Minimal, gorgeous typography, and the dark mode switch is pure elegance. Client inquiries jumped by 40% after re-launching with Framefolio.",
                            createdAt: "2026-02-12T11:00:00.000Z",
                          },
                        ]
                    ).map((rev, idx) => (
                      <article key={rev.id || idx} data-reveal className={`${dd.reveal} ${dd.reviewCard} ${dd.surface}`} style={motionDelay(Math.min(idx, 5) * 90)}>
                        <span className={dd.quote} aria-hidden="true">&ldquo;</span>
                        <div className="flex items-center gap-3">
                          <span className={dd.reviewAvatar} style={{ background: AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length] }}>
                            {rev.customerName ? rev.customerName.slice(0, 2).toUpperCase() : "LV"}
                          </span>
                          <div className="min-w-0">
                            <span className="block text-sm font-extrabold truncate" style={{ color: "var(--devengine-text)" }}>{rev.customerName || "Liam Vance"}</span>
                            <span className={dd.verified}><span className="material-symbols-outlined">verified</span>Verified Purchase</span>
                          </div>
                        </div>
                        <div className={`${dd.stars} text-sm mt-3`}>
                          {"★".repeat(rev.rating || 5)}
                          <span className="opacity-30">{"★".repeat(5 - (rev.rating || 5))}</span>
                        </div>
                        <p className="text-sm leading-relaxed mt-2" style={{ color: "var(--devengine-text)" }}>{rev.comment}</p>
                        <span className="text-xs block mt-3 font-medium" style={{ color: "var(--devengine-muted)" }}>
                          {new Date(rev.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                        </span>
                      </article>
                    ))}
                  </div>

                  <form data-reveal onSubmit={handleSubmitReview} className={`${dd.reveal} ${dd.reviewCard} ${dd.surface} space-y-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-base font-extrabold" style={{ color: "var(--devengine-text)" }}>Write a customer review</h3>
                      <div className="flex items-center gap-1" role="radiogroup" aria-label="Your rating">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            role="radio"
                            aria-checked={star === reviewRating}
                            aria-label={`${star} star${star > 1 ? "s" : ""}`}
                            onClick={() => setReviewRating(star)}
                            className={`${dd.starBtn} ${star <= reviewRating ? "text-amber-500" : "text-slate-300 dark:text-slate-700"}`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      placeholder="Share your feedback on the layout, responsiveness, animations, and code quality..."
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      className={dd.field}
                    />
                    <button
                      type="submit"
                      disabled={submittingReview || !reviewComment.trim()}
                      className="w-full sm:w-auto sm:px-8 h-12 rounded-2xl bg-[#2cecf7] text-[#02040a] font-black text-sm hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:hover:translate-y-0 cursor-pointer shadow-[0_10px_26px_-10px_rgba(44,236,247,0.8)] inline-flex items-center justify-center gap-2"
                    >
                      <span className="material-symbols-outlined text-lg">send</span>
                      {submittingReview ? "Submitting..." : "Submit Review"}
                    </button>
                  </form>
                </div>
              </div>
            </section>

            {/* ════════════════════ 7. MORE BY DEVENGINE HQ ════════════════════ */}
            <section className="mt-16 space-y-6">
              <div data-reveal className={`${dd.reveal} ${dd.sectionHead}`}>
                <div>
                  <span className={dd.eyebrow}><span className="material-symbols-outlined text-base">layers</span>More by DevEngine HQ</span>
                  <h2 className={`${dd.sectionTitle} mt-1`}>You might also love</h2>
                </div>
                <Link href="/landing-page-designs" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-extrabold border hover:border-[#2cecf7] transition-colors" style={{ borderColor: "var(--devengine-border)", color: "var(--devengine-text)" }}>
                  View all designs
                  <span className="material-symbols-outlined text-base">arrow_forward</span>
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {relatedDesigns.map((rel, relIdx) => (
                  <div key={rel.id} data-reveal className={`${dd.reveal} ${dd.relCard} ${dd.surface}`} style={motionDelay(relIdx * 100)}>
                    <div className="relative aspect-[16/10] bg-slate-900 overflow-hidden">
                      <Link href={`/landing-page-designs/${rel.slug}`} className="block w-full h-full">
                        <img src={rel.thumbnailUrl} alt={rel.title} className="w-full h-full object-cover" loading="lazy" />
                        <span className={dd.relOverlay}>
                          <span className={dd.relCta}>View design<span className="material-symbols-outlined text-base">arrow_forward</span></span>
                        </span>
                      </Link>
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#02040a]/70 backdrop-blur-md text-[#2cecf7] border border-white/10">
                          {rel.categoryName || rel.category}
                        </span>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const activeUid = userUid || auth.currentUser?.uid || getGuestUser()?.uid;
                            if (!activeUid) {
                              setAuthSheetAction("favorite");
                              setIsAuthSheetOpen(true);
                              return;
                            }
                            const saved = await toggleFavoriteDesign(rel.id, activeUid);
                            if (saved) {
                              setFavSuccessPopup({ isOpen: true, designTitle: rel.title, designSlug: rel.slug });
                            } else {
                              showToast("Removed from favorites.");
                            }
                          }}
                          className="w-9 h-9 rounded-full bg-white/90 dark:bg-[#02040a]/80 backdrop-blur-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-rose-500 pointer-events-auto transition-all cursor-pointer hover:scale-110 active:scale-125"
                          aria-label={`Save ${rel.title}`}
                        >
                          <span className="material-symbols-outlined text-base">favorite_border</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <Link href={`/landing-page-designs/${rel.slug}`}>
                          <h4 className="font-extrabold text-lg hover:text-[#0891b2] dark:hover:text-[#2cecf7] transition-colors" style={{ color: "var(--devengine-text)" }}>{rel.title}</h4>
                        </Link>
                        <p className="text-sm line-clamp-2 mt-1 leading-relaxed" style={{ color: "var(--devengine-muted)" }}>{rel.shortDescription}</p>
                      </div>
                      <div className="pt-3 border-t flex items-center justify-between text-xs" style={{ borderColor: "var(--devengine-border)" }}>
                        <div className="flex items-center gap-1.5">
                          <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#2cecf7] to-[#a5f3fc] text-[#02040a] flex items-center justify-center text-[9px] font-black">DE</span>
                          <span className="font-bold text-[12px]" style={{ color: "var(--devengine-text)" }}>DevEngine HQ</span>
                          <span className="material-symbols-outlined text-[15px] text-[#0ea5e9] dark:text-[#2cecf7]">verified</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="text-amber-500 text-[12px] font-bold">★ {rel.rating || "4.8"}</span>
                          <span className="font-black text-base" style={{ color: "var(--devengine-text)" }}>
                            {rel.currency === "BDT" ? "৳" : "$"}{rel.price?.toLocaleString() || "4,900"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>

        {/* Mobile sticky purchase bar */}
        <div className={`${dd.mobileBar} ${dd.glass}`} data-show={showMobileBar}>
          <div className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--devengine-muted)" }}>Commercial license</span>
            <span className="block text-xl font-black leading-tight" style={{ color: "var(--devengine-text)" }}>{design.isFree ? "Free" : `${currencySymbol}${priceLabel}`}</span>
          </div>
          <button type="button" onClick={() => setIsCheckoutOpen(true)} className={`${dd.buy} h-12 px-5 text-sm`}>
            <span className="material-symbols-outlined text-lg">shopping_cart</span>
            {design.isFree ? "Download" : "Buy now"}
          </button>
        </div>

        <LandingFooter />

        {isLivePreviewLockOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-labelledby="locked-preview-title">
            <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/20 bg-white p-6 shadow-[0_28px_100px_rgba(0,0,0,.45)] dark:bg-[#07121e] sm:p-8">
              <button
                type="button"
                onClick={() => setIsLivePreviewLockOpen(false)}
                className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-[var(--devengine-border)] bg-[var(--devengine-raised)] text-[var(--devengine-text)] transition hover:border-[#2cecf7]"
                aria-label="Close purchase prompt"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2cecf7]/15 text-[#008f9b] dark:text-[#2cecf7]">
                <span className="material-symbols-outlined text-3xl">lock</span>
              </span>
              <span className="mt-6 block text-xs font-black uppercase tracking-[.16em] text-[#008f9b] dark:text-[#2cecf7]">Protected live preview</span>
              <h2 id="locked-preview-title" className="mt-2 text-2xl font-black tracking-tight text-slate-950 dark:text-white">Full preview is locked</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">Please purchase this design to see the full live preview. Your order will be reviewed and our support team will notify you with the next update.</p>
              <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setIsLivePreviewLockOpen(false)} className="h-11 rounded-xl border border-[var(--devengine-border)] px-5 text-sm font-bold text-[var(--devengine-text)]">Not now</button>
                <button
                  type="button"
                  onClick={() => { setIsLivePreviewLockOpen(false); setIsCheckoutOpen(true); }}
                  className="h-11 rounded-xl bg-[#2cecf7] px-5 text-sm font-black text-slate-950 shadow-[0_10px_24px_rgba(44,236,247,.28)]"
                >
                  Purchase this design
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ════════════════════ FULL-RESOLUTION LIGHTBOX ZOOM ════════════════════ */}
        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className={dd.lightboxBackdrop}
            role="dialog"
            aria-modal="true"
            aria-label="Full-size design image"
          >
            <div className={dd.lightboxFrame} onClick={(event) => event.stopPropagation()}>
              <img
                src={lightboxImage}
                alt="Full resolution inspection"
                className={`${dd.lightboxImage} ${lightboxImageIsTall ? dd.lightboxImageTall : ""}`}
                onLoad={(event) => {
                  const { naturalHeight, naturalWidth } = event.currentTarget;
                  setLightboxImageIsTall(naturalHeight > naturalWidth * 1.2);
                }}
              />
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className={dd.lightboxClose}
                aria-label="Close full-size image"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
          </div>
        )}

        {/* ════════════════════ CHECKOUT MODAL ════════════════════ */}
        {isCheckoutOpen && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-lg bg-white dark:bg-[#070e1a] text-slate-900 dark:text-white border-2 border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto shadow-2xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-xl font-bold">
                    {completedOrder ? "Order Confirmation" : "Complete Purchase"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {completedOrder
                      ? "Your digital assets have been scheduled for fulfillment."
                      : "Direct payment verification & delivery."}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setIsCheckoutOpen(false);
                    setCompletedOrder(null);
                  }}
                  className="p-1 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white text-lg font-bold"
                >
                  ✕
                </button>
              </div>

              {completedOrder ? (
                /* ORDER COMPLETED CONFIRMATION */
                <div className="text-center py-6 space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-500/40 flex items-center justify-center mx-auto text-3xl font-black">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-xl font-bold">Order Received!</h4>
                    <p className="text-xs text-slate-500 mt-1">Unique Order Identifier:</p>
                    <span className="font-mono text-base font-black text-slate-900 dark:text-[#2cecf7] mt-1 inline-block">
                      {completedOrder.orderId}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-sm mx-auto">
                    {design.isFree
                      ? "Your free design order is confirmed. Your delivery access is ready!"
                      : "Our commerce team has received your payment verification request. Once verified, your download token will unlock direct asset access."}
                  </p>

                  <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href="/guest-profile"
                      className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#2cecf7] transition-all"
                    >
                      View in Guest Profile
                    </Link>
                    <button
                      onClick={() => {
                        setIsCheckoutOpen(false);
                        setCompletedOrder(null);
                      }}
                      className="px-6 py-2.5 rounded-xl bg-[#2cecf7] text-[#02040a] font-black text-xs hover:bg-[#2cecf7]/90 transition-all cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                /* CHECKOUT FORM */
                <form onSubmit={handleCheckoutSubmit} className="space-y-4 text-xs">
                  {/* Order summary card */}
                  <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                    <div className="w-14 h-10 rounded-lg bg-black overflow-hidden shrink-0">
                      <img src={design.thumbnailUrl} alt={design.title} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1">
                      <strong className="block text-sm line-clamp-1 text-slate-900 dark:text-white">
                        {design.title}
                      </strong>
                      <span className="text-[11px] text-slate-500">
                        {design.isFree ? "Free License" : "Commercial Lifetime License"}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-black text-sm text-slate-900 dark:text-[#2cecf7]">
                        {design.isFree ? "FREE" : `${design.currency === "BDT" ? "৳" : "$"}${design.price}`}
                      </span>
                    </div>
                  </div>

                  {/* Customer details */}
                  <div>
                    <label className="block font-bold mb-1">Your Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Alex Henderson"
                      value={checkoutName}
                      onChange={(e) => setCheckoutName(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold mb-1">Email Address *</label>
                      <input
                        type="email"
                        required
                        placeholder="you@company.com"
                        value={checkoutEmail}
                        onChange={(e) => setCheckoutEmail(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                      />
                    </div>

                    <div>
                      <label className="block font-bold mb-1">Phone / WhatsApp *</label>
                      <input
                        type="tel"
                        required
                        placeholder="+8801XXXXXXXXX"
                        value={checkoutPhone}
                        onChange={(e) => setCheckoutPhone(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                      />
                    </div>
                  </div>

                  {/* Payment Instructions & Fields (if not free) */}
                  {!design.isFree && (
                    <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <label className="block font-bold">Select Payment Method</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(["bKash", "Nagad", "Rocket", "Dutch-Bangla Bank", "BRAC Bank", "Card"] as const).map(
                          (m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setCheckoutMethod(m)}
                              className={`p-2.5 rounded-xl text-center border-2 font-bold text-[11px] transition-all ${
                                checkoutMethod === m
                                  ? "bg-[#2cecf7] text-[#02040a] border-[#2cecf7]"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {m}
                            </button>
                          )
                        )}
                      </div>

                      {/* Payment account details */}
                      <div className="p-3.5 rounded-xl bg-cyan-50 dark:bg-[#2cecf7]/10 border-2 border-[#2cecf7]/40 text-xs space-y-1">
                        <strong className="text-slate-900 dark:text-[#2cecf7] block font-black">
                          Payment Instructions:
                        </strong>
                        <p className="text-slate-700 dark:text-slate-200">
                          Send{" "}
                          <strong>
                            {design.currency === "BDT" ? "৳" : "$"}{design.price}
                          </strong>{" "}
                          via {checkoutMethod} (Merchant/Personal).
                        </p>
                        <p className="font-mono font-bold text-slate-900 dark:text-[#2cecf7]">
                          Account: 01700000000
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold mb-1">Transaction ID (TrxID) *</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. 9J4K2L8X"
                            value={transactionId}
                            onChange={(e) => setTransactionId(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                          />
                        </div>

                        <div>
                          <label className="block font-bold mb-1">Sender Account / Number</label>
                          <input
                            type="text"
                            placeholder="e.g. 017XXXXXXXX"
                            value={senderAccount}
                            onChange={(e) => setSenderAccount(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#2cecf7]"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsCheckoutOpen(false)}
                      className="px-4 py-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={orderSubmitting}
                      className="px-6 py-2.5 rounded-xl bg-[#2cecf7] text-[#02040a] font-black text-xs hover:bg-[#20d8e2] disabled:opacity-50 shadow-md"
                    >
                      {orderSubmitting ? "Processing..." : design.isFree ? "Confirm Download" : "Submit Order"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Build Together Request Sheet */}
        {isBuildTogetherOpen && design && (
          <PurchaseRequestSheet
            design={design}
            onClose={() => setIsBuildTogetherOpen(false)}
          />
        )}

        {/* Guest Auth Sheet (Sign in or Create Account) */}
        <GuestAuthSheet
          isOpen={isAuthSheetOpen}
          onClose={() => setIsAuthSheetOpen(false)}
          onSuccess={handleAuthSuccess}
          title={
            authSheetAction === "favorite"
              ? "Save to Your Collection"
              : authSheetAction === "review"
              ? "Submit Customer Review"
              : "Guest Account Access"
          }
          description={
            authSheetAction === "favorite"
              ? "Sign in or create a guest account to save this landing page design to your inspiration collection."
              : "Sign in or create a guest account to submit verified feedback and ratings."
          }
        />
      </div>
    </>
  );
}
