import { queryOptions } from "@tanstack/react-query";
import { getProfile, getSkills } from "./profile.functions";
import { getVacancyWorkspace } from "./vacancy.functions";
export const profileOptions = () =>
  queryOptions({ queryKey: ["profile"], queryFn: () => getProfile(), staleTime: 0 });
export const skillsOptions = () =>
  queryOptions({ queryKey: ["skills"], queryFn: () => getSkills(), staleTime: 60000 });
export const vacancyOptions = (id: string | null) =>
  queryOptions({
    queryKey: ["vacancies", id],
    queryFn: () => getVacancyWorkspace({ data: { id } }),
    staleTime: 0,
  });
