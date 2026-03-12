import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export default function TrainingContentsPage() {
  return (
    <ModulePlaceholder
      title="Training Contents"
      description="Base del modulo lista. Siguiente paso: filtros por trainingLineId, level y search."
      endpoint="/api/training-contents"
    />
  );
}
