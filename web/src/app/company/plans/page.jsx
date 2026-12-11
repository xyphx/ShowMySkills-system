import PlanComparison from "@/components/PlanComparison";

export const metadata = {
  title: "Company Recruitment Plans | ShowMySkills",
  description: "Compare ShowMySkills Free, Plus, and Pro recruitment plans for companies and hiring teams.",
};

export default function CompanyPlansPage() {
  return <PlanComparison role="company" />;
}
