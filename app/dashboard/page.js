import DashboardView from "../../components/DashboardView";
import { isAccountsEnabled } from "../../lib/accounts/config";

export const dynamic = "force-dynamic";

export default function DashboardPage() {
  return <DashboardView accountsEnabled={isAccountsEnabled()} />;
}
