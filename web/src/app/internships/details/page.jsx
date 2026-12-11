"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import InternshipDetailClient from "../[id]/InternshipDetailClient";

function PostingDetails() {
  const params = useSearchParams();
  return <InternshipDetailClient id={params.get("id")} />;
}

export default function PostingDetailsPage() {
  return (
    <Suspense fallback={null}>
      <PostingDetails />
    </Suspense>
  );
}
