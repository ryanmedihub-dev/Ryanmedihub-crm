"use client";

import { useState, useEffect } from "react";
import { Crown, Plus, Search, Shield, Trash2, Edit3, X, Eye, EyeOff } from "lucide-react";
import { confirmAction } from "@/components/ui/confirm";
import SuperAdminSidebar from "@/components/Sidebars/SuperAdminSidebar";
import SmartSelect from "@/components/ui/SmartSelect";
import { ENTITIES, defaultEntityFor, isMultiEntityRole, isMultiEntityUser } from "@/lib/entities";

// Books shown for a user (rows saved before User.entity existed fall back to the derived value).
const booksLabel = (u) => (isMultiEntityUser(u) ? "All books" : ENTITIES[u.entity || defaultEntityFor(u)]?.label || "—");

const ALL_ROLES = ["super-admin", "admin", "sales", "reception", "collab", "surgery", "counsellor", "stock", "hr", "hr-admin"];
const BRANCHES = ["Delhi", "Mumbai", "Hyderabad", "Noida", "Gurgaon", "Collab", "All"];

const ROLE_COLOR = {
  "super-admin": "bg-gray-100 text-gray-700 border-gray-200",
  admin: "bg-gray-100 text-gray-700 border-gray-200",
  sales: "bg-gray-100 text-gray-700 border-gray-200",
  reception: "bg-gray-100 text-gray-700 border-gray-200",
  collab: "bg-gray-100 text-gray-700 border-gray-200",
  surgery: "bg-gray-100 text-gray-700 border-gray-200",
  counsellor: "bg-gray-100 text-gray-700 border-gray-200",
  stock: "bg-gray-100 text-gray-700 border-gray-200",
  hr: "bg-gray-100 text-gray-700 border-gray-200",
  "hr-admin": "bg-gray-100 text-gray-700 border-gray-200",
};

