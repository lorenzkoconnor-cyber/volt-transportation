"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Shield, Plus, Mail, Phone, CheckCircle2, XCircle,
  Crown, X, Loader2, UserPlus, Eye, EyeOff, KeyRound, Pencil, Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { createClient } from "@/lib/supabase/client";
import { useDashboardRole } from "@/lib/useDashboardRole";
import { canManageEmployee } from "@/lib/permissions";

const ROLE_STYLES: Record<string, { label: string; class: string; icon: React.ComponentType<{ className?: string }> }> = {
  owner:        { label: "Owner",        class: "bg-[#FCC300]/20 text-[#FCC300] border border-[#FCC300]/30", icon: Crown },
  manager:      { label: "Manager",      class: "bg-blue-500/15 text-blue-400",   icon: Shield },
  office_staff: { label: "Office Staff", class: "bg-cyan-500/15 text-cyan-400",   icon: Shield },
  driver:       { label: "Driver",       class: "bg-green-500/15 text-green-400", icon: Shield },
};

type Employee = {
  id: string;
  user_id: string;
  role: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
};

function EmployeesContent() {
  const { isOwner, employee: me } = useAuth();
  const params = useSearchParams();
  const isPreview = params.get("preview") === "true";
  const role = useDashboardRole();
  const isManager = role === "manager";
  // Owners manage everyone. Managers add, edit, reset passwords, (de)activate and
  // delete office staff & drivers, and edit their own details. Roles: owners only.
  const canManage = (emp: Employee) => canManageEmployee(role, emp.role);
  const canEdit = (emp: Employee) => canManage(emp) || (isManager && emp.id === me?.id);
  const canDelete = (emp: Employee) =>
    !emp.is_active && emp.role !== "owner" && emp.id !== me?.id &&
    canManage(emp);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showModal, setShowModal] = useState(false);

  // Add employee form state
  const [inviteEmail, setInviteEmail]         = useState("");
  const [inviteFirst, setInviteFirst]         = useState("");
  const [inviteLast, setInviteLast]           = useState("");
  const [invitePhone, setInvitePhone]         = useState("");
  const [inviteRole, setInviteRole]           = useState("driver");
  const [invitePassword, setInvitePassword]   = useState("");
  const [showPassword, setShowPassword]       = useState(false);
  const [inviteLoading, setInviteLoading]     = useState(false);
  const [inviteError, setInviteError]         = useState("");
  const [inviteSuccess, setInviteSuccess]     = useState("");

  // Reset password modal state
  const [resetTarget, setResetTarget]         = useState<Employee | null>(null);
  const [resetPassword, setResetPassword]     = useState("");
  const [showResetPw, setShowResetPw]         = useState(false);
  const [resetLoading, setResetLoading]       = useState(false);
  const [resetError, setResetError]           = useState("");
  const [resetSuccess, setResetSuccess]       = useState("");

  // Edit details modal
  const [editTarget, setEditTarget]   = useState<Employee | null>(null);
  const [editForm, setEditForm]       = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError]     = useState("");

  // Delete confirmation
  const [deleteTarget, setDeleteTarget]   = useState<Employee | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError]     = useState("");

  const supabase = createClient();

  // Load employees from Supabase
  useEffect(() => {
    if (!isPreview && !isOwner && !isManager) return;
    fetchEmployees();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, isManager, isPreview]);

  const fetchEmployees = async () => {
    setLoading(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from("employees")
      .select("*")
      .order("created_at", { ascending: true });

    if (!error && data) setEmployees(data);
    setLoading(false);
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteLoading(true);
    setInviteError("");
    setInviteSuccess("");

    const res = await fetch("/api/employees/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: inviteEmail,
        firstName: inviteFirst,
        lastName: inviteLast,
        phone: invitePhone,
        role: inviteRole,
        password: invitePassword,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setInviteError(data.error ?? "Failed to create account");
    } else {
      setInviteSuccess(data.linkedExisting
        ? `${inviteFirst} ${inviteLast} already had a Volt account (from booking a ride), so we gave that account ${inviteRole} access and set the password you entered. They sign in at /emp-login.`
        : `Account created for ${inviteFirst} ${inviteLast}. They can sign in at /emp-login right away.`);
      setInviteEmail(""); setInviteFirst(""); setInviteLast("");
      setInvitePhone(""); setInviteRole("driver"); setInvitePassword("");
      fetchEmployees();
    }
    setInviteLoading(false);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetLoading(true);
    setResetError("");
    setResetSuccess("");

    const res = await fetch("/api/employees/invite", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: resetTarget.id, newPassword: resetPassword }),
    });

    const data = await res.json();
    if (!res.ok) {
      setResetError(data.error ?? "Failed to reset password");
    } else {
      setResetSuccess(`Password updated for ${resetTarget.first_name}.`);
      setResetPassword("");
    }
    setResetLoading(false);
  };

  const openEdit = (emp: Employee) => {
    setEditTarget(emp);
    setEditForm({ firstName: emp.first_name, lastName: emp.last_name, email: emp.email, phone: emp.phone ?? "" });
    setEditError("");
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditLoading(true);
    setEditError("");
    const res = await fetch("/api/employees/invite", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: editTarget.id, ...editForm }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setEditError(data.error ?? "Failed to save changes");
    else { setEditTarget(null); fetchEmployees(); }
    setEditLoading(false);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    setDeleteError("");
    const res = await fetch("/api/employees/invite", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: deleteTarget.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setDeleteError(data.error ?? "Failed to delete employee");
    else { setDeleteTarget(null); fetchEmployees(); }
    setDeleteLoading(false);
  };

  const toggleActive = async (emp: Employee) => {
    const res = await fetch("/api/employees/invite", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: emp.id, isActive: !emp.is_active }),
    });
    if (res.ok) fetchEmployees();
  };

  const changeRole = async (emp: Employee, newRole: string) => {
    const res = await fetch("/api/employees/invite", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId: emp.id, role: newRole }),
    });
    if (res.ok) fetchEmployees();
  };

  if (!isOwner && !isManager && !isPreview) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
        <Shield className="w-12 h-12 text-[#A1A1AA]" />
        <p className="text-white font-semibold">Owner or Manager Access Required</p>
        <p className="text-[#A1A1AA] text-sm">Only owners and managers can manage employee accounts.</p>
      </div>
    );
  }

  const activeCount = employees.filter((e) => e.is_active).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Employees</h1>
          <p className="text-[#A1A1AA] text-sm mt-0.5">
            {activeCount} active · {employees.length} total
          </p>
        </div>
        {(isOwner || isManager || isPreview) && (
          <Button
            onClick={() => { setShowModal(true); setInviteSuccess(""); setInviteError(""); }}
            className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Add Employee
          </Button>
        )}
      </div>

      {/* Role breakdown */}
      <div className="grid grid-cols-4 gap-3">
        {Object.entries(ROLE_STYLES).map(([role, info]) => {
          const Icon = info.icon;
          const count = employees.filter((e) => e.role === role && e.is_active).length;
          return (
            <div key={role} className={`glass rounded-xl p-4 ${count === 0 ? "opacity-40" : ""}`}>
              <div className="flex items-center gap-2 mb-1">
                <Icon className="w-3.5 h-3.5 text-[#FCC300]" />
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${info.class}`}>
                  {info.label}
                </span>
              </div>
              <div className="text-white font-bold text-2xl mt-1">{count}</div>
            </div>
          );
        })}
      </div>

      {/* Employee table */}
      <div className="glass rounded-2xl overflow-hidden">
        {/* Scrolls sideways on phones instead of squeezing the columns */}
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-12 gap-4 px-5 py-3 border-b border-white/8 text-[#A1A1AA] text-xs font-medium uppercase tracking-wider">
              <div className="col-span-3">Name</div>
              <div className="col-span-3">Contact</div>
              <div className="col-span-2">Role</div>
              <div className="col-span-2 text-center">Status</div>
              <div className="col-span-2 text-right">Actions</div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16 sticky left-0 max-w-[calc(100vw-2rem)] lg:max-w-none">
                <Loader2 className="w-6 h-6 text-[#FCC300] animate-spin" />
              </div>
            ) : employees.length === 0 ? (
              <div className="flex flex-col items-center py-16 gap-3 sticky left-0 max-w-[calc(100vw-2rem)] lg:max-w-none">
                <Shield className="w-8 h-8 text-[#A1A1AA]" />
                <p className="text-[#A1A1AA] text-sm">No employees yet — invite your first team member above.</p>
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {employees.map((emp) => {
                  const roleInfo = ROLE_STYLES[emp.role] ?? ROLE_STYLES.driver;
                  const RoleIcon = roleInfo.icon;
                  return (
                    <div key={emp.id} className="grid grid-cols-12 gap-4 px-5 py-4 hover:bg-white/3 transition-colors items-center">
                      <div className="col-span-3 flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#FCC300]/20 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                          {emp.first_name[0]}{emp.last_name[0]}
                        </div>
                        <span className="text-white font-medium text-sm truncate">
                          {emp.first_name} {emp.last_name}
                        </span>
                      </div>
                      <div className="col-span-3 min-w-0">
                        <div className="flex items-center gap-1 text-[#A1A1AA] text-xs mb-0.5 truncate">
                          <Mail className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate">{emp.email}</span>
                        </div>
                        {emp.phone && (
                          <div className="flex items-center gap-1 text-[#A1A1AA] text-xs">
                            <Phone className="w-3 h-3" />{emp.phone}
                          </div>
                        )}
                      </div>
                      <div className="col-span-2">
                        {emp.role === "owner" || !(isOwner || isPreview) ? (
                          <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium w-fit ${roleInfo.class}`}>
                            <RoleIcon className="w-3 h-3" />{roleInfo.label}
                          </span>
                        ) : (
                          <select
                            value={emp.role}
                            onChange={(e) => changeRole(emp, e.target.value)}
                            className="bg-[#171717] border border-white/10 text-white text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-[#FCC300]"
                          >
                            <option value="manager">Manager</option>
                            <option value="office_staff">Office Staff</option>
                            <option value="driver">Driver</option>
                          </select>
                        )}
                      </div>
                      <div className="col-span-2 flex justify-center">
                        <span className={`flex items-center gap-1 text-xs font-medium ${emp.is_active ? "text-green-400" : "text-red-400"}`}>
                          {emp.is_active
                            ? <><CheckCircle2 className="w-3.5 h-3.5" />Active</>
                            : <><XCircle className="w-3.5 h-3.5" />Inactive</>
                          }
                        </span>
                      </div>
                      <div className="col-span-2 flex justify-end items-center gap-3">
                        {canEdit(emp) && (
                          <button
                            onClick={() => openEdit(emp)}
                            className="text-xs text-[#A1A1AA] hover:text-[#FCC300] transition-colors"
                            title="Edit name, email, phone"
                            aria-label={`Edit ${emp.first_name} ${emp.last_name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canManage(emp) && (
                          <button
                            onClick={() => { setResetTarget(emp); setResetPassword(""); setResetError(""); setResetSuccess(""); }}
                            className="text-xs text-[#A1A1AA] hover:text-[#FCC300] transition-colors"
                            title="Reset password"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete(emp) && (
                          <button
                            onClick={() => { setDeleteTarget(emp); setDeleteError(""); }}
                            className="text-xs text-[#A1A1AA] hover:text-red-400 transition-colors"
                            title="Delete employee permanently"
                            aria-label={`Delete ${emp.first_name} ${emp.last_name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {emp.role !== "owner" && canManage(emp) && (
                          <button
                            onClick={() => toggleActive(emp)}
                            className={`text-xs transition-colors ${
                              emp.is_active
                                ? "text-[#A1A1AA] hover:text-red-400"
                                : "text-[#A1A1AA] hover:text-green-400"
                            }`}
                          >
                            {emp.is_active ? "Deactivate" : "Reactivate"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* How it works note */}
      <div className="glass rounded-xl p-4 flex items-start gap-3">
        <UserPlus className="w-4 h-4 text-[#FCC300] flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-white text-sm font-medium">How employee accounts work</p>
          <p className="text-[#A1A1AA] text-xs mt-0.5">
            You create each employee&apos;s account directly with a starting password — no email required.
            They sign in immediately at <span className="text-[#FCC300]">/emp-login</span> and see only what their role allows.
            Use the key icon (<KeyRound className="w-3 h-3 inline" />) to reset a password, the pencil (<Pencil className="w-3 h-3 inline" />) to
            change a name, email or phone, and the trash can (<Trash2 className="w-3 h-3 inline" />) to permanently delete someone
            you&apos;ve deactivated. Managers can do all of this for office staff and drivers; changing roles, and owner and manager
            accounts, are owner-only.
          </p>
        </div>
      </div>

      {/* Add Employee Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowModal(false)} />
          <div className="relative w-full max-w-md glass rounded-2xl p-7 border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-bold text-lg">Add Employee</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5">Create their account — they can sign in immediately.</p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {inviteSuccess ? (
              <div className="text-center py-6">
                <div className="w-14 h-14 rounded-full bg-[#FCC300]/15 flex items-center justify-center mx-auto mb-4">
                  <UserPlus className="w-7 h-7 text-[#FCC300]" />
                </div>
                <p className="text-white font-semibold mb-2">Account Created!</p>
                <p className="text-[#A1A1AA] text-sm">{inviteSuccess}</p>
                <div className="flex gap-3 mt-5">
                  <Button onClick={() => setInviteSuccess("")} variant="outline" className="flex-1 border-white/15 text-white hover:bg-white/5">
                    Add Another
                  </Button>
                  <Button onClick={() => setShowModal(false)} className="flex-1 bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A]">
                    Done
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleInvite} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[#A1A1AA] text-xs mb-1.5 block">First Name *</Label>
                    <Input required value={inviteFirst} onChange={(e) => setInviteFirst(e.target.value)}
                      placeholder="Marcus" className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]" />
                  </div>
                  <div>
                    <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Last Name *</Label>
                    <Input required value={inviteLast} onChange={(e) => setInviteLast(e.target.value)}
                      placeholder="Johnson" className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]" />
                  </div>
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Work Email *</Label>
                  <Input required type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="employee@email.com" className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]" />
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Phone (optional)</Label>
                  <Input type="tel" value={invitePhone} onChange={(e) => setInvitePhone(e.target.value)}
                    placeholder="(706) 555-0000" className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]" />
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Role *</Label>
                  <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}
                    className="w-full h-10 bg-white/5 border border-white/10 text-white rounded-xl px-3 text-sm focus:outline-none focus:border-[#FCC300]">
                    {(isOwner || isPreview) && (
                      <>
                        <option value="owner">Owner — full access, including employee management</option>
                        <option value="manager">Manager — everything except Payments, Reports and Settings</option>
                      </>
                    )}
                    <option value="office_staff">Office Staff — bookings, check-in, payments</option>
                    <option value="driver">Driver — assigned trips and boarding list only</option>
                  </select>
                  {inviteRole === "owner" && (
                    <p className="text-yellow-400/90 text-xs mt-1.5">
                      Owners have full control, including creating and removing other employees. Only add someone you fully trust.
                    </p>
                  )}
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Starting Password *</Label>
                  <div className="relative">
                    <Input required type={showPassword ? "text" : "password"} value={invitePassword}
                      onChange={(e) => setInvitePassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      minLength={8}
                      className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300] pr-10" />
                    <button type="button" onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white transition-colors">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {inviteError && (
                  <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2">{inviteError}</p>
                )}

                <Button type="submit" disabled={inviteLoading}
                  className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl disabled:opacity-60">
                  {inviteLoading
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Creating account…</>
                    : <><UserPlus className="w-4 h-4 mr-2" />Create Account</>
                  }
                </Button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Details Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setEditTarget(null)} />
          <div className="relative w-full max-w-md glass rounded-2xl p-7 border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-bold text-lg">Edit Employee</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5">The email is also what they sign in with.</p>
              </div>
              <button onClick={() => setEditTarget(null)} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleEdit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {([["firstName", "First Name *"], ["lastName", "Last Name *"]] as const).map(([key, label]) => (
                  <div key={key}>
                    <Label className="text-[#A1A1AA] text-xs mb-1.5 block">{label}</Label>
                    <Input required value={editForm[key]} onChange={(e) => setEditForm((f) => ({ ...f, [key]: e.target.value }))}
                      className="bg-white/5 border-white/10 text-white h-10 rounded-xl focus:border-[#FCC300]" />
                  </div>
                ))}
              </div>
              <div>
                <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Email *</Label>
                <Input required type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  className="bg-white/5 border-white/10 text-white h-10 rounded-xl focus:border-[#FCC300]" />
              </div>
              <div>
                <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Phone</Label>
                <Input type="tel" value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="(706) 555-0000"
                  className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]" />
              </div>
              {editError && <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2">{editError}</p>}
              <Button type="submit" disabled={editLoading}
                className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl disabled:opacity-60">
                {editLoading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</> : "Save Changes"}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-sm glass rounded-2xl p-7 border border-red-500/30 shadow-2xl">
            <h2 className="text-white font-bold text-lg">Delete {deleteTarget.first_name} {deleteTarget.last_name}?</h2>
            <p className="text-[#A1A1AA] text-sm mt-2">
              This permanently removes their employee account and sign-in. It can&apos;t be undone. Bookings and changes
              they made stay on record with their name.
            </p>
            {deleteError && <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2 mt-3">{deleteError}</p>}
            <div className="flex gap-3 mt-5">
              <Button onClick={() => setDeleteTarget(null)} variant="outline" className="flex-1 border-white/15 text-white hover:bg-white/5">
                Keep
              </Button>
              <Button onClick={handleDelete} disabled={deleteLoading} className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold">
                {deleteLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete Permanently"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => { setResetTarget(null); setResetSuccess(""); setResetError(""); }} />
          <div className="relative w-full max-w-sm glass rounded-2xl p-7 border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-bold text-lg">Reset Password</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5">{resetTarget.first_name} {resetTarget.last_name}</p>
              </div>
              <button onClick={() => { setResetTarget(null); setResetSuccess(""); setResetError(""); }} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {resetSuccess ? (
              <div className="text-center py-4">
                <CheckCircle2 className="w-10 h-10 text-green-400 mx-auto mb-3" />
                <p className="text-white font-semibold mb-1">Password Updated</p>
                <p className="text-[#A1A1AA] text-sm mb-5">{resetSuccess}</p>
                <Button onClick={() => { setResetTarget(null); setResetSuccess(""); }} className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] w-full">Done</Button>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">New Password *</Label>
                  <div className="relative">
                    <Input required type={showResetPw ? "text" : "password"} value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      minLength={8}
                      className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300] pr-10" />
                    <button type="button" onClick={() => setShowResetPw(!showResetPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white transition-colors">
                      {showResetPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {resetError && <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2">{resetError}</p>}
                <Button type="submit" disabled={resetLoading}
                  className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl disabled:opacity-60">
                  {resetLoading
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Updating…</>
                    : <><KeyRound className="w-4 h-4 mr-2" />Set New Password</>
                  }
                </Button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EmployeesPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-[400px]"><Loader2 className="w-6 h-6 text-[#FCC300] animate-spin" /></div>}>
      <EmployeesContent />
    </Suspense>
  );
}
