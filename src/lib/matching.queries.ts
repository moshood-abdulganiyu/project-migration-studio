import { queryOptions } from "@tanstack/react-query";
import { getEmployerJobMatches, getSeekerMatches } from "./matching.functions";

export const seekerMatchesOptions = () =>
  queryOptions({
    queryKey: ["matches", "seeker"],
    queryFn: () => getSeekerMatches(),
    staleTime: 0,
  });

export const employerJobMatchesOptions = (jobId: string) =>
  queryOptions({
    queryKey: ["matches", "employer", jobId],
    queryFn: () => getEmployerJobMatches({ data: { jobId } }),
    staleTime: 0,
  });
