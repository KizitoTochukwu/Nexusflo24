import { Link } from "@/lib/router-compat";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdsEmptyState } from "@/components/ads/AdsPrimitives";

export default function AdsSettings() {
  return (
    <div className="space-y-4 pb-10">
      <h1 className="text-xl font-semibold tracking-tight">Ad settings</h1>
      <AdsEmptyState
        icon={Settings2}
        title="Account settings live with each connection"
        description="Choose the CRM pipeline, owner and sync options for each ad account on the Connected Accounts page."
        action={<Button asChild><Link to="../accounts">Go to Connected Accounts</Link></Button>}
      />
    </div>
  );
}
