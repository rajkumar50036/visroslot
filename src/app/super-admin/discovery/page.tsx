"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface AdminDiscoveryBusiness {
  id: string;
  name: string;
  slug: string;
  category: string;
  address: string;
  coordinatesVerified: boolean;
  discoveryEnabled: boolean;
  isActive: boolean;
  publicProfileStatus: string;
  averageRating: number | null;
  totalReviews: number;
  serviceCount: number;
  eligible: boolean;
  exclusionReasons: string[];
}

export default function SuperAdminDiscoveryPage() {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [businesses, setBusinesses] = useState<AdminDiscoveryBusiness[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "visible" | "hidden" | "location_issues">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/super-admin/discovery", { cache: "no-store" });
      if (!res.ok) {
        setError("Super Admin access required.");
        setLoading(false);
        return;
      }
      const data = await res.json();
      setStats(data.stats || null);
      setBusinesses(Array.isArray(data.businesses) ? data.businesses : []);
    } catch {
      setError("Failed to load discovery management data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const runAction = async (businessId: string, action: string) => {
    const reason = window.prompt(`Enter reason for ${action}:`, "Admin review") || "Admin review";
    const res = await fetch("/api/super-admin/discovery", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId, action, reason }),
    });
    if (res.ok) loadData();
  };

  const filtered = businesses.filter((b) => {
    if (filter === "visible" && !b.eligible) return false;
    if (filter === "hidden" && b.eligible) return false;
    if (filter === "location_issues" && b.coordinatesVerified && b.address.length >= 2) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        b.name.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#1A2A22] p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#046A38]">Admin Panel</p>
            <h1 className="text-2xl font-bold">Store Discovery Management</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/super-admin/businesses" className="px-3 py-2 text-xs font-semibold rounded-lg border bg-white">
              Businesses
            </Link>
            <Link href="/super-admin/reviews" className="px-3 py-2 text-xs font-semibold rounded-lg border bg-white">
              Review Moderation
            </Link>
            <Link href="/super-admin/audit" className="px-3 py-2 text-xs font-semibold rounded-lg border bg-white">
              Audit Logs
            </Link>
          </div>
        </div>

        {error && <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              ["Total Registered", stats.totalRegistered],
              ["Visible", stats.eligibleVisible],
              ["Hidden / Excluded", stats.hiddenOrExcluded],
              ["Pending Profiles", stats.pendingProfiles],
              ["Suspended", stats.suspendedBusinesses],
              ["Location Issues", stats.missingOrUnverifiedLocation],
              ["VISRO Reviews", stats.totalGenuineReviews],
            ].map(([label, val]) => (
              <div key={String(label)} className="p-3 rounded-xl bg-white border border-[#E2ECE6]">
                <p className="text-[11px] text-[#5B6B62] font-medium">{label}</p>
                <p className="text-xl font-bold mt-1">{val ?? 0}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search business, slug, category, or address..."
            className="flex-1 min-w-[240px] px-3 py-2 text-sm rounded-lg border border-[#D8E2DC] bg-white"
          />
          {(["all", "visible", "hidden", "location_issues"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-2 text-xs font-semibold rounded-lg border ${
                filter === f ? "bg-[#046A38] text-white border-[#046A38]" : "bg-white text-[#1A2A22]"
              }`}
            >
              {f.replace("_", " ").toUpperCase()}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-[#E2ECE6] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F4F7F5] border-b border-[#E2ECE6]">
              <tr>
                <th className="p-3">Business</th>
                <th className="p-3">Category</th>
                <th className="p-3">Location</th>
                <th className="p-3">Discovery</th>
                <th className="p-3">Reviews</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#5B6B62]">Loading...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-[#5B6B62]">No matching businesses.</td>
                </tr>
              ) : (
                filtered.map((b) => (
                  <tr key={b.id} className="border-b border-[#F0F4F1]">
                    <td className="p-3">
                      <div className="font-semibold">{b.name}</div>
                      <div className="text-[11px] text-[#5B6B62]">/book/{b.slug}</div>
                    </td>
                    <td className="p-3">{b.category} ({b.serviceCount} svcs)</td>
                    <td className="p-3 max-w-xs">
                      <div className="truncate">{b.address || "Missing address"}</div>
                      <div className="text-[11px] text-[#5B6B62]">
                        {b.coordinatesVerified ? "Coords verified" : "Coords unverified"}
                      </div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${b.eligible ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                        {b.eligible ? "Visible" : "Hidden"}
                      </span>
                      {b.exclusionReasons.length > 0 && (
                        <div className="text-[11px] text-[#5B6B62] mt-1">{b.exclusionReasons.join(", ")}</div>
                      )}
                    </td>
                    <td className="p-3">
                      {b.averageRating ? `${b.averageRating}/5 (${b.totalReviews})` : `No reviews (${b.totalReviews})`}
                    </td>
                    <td className="p-3 space-x-1.5 whitespace-nowrap">
                      {b.discoveryEnabled ? (
                        <button onClick={() => runAction(b.id, "hide_discovery")} className="px-2 py-1 rounded border text-[11px]">
                          Hide
                        </button>
                      ) : (
                        <button onClick={() => runAction(b.id, "show_discovery")} className="px-2 py-1 rounded border text-[11px] text-[#046A38]">
                          Show
                        </button>
                      )}
                      {b.isActive ? (
                        <button onClick={() => runAction(b.id, "suspend")} className="px-2 py-1 rounded border text-[11px] text-red-600">
                          Suspend
                        </button>
                      ) : (
                        <button onClick={() => runAction(b.id, "restore")} className="px-2 py-1 rounded border text-[11px] text-[#046A38]">
                          Restore
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
