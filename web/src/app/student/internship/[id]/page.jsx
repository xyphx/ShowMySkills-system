import InternshipDetailClient from "@/app/internships/[id]/InternshipDetailClient";
import { getInternshipStaticParams } from "@/lib/internshipDeck";

export async function generateStaticParams() {
  return await getInternshipStaticParams();
}

export default async function StudentInternshipDetailRoute({ params }) {
  const resolvedParams = params && typeof params.then === "function" ? await params : params;
  return <InternshipDetailClient id={resolvedParams?.id} />;
}
