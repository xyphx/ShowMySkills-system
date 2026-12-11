"use client";

import PeoplePage from "@/app/student/people/page";

/**
 * Company Candidate Discovery Route — Search and evaluate students by verified competencies.
 * Automatically utilizes Company mode for Sidebar & Header.
 */
export default function CompanyPeopleRoute() {
  return (
    <PeoplePage
      chatPath="/company/chats"
      title="Candidate Discovery"
      subtitle="Discover and connect with verified student engineers"
    />
  );
}
