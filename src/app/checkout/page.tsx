import { redirect } from "next/navigation";

export default function CheckoutRedirectPage({
  searchParams,
}: {
  searchParams?: { plan?: string; cycle?: string };
}) {
  const plan = searchParams?.plan || "professional";
  const cycle = searchParams?.cycle || "monthly";
  redirect(`/pricing?plan=${encodeURIComponent(plan)}&cycle=${encodeURIComponent(cycle)}`);
}
