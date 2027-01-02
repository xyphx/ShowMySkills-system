"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Users,
  Briefcase,
  Search,
  Building2,
  MessageSquare,
  Globe2,
  CheckCircle2,
  Target,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Rocket,
  GraduationCap,
  Code2,
  User,
  Linkedin,
  Github,
  X,
} from "lucide-react";
import {
  getUserDashboardPath,
  getUserInternshipsPath,
  useAuth,
} from "@/hooks/useAuth";

const CAPABILITIES = [
  {
    title: "Professional Profiles",
    desc: "Showcase technical skills, projects, experience, and achievements through a profile that represents what you can do.",
    icon: GraduationCap,
    bg: "bg-[#CCFBF1]",
    text: "text-[#0D9488]",
  },
  {
    title: "Internship Opportunities",
    desc: "Discover verified internship listings and curated opportunities matching your interests and apply directly.",
    icon: Briefcase,
    bg: "bg-[#E0E7FF]",
    text: "text-[#4338CA]",
  },
  {
    title: "Talent Discovery",
    desc: "Companies can explore student profiles, discover emerging talent, and find people with the exact skills they need.",
    icon: Search,
    bg: "bg-[#FEF3C7]",
    text: "text-[#D97706]",
  },
  {
    title: "Company Internship Management",
    desc: "Organizations can publish internship openings, receive student applications, and manage hiring pipelines end-to-end.",
    icon: Building2,
    bg: "bg-[#FCE7F3]",
    text: "text-[#BE185D]",
  },
  {
    title: "Student Community & Messaging",
    desc: "Discover fellow peers, explore their projects, exchange ideas, and communicate directly through built-in messaging.",
    icon: MessageSquare,
    bg: "bg-[#DCFCE7]",
    text: "text-[#15803D]",
  },
  {
    title: "Open Opportunity Ecosystem",
    desc: "Students, companies, and opportunities together in one accessible platform with transparent pathways for talent.",
    icon: Globe2,
    bg: "bg-[#EDE9FE]",
    text: "text-[#6D28D9]",
  },
];

function shuffleContributors(list) {
  const array = [...list];
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function ContributorPhoto({ name, image, portfolioPath, linkedin, github, compact = false, onMobileOpen }) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [image]);

  const marginClass = compact ? "mb-1.5" : "mb-2";

  const overlayIcons = (
    <div className="hidden sm:flex pointer-events-none absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-opacity duration-200 items-center justify-center gap-2 z-10">
      {linkedin && (
        <a
          href={linkedin}
          target="_blank"
          rel="noopener noreferrer"
          className="pointer-events-auto w-9 h-9 rounded-full bg-white/95 hover:bg-white text-[#0D9488] shadow-md flex items-center justify-center transition-transform hover:scale-110"
          title={`${name} on LinkedIn`}
          aria-label={`${name} on LinkedIn`}
        >
          <Linkedin className="w-4 h-4" />
        </a>
      )}
      <Link
        href={portfolioPath}
        className="pointer-events-auto w-9 h-9 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] shadow-md flex items-center justify-center transition-transform hover:scale-110 overflow-hidden p-0.5"
        title={`${name} on ShowMySkills`}
        aria-label={`${name} on ShowMySkills`}
      >
        <img src="/logo.png" alt="ShowMySkills" className="w-full h-full object-contain scale-90" />
      </Link> 
      {github && (
        <a
          href={github}
          target="_blank"
          rel="noopener noreferrer"
          className="pointer-events-auto w-9 h-9 rounded-full bg-white/95 hover:bg-white text-[#0D9488] shadow-md flex items-center justify-center transition-transform hover:scale-110"
          title={`${name} on GitHub`}
          aria-label={`${name} on GitHub`}
        >
          <Github className="w-4 h-4" />
        </a>
      )}
    </div>
  );

  const imageContent = !image || hasError ? (
    <div className="w-full h-full flex items-center justify-center bg-[#E6F7F3] text-[#4B9C93]">
      <User className={compact ? "w-8 h-8 text-[#4B9C93]/60" : "w-11 h-11 text-[#4B9C93]/60"} strokeWidth={1.5} />
    </div>
  ) : (
    <img
      src={image}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className="w-full h-full object-cover object-top filter transition-all duration-300 motion-reduce:transition-none motion-reduce:transform-none grayscale-0 contrast-100 group-hover:grayscale group-hover:contrast-[1.02] group-hover:scale-105"
    />
  );

  return (
    <div className={`w-full aspect-square ${marginClass} rounded-xl overflow-hidden bg-[#E6F7F3] border border-[#4B9C93]/20 flex items-center justify-center relative shadow-inner`}>
      {onMobileOpen ? (
        <button
          type="button"
          onClick={onMobileOpen}
          className="block w-full h-full cursor-pointer focus:outline-none"
          aria-label={`Open ${name} profile options`}
        >
          {imageContent}
        </button>
      ) : (
        <Link href={portfolioPath} className="block w-full h-full">
          {imageContent}
        </Link>
      )}
      {overlayIcons}
    </div>
  );
}

