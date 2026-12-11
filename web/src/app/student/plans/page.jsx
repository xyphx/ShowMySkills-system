import PlanComparison from "@/components/PlanComparison";

export const metadata = {
  title: "Student Membership Plans | ShowMySkills",
  description: "Compare ShowMySkills Free, Plus, and Pro plans for students and campus talent.",
};

export default function StudentPlansPage() {
  return <PlanComparison role="student" />;
}
