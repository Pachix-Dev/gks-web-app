"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/use-auth";
import {
  createGoalkeeper,
  deleteGoalkeeper,
  getGoalkeepers,
  GoalkeeperEntity,
  updateGoalkeeper,
} from "@/lib/api/goalkeepers";
import { sileo } from "sileo";

type GoalkeeperDraft = {
  tenantId: string;
  userId: string;
  category: string;
  dominantHand: string;
  dominantFoot: string;
  height: string;
  weight: string;
  teamId: string;
  dateOfBirth: string;
  medicalNotes: string;
  parentContact: string;
};

const emptyDraft: GoalkeeperDraft = {
  tenantId: "",
  userId: "",
  category: "",
  dominantHand: "",
  dominantFoot: "",
  height: "",
  weight: "",
  teamId: "",
  dateOfBirth: "",
  medicalNotes: "",
  parentContact: "",
};

export default function GoalkeepersPage() {
  const { user: authUser } = useAuth();

  const [items, setItems] = useState<GoalkeeperEntity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [search, setSearch] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [draft, setDraft] = useState<GoalkeeperDraft>(emptyDraft);

  const loadGoalkeepers = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");

    try {
      const rows = await getGoalkeepers();
      setItems(rows);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo cargar goalkeepers.";
      setErrorMessage(message);
      sileo.error({ title: "Error al cargar goalkeepers", description: message });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGoalkeepers();
  }, [loadGoalkeepers]);

  const filteredItems = useMemo(() => {
    const value = search.trim().toLowerCase();
    if (!value) return items;

    return items.filter((item) => {
      const userId = item.userId?.toLowerCase() || "";
      const category = item.category?.toLowerCase() || "";
      return userId.includes(value) || category.includes(value);
    });
  }, [items, search]);

  const openCreate = () => {
    setIsFormOpen(true);
    setEditingId(null);
    setActionMessage("");
    setDraft({ ...emptyDraft, tenantId: authUser?.tenantId || "" });
  };

  const openEdit = (item: GoalkeeperEntity) => {
    setIsFormOpen(true);
    setEditingId(item.id);
    setActionMessage("");
    setDraft({
      tenantId: item.tenantId || authUser?.tenantId || "",
      userId: item.userId || "",
      category: item.category || "",
      dominantHand: item.dominantHand || "",
      dominantFoot: item.dominantFoot || "",
      height: item.height?.toString() || "",
      weight: item.weight?.toString() || "",
      teamId: item.teamId || "",
      dateOfBirth: item.dateOfBirth || "",
      medicalNotes: item.medicalNotes || "",
      parentContact: item.parentContact || "",
    });
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
    setDraft(emptyDraft);
  };

  const save = async () => {
    setIsSaving(true);
    setActionMessage("");

    try {
      const basePayload = {
        tenantId: draft.tenantId,
        userId: draft.userId,
        category: draft.category || undefined,
        dominantHand: draft.dominantHand || undefined,
        dominantFoot: draft.dominantFoot || undefined,
        height: draft.height ? Number(draft.height) : undefined,
        weight: draft.weight ? Number(draft.weight) : undefined,
        teamId: draft.teamId || undefined,
        dateOfBirth: draft.dateOfBirth || undefined,
        medicalNotes: draft.medicalNotes || undefined,
        parentContact: draft.parentContact || undefined,
      };

      if (editingId) {
        await updateGoalkeeper(editingId, basePayload);
        setActionMessage("Portero actualizado.");
        sileo.success({ title: "Portero actualizado", description: draft.userId });
      } else {
        await createGoalkeeper(basePayload);
        setActionMessage("Portero creado.");
        sileo.success({ title: "Portero creado", description: draft.userId });
      }

      closeForm();
      await loadGoalkeepers();
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo guardar el portero.";
      setActionMessage(message);
      sileo.error({ title: "Error al guardar portero", description: message });
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (item: GoalkeeperEntity) => {
    const ok = window.confirm(`Eliminar portero ${item.id}?`);
    if (!ok) return;

    setActionMessage("");
    try {
      await deleteGoalkeeper(item.id);
      setActionMessage("Portero eliminado.");
      sileo.success({ title: "Portero eliminado", description: item.userId });
      await loadGoalkeepers();
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo eliminar el portero.";
      setActionMessage(message);
      sileo.error({ title: "Error al eliminar portero", description: message });
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[280px] flex-1 flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Buscar</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filtrar por userId o categoria"
              className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none ring-offset-2 transition placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
            />
          </label>

          <button
            type="button"
            onClick={openCreate}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-secondary hover:text-secondary-foreground"
          >
            Nuevo portero
          </button>
        </div>

        {actionMessage ? <p className="mt-3 text-sm text-muted-foreground">{actionMessage}</p> : null}
      </div>

      {isFormOpen ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-card-foreground">{editingId ? "Editar portero" : "Crear portero"}</h3>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-md border border-border px-3 py-1 text-xs text-foreground hover:bg-muted"
            >
              Cerrar
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Tenant ID</span>
              <input
                value={draft.tenantId}
                onChange={(event) => setDraft((prev) => ({ ...prev, tenantId: event.target.value }))}
                disabled={Boolean(authUser?.tenantId)}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">User ID</span>
              <input
                value={draft.userId}
                onChange={(event) => setDraft((prev) => ({ ...prev, userId: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Categoria</span>
              <input
                value={draft.category}
                onChange={(event) => setDraft((prev) => ({ ...prev, category: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Team ID</span>
              <input
                value={draft.teamId}
                onChange={(event) => setDraft((prev) => ({ ...prev, teamId: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Fecha de nacimiento</span>
              <input
                value={draft.dateOfBirth}
                onChange={(event) => setDraft((prev) => ({ ...prev, dateOfBirth: event.target.value }))}
                placeholder="YYYY-MM-DD"
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Dominant hand</span>
              <input
                value={draft.dominantHand}
                onChange={(event) => setDraft((prev) => ({ ...prev, dominantHand: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Dominant foot</span>
              <input
                value={draft.dominantFoot}
                onChange={(event) => setDraft((prev) => ({ ...prev, dominantFoot: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Height</span>
              <input
                value={draft.height}
                onChange={(event) => setDraft((prev) => ({ ...prev, height: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Weight</span>
              <input
                value={draft.weight}
                onChange={(event) => setDraft((prev) => ({ ...prev, weight: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Medical notes</span>
              <input
                value={draft.medicalNotes}
                onChange={(event) => setDraft((prev) => ({ ...prev, medicalNotes: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Parent contact</span>
              <input
                value={draft.parentContact}
                onChange={(event) => setDraft((prev) => ({ ...prev, parentContact: event.target.value }))}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={save}
              disabled={isSaving || !draft.tenantId || !draft.userId}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-secondary hover:text-secondary-foreground disabled:opacity-60"
            >
              {isSaving ? "Guardando..." : editingId ? "Guardar cambios" : "Crear portero"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {isLoading ? <p className="p-5 text-sm text-muted-foreground">Cargando goalkeepers...</p> : null}
        {errorMessage ? <p className="p-5 text-sm text-red-600">{errorMessage}</p> : null}

        {!isLoading && !errorMessage ? (
          filteredItems.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No hay goalkeepers con los filtros actuales.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium text-foreground">User ID</th>
                    <th className="px-4 py-3 font-medium text-foreground">Categoria</th>
                    <th className="px-4 py-3 font-medium text-foreground">Team ID</th>
                    <th className="px-4 py-3 font-medium text-foreground">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="border-b border-border/70 last:border-b-0">
                      <td className="px-4 py-3 text-card-foreground">{item.userId}</td>
                      <td className="px-4 py-3 text-muted-foreground">{item.category || "-"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{item.teamId || "-"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-muted"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(item)}
                            className="rounded-md bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>
    </section>
  );
}
