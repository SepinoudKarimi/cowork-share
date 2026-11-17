import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { PageHeader } from "@/components/requests/bits";
import { defaultSpaceValues, SpaceForm } from "@/components/spaces/SpaceForm";
import { useCreateSpace } from "@/hooks/queries";

export function CreateSpacePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const create = useCreateSpace();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("spaceForm.createTitle")} description={t("spaceForm.createBody")} />
      <SpaceForm
        initial={defaultSpaceValues()}
        submitLabel={t("spaceForm.create")}
        pending={create.isPending}
        onSubmit={(values) =>
          create.mutate(values, {
            onSuccess: (s) => {
              toast.success(t("spaceForm.created", { space: s.name }));
              // Land in the new Space with the invite dialog open: the next step is inviting people.
              void navigate({ to: "/spaces/$spaceId/dashboard", params: { spaceId: s.id }, search: { welcome: true } });
            },
          })
        }
      />
    </div>
  );
}
