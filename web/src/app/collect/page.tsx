"use client";
import { CollectForm } from "@/components/CollectForm";
import { NeedsAccount } from "@/components/SignIn";
import { PageTitle } from "@/components/ui";

export default function Page() {
  return (
    <div className="flex flex-col gap-5">
      <PageTitle title="Collect money together">One link for school fees, a wedding or a funeral. People give in shillings, and everyone sees the total.</PageTitle>
      <NeedsAccount why="Sign in to start a collection"><CollectForm /></NeedsAccount>
    </div>
  );
}