function ContributorCard({ contributor, compact = false, onMobileOpen }) {
  return (
    <div
      className={`bg-white ${
        compact ? "rounded-xl p-2" : "rounded-2xl p-2.5 sm:p-3 hover:shadow-md hover:border-[#4B9C93]/40"
      } border border-slate-200/90 shadow-2xs transition-all flex flex-col items-center text-center group h-full relative`}
    >
      <ContributorPhoto
        name={contributor.name}
        image={contributor.image}
        portfolioPath={contributor.portfolioPath}
        linkedin={contributor.linkedin}
        github={contributor.github}
        compact={compact}
        onMobileOpen={onMobileOpen}
      />
      {onMobileOpen ? (
        <button
          type="button"
          onClick={onMobileOpen}
          className="w-full cursor-pointer focus:outline-none rounded-lg"
        >
          <h3
            className={`${
              compact ? "text-[11px]" : "text-xs sm:text-sm"
            } uppercase truncate w-full font-bold text-[#101828] tracking-tight leading-snug group-hover:text-[#0D9488] transition-colors`}
          >
            {contributor.name}
          </h3>
        </button>
      ) : (
        <Link
          href={contributor.portfolioPath}
          className="w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93] rounded-lg"
        >
          <h3
            className={`${
              compact ? "text-[11px]" : "text-xs sm:text-sm"
            } uppercase truncate w-full font-bold text-[#101828] tracking-tight leading-snug group-hover:text-[#0D9488] transition-colors`}
          >
            {contributor.name}
          </h3>
        </Link>
      )}
    </div>
  );
}

function OverlapSection({
  children,
  className = "",
  zIndexClass = "z-10",
  scrollContainerRef,
  id,
}) {
  const sectionRef = useRef(null);
  const [isSnappedTop, setIsSnappedTop] = useState(false);

  useEffect(() => {
    const container = scrollContainerRef?.current;
    const el = sectionRef.current;
    if (!container || !el) return undefined;

    const checkPosition = () => {
      const top = el.getBoundingClientRect().top;
      setIsSnappedTop(top <= 12);
    };

    checkPosition();
    container.addEventListener("scroll", checkPosition, { passive: true });
    window.addEventListener("resize", checkPosition);
    return () => {
      container.removeEventListener("scroll", checkPosition);
      window.removeEventListener("resize", checkPosition);
    };
  }, [scrollContainerRef]);

  return (
    <section
      id={id}
      data-snap-section="true"
      ref={sectionRef}
      className={`${
        isSnappedTop ? "rounded-t-none" : "rounded-t-[36px] sm:rounded-t-[60px]"
      } transition-[border-radius] duration-300 -mt-6 sm:-mt-8 sticky top-0 min-h-[100dvh] flex flex-col justify-center ${zIndexClass} shadow-[0_-12px_40px_rgba(15,23,42,0.08)] snap-start snap-always shrink-0 ${className}`}
    >
      {children}
    </section>
  );
}

