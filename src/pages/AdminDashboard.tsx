// Minimal Admin Dashboard - working version
import { useEffect, useState } from "react";
import { apiGet } from "../lib/api";

export function AdminDashboard() {
  const [users, setUsers] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const u: any = await apiGet("/admin/overview");
        setUsers(u.data.users || []);
        setApplications(u.data.applications || []);
      } catch (e: any) {
        setError("Failed to load: " + (e.message || "unknown"));
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return <div className="min-h-screen p-8 bg-gray-50">Loading...</div>;
  }

  if (error) {
    return (
      <div className="min-h-screen p-8 bg-gray-50">
        <h1 className="text-2xl font-bold mb-4">Admin Dashboard</h1>
        <p className="text-red-600">Error: {error}</p>
        <button onClick={() => setError(null)} className="mt-4 px-4 py-2 bg-blue-600 text-white rounded">Retry</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded bg-primary flex items-center justify-center">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h1v4h-1m0 0h1v4h-1M13 5h1v4h1v-4zm-3 0h1v4H9v-4zm3 0h1v4h-1V5zm3 0h1v4h-1V5zm3 0h1v4h-1V5zm-1 4h1v3h-1a2 2 0 01-2-2V7a2 2 0 012-2h1v3zm-1-4h1v3h-1a2 2 0 01-2-2V7a2 2 0 012-2h1v3zm-5 9l2-7h9l2 7H5m0 0h3a2 2 0 110 4h-3a2 2 0 110-4zm5.658-2.356a3 3 0 114.244 4.243L19.753 9.8 12 16.408l-5.657-.9a3 3 0 01-4.243-4.244z" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-medium">OpenApply Admin</h2>
                <p className="text-sm text-gray-500">v1.0.0</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <span className="text-sm text-gray-500">Live</span>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto p-6">
        <section className="mt-6 p-4 bg-white rounded-lg shadow-sm">
          <h1 className="text-3xl font-bold mb-4">Administration Console</h1>
          <p className="text-gray-600 mb-6">OpenApply Administration Panel</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-2xl font-bold text-primary">{users.length}</p>
              <p className="text-sm text-gray-500">Users</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-primary">{applications.length}</p>
              <p className="text-sm text-gray-500">Applications</p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