function UserModal({ user, onClose, onSuccess }) {
  const isEdit = !!user;
  const [form, setForm] = useState({
    name:     user?.name     || "",
    email:    user?.email    || "",
    role:     user?.role     || "reception",
    branch:   user?.branch   || "All",
    entity:   user?.entity   || defaultEntityFor({ role: user?.role || "reception", branch: user?.branch || "All" }),
    password: "",
  });
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;
    // Books default follows the branch: Mumbai → La Dolce, otherwise Ryan Medihub.
    setForm((p) => ({ ...p, [name]: value, ...(name === "branch" ? { entity: value === "Mumbai" ? "LADOLCE" : "RYAN" } : {}) }));
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      // super-admin / owner always see all books — the model forces it, so no entity is sent.
      const payload = isMultiEntityRole(form.role) ? { ...form, entity: undefined } : form;
      const body = isEdit
        ? { userId: user._id, ...payload }
        : payload;
      const url = isEdit
        ? "/api/admin/users/update-user"
        : "/api/admin/users/create-user";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        onSuccess(data.message);
        onClose();
      } else {
        setError(data.message || "An error occurred");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 overlay-in bg-gray-950/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">{isEdit ? "Edit User" : "Create New User"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
            <input
              name="name" value={form.name} onChange={handleChange} required
              placeholder="Full name"
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email *</label>
            <input
              name="email" type="email" value={form.email} onChange={handleChange} required
              placeholder="user@example.com"
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Role *</label>
              <SmartSelect
                name="role" value={form.role} onChange={handleChange} required
                className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </SmartSelect>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Branch</label>
              <SmartSelect
                name="branch" value={form.branch} onChange={handleChange}
                className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              >
                {BRANCHES.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </SmartSelect>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Books</label>
            {isMultiEntityRole(form.role) ? (
              <p className="h-9 flex items-center text-sm text-gray-500">All books</p>
            ) : (
              <SmartSelect name="entity" value={form.entity} onChange={handleChange} className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full">
                <option value="RYAN" disabled={form.branch === "Mumbai"}>Ryan Medihub</option>
                <option value="LADOLCE" disabled={!["Mumbai", "All"].includes(form.branch)}>La Dolce</option>
              </SmartSelect>
            )}
            <p className="mt-1 text-xs text-gray-500">Which company&apos;s finance this user sees. A change takes effect within 5 minutes — no re-login needed.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Password {isEdit ? "(leave blank to keep current)" : "*"}
            </label>
            <div className="relative">
              <input
                name="password" type={showPwd ? "text" : "password"}
                value={form.password} onChange={handleChange}
                required={!isEdit}
                placeholder={isEdit ? "••••••••" : "Min. 6 characters"}
                className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              />
              <button
                type="button" onClick={() => setShowPwd((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button" onClick={onClose}
              className="flex-1 border border-gray-200 text-gray-700 rounded-lg py-2 text-sm font-medium hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit" disabled={loading}
              className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg py-2 text-sm font-medium transition-colors disabled:opacity-60"
            >
              {loading ? "Saving…" : isEdit ? "Save Changes" : "Create User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SuperAdminManageUsers() {
  const [users, setUsers] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [branchFilter, setBranchFilter] = useState("all");
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState({ type: "", text: "" });

  const showToast = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: "", text: "" }), 5000);
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch("/api/admin/users");
      const data = await res.json();
      if (data.success) {
        setUsers(data.users);
        setFiltered(data.users);
      }
    } catch {  } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchUsers(); }, []);

  useEffect(() => {
    let result = users;
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
    }
    if (roleFilter !== "all") result = result.filter((u) => u.role === roleFilter);
    if (branchFilter !== "all") result = result.filter((u) => u.branch === branchFilter);
    setFiltered(result);
  }, [search, roleFilter, branchFilter, users]);

  const handleDelete = async (user) => {
    if (!await confirmAction(`Delete ${user.name}? This cannot be undone.`)) return;
    try {
      const res = await fetch("/api/admin/users/delete-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user._id }),
      });
      const data = await res.json();
      if (data.success) {
        showToast("success", data.message);
        fetchUsers();
      } else {
        showToast("error", data.message);
      }
    } catch {
      showToast("error", "Failed to delete user");
    }
  };

  const roleCount = (role) => users.filter((u) => u.role === role).length;

  if (loading) {
    return (
      <section className="flex min-h-screen">
        <SuperAdminSidebar />
        <main className="flex-1 min-w-0 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-6 w-6 border-2 border-gray-200 border-t-gray-600 mx-auto" />
            <p className="mt-4 text-gray-500 text-sm">Loading users…</p>
          </div>
        </main>
      </section>
    );
  }

  return (
    <section className="flex min-h-screen bg-gray-50">
      <SuperAdminSidebar />
      <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 space-y-6 min-w-0">

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-gray-900">Manage Users</h1>
              <p className="mt-1 text-sm text-gray-500">Full control over all user accounts</p>
            </div>
          </div>
          <button
            onClick={() => setModal({ mode: "create" })}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium shadow transition-colors"
          >
            <Plus className="w-4 h-4" />
            New User
          </button>
        </div>

        {toast.text && (
          <div className={`px-4 py-3 rounded-xl text-sm font-medium ${
            toast.type === "success"
              ? "bg-green-50 border border-green-200 text-green-700"
              : "bg-red-50 border border-red-200 text-red-700"
          }`}>
            {toast.text}
          </div>
        )}

        <div role="group" aria-label="Filter by role" className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden">
          {ALL_ROLES.map((role) => {
            const on = roleFilter === role;
            return (
              <button
                key={role}
                type="button"
                aria-pressed={on}
                onClick={() => setRoleFilter(on ? "all" : role)}
                className={`px-4 py-2 text-left transition-colors duration-150 ${on ? "bg-indigo-50" : "bg-white hover:bg-gray-50"}`}
              >
                <span className={`block text-xs capitalize ${on ? "text-indigo-800 font-medium" : "text-gray-500"}`}>{role.replace("-", " ")}</span>
                <span className="block mt-1 text-lg font-semibold tracking-tight tabular-nums text-gray-900">{roleCount(role)}</span>
              </button>
            );
          })}
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or email…"
                className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-3 focus:ring-indigo-500/15"
              />
            </div>
            <SmartSelect
              value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-3 focus:ring-indigo-500/15"
            >
              <option value="all">All Roles</option>
              {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </SmartSelect>
            <SmartSelect
              value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-3 focus:ring-indigo-500/15"
            >
              <option value="all">All Branches</option>
              {BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
            </SmartSelect>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-100">
              <thead className="bg-gray-50">
                <tr>
                  {["User", "Role", "Branch", "Books", "Last Login", "Created", "Actions"].map((h) => (
                    <th key={h} className="px-5 py-3 text-left text-xs font-medium text-gray-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-gray-400 text-sm">
                      No users found
                    </td>
                  </tr>
                ) : (
                  filtered.map((u) => (
                    <tr key={u._id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 text-[11px] font-semibold shrink-0">
                            {u.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-gray-900">{u.name}</p>
                            <p className="text-xs text-gray-400">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${ROLE_COLOR[u.role] || "bg-gray-100 text-gray-700 border-gray-200"}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-sm text-gray-600">{u.branch || "—"}</td>
                      <td className="px-5 py-3 text-sm text-gray-600">{booksLabel(u)}</td>
                      <td className="px-5 py-3 text-sm text-gray-500">
                        {u.lastLogin ? new Date(u.lastLogin).toLocaleDateString("en-IN") : "Never"}
                      </td>
                      <td className="px-5 py-3 text-sm text-gray-500">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : "—"}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setModal({ mode: "edit", user: u })}
                            className="grid place-items-center w-8 h-8 rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-900 transition-colors duration-150"
                            title="Edit"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(u)}
                            className="grid place-items-center w-8 h-8 rounded-md text-gray-400 hover:bg-rose-50 hover:text-rose-600 transition-colors duration-150"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-3 border-t border-gray-100 text-xs text-gray-400">
            Showing {filtered.length} of {users.length} users
          </div>
        </div>
      </main>

      {modal && (
        <UserModal
          user={modal.mode === "edit" ? modal.user : null}
          onClose={() => setModal(null)}
          onSuccess={(msg) => {
            showToast("success", msg);
            fetchUsers();
          }}
        />
      )}
    </section>
  );
}
