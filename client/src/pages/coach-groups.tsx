/**
 * client/src/pages/coach-groups.tsx
 *
 * Route: /coach/groups
 * Group programming — assign one program to many athletes with per-member load modifiers.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import { Users, Plus, Trash2, Link, Settings, ArrowLeft, X, Search } from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

interface CoachGroup {
  id: number;
  name: string;
  description?: string | null;
  memberCount: number;
  currentAssignment?: {
    programId: number;
    programName?: string;
    assignedAt: string;
  } | null;
}

interface GroupMember {
  clientUserId: string;
  displayName?: string | null;
  loadModifierPct: number;
}

interface CoachRosterClient {
  clientUserId: string;
  displayName?: string | null;
  email?: string | null;
}

interface CoachProgram {
  id: number;
  name: string;
  weekCount?: number;
}

// ── Styles ───────────────────────────────────────────────────────────────────

const INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  background: "var(--ink-3)",
  border: `1px solid ${C.seam}`,
  borderRadius: 8,
  padding: "9px 12px",
  fontSize: 13,
  color: C.t1,
  outline: "none",
  fontFamily: "'DM Sans',sans-serif",
};

const PRIMARY_BTN: React.CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "11px 18px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  border: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 7,
  cursor: "pointer",
  fontSize: 13,
};

const GHOST_BTN: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t3,
  borderRadius: 8,
  padding: "9px 14px",
  fontFamily: "'DM Sans',sans-serif",
  fontSize: 12,
  cursor: "pointer",
};

const DANGER_BTN: React.CSSProperties = {
  background: tint(C.crimson, 12),
  border: `1px solid ${tint(C.crimson, 30)}`,
  color: C.crimson,
  borderRadius: 8,
  padding: "7px 12px",
  fontFamily: "'DM Sans',sans-serif",
  fontSize: 12,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  gap: 5,
};

// ── New-Group Dialog ─────────────────────────────────────────────────────────

function NewGroupDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const createMutation = useMutation<CoachGroup, Error>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/groups", {
        name: name.trim(),
        description: description.trim() || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups"] });
      setName("");
      setDescription("");
      onClose();
      toast({ title: "Group created" });
    },
    onError: (e) =>
      toast({ title: "Failed to create group", description: e.message, variant: "destructive" }),
  });

  const canSubmit = name.trim().length > 0 && !createMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        style={{ background: "var(--ink-2)", border: `1px solid ${C.seam}`, color: C.t1 }}
      >
        <DialogHeader>
          <DialogTitle style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: "0.06em", color: C.volt }}>
            NEW GROUP
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div>
            <Label style={{ marginBottom: 6 }}>Group Name</Label>
            <input
              style={INPUT_STYLE}
              placeholder="e.g. Monday Powerlifters"
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="input-group-name"
            />
          </div>
          <div>
            <Label style={{ marginBottom: 6 }}>Description (optional)</Label>
            <input
              style={INPUT_STYLE}
              placeholder="Brief description of the group"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              data-testid="input-group-description"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <button style={GHOST_BTN} onClick={onClose} data-testid="button-cancel-new-group">
            Cancel
          </button>
          <button
            style={{ ...PRIMARY_BTN, opacity: canSubmit ? 1 : 0.5 }}
            disabled={!canSubmit}
            onClick={() => createMutation.mutate()}
            data-testid="button-create-group"
          >
            {createMutation.isPending ? <Dots color={C.ink} size={5} /> : <><Plus className="h-4 w-4" /> Create</>}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Assign-Program Dialog ─────────────────────────────────────────────────────

function AssignProgramDialog({
  open,
  groupId,
  onClose,
}: {
  open: boolean;
  groupId: number;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const programsQ = useQuery<CoachProgram[]>({
    queryKey: ["/api/coach/programs"],
    enabled: open,
  });

  const assignMutation = useMutation<void, Error>({
    mutationFn: async () => {
      if (!selectedId) throw new Error("No program selected");
      const res = await apiRequest("PATCH", `/api/coach/groups/${groupId}`, {
        currentAssignment: { programId: selectedId, assignedAt: new Date().toISOString() },
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups", groupId] });
      setSelectedId(null);
      onClose();
      toast({ title: "Program assigned to group" });
    },
    onError: (e) =>
      toast({ title: "Assignment failed", description: e.message, variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        style={{ background: "var(--ink-2)", border: `1px solid ${C.seam}`, color: C.t1 }}
      >
        <DialogHeader>
          <DialogTitle style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: "0.06em", color: C.volt }}>
            ASSIGN PROGRAM
          </DialogTitle>
        </DialogHeader>

        <div className="py-1">
          <Label style={{ marginBottom: 8 }}>Select a program</Label>
          {programsQ.isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
          ) : (programsQ.data?.length ?? 0) === 0 ? (
            <p style={{ color: C.t4, fontSize: 13 }}>No programs found. Create a program first.</p>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {programsQ.data!.map((p) => {
                const active = selectedId === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "10px 14px",
                      borderRadius: 8,
                      border: `1px solid ${active ? C.volt : C.seam}`,
                      background: active ? tint(C.volt, 10) : "var(--ink-3)",
                      color: active ? C.volt : C.t1,
                      fontFamily: "'DM Sans',sans-serif",
                      fontSize: 13,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                    data-testid={`program-option-${p.id}`}
                  >
                    <span>{p.name}</span>
                    {p.weekCount != null && (
                      <span style={{ color: C.t4, fontSize: 11 }}>{p.weekCount}w</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <button style={GHOST_BTN} onClick={onClose} data-testid="button-cancel-assign">
            Cancel
          </button>
          <button
            style={{ ...PRIMARY_BTN, opacity: selectedId && !assignMutation.isPending ? 1 : 0.5 }}
            disabled={!selectedId || assignMutation.isPending}
            onClick={() => assignMutation.mutate()}
            data-testid="button-confirm-assign"
          >
            {assignMutation.isPending ? <Dots color={C.ink} size={5} /> : <><Link className="h-4 w-4" /> Assign to All</>}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Group Detail Panel ────────────────────────────────────────────────────────

function GroupDetail({
  group,
  onBack,
}: {
  group: CoachGroup;
  onBack: () => void;
}) {
  const { toast } = useToast();
  const [assignOpen, setAssignOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [localModifiers, setLocalModifiers] = useState<Record<string, number>>({});

  const membersQ = useQuery<GroupMember[]>({
    queryKey: ["/api/coach/groups", group.id, "members"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/groups/${group.id}/members`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const rosterQ = useQuery<CoachRosterClient[]>({ queryKey: ["/api/coach/roster"] });

  const addMemberMutation = useMutation<void, Error, { clientUserId: string }>({
    mutationFn: async ({ clientUserId }) => {
      const modifier = localModifiers[clientUserId] ?? 100;
      const res = await apiRequest("POST", `/api/coach/groups/${group.id}/members`, {
        clientUserId,
        loadModifierPct: modifier,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups", group.id, "members"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups"] });
      setMemberSearch("");
      toast({ title: "Member added" });
    },
    onError: (e) =>
      toast({ title: "Failed to add member", description: e.message, variant: "destructive" }),
  });

  const removeMemberMutation = useMutation<void, Error, string>({
    mutationFn: async (clientUserId) => {
      const res = await apiRequest(
        "DELETE",
        `/api/coach/groups/${group.id}/members/${clientUserId}`,
      );
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups", group.id, "members"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups"] });
      toast({ title: "Member removed" });
    },
    onError: (e) =>
      toast({ title: "Failed to remove member", description: e.message, variant: "destructive" }),
  });

  const updateModifierMutation = useMutation<
    void,
    Error,
    { clientUserId: string; loadModifierPct: number }
  >({
    mutationFn: async ({ clientUserId, loadModifierPct }) => {
      const res = await apiRequest("PATCH", `/api/coach/groups/${group.id}/members/${clientUserId}`, {
        loadModifierPct,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups", group.id, "members"] });
    },
    onError: (e) =>
      toast({ title: "Failed to update modifier", description: e.message, variant: "destructive" }),
  });

  const members = membersQ.data ?? [];
  const roster = rosterQ.data ?? [];
  const memberIds = new Set(members.map((m) => m.clientUserId));

  const filteredRoster = roster.filter((c) => {
    if (memberIds.has(c.clientUserId)) return false;
    if (!memberSearch.trim()) return false;
    const q = memberSearch.toLowerCase();
    return (
      (c.displayName?.toLowerCase().includes(q) ?? false) ||
      (c.email?.toLowerCase().includes(q) ?? false)
    );
  });

  const getModifier = (member: GroupMember) =>
    localModifiers[member.clientUserId] ?? member.loadModifierPct ?? 100;

  const modifierColor = (pct: number) => {
    if (pct < 80) return C.sapphire;
    if (pct > 120) return C.amber;
    return C.volt;
  };

  return (
    <div data-testid="panel-group-detail">
      {/* Header */}
      <div className="px-5 pt-4 pb-4" style={{ borderBottom: `1px solid ${C.seam}` }}>
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 mb-2.5"
          style={{ color: C.volt, fontSize: 11, fontWeight: 700, background: "transparent", border: "none", cursor: "pointer" }}
          data-testid="button-back-to-groups"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All Groups
        </button>
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label>Group</Label>
            <h2
              style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 26,
                letterSpacing: "0.05em",
                color: C.volt,
                marginTop: 2,
              }}
            >
              {group.name.toUpperCase()}
            </h2>
            {group.description && (
              <p style={{ color: C.t4, fontSize: 12, marginTop: 2 }}>{group.description}</p>
            )}
          </div>
          <button
            style={{ ...PRIMARY_BTN, padding: "9px 14px" }}
            onClick={() => setAssignOpen(true)}
            data-testid="button-assign-program"
          >
            <Link className="h-4 w-4" />
            Assign Program
          </button>
        </div>
        {group.currentAssignment && (
          <div
            className="mt-3 flex items-center gap-2"
            style={{
              background: tint(C.volt, 8),
              border: `1px solid ${tint(C.volt, 25)}`,
              borderRadius: 8,
              padding: "8px 12px",
            }}
            data-testid="text-current-assignment"
          >
            <Link className="h-3.5 w-3.5" style={{ color: C.volt }} />
            <span style={{ color: C.volt, fontSize: 12, fontWeight: 600 }}>
              {group.currentAssignment.programName ?? `Program #${group.currentAssignment.programId}`}
            </span>
            <span style={{ color: C.t4, fontSize: 11, marginLeft: "auto" }}>
              {new Date(group.currentAssignment.assignedAt).toLocaleDateString()}
            </span>
          </div>
        )}
      </div>

      <div className="px-5 pt-4 space-y-4">
        {/* Add Member */}
        <div>
          <Label style={{ marginBottom: 8 }}>Add Member</Label>
          <div style={{ position: "relative" }}>
            <Search
              className="h-3.5 w-3.5"
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: C.t4, pointerEvents: "none" }}
            />
            <input
              style={{ ...INPUT_STYLE, paddingLeft: 32 }}
              placeholder="Search clients to add..."
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              data-testid="input-add-member-search"
            />
          </div>
          {filteredRoster.length > 0 && (
            <div
              style={{
                border: `1px solid ${C.seam}`,
                borderRadius: 8,
                marginTop: 4,
                background: "var(--ink-3)",
                maxHeight: 160,
                overflowY: "auto",
              }}
              data-testid="dropdown-add-member"
            >
              {filteredRoster.map((c) => (
                <button
                  key={c.clientUserId}
                  onClick={() => addMemberMutation.mutate({ clientUserId: c.clientUserId })}
                  disabled={addMemberMutation.isPending}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "9px 12px",
                    background: "transparent",
                    border: "none",
                    borderBottom: `1px solid ${C.seam}`,
                    color: C.t1,
                    fontSize: 12,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontFamily: "'DM Sans',sans-serif",
                  }}
                  data-testid={`roster-option-${c.clientUserId}`}
                >
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      background: tint(C.volt, 18),
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <span style={{ color: C.volt, fontSize: 10, fontWeight: 700 }}>
                      {(c.displayName ?? c.clientUserId).charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <div style={{ fontWeight: 600 }}>{c.displayName ?? c.clientUserId.slice(0, 8)}</div>
                    {c.email && <div style={{ color: C.t4, fontSize: 10 }}>{c.email}</div>}
                  </div>
                  <Plus className="h-3.5 w-3.5 ml-auto" style={{ color: C.volt }} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Member List */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <Label>Members ({members.length})</Label>
          </div>

          {membersQ.isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-lg" />)}
            </div>
          ) : members.length === 0 ? (
            <div
              style={{
                background: "var(--ink-2)",
                border: `1px solid ${C.seam}`,
                borderRadius: 12,
                padding: 28,
                textAlign: "center",
                color: C.t4,
                fontSize: 13,
              }}
              data-testid="empty-members"
            >
              No members yet. Search above to add clients.
            </div>
          ) : (
            <div className="space-y-2">
              {members.map((member) => {
                const modifier = getModifier(member);
                const col = modifierColor(modifier);
                return (
                  <div
                    key={member.clientUserId}
                    style={{
                      background: "var(--ink-2)",
                      border: `1px solid ${C.seam}`,
                      borderRadius: 12,
                      padding: 14,
                    }}
                    data-testid={`member-card-${member.clientUserId}`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "50%",
                            background: tint(C.volt, 15),
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <span style={{ color: C.volt, fontSize: 12, fontWeight: 700 }}>
                            {(member.displayName ?? member.clientUserId).charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <span style={{ color: C.t1, fontWeight: 600, fontSize: 13 }}>
                          {member.displayName ?? member.clientUserId.slice(0, 10)}
                        </span>
                      </div>
                      <button
                        onClick={() => removeMemberMutation.mutate(member.clientUserId)}
                        disabled={removeMemberMutation.isPending}
                        style={DANGER_BTN}
                        data-testid={`button-remove-member-${member.clientUserId}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>

                    {/* Load Modifier Slider */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <Label color={C.t4}>Load Modifier</Label>
                        <Num size={16} color={col} unit="%">
                          {modifier}
                        </Num>
                      </div>
                      <Slider
                        min={50}
                        max={150}
                        step={5}
                        value={[modifier]}
                        onValueChange={([val]) => {
                          setLocalModifiers((prev) => ({ ...prev, [member.clientUserId]: val }));
                        }}
                        onValueCommit={([val]) => {
                          updateModifierMutation.mutate({
                            clientUserId: member.clientUserId,
                            loadModifierPct: val,
                          });
                        }}
                        className="w-full"
                        data-testid={`slider-modifier-${member.clientUserId}`}
                      />
                      <div
                        className="flex justify-between mt-1"
                        style={{ fontSize: 10, color: C.t5 }}
                      >
                        <span>50%</span>
                        <span style={{ color: col, fontWeight: 700, fontSize: 11 }}>
                          {modifier < 100 ? "Reduced load" : modifier > 100 ? "Increased load" : "Prescribed"}
                        </span>
                        <span>150%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <AssignProgramDialog
        open={assignOpen}
        groupId={group.id}
        onClose={() => setAssignOpen(false)}
      />
    </div>
  );
}

// ── Group List Item ───────────────────────────────────────────────────────────

function GroupCard({
  group,
  onSelect,
  onDelete,
  deleting,
}: {
  group: CoachGroup;
  onSelect: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  return (
    <div
      style={{
        background: "var(--ink-2)",
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 14,
        cursor: "pointer",
        transition: "border-color 0.15s",
      }}
      onClick={onSelect}
      data-testid={`group-card-${group.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: tint(C.volt, 15),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Users className="h-4 w-4" style={{ color: C.volt }} />
            </div>
            <div>
              <div
                style={{
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 16,
                  letterSpacing: "0.04em",
                  color: C.t1,
                }}
              >
                {group.name}
              </div>
              {group.description && (
                <div style={{ color: C.t4, fontSize: 11 }}>{group.description}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 mt-2">
            <div className="flex items-center gap-1.5" style={{ color: C.t3, fontSize: 11 }}>
              <Users className="h-3 w-3" />
              <Num size={13} color={C.t2}>{group.memberCount}</Num>
              <span>member{group.memberCount !== 1 ? "s" : ""}</span>
            </div>
            {group.currentAssignment ? (
              <div className="flex items-center gap-1.5" style={{ color: C.volt, fontSize: 11 }}>
                <Link className="h-3 w-3" />
                <span>
                  {group.currentAssignment.programName ?? `Program #${group.currentAssignment.programId}`}
                </span>
              </div>
            ) : (
              <div style={{ color: C.t5, fontSize: 11 }}>No program assigned</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            style={{
              background: tint(C.volt, 10),
              border: `1px solid ${tint(C.volt, 25)}`,
              color: C.volt,
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 11,
              fontFamily: "'DM Sans',sans-serif",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
            onClick={onSelect}
            data-testid={`button-manage-group-${group.id}`}
          >
            <Settings className="h-3.5 w-3.5" />
            Manage
          </button>
          <button
            style={{
              background: "transparent",
              border: `1px solid ${tint(C.crimson, 30)}`,
              color: C.crimson,
              borderRadius: 8,
              padding: "6px 8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              opacity: deleting ? 0.5 : 1,
            }}
            disabled={deleting}
            onClick={onDelete}
            data-testid={`button-delete-group-${group.id}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function CoachGroups() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<CoachGroup | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const groupsQ = useQuery<CoachGroup[]>({ queryKey: ["/api/coach/groups"] });

  const deleteMutation = useMutation<void, Error, number>({
    mutationFn: async (id) => {
      setDeletingId(id);
      const res = await apiRequest("DELETE", `/api/coach/groups/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/groups"] });
      toast({ title: "Group deleted" });
    },
    onError: (e) =>
      toast({ title: "Failed to delete group", description: e.message, variant: "destructive" }),
    onSettled: () => setDeletingId(null),
  });

  const groups = groupsQ.data ?? [];

  if (selectedGroup) {
    return (
      <div
        className="max-w-2xl mx-auto pb-24"
        style={{ background: C.ink, minHeight: "100vh", color: C.t1 }}
        data-testid="page-coach-groups"
      >
        <GroupDetail
          group={selectedGroup}
          onBack={() => setSelectedGroup(null)}
        />
      </div>
    );
  }

  return (
    <div
      className="max-w-2xl mx-auto pb-24"
      style={{ background: C.ink, minHeight: "100vh", color: C.t1 }}
      data-testid="page-coach-groups"
    >
      {/* Page Header */}
      <div className="px-5 pt-4 pb-4" style={{ borderBottom: `1px solid ${C.seam}` }}>
        <button
          onClick={() => setLocation("/coach")}
          className="flex items-center gap-1.5 mb-2.5"
          style={{ color: C.volt, fontSize: 11, fontWeight: 700, background: "transparent", border: "none", cursor: "pointer" }}
          data-testid="button-back-coach"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Coach Home
        </button>
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label>Programming</Label>
            <h1
              style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 30,
                letterSpacing: "0.05em",
                marginTop: 4,
                color: C.volt,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Users className="h-6 w-6" style={{ color: C.volt }} />
              GROUPS
            </h1>
          </div>
          <button
            style={PRIMARY_BTN}
            onClick={() => setNewGroupOpen(true)}
            data-testid="button-new-group"
          >
            <Plus className="h-4 w-4" />
            New Group
          </button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="px-5 pt-3 pb-2">
        <div
          className="grid grid-cols-2 gap-3"
          style={{ borderBottom: `1px solid ${C.seam}`, paddingBottom: 14 }}
        >
          <div
            style={{
              background: "var(--ink-2)",
              borderRadius: 10,
              padding: "10px 14px",
              border: `1px solid ${C.seam}`,
            }}
          >
            <Label color={C.t4} style={{ marginBottom: 4 }}>Total Groups</Label>
            <Num size={24} color={C.volt}>{groups.length}</Num>
          </div>
          <div
            style={{
              background: "var(--ink-2)",
              borderRadius: 10,
              padding: "10px 14px",
              border: `1px solid ${C.seam}`,
            }}
          >
            <Label color={C.t4} style={{ marginBottom: 4 }}>Total Athletes</Label>
            <Num size={24} color={C.t1}>
              {groups.reduce((sum, g) => sum + g.memberCount, 0)}
            </Num>
          </div>
        </div>
      </div>

      {/* Group List */}
      <div className="px-5 pt-3 space-y-3">
        <Label>Your Groups</Label>
        <div className="mt-2" />

        {groupsQ.isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div
            style={{
              background: "var(--ink-2)",
              border: `1px solid ${C.seam}`,
              borderRadius: 12,
              padding: "40px 20px",
              textAlign: "center",
            }}
            data-testid="empty-groups"
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: tint(C.volt, 12),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 12px",
              }}
            >
              <Users className="h-6 w-6" style={{ color: C.volt }} />
            </div>
            <div
              style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 18,
                letterSpacing: "0.06em",
                color: C.t2,
                marginBottom: 6,
              }}
            >
              NO GROUPS YET
            </div>
            <p style={{ color: C.t4, fontSize: 13, marginBottom: 16 }}>
              Create a group to assign one program to many athletes at once.
            </p>
            <button
              style={{ ...PRIMARY_BTN, width: "auto", margin: "0 auto" }}
              onClick={() => setNewGroupOpen(true)}
              data-testid="button-create-first-group"
            >
              <Plus className="h-4 w-4" />
              Create First Group
            </button>
          </div>
        ) : (
          groups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              onSelect={() => setSelectedGroup(group)}
              onDelete={() => deleteMutation.mutate(group.id)}
              deleting={deletingId === group.id && deleteMutation.isPending}
            />
          ))
        )}
      </div>

      <NewGroupDialog open={newGroupOpen} onClose={() => setNewGroupOpen(false)} />
    </div>
  );
}
