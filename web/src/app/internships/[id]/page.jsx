import InternshipDetailClient from "./InternshipDetailClient";
import { getInternshipStaticParams } from "@/lib/internshipDeck";

export async function generateStaticParams() {
  return await getInternshipStaticParams();
}

export default async function InternshipDetailPage({ params }) {
  const resolvedParams = params && typeof params.then === "function" ? await params : params;
  return <InternshipDetailClient id={resolvedParams?.id} />;
}
