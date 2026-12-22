"use client";
import { ActivityList } from "@/components/ActivityList";
import { NeedsAccount } from "@/components/SignIn";
import { Card, PageTitle } from "@/components/ui";

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="History">Your latest top-ups and bill splits, each with a public receipt.</PageTitle>
      <NeedsAccount why="Sign in to see your history"><Card><ActivityList limit={8} /></Card></NeedsAccount>
    </div>
  );
}
