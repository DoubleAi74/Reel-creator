import { isAccountsEnabled } from "../../../lib/accounts/config";
import { SignInPanel } from "../../../components/sign-in-panel";
export default async function SignInPage({ searchParams }) {
  const params = await searchParams;
  return <main className="flex justify-center p-6">{isAccountsEnabled() ? <SignInPanel error={Boolean(params?.error)} /> : <p>Account sign-in is not enabled yet.</p>}</main>;
}
