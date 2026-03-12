import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export default function ExercisesPage() {
  return (
    <ModulePlaceholder
      title="Exercises"
      description="Base del modulo lista. Siguiente paso: tabla, filtros por content/difficulty y CRUD."
      endpoint="/api/exercises"
    />
  );
}
