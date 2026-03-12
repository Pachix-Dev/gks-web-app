import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export default function TrainingLinesPage() {
  return (
    <ModulePlaceholder
      title="Training Lines"
      description="Base del modulo lista. Siguiente paso: listado, filtros y CRUD conectado al contrato OpenAPI."
      endpoint="/api/training-lines"
    />
  );
}
