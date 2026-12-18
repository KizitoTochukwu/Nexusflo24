import { Link } from "@/lib/router-compat";
import { Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdsEmptyState } from "@/components/ads/AdsPrimitives";

export default function AdsAutomations() {
  return (
    <div className="space-y-4 pb-10">
      <h1 className="text-xl font-semibold tracking-tight">Ad lead automations</h1>
      <AdsEmptyState
        icon={Workflow}
        title="Follow up ad leads automatically"
        description="Ad leads arrive in your CRM like any other lead. Build a follow-up in Automations using the “New lead created” trigger with source Facebook Ad or an ad tag."
        action={<Button asChild><Link to="../../automations">Open Automations</Link></Button>}
      />
    </div>
  );
}
