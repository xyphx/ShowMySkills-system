"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import InternshipDetailClient from "../[id]/InternshipDetailClient";

function PostingDetails() {
  const params = useSearchParams();
  return <InternshipDetailClient key={params.get("id")} id={params.get("id")} initialApply={params.get("apply") === "1"} />;
}

export default function PostingDetailsPage() {
  return (
    <Suspense fallback={null}>
      <PostingDetails />
    </Suspense>
  );
}
