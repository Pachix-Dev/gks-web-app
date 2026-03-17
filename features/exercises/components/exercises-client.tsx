"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "@/features/auth/use-auth";
import {
  useCreateExerciseMutation,
  useDeleteExerciseMutation,
  useExercisesQuery,
  useUpdateExerciseMutation,
} from "@/features/exercises/hooks/use-exercises";
import {
  createExerciseSchema,
  CreateExerciseFormValues,
  updateExerciseSchema,
  UpdateExerciseFormValues,
} from "@/features/exercises/schemas/exercise-form";
import { useTrainingContentsQuery } from "@/features/training-contents/hooks/use-training-contents";
import { useTrainingLinesQuery } from "@/features/training-lines/hooks/use-training-lines";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { sileo } from "sileo";

type FormMode = "create" | "edit";

export function ExercisesClient() {
  const { user: authUser } = useAuth();
  const tenantId = authUser?.tenantId;

  const [search, setSearch] = useState("");
  const [contentFilter, setContentFilter] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>("create");
  const [editingId, setEditingId] = useState<string | null>(null);

  const exerciseFilters = useMemo(
    () => ({
      trainingContentId: contentFilter || undefined,
      difficulty: difficultyFilter || undefined,
      search: search.trim() || undefined,
    }),
    [contentFilter, difficultyFilter, search],
  );

  const trainingLinesQuery = useTrainingLinesQuery();
  const trainingContentsQuery = useTrainingContentsQuery({});
  const exercisesQuery = useExercisesQuery(exerciseFilters);
  const createMutation = useCreateExerciseMutation();
  const updateMutation = useUpdateExerciseMutation();
  const deleteMutation = useDeleteExerciseMutation();

  const createForm = useForm<CreateExerciseFormValues>({
    resolver: zodResolver(createExerciseSchema),
    defaultValues: {
      tenantId: tenantId || "",
      trainingContentId: "",
      name: "",
      description: "",
      instructions: "",
      objective: "",
      durationMinutes: undefined,
      repetitions: undefined,
      restSeconds: undefined,
      equipment: "",
      videoUrl: "",
      difficulty: "",
      order: undefined,
      status: "ACTIVE",
    },
  });

  const editForm = useForm<UpdateExerciseFormValues>({
    resolver: zodResolver(updateExerciseSchema),
    defaultValues: {
      tenantId: tenantId || "",
      trainingContentId: "",
      name: "",
      description: "",
      instructions: "",
      objective: "",
      durationMinutes: undefined,
      repetitions: undefined,
      restSeconds: undefined,
      equipment: "",
      videoUrl: "",
      difficulty: "",
      order: undefined,
      status: "ACTIVE",
    },
  });

  const activeForm = formMode === "create" ? createForm : editForm;
  const isSaving = createMutation.isPending || updateMutation.isPending;

  const trainingLines = useMemo(() => trainingLinesQuery.data ?? [], [trainingLinesQuery.data]);
  const trainingContents = useMemo(() => trainingContentsQuery.data ?? [], [trainingContentsQuery.data]);
  const exercises = useMemo(() => exercisesQuery.data ?? [], [exercisesQuery.data]);

  const lineById = useMemo(() => {
    return new Map(trainingLines.map((item) => [item.id, item]));
  }, [trainingLines]);

  const contentById = useMemo(() => {
    return new Map(trainingContents.map((item) => [item.id, item]));
  }, [trainingContents]);

  const openCreate = () => {
    setFormMode("create");
    setEditingId(null);
    createForm.reset({
      tenantId: tenantId || "",
      trainingContentId: contentFilter || "",
      name: "",
      description: "",
      instructions: "",
      objective: "",
      durationMinutes: undefined,
      repetitions: undefined,
      restSeconds: undefined,
      equipment: "",
      videoUrl: "",
      difficulty: difficultyFilter || "",
      order: undefined,
      status: "ACTIVE",
    });
    setIsFormOpen(true);
  };

  const openEdit = (id: string) => {
    const target = exercises.find((item) => item.id === id);
    if (!target) return;

    setFormMode("edit");
    setEditingId(id);
    editForm.reset({
      tenantId: target.tenantId || tenantId || "",
      trainingContentId: target.trainingContentId,
      name: target.name,
      description: target.description || "",
      instructions: target.instructions || "",
      objective: target.objective || "",
      durationMinutes: target.durationMinutes ?? undefined,
      repetitions: target.repetitions ?? undefined,
      restSeconds: target.restSeconds ?? undefined,
      equipment: target.equipment || "",
      videoUrl: target.videoUrl || "",
      difficulty: target.difficulty || "",
      order: target.order ?? undefined,
      status: target.status || "ACTIVE",
    });
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
  };

  const normalizePayload = (values: CreateExerciseFormValues | UpdateExerciseFormValues) => ({
    ...values,
    description: values.description || undefined,
    instructions: values.instructions || undefined,
    objective: values.objective || undefined,
    durationMinutes: values.durationMinutes,
    repetitions: values.repetitions,
    restSeconds: values.restSeconds,
    equipment: values.equipment || undefined,
    videoUrl: values.videoUrl || undefined,
    difficulty: values.difficulty || undefined,
    order: values.order,
    status: values.status || undefined,
  });

  const onCreateSubmit = async (values: CreateExerciseFormValues) => {
    await sileo.promise(createMutation.mutateAsync(normalizePayload(values)), {
      loading: { title: "Creando ejercicio" },
      success: { title: "Ejercicio creado", description: values.name },
      error: (error: unknown) => ({
        title: "Error al crear ejercicio",
        description: error instanceof Error ? error.message : "No se pudo crear el ejercicio.",
      }),
    });

    closeForm();
  };

  const onEditSubmit = async (values: UpdateExerciseFormValues) => {
    if (!editingId) return;

    await sileo.promise(updateMutation.mutateAsync({ id: editingId, payload: normalizePayload(values) }), {
      loading: { title: "Actualizando ejercicio" },
      success: { title: "Ejercicio actualizado", description: values.name },
      error: (error: unknown) => ({
        title: "Error al actualizar ejercicio",
        description: error instanceof Error ? error.message : "No se pudo actualizar el ejercicio.",
      }),
    });

    closeForm();
  };

  const onSubmitForm = async (values: CreateExerciseFormValues) => {
    if (formMode === "create") {
      await onCreateSubmit(values);
      return;
    }

    await onEditSubmit(values);
  };

  const onDelete = async (id: string, name: string) => {
    const ok = window.confirm(`Eliminar ejercicio ${name}?`);
    if (!ok) return;

    await sileo.promise(deleteMutation.mutateAsync(id), {
      loading: { title: "Eliminando ejercicio" },
      success: { title: "Ejercicio eliminado", description: name },
      error: (error: unknown) => ({
        title: "Error al eliminar ejercicio",
        description: error instanceof Error ? error.message : "No se pudo eliminar el ejercicio.",
      }),
    });
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="grid gap-3 md:grid-cols-[1fr_260px_180px_auto] md:items-end">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Buscar</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre u objetivo"
              className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none ring-offset-2 transition placeholder:text-muted-foreground focus:ring-2 focus:ring-primary"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Training content</span>
            <select
              value={contentFilter}
              onChange={(event) => setContentFilter(event.target.value)}
              className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Todos</option>
              {trainingContents.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Difficulty</span>
            <input
              value={difficultyFilter}
              onChange={(event) => setDifficultyFilter(event.target.value)}
              placeholder="MEDIUM"
              className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
            />
          </label>

          <button
            type="button"
            onClick={openCreate}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-secondary hover:text-secondary-foreground"
          >
            Nuevo ejercicio
          </button>
        </div>
      </div>

      {isFormOpen ? (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-card-foreground">{formMode === "edit" ? "Editar ejercicio" : "Crear ejercicio"}</h3>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-md border border-border px-3 py-1 text-xs text-foreground hover:bg-muted"
            >
              Cerrar
            </button>
          </div>

          <form onSubmit={activeForm.handleSubmit(onSubmitForm)} className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Tenant ID</span>
              <input
                {...activeForm.register("tenantId")}
                disabled={Boolean(tenantId)}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Training content</span>
              <select
                {...activeForm.register("trainingContentId")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Selecciona content</option>
                {trainingContents.map((item) => (
                  <option key={item.id} value={item.id}>
                    {lineById.get(item.trainingLineId)?.name || "Linea"} - {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Nombre</span>
              <input
                {...activeForm.register("name")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Descripcion</span>
              <input
                {...activeForm.register("description")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Instrucciones</span>
              <input
                {...activeForm.register("instructions")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Objetivo</span>
              <input
                {...activeForm.register("objective")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Duracion (min)</span>
              <input
                type="number"
                {...activeForm.register("durationMinutes", {
                  setValueAs: (value) => (value === "" ? undefined : Number(value)),
                })}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Repeticiones</span>
              <input
                type="number"
                {...activeForm.register("repetitions", {
                  setValueAs: (value) => (value === "" ? undefined : Number(value)),
                })}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Descanso (seg)</span>
              <input
                type="number"
                {...activeForm.register("restSeconds", {
                  setValueAs: (value) => (value === "" ? undefined : Number(value)),
                })}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Equipment</span>
              <input
                {...activeForm.register("equipment")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1 md:col-span-2">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Video URL</span>
              <input
                {...activeForm.register("videoUrl")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Difficulty</span>
              <input
                {...activeForm.register("difficulty")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Order</span>
              <input
                type="number"
                {...activeForm.register("order", {
                  setValueAs: (value) => (value === "" ? undefined : Number(value)),
                })}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Estado</span>
              <select
                {...activeForm.register("status")}
                className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </label>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-secondary hover:text-secondary-foreground disabled:opacity-60"
              >
                {isSaving ? "Guardando..." : formMode === "create" ? "Crear ejercicio" : "Guardar cambios"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        {exercisesQuery.isLoading ? <p className="p-5 text-sm text-muted-foreground">Cargando ejercicios...</p> : null}
        {exercisesQuery.error instanceof Error ? <p className="p-5 text-sm text-red-600">{exercisesQuery.error.message}</p> : null}
        {trainingContentsQuery.error instanceof Error ? <p className="p-5 text-sm text-red-600">{trainingContentsQuery.error.message}</p> : null}

        {!exercisesQuery.isLoading && !(exercisesQuery.error instanceof Error) ? (
          exercises.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">No hay ejercicios para los filtros actuales.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border bg-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium text-foreground">Nombre</th>
                    <th className="px-4 py-3 font-medium text-foreground">Content</th>
                    <th className="px-4 py-3 font-medium text-foreground">Difficulty</th>
                    <th className="px-4 py-3 font-medium text-foreground">Duracion</th>
                    <th className="px-4 py-3 font-medium text-foreground">Estado</th>
                    <th className="px-4 py-3 font-medium text-foreground">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {exercises.map((item) => (
                    <tr key={item.id} className="border-b border-border/70 last:border-b-0">
                      <td className="px-4 py-3 text-card-foreground">{item.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{contentById.get(item.trainingContentId)?.name || item.trainingContentId}</td>
                      <td className="px-4 py-3 text-muted-foreground">{item.difficulty || "-"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{item.durationMinutes ?? "-"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{item.status || "-"}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => openEdit(item.id)}
                            className="rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-muted"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(item.id, item.name)}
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
