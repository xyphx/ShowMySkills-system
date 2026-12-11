"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import DashboardHeader from "@/components/DashboardHeader";
import DashboardSidebar from "@/components/DashboardSidebar";
import AboutCard from "@/features/profile/AboutCard";
import SkillsCard from "@/features/profile/SkillsCard";
import ProjectsCard from "@/features/profile/ProjectsCard";
import { formatProfileData } from "@/features/profile/profileUtils.mjs";
import { peopleService } from "@/services/apiClient";

function PublicPortfolio() {
  const id = useSearchParams().get("id");
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    peopleService.getById(encodeURIComponent(id)).then((profile) => {
      if (active) setResult({ id, profile: formatProfileData(profile) });
    });
    return () => { active = false; };
  }, [id]);

  const profile = id && result?.id === id ? result.profile : null;

  return (
    <div className="min-h-screen bg-[#F7F9F9]">
      <DashboardSidebar />
      <main className="md:ml-[220px]">
        <DashboardHeader title="Portfolio" subtitle={null} />
        <div className="mx-auto max-w-[900px] space-y-5 p-6">
          {profile ? (
            <>
              <section className="bg-white rounded-2xl border border-gray-100 p-6">
                {profile.profileIcon && <img src={profile.profileIcon} alt="" className="w-16 h-16 rounded-xl object-cover mb-3" />}
                <h2 className="text-xl font-bold text-gray-900">{profile.name}</h2>
                <p className="text-sm text-gray-600">{profile.headline}</p>
                {profile.college && <p className="text-xs text-gray-500 mt-1">{profile.college}</p>}
              </section>
              <AboutCard text={profile.aboutText} />
              <SkillsCard skills={profile.skillsList} />
              <ProjectsCard projects={profile.projectsList} />
            </>
          ) : <p role="status">{id && result?.id !== id ? "Loading portfolio…" : "This public portfolio is unavailable."}</p>}
        </div>
      </main>
    </div>
  );
}

export default function PublicPortfolioPage() {
  return <Suspense fallback={null}><PublicPortfolio /></Suspense>;
}
