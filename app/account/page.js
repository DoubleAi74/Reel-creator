import { isAccountsEnabled } from "../../lib/accounts/config";
import { AccountSettings } from "../../components/account-settings";
export default function AccountPage() {
  return isAccountsEnabled() ? <AccountSettings /> : <main className="p-6">Account sign-in is not enabled yet.</main>;
}