export default function AboutClient({ initialContributors = [] }) {
  const { user, authResolved, hasSession } = useAuth();
  const accountPath = getUserDashboardPath(user);
  const internshipsPath = getUserInternshipsPath(user);

  const [contributors, setContributors] = useState(initialContributors);
  const [isContributorsPaused, setIsContributorsPaused] = useState(false);
  const [selectedContributor, setSelectedContributor] = useState(null);
  const [capIndex, setCapIndex] = useState(0);
  const [capInstantReset, setCapInstantReset] = useState(false);
  const [capStepPx, setCapStepPx] = useState(0);
  const [cap2Index, setCap2Index] = useState(0);
  const [cap2InstantReset, setCap2InstantReset] = useState(false);
  const [cap2StepPx, setCap2StepPx] = useState(0);
  const [isCapPaused, setIsCapPaused] = useState(false);
  const [missionExpanded, setMissionExpanded] = useState(false);
  const [openStepIndex, setOpenStepIndex] = useState(0);
  const capTrackRef = useRef(null);
  const cap2TrackRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const [isScrolledPastHero, setIsScrolledPastHero] = useState(false);
  const [isFinalSectionReached, setIsFinalSectionReached] = useState(false);

  const scrollLockRef = useRef(false);
  const currentSectionRef = useRef(0);
  const touchScrollRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    lastY: 0,
    startIdx: 0,
    isHorizontal: false,
    intercepted: false,
    dir: 0,
  });

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return undefined;

    const getSections = () => Array.from(el.querySelectorAll("[data-snap-section]"));
    const getSectionTargetTop = (sections, idx) => {
      const maxTop = Math.max(0, el.scrollHeight - el.clientHeight);
      if (idx <= 0) return 0;
      if (idx >= sections.length - 1) return maxTop;
      return Math.min(maxTop, sections[idx].offsetTop);
    };
    const getCurrentSectionIndex = (sections) => {
      const top = el.scrollTop;
      let active = 0;
      for (let i = 0; i < sections.length; i += 1) {
        if (getSectionTargetTop(sections, i) <= top + 40) {
          active = i;
        }
      }
      return active;
    };
    const scrollToSectionIndex = (sections, targetIdx, durationMs = 600) => {
      const clamped = Math.max(0, Math.min(sections.length - 1, targetIdx));
      scrollLockRef.current = true;
      currentSectionRef.current = clamped;
      el.scrollTo({
        top: getSectionTargetTop(sections, clamped),
        behavior: "smooth",
      });
      window.setTimeout(() => {
        scrollLockRef.current = false;
      }, durationMs);
    };

    const onScroll = () => {
      setIsScrolledPastHero(el.scrollTop >= window.innerHeight - 64);
      const finalSection = el.querySelector("#about-final-section");
      const reachedFinal = finalSection
        ? finalSection.getBoundingClientRect().top <= 96 ||
          el.scrollTop + el.clientHeight >= el.scrollHeight - 24
        : el.scrollTop + el.clientHeight >= el.scrollHeight - 24;
      setIsFinalSectionReached(reachedFinal);
      const vh = window.innerHeight || 800;
      currentSectionRef.current = Math.round(el.scrollTop / vh);

      const touch = touchScrollRef.current;
      if (touch.clampActive && !scrollLockRef.current) {
        const sections = getSections();
        if (touch.dir > 0) {
          const maxAllowedIdx = Math.min(sections.length - 1, touch.startIdx + 1);
          const maxAllowedTop = getSectionTargetTop(sections, maxAllowedIdx);
          if (el.scrollTop > maxAllowedTop + 8) {
            touch.clampActive = false;
            scrollToSectionIndex(sections, maxAllowedIdx, 550);
          }
        } else if (touch.dir < 0) {
          const minAllowedIdx = Math.max(0, touch.startIdx - 1);
          const minAllowedTop = getSectionTargetTop(sections, minAllowedIdx);
          if (el.scrollTop < minAllowedTop - 8) {
            touch.clampActive = false;
            scrollToSectionIndex(sections, minAllowedIdx, 550);
          }
        }
      }
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });

    const onWheel = (e) => {
      if (Math.abs(e.deltaY) < 8) return;
      e.preventDefault();
      if (scrollLockRef.current) return;

      const sections = getSections();
      if (!sections.length) return;

      const dir = e.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.max(
        0,
        Math.min(sections.length - 1, currentSectionRef.current + dir)
      );
      if (nextIdx === currentSectionRef.current) return;

      scrollLockRef.current = true;
      currentSectionRef.current = nextIdx;
      el.scrollTo({ top: nextIdx * window.innerHeight, behavior: "smooth" });
      window.setTimeout(() => {
        scrollLockRef.current = false;
      }, 650);
    };

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) return;
      const sections = getSections();
      const startIdx = getCurrentSectionIndex(sections);
      touchScrollRef.current = {
        active: true,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        lastY: e.touches[0].clientY,
        startIdx,
        isHorizontal: false,
        intercepted: false,
        clampActive: false,
        dir: 0,
      };
    };

    const onTouchMove = (e) => {
      const touchState = touchScrollRef.current;
      if (!touchState.active || touchState.isHorizontal || e.touches.length !== 1) return;

      const currentX = e.touches[0].clientX;
      const currentY = e.touches[0].clientY;
      touchState.lastY = currentY;

      const dx = currentX - touchState.startX;
      const dy = currentY - touchState.startY;

      if (!touchState.intercepted && Math.abs(dx) > Math.abs(dy) + 6 && Math.abs(dx) > 8) {
        touchState.isHorizontal = true;
        return;
      }

      if (Math.abs(dy) < 10) return;

      const dir = dy < 0 ? 1 : -1;
      touchState.dir = dir;

      if (scrollLockRef.current) {
        if (e.cancelable) e.preventDefault();
        return;
      }

      const sections = getSections();
      const section = sections[touchState.startIdx];
      if (!section) return;

      const sectionTop = getSectionTargetTop(sections, touchState.startIdx);
      const sectionHeight = section.offsetHeight || el.clientHeight;
      const isTallSection = sectionHeight > el.clientHeight + 24;
      const atEdgeForDirection =
        !isTallSection ||
        (dir > 0 && el.scrollTop + el.clientHeight >= sectionTop + sectionHeight - 24) ||
        (dir < 0 && el.scrollTop <= sectionTop + 24);

      if (atEdgeForDirection) {
        touchState.intercepted = true;
        if (e.cancelable) e.preventDefault();
      } else {
        touchState.clampActive = true;
      }
    };

    const onTouchEnd = (e) => {
      const touchState = touchScrollRef.current;
      if (!touchState.active) return;
      touchState.active = false;

      if (touchState.isHorizontal) return;

      const endY = e.changedTouches?.[0]?.clientY ?? touchState.lastY;
      const dy = endY - touchState.startY;
      if (Math.abs(dy) < 28) return;

      const dir = dy < 0 ? 1 : -1;
      touchState.dir = dir;

      if (touchState.intercepted && !scrollLockRef.current) {
        const sections = getSections();
        if (!sections.length) return;
        const nextIdx = Math.max(0, Math.min(sections.length - 1, touchState.startIdx + dir));
        if (nextIdx !== touchState.startIdx) {
          scrollToSectionIndex(sections, nextIdx, 550);
        }
      } else if (touchState.clampActive) {
        window.setTimeout(() => {
          touchScrollRef.current.clampActive = false;
        }, 700);
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  useEffect(() => {
    setContributors(shuffleContributors(initialContributors));
  }, [initialContributors]);

  useEffect(() => {
    const updateStep = () => {
      const firstCap = capTrackRef.current?.firstElementChild;
      if (firstCap) {
        setCapStepPx(firstCap.getBoundingClientRect().width);
      }
      const firstCap2 = cap2TrackRef.current?.firstElementChild;
      if (firstCap2) {
        setCap2StepPx(firstCap2.getBoundingClientRect().width);
      }
    };
    updateStep();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateStep) : null;
    if (ro && capTrackRef.current?.firstElementChild) ro.observe(capTrackRef.current.firstElementChild);
    if (ro && cap2TrackRef.current?.firstElementChild) ro.observe(cap2TrackRef.current.firstElementChild);
    window.addEventListener("resize", updateStep);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateStep);
    };
  }, []);

  useEffect(() => {
    if (isCapPaused) return undefined;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }
    const timer1 = window.setInterval(() => {
      setCapInstantReset(false);
      setCapIndex((prev) => prev + 1);
    }, 2600);
    const timer2 = window.setInterval(() => {
      setCap2InstantReset(false);
      setCap2Index((prev) => prev + 1);
    }, 3400);
    return () => {
      window.clearInterval(timer1);
      window.clearInterval(timer2);
    };
  }, [isCapPaused]);

  useEffect(() => {
    if (isContributorsPaused || selectedContributor || contributors.length <= 1) return undefined;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setContributors((prev) => shuffleContributors(prev));
    }, 1500);

    return () => window.clearInterval(timer);
  }, [isContributorsPaused, selectedContributor, contributors.length]);

  return (
    <div
      ref={scrollContainerRef}
      className="h-[100dvh] overflow-y-auto overflow-x-hidden bg-[#4B9C93] flex flex-col font-sans selection:text-white snap-y snap-proximity [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* ──── Top Public Header Bar (Always on Top, Transparent Background) ──── */}
      <header
        aria-hidden={isFinalSectionReached}
        className={`fixed top-0 left-0 right-0 z-[100] w-full px-4 sm:px-8 md:px-12 py-3 sm:py-3.5 flex items-center justify-between gap-2 bg-transparent transition-all duration-300 ${
          isFinalSectionReached
            ? "opacity-0 -translate-y-4 pointer-events-none"
            : "opacity-100 translate-y-0"
        }`}
      >
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <img
            src="/logo.png"
            alt="ShowMySkills Logo"
            className="w-7 h-7 sm:w-9 sm:h-9 object-contain"
          />
          <span className="font-bold text-base sm:text-xl tracking-tight transition-colors duration-300">
            <span className={isScrolledPastHero ? "text-[#0F172A]" : "text-white"}>
              Show
            </span>
            <span className={isScrolledPastHero ? "text-[#4B9C93]" : "text-[#CCFBF1]"}>
              MySkills
            </span>
          </span>
        </Link>

        {/* Responsive Navigation Links */}
        <nav className="flex items-center gap-1 sm:gap-3 justify-end">
          <Link
            href={hasSession ? accountPath : "/"}
            className={`hidden sm:inline-block px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              isScrolledPastHero
                ? "text-gray-600 hover:text-[#0F172A] hover:bg-gray-100"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            {hasSession ? "My Dashboard" : "Home"}
          </Link>
          <Link
            href={internshipsPath}
            className={`hidden sm:inline-block px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              isScrolledPastHero
                ? "text-gray-600 hover:text-[#0F172A] hover:bg-gray-100"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            Internships
          </Link>
          <Link
            href="/people"
            className={`hidden md:inline-block px-2.5 sm:px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              isScrolledPastHero
                ? "text-gray-600 hover:text-[#0F172A] hover:bg-gray-100"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            People
          </Link>
          <Link
            href="/launchpad"
            className={`hidden md:inline-block px-2.5 sm:px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors ${
              isScrolledPastHero
                ? "text-gray-600 hover:text-[#0F172A] hover:bg-gray-100"
                : "text-white/90 hover:text-white hover:bg-white/10"
            }`}
          >
            Launchpad
          </Link>
          {authResolved && (
            <Link
              href={hasSession ? accountPath : "/login"}
              className={`px-4 sm:px-5 py-1.5 sm:py-2 rounded-full active:scale-95 text-xs sm:text-sm font-semibold shadow-xs transition-all whitespace-nowrap ${
                isScrolledPastHero
                  ? "bg-[#4B9C93] text-white hover:bg-[#3d867e]"
                  : "bg-white text-[#0F172A] hover:bg-[#F7F9F9]"
              }`}
            >
              {hasSession ? "My Account" : "Sign In"}
            </Link>
          )}
        </nav>
      </header>

      {/* ──── First Screen: Hero (Fits Single 100dvh Viewport, Sticky Behind Section 1) ──── */}
      <div data-snap-section="true" className="sticky top-0 min-h-[100dvh] z-0 flex flex-col justify-center snap-start snap-always pt-16 sm:pt-20 pb-10 lg:pb-12 shrink-0">

      {/* ──── Hero Section ──── */}
      <section className="w-full max-w-4xl mx-auto px-4 sm:px-6 my-auto py-2 sm:py-4 flex flex-col items-center text-center">
        {/* Large Logo */}
        <div className="mb-4 sm:mb-4 transition-transform hover:scale-105 duration-300">
          <img
            src="/logo.png"
            alt="ShowMySkills Emblem"
            className="w-28 h-28 sm:w-24 sm:h-24 md:w-28 md:h-28 object-contain"
          />
        </div>

        {/* Heading 1 */}
        <h1 className="text-2xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-tight">
          Empowering Talent. Connecting Opportunities. Building Futures.
        </h1>

        {/* Lead Paragraph */}
        <p className="mt-3 sm:mt-4 text-sm sm:text-base md:text-lg text-white/95 max-w-2xl leading-relaxed font-normal">
          ShowMySkills brings students, developers, and companies together in one open ecosystem to showcase skills, discover internships, and connect directly.
        </p>

        {/* CTA Buttons in Hero */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 mt-5 sm:mt-6">
          <Link
            href="/signup"
            className="px-5 py-2.5 rounded-full bg-white text-[#0F172A] hover:bg-[#F8FAFC] text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95"
          >
            Create Your Profile
          </Link>
          <Link
            href="/internships"
            className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-semibold border border-white/25 backdrop-blur-xs transition-all"
          >
            Explore Internships
          </Link>
        </div>
      </section>
      </div>

      {/* ──── Section 1: Our Mission ──── */}
      <OverlapSection
        scrollContainerRef={scrollContainerRef}
        zIndexClass="z-10"
        className="bg-white py-12 sm:py-20 px-4 sm:px-8 md:px-12 lg:px-20 border-b border-gray-100"
      >
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full min-w-0 max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 sm:gap-12 lg:gap-16 items-center"
        >
          {/* Mission Left Text */}
          <div className="flex flex-col items-start">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E6F7F3] text-[#0D9488] text-xs font-bold uppercase tracking-wider mb-3">
              Our Mission
            </div>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#101828] tracking-tight leading-snug">
              Making Talent Visible. Making Opportunities Accessible.
            </h2>
            <p className="mt-3 sm:mt-4 text-sm sm:text-base text-[#4A5565] leading-relaxed">
              We believe everyone deserves an opportunity to demonstrate their abilities, regardless of their background, college, or experience.
            </p>
            <AnimatePresence initial={false}>
              {missionExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden lg:hidden"
                >
                  <p className="mt-3 text-sm text-[#4A5565] leading-relaxed">
                    Traditional opportunities often depend on where you study, who you know, or how much experience you already have. We want to change that.
                  </p>
                  <p className="mt-3 text-sm text-[#4A5565] leading-relaxed">
                    ShowMySkills aims to bridge the gap between talent and opportunity by creating an open ecosystem where students can showcase their skills, companies can discover emerging talent, and individuals can connect, collaborate, and grow.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
            <div className="hidden lg:block">
              <p className="mt-3 text-sm sm:text-base text-[#4A5565] leading-relaxed">
                Traditional opportunities often depend on where you study, who you know, or how much experience you already have. We want to change that.
              </p>
              <p className="mt-3 text-sm sm:text-base text-[#4A5565] leading-relaxed">
                ShowMySkills aims to bridge the gap between talent and opportunity by creating an open ecosystem where students can showcase their skills, companies can discover emerging talent, and individuals can connect, collaborate, and grow.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMissionExpanded((prev) => !prev)}
              className="lg:hidden mt-2 text-xs font-bold text-[#0D9488] hover:underline cursor-pointer"
            >
              {missionExpanded ? "Show less ▲" : "Read more ▼"}
            </button>

            {/* Mission Tag / Value Highlight */}
            <div className="mt-6 inline-flex items-center gap-2.5 px-4 sm:px-5 py-2.5 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 text-[#0D9488] font-semibold text-xs sm:text-sm shadow-xs">
              <Target className="w-4 h-4 text-[#0D9488] shrink-0" />
              <span>Make skills visible and opportunities accessible to everyone.</span>
            </div>
          </div>

          {/* Mission Right Illustration */}
          <div className="flex justify-center lg:justify-end">
            <div className="relative group w-full max-w-[420px]">
              <div className="absolute -inset-1 bg-gradient-to-r from-[#4B9C93]/20 to-[#00BBA7]/20 rounded-3xl blur-md group-hover:blur-lg transition-all" />
              <img
                src="/About.png"
                alt="ShowMySkills Talent Discovery"
                className="relative w-full h-auto object-cover rounded-2xl shadow-md border border-slate-100"
              />
            </div>
          </div>
        </motion.div>
      </OverlapSection>

      {/* ──── Section 2: Contributors (Our Team) ──── */}
      <OverlapSection
        scrollContainerRef={scrollContainerRef}
        zIndexClass="z-20"
        className="overflow-hidden bg-gradient-to-b from-[#F4FAF8] via-[#FAFDFB] to-white py-10 sm:py-14 px-4 sm:px-8 md:px-12 lg:px-20 border-b border-gray-200/80"
      >
        {/* Subtle decorative ambient green/teal accents */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-full pointer-events-none overflow-hidden opacity-60">
          <div className="absolute -top-24 left-1/4 w-96 h-96 bg-[#4B9C93]/10 rounded-full blur-3xl" />
          <div className="absolute top-1/2 right-1/4 w-80 h-80 bg-[#10B981]/10 rounded-full blur-3xl" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="relative w-full min-w-0 max-w-6xl mx-auto"
        >
          {/* Section Header */}
          <div className="text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/20 text-[#0D9488] text-xs font-bold uppercase tracking-wider mb-2 shadow-2xs">
              <Users className="w-3.5 h-3.5 text-[#0D9488]" />
              <span>Our Team</span>
            </div>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#101828] tracking-tight">
              Contributors
            </h2>
            <p className="mt-2 text-[#4A5565] text-xs sm:text-sm md:text-base">
              The builders and creators behind the ShowMySkills platform.
            </p>
          </div>

          {/* Shuffled Contributors Grid (Framer Motion FLIP Layout Animation every 1s) */}
          <div
            onMouseEnter={() => setIsContributorsPaused(true)}
            onMouseLeave={() => setIsContributorsPaused(false)}
            onTouchStart={() => setIsContributorsPaused(true)}
            onTouchEnd={() => setIsContributorsPaused(false)}
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3.5 mt-4 sm:mt-6 w-full max-w-5xl mx-auto"
          >
            {contributors.map((contributor, idx) => (
              <motion.div
                key={contributor.id}
                layout
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
                className={`h-full ${idx >= 6 ? "hidden sm:block" : ""}`}
              >
                <div className="sm:hidden h-full">
                  <ContributorCard
                    contributor={contributor}
                    compact
                    onMobileOpen={() => setSelectedContributor(contributor)}
                  />
                </div>
                <div className="hidden sm:block h-full">
                  <ContributorCard contributor={contributor} />
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </OverlapSection>

      {/* ──── Section 3: What Makes Us Different ──── */}
      <OverlapSection
        scrollContainerRef={scrollContainerRef}
        zIndexClass="z-30"
        className="bg-[#F9FAFB] py-8 sm:py-12 px-4 sm:px-8 md:px-12 lg:px-20 border-b border-gray-100"
      >
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full min-w-0 max-w-6xl mx-auto"
        >
          {/* Heading */}
          <div className="text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#CCFBF1] text-[#0D9488] text-xs font-bold uppercase tracking-wider mb-1.5">
              What Makes Us Different
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#101828] tracking-tight">
              More Than a Portfolio. An Ecosystem for Growth.
            </h2>
            <p className="mt-1.5 text-[#4A5565] text-xs sm:text-sm">
              A comprehensive platform built for students, developers, and organizations alike.
            </p>
          </div>

          {/* Mobile/Tablet: 2 Rows Auto-Scrolling at Different Speeds (No Scrollbar) */}
          <div
            onMouseEnter={() => setIsCapPaused(true)}
            onMouseLeave={() => setIsCapPaused(false)}
            onTouchStart={() => setIsCapPaused(true)}
            onTouchEnd={() => setIsCapPaused(false)}
            className="lg:hidden mt-5 space-y-3 overflow-hidden w-full"
          >
            {/* Row 1 */}
            <motion.div
              ref={capTrackRef}
              className="flex -mx-1.5"
              animate={{ x: -(capIndex * capStepPx) }}
              transition={
                capInstantReset
                  ? { duration: 0 }
                  : { duration: 0.65, ease: [0.22, 1, 0.36, 1] }
              }
              onAnimationComplete={() => {
                if (capIndex >= 3) {
                  setCapInstantReset(true);
                  setCapIndex(0);
                }
              }}
            >
              {[...CAPABILITIES.slice(0, 3), ...CAPABILITIES.slice(0, 3)].map((cap, idx) => {
                const Icon = cap.icon;
                return (
                  <div key={`r1-${cap.title}-${idx}`} className="w-[78%] sm:w-1/2 shrink-0 px-1.5">
                    <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs flex flex-col items-start h-full">
                      <div className={`w-9 h-9 rounded-xl ${cap.bg} ${cap.text} flex items-center justify-center mb-2.5 shrink-0`}>
                        <Icon className="w-4 h-4" strokeWidth={2.2} />
                      </div>
                      <h3 className="text-sm font-bold text-[#101828]">{cap.title}</h3>
                      <p className="mt-1 text-xs text-[#4A5565] leading-relaxed line-clamp-2">{cap.desc}</p>
                    </div>
                  </div>
                );
              })}
            </motion.div>

            {/* Row 2 (independent timing) */}
            <motion.div
              ref={cap2TrackRef}
              className="flex -mx-1.5"
              animate={{ x: -(cap2Index * cap2StepPx) }}
              transition={
                cap2InstantReset
                  ? { duration: 0 }
                  : { duration: 0.65, ease: [0.22, 1, 0.36, 1] }
              }
              onAnimationComplete={() => {
                if (cap2Index >= 3) {
                  setCap2InstantReset(true);
                  setCap2Index(0);
                }
              }}
            >
              {[...CAPABILITIES.slice(3, 6), ...CAPABILITIES.slice(3, 6)].map((cap, idx) => {
                const Icon = cap.icon;
                return (
                  <div key={`r2-${cap.title}-${idx}`} className="w-[78%] sm:w-1/2 shrink-0 px-1.5">
                    <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs flex flex-col items-start h-full">
                      <div className={`w-9 h-9 rounded-xl ${cap.bg} ${cap.text} flex items-center justify-center mb-2.5 shrink-0`}>
                        <Icon className="w-4 h-4" strokeWidth={2.2} />
                      </div>
                      <h3 className="text-sm font-bold text-[#101828]">{cap.title}</h3>
                      <p className="mt-1 text-xs text-[#4A5565] leading-relaxed line-clamp-2">{cap.desc}</p>
                    </div>
                  </div>
                );
              })}
            </motion.div>
          </div>

          {/* Desktop: 6 Capabilities Grid */}
          <div className="hidden lg:grid lg:grid-cols-3 gap-4 mt-7">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs hover:shadow-md transition-all flex flex-col items-start">
                  <div className={`w-10 h-10 rounded-xl ${cap.bg} ${cap.text} flex items-center justify-center mb-3 shrink-0`}>
                    <Icon className="w-5 h-5" strokeWidth={2.2} />
                  </div>
                  <h3 className="text-base font-bold text-[#101828]">{cap.title}</h3>
                  <p className="mt-1.5 text-xs text-[#4A5565] leading-relaxed">{cap.desc}</p>
                </div>
              );
            })}
          </div>
        </motion.div>
      </OverlapSection>

      {/* ──── Section 4: How It Works ──── */}
      <OverlapSection
        scrollContainerRef={scrollContainerRef}
        zIndexClass="z-40"
        className="bg-white py-12 sm:py-20 px-4 sm:px-8 md:px-12 lg:px-20 border-b border-gray-100"
      >
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full min-w-0 max-w-6xl mx-auto"
        >
          {/* Heading */}
          <div className="text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E6F7F3] text-[#0D9488] text-xs font-bold uppercase tracking-wider mb-2">
              How It Works
            </div>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#101828] tracking-tight">
              Everything You Need to Move Forward.
            </h2>
            <p className="mt-2 text-[#4A5565] text-xs sm:text-sm md:text-base">
              A transparent path from building your profile to landing opportunities.
            </p>
          </div>

          {/* Mobile: Interactive Dropdown Steps */}
          <div className="sm:hidden mt-6 space-y-2.5">
            {[
              { num: "01", title: "Create Your Profile", desc: "Build your professional identity with your skills, projects, experience, and achievements." },
              { num: "02", title: "Showcase Your Talent", desc: "Make your work visible. Let your projects, knowledge, and capabilities speak for themselves." },
              { num: "03", title: "Discover Opportunities", desc: "Explore verified and curated internships, find relevant roles, and apply directly." },
              { num: "04", title: "Connect & Communicate", desc: "Discover talented people, interact with the community, and message peers directly." },
              { num: "05", title: "Get Discovered", desc: "Make your profile accessible to companies actively looking for emerging campus talent." },
            ].map((step, idx) => {
              const isOpen = openStepIndex === idx;
              return (
                <div key={step.num} className="bg-white rounded-2xl border border-gray-100 shadow-2xs overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenStepIndex(isOpen ? -1 : idx)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-extrabold text-[#0D9488] bg-[#CCFBF1] px-2.5 py-0.5 rounded-full shrink-0">
                        {step.num}
                      </span>
                      <span className="text-sm font-bold text-[#101828] truncate">{step.title}</span>
                    </div>
                    <span className={`text-xs font-bold text-[#4B9C93] shrink-0 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}>▼</span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="px-4 pb-3.5 text-xs text-[#4A5565] leading-relaxed">
                          {step.desc}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* Desktop/Tablet: 5 Steps Grid */}
          <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-6 mt-8 sm:mt-12">
            {/* Step 01 */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs flex flex-col items-center text-center">
              <span className="text-xs font-extrabold text-[#0D9488] bg-[#CCFBF1] px-2.5 py-1 rounded-full mb-3">
                01
              </span>
              <h3 className="text-sm sm:text-base font-bold text-[#101828]">
                Create Your Profile
              </h3>
              <p className="mt-1.5 text-xs text-[#4A5565] leading-relaxed">
                Build your professional identity with your skills, projects, experience, and achievements.
              </p>
            </div>

            {/* Step 02 */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs flex flex-col items-center text-center">
              <span className="text-xs font-extrabold text-[#0D9488] bg-[#CCFBF1] px-2.5 py-1 rounded-full mb-3">
                02
              </span>
              <h3 className="text-sm sm:text-base font-bold text-[#101828]">
                Showcase Your Talent
              </h3>
              <p className="mt-1.5 text-xs text-[#4A5565] leading-relaxed">
                Make your work visible. Let your projects, knowledge, and capabilities speak for themselves.
              </p>
            </div>

            {/* Step 03 */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs flex flex-col items-center text-center">
              <span className="text-xs font-extrabold text-[#0D9488] bg-[#CCFBF1] px-2.5 py-1 rounded-full mb-3">
                03
              </span>
              <h3 className="text-sm sm:text-base font-bold text-[#101828]">
                Discover Opportunities
              </h3>
              <p className="mt-1.5 text-xs text-[#4A5565] leading-relaxed">
                Explore verified and curated internships, find relevant roles, and apply directly.
              </p>
            </div>

            {/* Step 04 */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs flex flex-col items-center text-center">
              <span className="text-xs font-extrabold text-[#0D9488] bg-[#CCFBF1] px-2.5 py-1 rounded-full mb-3">
                04
              </span>
              <h3 className="text-sm sm:text-base font-bold text-[#101828]">
                Connect & Communicate
              </h3>
              <p className="mt-1.5 text-xs text-[#4A5565] leading-relaxed">
                Discover talented people, interact with the community, and message peers directly.
              </p>
            </div>

            {/* Step 05 */}
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs flex flex-col items-center text-center sm:col-span-2 lg:col-span-1">
              <span className="text-xs font-extrabold text-[#0D9488] bg-[#CCFBF1] px-2.5 py-1 rounded-full mb-3">
                05
              </span>
              <h3 className="text-sm sm:text-base font-bold text-[#101828]">
                Get Discovered
              </h3>
              <p className="mt-1.5 text-xs text-[#4A5565] leading-relaxed">
                Make your profile accessible to companies actively looking for emerging campus talent.
              </p>
            </div>
          </div>
        </motion.div>
      </OverlapSection>

      {/* ──── Section 5: Powered by XyphX ──── */}
      <OverlapSection
        id="about-final-section"
        scrollContainerRef={scrollContainerRef}
        zIndexClass="z-50"
        className="bg-[#F7F9F9] pt-8 sm:pt-12 pb-16 sm:pb-20 px-4 sm:px-8 md:px-12 lg:px-20 border-b border-gray-200"
      >
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="w-full min-w-0 max-w-6xl mx-auto"
        >
          {/* Header */}
          <div className="text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3E8FF] text-[#9810FA] text-xs font-bold uppercase tracking-wider mb-1.5">
              Parent Company
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#101828] tracking-tight">
              Powered by <span className="text-[#9810FA]">XyphX</span>
            </h2>
            <p className="mt-1 text-[#4A5565] text-xs sm:text-sm">
              Built with Vision. Driven by Innovation.
            </p>
          </div>

          {/* Big Featured Container */}
          <div className="mt-5 sm:mt-8 bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-7 lg:p-8 shadow-sm">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-10 items-center">
              {/* Left Column: XyphX Story */}
              <div className="flex flex-col items-start">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-black flex items-center justify-center p-2.5 shadow-md mb-4">
                  <img
                    src="/XyphXlogo.png"
                    alt="XyphX Logo"
                    className="w-11 h-11 sm:w-12 sm:h-12 object-contain"
                  />
                </div>

                <h3 className="text-lg sm:text-2xl font-bold text-[#101828] leading-tight">
                  Building Products That Move People Forward
                </h3>

                <p className="mt-2.5 text-xs sm:text-sm text-[#364153] leading-relaxed">
                  ShowMySkills is a product of <strong>XyphX</strong>, a technology company focused on building innovative digital products and engineering solutions that create meaningful impact.
                </p>

                <p className="mt-2 text-xs sm:text-sm text-[#364153] leading-relaxed">
                  Our mission is simple: make talent more visible and opportunities more accessible so people can move forward.
                </p>

                <a
                  href="https://xyphx.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#101828] hover:bg-black text-white font-semibold text-xs sm:text-sm transition-all shadow-md group active:scale-95"
                >
                  <span>Explore XyphX</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </a>
              </div>

              {/* Right Column: 2x2 Matrix & Values Card */}
              <div className="bg-[#F8FAFC] rounded-2xl p-4 sm:p-6 border border-gray-100 shadow-xs">
                <div className="grid grid-cols-2 gap-3">
                  {/* Tech Innovation */}
                  <div className="bg-[#FAF5FF] border border-purple-100 rounded-xl p-3.5 sm:p-4 text-center flex flex-col items-center justify-center">
                    <span className="text-lg sm:text-2xl font-bold text-[#9810FA]">
                      Tech
                    </span>
                    <span className="text-xs font-medium text-[#4A5565] mt-0.5">
                      Innovation
                    </span>
                  </div>

                  {/* Future Ready */}
                  <div className="bg-[#EFF6FF] border border-blue-100 rounded-xl p-3.5 sm:p-4 text-center flex flex-col items-center justify-center">
                    <span className="text-lg sm:text-2xl font-bold text-[#155DFC]">
                      Future
                    </span>
                    <span className="text-xs font-medium text-[#4A5565] mt-0.5">
                      Ready
                    </span>
                  </div>

                  {/* Smart Solutions */}
                  <div className="bg-[#F0FDF4] border border-emerald-100 rounded-xl p-3.5 sm:p-4 text-center flex flex-col items-center justify-center">
                    <span className="text-lg sm:text-2xl font-bold text-[#00A63E]">
                      Smart
                    </span>
                    <span className="text-xs font-medium text-[#4A5565] mt-0.5">
                      Solutions
                    </span>
                  </div>

                  {/* Bold Vision */}
                  <div className="bg-[#FFF7ED] border border-orange-100 rounded-xl p-3.5 sm:p-4 text-center flex flex-col items-center justify-center">
                    <span className="text-lg sm:text-2xl font-bold text-[#F54900]">
                      Bold
                    </span>
                    <span className="text-xs font-medium text-[#4A5565] mt-0.5">
                      Vision
                    </span>
                  </div>
                </div>

                {/* Tagline */}
                <div className="mt-4 pt-3.5 border-t border-gray-200 text-center flex flex-col items-center">
                  <p className="text-xs text-[#6A7282] font-semibold">
                    Building the future, one innovation at a time.
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="w-2 h-2 rounded-full bg-[#C27AFF]" />
                    <span className="w-2 h-2 rounded-full bg-[#51A2FF]" />
                    <span className="w-2 h-2 rounded-full bg-[#05DF72]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </OverlapSection>

      {/* ──── Footer (Overlapping) ──── */}
      <footer data-snap-section="true" className="relative z-[80] bg-white rounded-t-[28px] sm:rounded-t-[40px] -mt-6 border-t border-gray-100 shadow-[0_-10px_30px_rgba(15,23,42,0.06)] py-4 sm:py-5 px-4 sm:px-8 text-center mt-auto snap-end snap-always shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col items-center">
          <Link href="/" className="inline-block group mb-1.5">
            <img
              src="/logo.png"
              alt="ShowMySkills"
              className="w-6 h-6 object-contain transition-transform group-hover:scale-110"
            />
          </Link>

          <p className="text-xs text-[#4A5565]">
            © 2026 ShowMySkills. Built to empower talent and connect opportunities.
          </p>
          <p className="text-[11px] text-[#6A7282] mt-0.5">
            A product of{" "}
            <a
              href="https://xyphx.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#9810FA] hover:text-[#7E22CE] hover:underline font-semibold"
            >
              XyphX
            </a>
            .
          </p>
        </div>
      </footer>

      {/* ──── Mobile Contributor Pop-up Modal ──── */}
      <AnimatePresence>
        {selectedContributor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedContributor(null)}
            className="fixed inset-0 z-[120] bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-5 sm:hidden"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-[300px] bg-white rounded-3xl p-5 border border-gray-100 shadow-2xl flex flex-col items-center text-center"
            >
              <button
                type="button"
                onClick={() => setSelectedContributor(null)}
                aria-label="Close contributor card"
                className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="w-36 h-36 rounded-2xl overflow-hidden bg-[#E6F7F3] border border-[#4B9C93]/20 flex items-center justify-center mb-3.5 shadow-inner">
                {selectedContributor.image ? (
                  <img
                    src={selectedContributor.image}
                    alt={selectedContributor.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <User className="w-12 h-12 text-[#4B9C93]/60" strokeWidth={1.5} />
                )}
              </div>

              <h3 className="text-lg font-bold text-[#101828] uppercase">{selectedContributor.name}</h3>
              <p className="text-xs text-gray-500 mt-0.5">@{selectedContributor.username}</p>

              <div className="mt-4 flex items-center justify-center gap-3">
                {selectedContributor.linkedin && (
                  <a
                    href={selectedContributor.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-11 h-11 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 text-[#0D9488] flex items-center justify-center shadow-xs hover:scale-105 transition-transform"
                    title={`${selectedContributor.name} on LinkedIn`}
                    aria-label={`${selectedContributor.name} on LinkedIn`}
                  >
                    <Linkedin className="w-5 h-5" />
                  </a>
                )}
                <Link
                  href={selectedContributor.portfolioPath}
                  onClick={() => setSelectedContributor(null)}
                  className="w-11 h-11 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] flex items-center justify-center overflow-hidden p-1 shadow-xs hover:scale-105 transition-transform"
                  title={`${selectedContributor.name} on ShowMySkills`}
                  aria-label={`${selectedContributor.name} on ShowMySkills`}
                >
                  <img src="/logo.png" alt="ShowMySkills" className="w-full h-full object-contain scale-125" />
                </Link>
                {selectedContributor.github && (
                  <a
                    href={selectedContributor.github}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-11 h-11 rounded-full bg-[#E6F7F3] border border-[#4B9C93]/30 text-[#0D9488] flex items-center justify-center shadow-xs hover:scale-105 transition-transform"
                    title={`${selectedContributor.name} on GitHub`}
                    aria-label={`${selectedContributor.name} on GitHub`}
                  >
                    <Github className="w-5 h-5" />
                  </a>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
